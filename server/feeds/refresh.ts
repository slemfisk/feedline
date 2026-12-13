import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getSettingsRow } from '../db.ts';
import { retentionCutoffIso } from '../retention.ts';
import { loadActiveRules, matchingRules, recordRuleMatches, ruleEffects } from '../rules.ts';
import { FeedFetchError, safeFetchText, type ConditionalHeaders } from '../security/ssrf.ts';
import { parseFeedContent, type ParsedFeedItem } from './parser.ts';
import type { BatchRefreshResponse, RefreshResult } from '../../src/shared/types.ts';

interface CachedFeedResponse {
  body: string;
  contentType: string;
  finalUrl: string;
  cachedAt: number;
  byteSize: number;
  notModified: boolean;
  etag: string | null;
  lastModified: string | null;
}

const FEED_CACHE_TTL_MS = 60_000;
const FEED_CACHE_MAX_ENTRIES = 40;
const FEED_CACHE_MAX_BYTES = 20 * 1024 * 1024;
const BATCH_REFRESH_CONCURRENCY = 4;

const responseCache = new Map<string, CachedFeedResponse>();
let responseCacheBytes = 0;
const inFlightRefreshes = new Set<string>();

function pruneResponseCache(now = Date.now()): void {
  for (const [key, entry] of responseCache.entries()) {
    if (now - entry.cachedAt >= FEED_CACHE_TTL_MS) {
      responseCache.delete(key);
      responseCacheBytes -= entry.byteSize;
    }
  }
  while (
    responseCache.size > FEED_CACHE_MAX_ENTRIES ||
    responseCacheBytes > FEED_CACHE_MAX_BYTES
  ) {
    const oldestKey = responseCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = responseCache.get(oldestKey);
    responseCache.delete(oldestKey);
    if (evicted) responseCacheBytes -= evicted.byteSize;
  }
  if (responseCacheBytes < 0) responseCacheBytes = 0;
}

function setCachedResponse(feedUrl: string, entry: CachedFeedResponse): void {
  const existing = responseCache.get(feedUrl);
  if (existing) {
    responseCacheBytes -= existing.byteSize;
    responseCache.delete(feedUrl);
  }
  responseCache.set(feedUrl, entry);
  responseCacheBytes += entry.byteSize;
  pruneResponseCache(entry.cachedAt);
}

interface SourceRow {
  id: string;
  title: string;
  feed_url: string;
  site_url: string;
  enabled: number;
  refresh_interval_minutes: number;
  last_fetched_at: string | null;
  is_demo: number;
  http_etag: string | null;
  http_last_modified: string | null;
  consecutive_failures: number;
  last_attempt_at: string | null;
}

/** Longest gap between retries of a feed that keeps failing. */
const MAX_BACKOFF_MS = 24 * 60 * 60_000;

/**
 * Time to wait before the scheduler tries a source again: its normal interval, doubled for
 * each consecutive failure (1st failure: 1x, 2nd: 2x, 3rd: 4x ...), capped at 24 hours.
 */
export function nextRefreshDelayMs(intervalMinutes: number, consecutiveFailures: number): number {
  const base = intervalMinutes * 60_000;
  if (consecutiveFailures <= 0) return base;
  const factor = 2 ** Math.min(consecutiveFailures - 1, 10);
  return Math.min(base * factor, Math.max(base, MAX_BACKOFF_MS));
}

export function upsertParsedArticles(
  db: Database.Database,
  sourceId: string,
  items: ParsedFeedItem[],
  maxArticlesPerSource: number,
  keepArticlesDays: number = getSettingsRow(db).keepArticlesDays
): { addedCount: number; updatedCount: number } {
  // Items older than the retention window, or deliberately removed (tombstoned), are not
  // inserted again; otherwise they would reappear as new unread articles on every refresh.
  const cutoffIso = retentionCutoffIso(keepArticlesDays);
  const isTombstoned = db.prepare(
    'SELECT 1 FROM article_tombstones WHERE source_id = ? AND dedup_key = ?'
  );
  const nowIso = new Date().toISOString();
  let addedCount = 0;
  let updatedCount = 0;

  const findExisting = db.prepare(
    'SELECT id FROM articles WHERE source_id = ? AND dedup_key = ?'
  );

  const insertStmt = db.prepare(`
    INSERT INTO articles (
      id, source_id, dedup_key, guid, title, link, author,
      summary, content_html, image_url, published_at, fetched_at,
      is_read, is_saved, is_hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const rules = loadActiveRules(db);

  // Improved: only rewrite rows whose content actually changed. Previously every existing item
  // was rewritten on every refresh (needless WAL writes) and counted as "updated", so a feed
  // never reported "unchanged". Undated items keep their original published_at instead of
  // jumping to the top of the list on each refresh.
  const updateStmt = db.prepare(`
    UPDATE articles
    SET title = @title, link = @link, author = @author, summary = @summary,
        content_html = @contentHtml,
        image_url = COALESCE(@imageUrl, image_url),
        published_at = CASE WHEN @hasDate = 1 THEN @publishedAt ELSE published_at END,
        fetched_at = @fetchedAt
    WHERE id = @id
      AND (
        title IS NOT @title OR link IS NOT @link OR author IS NOT @author
        OR summary IS NOT @summary OR content_html IS NOT @contentHtml
        OR (@imageUrl IS NOT NULL AND image_url IS NOT @imageUrl)
        OR (@hasDate = 1 AND published_at IS NOT @publishedAt)
      )
  `);

  const trimStmt = db.prepare(`
    DELETE FROM articles
    WHERE source_id = ?
      AND is_saved = 0
      AND id NOT IN (
        SELECT id FROM articles
        WHERE source_id = ? AND is_saved = 0
        ORDER BY published_at DESC, id DESC
        LIMIT ?
      )
  `);

  const tx = db.transaction(() => {
    for (const item of items) {
      const existing = findExisting.get(sourceId, item.dedupKey) as { id: string } | undefined;
      if (existing) {
        const { changes } = updateStmt.run({
          id: existing.id,
          title: item.title,
          link: item.link,
          author: item.author,
          summary: item.summary,
          contentHtml: item.contentHtml,
          imageUrl: item.imageUrl,
          hasDate: item.hasPublishedDate ? 1 : 0,
          publishedAt: item.publishedAt,
          fetchedAt: nowIso,
        });
        updatedCount += changes;
      } else {
        if (cutoffIso && item.hasPublishedDate && item.publishedAt < cutoffIso) continue;
        if (isTombstoned.get(sourceId, item.dedupKey)) continue;
        const matched = rules.length ? matchingRules(rules, sourceId, item) : [];
        const fx = ruleEffects(matched);
        insertStmt.run(
          crypto.randomUUID(),
          sourceId,
          item.dedupKey,
          item.guid,
          item.title,
          item.link,
          item.author,
          item.summary,
          item.contentHtml,
          item.imageUrl,
          item.publishedAt,
          nowIso,
          fx.isRead ? 1 : 0,
          fx.isSaved ? 1 : 0,
          fx.isHidden ? 1 : 0
        );
        recordRuleMatches(db, matched);
        // Articles a rule hides don't count as new.
        if (!fx.isHidden) addedCount++;
      }
    }

    trimStmt.run(sourceId, sourceId, maxArticlesPerSource);
  });

  tx();
  return { addedCount, updatedCount };
}

async function fetchWithRetry(
  feedUrl: string,
  conditional: ConditionalHeaders = {}
): Promise<CachedFeedResponse> {
  const now = Date.now();
  const cached = responseCache.get(feedUrl);
  if (cached && now - cached.cachedAt < FEED_CACHE_TTL_MS) {
    // Refresh LRU recency
    responseCache.delete(feedUrl);
    responseCache.set(feedUrl, cached);
    return cached;
  }
  if (cached) {
    responseCache.delete(feedUrl);
    responseCacheBytes = Math.max(0, responseCacheBytes - cached.byteSize);
  }

  let lastError: unknown;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await safeFetchText(feedUrl, undefined, conditional);
      const entry: CachedFeedResponse = {
        body: res.body,
        contentType: res.contentType,
        finalUrl: res.finalUrl,
        cachedAt: Date.now(),
        byteSize: Buffer.byteLength(res.body, 'utf8'),
        notModified: res.notModified,
        etag: res.etag,
        lastModified: res.lastModified,
      };
      // A 304 has no body worth caching.
      if (!res.notModified) setCachedResponse(feedUrl, entry);
      return entry;
    } catch (err) {
      lastError = err;
      const isRetryable = err instanceof FeedFetchError ? err.retryable : false;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 350 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

export async function refreshSingleSource(
  db: Database.Database,
  sourceId: string
): Promise<RefreshResult> {
  const source = db
    .prepare(
      'SELECT id, title, feed_url, site_url, enabled, refresh_interval_minutes, last_fetched_at, is_demo, http_etag, http_last_modified, consecutive_failures, last_attempt_at FROM sources WHERE id = ?'
    )
    .get(sourceId) as SourceRow | undefined;

  if (!source) {
    throw new FeedFetchError('NOT_FOUND', 'Feed source was not found.', 404);
  }

  if (source.is_demo) {
    return {
      sourceId: source.id,
      title: source.title,
      status: 'skipped_demo',
      addedCount: 0,
      updatedCount: 0,
      error: null,
      fetchedAt: source.last_fetched_at,
    };
  }

  if (inFlightRefreshes.has(sourceId)) {
    return {
      sourceId: source.id,
      title: source.title,
      status: 'unchanged',
      addedCount: 0,
      updatedCount: 0,
      error: null,
      fetchedAt: source.last_fetched_at,
    };
  }

  inFlightRefreshes.add(sourceId);
  const nowIso = new Date().toISOString();

  try {
    const fetched = await fetchWithRetry(source.feed_url, {
      etag: source.http_etag,
      lastModified: source.http_last_modified,
    });

    if (fetched.notModified) {
      // Feed unchanged since the last successful fetch: nothing to parse or store.
      db.prepare(
        `UPDATE sources
         SET last_fetched_at = ?, last_attempt_at = ?, last_error = NULL,
             last_error_code = NULL, consecutive_failures = 0, updated_at = ?
         WHERE id = ?`
      ).run(nowIso, nowIso, nowIso, source.id);
      return {
        sourceId: source.id,
        title: source.title,
        status: 'unchanged',
        addedCount: 0,
        updatedCount: 0,
        error: null,
        fetchedAt: nowIso,
      };
    }

    const parsed = await parseFeedContent(fetched.body, fetched.contentType, fetched.finalUrl);
    const settings = getSettingsRow(db);

    const { addedCount, updatedCount } = upsertParsedArticles(
      db,
      source.id,
      parsed.items,
      settings.maxArticlesPerSource
    );

    db.prepare(
      `UPDATE sources
       SET last_fetched_at = ?, last_attempt_at = ?, last_error = NULL,
           last_error_code = NULL, consecutive_failures = 0,
           favicon_url = COALESCE(favicon_url, ?),
           http_etag = ?, http_last_modified = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, nowIso, parsed.faviconUrl, fetched.etag, fetched.lastModified, nowIso, source.id);

    return {
      sourceId: source.id,
      title: source.title,
      status: addedCount > 0 || updatedCount > 0 ? 'updated' : 'unchanged',
      addedCount,
      updatedCount,
      error: null,
      fetchedAt: nowIso,
    };
  } catch (err) {
    const readableMessage =
      err instanceof FeedFetchError
        ? err.message
        : 'Unable to refresh this feed right now.';

    const errorCode = err instanceof FeedFetchError ? err.code : 'UNKNOWN';
    db.prepare(
      `UPDATE sources
       SET last_error = ?, last_error_code = ?, consecutive_failures = consecutive_failures + 1,
           last_attempt_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(readableMessage, errorCode, nowIso, nowIso, source.id);

    return {
      sourceId: source.id,
      title: source.title,
      status: 'error',
      addedCount: 0,
      updatedCount: 0,
      error: readableMessage,
      fetchedAt: source.last_fetched_at,
    };
  } finally {
    inFlightRefreshes.delete(sourceId);
  }
}

export async function refreshBatchSources(
  db: Database.Database,
  forceAll: boolean
): Promise<BatchRefreshResponse> {
  const sources = db
    .prepare(
      'SELECT id, title, feed_url, site_url, enabled, refresh_interval_minutes, last_fetched_at, is_demo, http_etag, http_last_modified, consecutive_failures, last_attempt_at FROM sources WHERE enabled = 1'
    )
    .all() as SourceRow[];

  const nowMs = Date.now();
  const targets = sources.filter((src) => {
    if (src.is_demo) return false;
    if (forceAll) return true;
    // Failing feeds back off exponentially, measured from the last attempt.
    const lastAttempt = src.last_attempt_at ?? src.last_fetched_at;
    if (!lastAttempt) return true;
    const elapsedMs = nowMs - Date.parse(lastAttempt);
    return (
      !Number.isFinite(elapsedMs) ||
      elapsedMs >= nextRefreshDelayMs(src.refresh_interval_minutes, src.consecutive_failures)
    );
  });

  const results: RefreshResult[] = new Array(targets.length);
  let cursor = 0;

  const workers = Array.from(
    { length: Math.min(BATCH_REFRESH_CONCURRENCY, targets.length) },
    async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= targets.length) break;
        const src = targets[idx];
        try {
          results[idx] = await refreshSingleSource(db, src.id);
        } catch {
          results[idx] = {
            sourceId: src.id,
            title: src.title,
            status: 'error',
            addedCount: 0,
            updatedCount: 0,
            error: 'Unexpected failure refreshing source.',
            fetchedAt: src.last_fetched_at,
          };
        }
      }
    }
  );

  await Promise.all(workers);

  const completedAt = new Date().toISOString();
  return {
    refreshedCount: results.filter((r) => r.status !== 'skipped_demo').length,
    results,
    completedAt,
  };
}

export function startRefreshScheduler(db: Database.Database): NodeJS.Timeout {
  // Improved: skip a tick while the previous batch is still running, so slow feeds
  // (retries, timeouts) can't pile up overlapping batches.
  let running = false;
  const interval = setInterval(() => {
    if (running) return;
    running = true;
    void refreshBatchSources(db, false)
      .catch(() => {
        // Background scheduler errors are recorded per-source
      })
      .finally(() => {
        running = false;
      });
  }, 60_000);
  interval.unref();
  return interval;
}
