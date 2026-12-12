import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, getSettingsRow } from '../db.ts';
import { discoverAndParseFeed } from '../feeds/discovery.ts';
import {
  refreshBatchSources,
  refreshSingleSource,
  upsertParsedArticles,
} from '../feeds/refresh.ts';
import { canonicalizeFeedUrl } from '../security/ssrf.ts';
import { asyncHandler, sendApiError } from './helpers.ts';
import type { FeedsResponse, Source } from '../../src/shared/types.ts';

const createFeedSchema = z.object({
  url: z.string().trim().min(1, 'Website or feed URL is required.').max(2048),
  title: z.string().trim().max(160).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  refreshIntervalMinutes: z.number().int().min(5).max(1440).optional(),
});

const updateFeedSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty.').max(160).optional(),
  category: z.string().trim().min(1, 'Category cannot be empty.').max(60).optional(),
  enabled: z.boolean().optional(),
  refreshIntervalMinutes: z.number().int().min(5).max(1440).optional(),
});

const batchRefreshSchema = z.object({
  force: z.boolean().optional(),
});

interface SourceWithCountsRow {
  id: string;
  title: string;
  url: string;
  feed_url: string;
  site_url: string;
  category: string;
  description: string;
  favicon_url: string | null;
  enabled: number;
  refresh_interval_minutes: number;
  last_fetched_at: string | null;
  last_error: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
  article_count: number;
  unread_count: number;
}

function mapSourceRow(row: SourceWithCountsRow): Source {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    feedUrl: row.feed_url,
    siteUrl: row.site_url,
    category: row.category,
    description: row.description,
    faviconUrl: row.favicon_url,
    enabled: Boolean(row.enabled),
    refreshIntervalMinutes: row.refresh_interval_minutes,
    lastFetchedAt: row.last_fetched_at,
    lastError: row.last_error,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    articleCount: Number(row.article_count || 0),
    unreadCount: Number(row.unread_count || 0),
  };
}

export const feedsRouter = Router();

feedsRouter.get(
  '/',
  asyncHandler((_req, res) => {
    const db = getDb();

    const rows = db
      .prepare(`
        SELECT
          s.*,
          COUNT(CASE WHEN a.is_hidden = 0 THEN 1 END) AS article_count,
          COUNT(CASE WHEN a.is_hidden = 0 AND a.is_read = 0 THEN 1 END) AS unread_count
        FROM sources s
        LEFT JOIN articles a ON a.source_id = s.id
        GROUP BY s.id
        ORDER BY s.category ASC, s.title COLLATE NOCASE ASC
      `)
      .all() as SourceWithCountsRow[];

    const sources = rows.map(mapSourceRow);

    const categoryMap = new Map<string, { articleCount: number; unreadCount: number }>();
    let allArticles = 0;
    let unreadArticles = 0;
    let hasDemoSources = false;
    let lastUpdatedAt: string | null = null;

    for (const src of sources) {
      if (src.isDemo) hasDemoSources = true;
      allArticles += src.articleCount;
      unreadArticles += src.unreadCount;

      if (src.lastFetchedAt && (!lastUpdatedAt || src.lastFetchedAt > lastUpdatedAt)) {
        lastUpdatedAt = src.lastFetchedAt;
      }

      const existing = categoryMap.get(src.category) || { articleCount: 0, unreadCount: 0 };
      existing.articleCount += src.articleCount;
      existing.unreadCount += src.unreadCount;
      categoryMap.set(src.category, existing);
    }

    const savedRow = db
      .prepare('SELECT COUNT(*) as count FROM articles WHERE is_hidden = 0 AND is_saved = 1')
      .get() as { count: number };

    const categories = Array.from(categoryMap.entries())
      .map(([name, counts]) => ({
        name,
        articleCount: counts.articleCount,
        unreadCount: counts.unreadCount,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const payload: FeedsResponse = {
      sources,
      categories,
      totals: {
        allArticles,
        unreadArticles,
        savedArticles: Number(savedRow.count || 0),
        hasDemoSources,
        lastUpdatedAt,
      },
    };

    res.json(payload);
  })
);

feedsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const input = createFeedSchema.parse(req.body);
    const settings = getSettingsRow(db);

    const discovered = await discoverAndParseFeed(input.url);

    const canonicalIncoming = canonicalizeFeedUrl(discovered.feedUrl);
    const allFeedUrls = db
      .prepare('SELECT id, title, feed_url FROM sources')
      .all() as Array<{ id: string; title: string; feed_url: string }>;
    const duplicate = allFeedUrls.find(
      (row) => canonicalizeFeedUrl(row.feed_url) === canonicalIncoming
    );

    if (duplicate) {
      sendApiError(
        res,
        409,
        'DUPLICATE_FEED',
        `You are already subscribed to "${duplicate.title}" (${discovered.feedUrl}).`
      );
      return;
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const title = (input.title && input.title.trim()) || discovered.parsed.title;
    const category = (input.category && input.category.trim()) || 'General';
    const interval = input.refreshIntervalMinutes ?? settings.refreshIntervalMinutes;

    const insertTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO sources (
          id, title, url, feed_url, site_url, category, description,
          favicon_url, enabled, refresh_interval_minutes, last_fetched_at,
          last_error, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, 0, ?, ?)
      `).run(
        id,
        title,
        input.url,
        discovered.feedUrl,
        discovered.parsed.siteUrl,
        category,
        discovered.parsed.description,
        discovered.parsed.faviconUrl,
        interval,
        nowIso,
        nowIso,
        nowIso
      );

      return upsertParsedArticles(
        db,
        id,
        discovered.parsed.items,
        settings.maxArticlesPerSource
      );
    });

    const { addedCount } = insertTx();

    const createdRow = db
      .prepare(`
        SELECT
          s.*,
          COUNT(CASE WHEN a.is_hidden = 0 THEN 1 END) AS article_count,
          COUNT(CASE WHEN a.is_hidden = 0 AND a.is_read = 0 THEN 1 END) AS unread_count
        FROM sources s
        LEFT JOIN articles a ON a.source_id = s.id
        WHERE s.id = ?
        GROUP BY s.id
      `)
      .get(id) as SourceWithCountsRow;

    res.status(201).json({
      source: mapSourceRow(createdRow),
      addedArticles: addedCount,
    });
  })
);

feedsRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const body = batchRefreshSchema.parse(req.body || {});
    const result = await refreshBatchSources(db, Boolean(body.force));
    res.json(result);
  })
);

feedsRouter.patch(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const { id } = req.params;
    const input = updateFeedSchema.parse(req.body);

    const existing = db.prepare('SELECT id FROM sources WHERE id = ?').get(id);
    if (!existing) {
      sendApiError(res, 404, 'SOURCE_NOT_FOUND', 'Feed source not found.');
      return;
    }

    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (input.title !== undefined) {
      updates.push('title = ?');
      values.push(input.title);
    }
    if (input.category !== undefined) {
      updates.push('category = ?');
      values.push(input.category);
    }
    if (input.enabled !== undefined) {
      updates.push('enabled = ?');
      values.push(input.enabled ? 1 : 0);
    }
    if (input.refreshIntervalMinutes !== undefined) {
      updates.push('refresh_interval_minutes = ?');
      values.push(input.refreshIntervalMinutes);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(new Date().toISOString());
      values.push(id);

      db.prepare(`UPDATE sources SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    }

    const updatedRow = db
      .prepare(`
        SELECT
          s.*,
          COUNT(CASE WHEN a.is_hidden = 0 THEN 1 END) AS article_count,
          COUNT(CASE WHEN a.is_hidden = 0 AND a.is_read = 0 THEN 1 END) AS unread_count
        FROM sources s
        LEFT JOIN articles a ON a.source_id = s.id
        WHERE s.id = ?
        GROUP BY s.id
      `)
      .get(id) as SourceWithCountsRow;

    res.json({ source: mapSourceRow(updatedRow) });
  })
);

feedsRouter.delete(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const { id } = req.params;

    const result = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, title FROM sources WHERE id = ?')
        .get(id) as { id: string; title: string } | undefined;

      if (!existing) return null;

      const deletedArticles = db
        .prepare('DELETE FROM articles WHERE source_id = ?')
        .run(id).changes;
      db.prepare('DELETE FROM sources WHERE id = ?').run(id);
      return { id: existing.id, title: existing.title, deletedArticles };
    })();

    if (!result) {
      sendApiError(res, 404, 'SOURCE_NOT_FOUND', 'Feed source not found.');
      return;
    }

    res.json({ deleted: result });
  })
);

feedsRouter.post(
  '/:id/refresh',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { id } = req.params;
    const result = await refreshSingleSource(db, id);
    res.json(result);
  })
);
