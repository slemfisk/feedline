import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getSettingsRow } from '../db.ts';
import { FeedFetchError, canonicalizeFeedUrl } from '../security/ssrf.ts';
import { discoverAndParseFeed } from './discovery.ts';
import { upsertParsedArticles } from './refresh.ts';
import type { OpmlImportResult } from '../../src/shared/types.ts';

/**
 * Canonical URLs of every subscribed feed: both the resolved feed URL and the URL originally
 * entered. Some feeds redirect to a URL carrying a one-off token (Nature appends
 * "?error=cookies_not_supported&code=..."), so the resolved URL alone misses duplicates.
 */
export function existingFeedUrlSet(db: Database.Database): Set<string> {
  const rows = db.prepare('SELECT url, feed_url FROM sources').all() as Array<{
    url: string;
    feed_url: string;
  }>;
  const set = new Set<string>();
  for (const row of rows) {
    set.add(canonicalizeFeedUrl(row.feed_url));
    try {
      set.add(canonicalizeFeedUrl(row.url));
    } catch {
      // url may be a site URL that does not normalize; feed_url still covers it
    }
  }
  return set;
}

export interface FeedToSubscribe {
  title: string;
  feedUrl: string;
  category: string;
}

/**
 * Validates, adds and fetches a batch of feeds, skipping ones already subscribed
 * (by canonical URL). Shared by OPML import and starter packs; results are appended to `result`.
 */
export async function subscribeToFeeds(
  db: Database.Database,
  entries: FeedToSubscribe[],
  result: OpmlImportResult
): Promise<void> {
  const settings = getSettingsRow(db);

  const existingSet = existingFeedUrlSet(db);
  const seenInBatch = new Set<string>();

  const toProcess: FeedToSubscribe[] = [];
  for (const entry of entries) {
    const normalizedKey = canonicalizeFeedUrl(entry.feedUrl);
    if (existingSet.has(normalizedKey) || seenInBatch.has(normalizedKey)) {
      result.skipped.push({
        title: entry.title,
        feedUrl: entry.feedUrl,
        reason: 'Already subscribed',
      });
    } else {
      seenInBatch.add(normalizedKey);
      toProcess.push(entry);
    }
  }

  const concurrency = 3;
  for (let i = 0; i < toProcess.length; i += concurrency) {
    const chunk = toProcess.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (entry) => {
        try {
          const discovered = await discoverAndParseFeed(entry.feedUrl);
          const canonicalDiscovered = canonicalizeFeedUrl(discovered.feedUrl);
          if (existingSet.has(canonicalDiscovered)) {
            result.skipped.push({
              title: entry.title,
              feedUrl: discovered.feedUrl,
              reason: 'Already subscribed',
            });
            return;
          }

          const id = crypto.randomUUID();
          const nowIso = new Date().toISOString();
          const title = entry.title !== entry.feedUrl ? entry.title : discovered.parsed.title;

          db.transaction(() => {
            db.prepare(`
              INSERT INTO sources (
                id, title, url, feed_url, site_url, category, description,
                favicon_url, enabled, refresh_interval_minutes, last_fetched_at,
                last_error, is_demo, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, 0, ?, ?)
            `).run(
              id,
              title,
              entry.feedUrl,
              discovered.feedUrl,
              discovered.parsed.siteUrl,
              entry.category,
              discovered.parsed.description,
              discovered.parsed.faviconUrl,
              settings.refreshIntervalMinutes,
              nowIso,
              nowIso,
              nowIso
            );

            upsertParsedArticles(
              db,
              id,
              discovered.parsed.items,
              settings.maxArticlesPerSource
            );
          })();

          existingSet.add(canonicalDiscovered);
          result.added.push({
            title,
            feedUrl: discovered.feedUrl,
            category: entry.category,
          });
        } catch (err) {
          result.failed.push({
            title: entry.title,
            feedUrl: entry.feedUrl,
            error:
              err instanceof FeedFetchError
                ? err.message
                : 'Unable to validate or parse this feed.',
          });
        }
      })
    );
  }
}
