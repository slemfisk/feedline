import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.ts';
import { buildFtsMatchQuery } from '../search.ts';
import { extractReadableArticle } from '../feeds/fullText.ts';
import { FeedFetchError } from '../security/ssrf.ts';
import { asyncHandler, sendApiError } from './helpers.ts';
import type { Article, PaginatedArticlesResponse } from '../../src/shared/types.ts';

const listArticlesQuerySchema = z.object({
  sourceId: z.string().trim().optional(),
  category: z.string().trim().optional(),
  q: z.string().trim().max(200).optional(),
  readState: z.enum(['all', 'unread', 'read']).default('all'),
  savedOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  dateRange: z.enum(['all', 'today', 'week']).default('all'),
  publishedAfter: z.string().datetime({ offset: true }).optional(),
  sort: z.enum(['newest', 'oldest', 'source']).default('newest'),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

const patchArticleSchema = z
  .object({
    isRead: z.boolean().optional(),
    isSaved: z.boolean().optional(),
    isHidden: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.isRead !== undefined ||
      data.isSaved !== undefined ||
      data.isHidden !== undefined,
    { message: 'At least one state field (isRead, isSaved, or isHidden) must be provided.' }
  );

const readAllSchema = z
  .object({
    articleIds: z.array(z.string().min(1)).max(500).optional(),
    isRead: z.boolean().default(true),
    filter: z
      .object({
        scope: z.enum(['filtered', 'all']).optional(),
        sourceId: z.string().trim().optional(),
        category: z.string().trim().optional(),
        q: z.string().trim().max(200).optional(),
        savedOnly: z.boolean().optional(),
        dateRange: z.enum(['all', 'today', 'week']).optional(),
        publishedAfter: z.string().datetime({ offset: true }).optional(),
      })
      .optional(),
  })
  .refine(
    (body) =>
      (Array.isArray(body.articleIds) && body.articleIds.length > 0) ||
      Boolean(
        body.filter &&
          (body.filter.scope === 'all' ||
            body.filter.scope === 'filtered' ||
            body.filter.sourceId ||
            body.filter.category ||
            body.filter.q ||
            body.filter.savedOnly ||
            (body.filter.dateRange && body.filter.dateRange !== 'all'))
      ),
    {
      message:
        'Provide non-empty articleIds or an explicit filter object to mark articles as read.',
    }
  );

interface ArticleJoinedRow {
  id: string;
  source_id: string;
  source_title: string;
  source_category: string;
  source_favicon_url: string | null;
  source_is_demo: number;
  guid: string;
  title: string;
  link: string;
  author: string | null;
  summary: string;
  content_html?: string;
  full_content_html?: string | null;
  image_url: string | null;
  published_at: string;
  fetched_at: string;
  is_read: number;
  is_saved: number;
  is_hidden: number;
}

const ARTICLE_LIST_COLUMNS = `
  a.id,
  a.source_id,
  a.guid,
  a.title,
  a.link,
  a.author,
  a.summary,
  a.image_url,
  a.published_at,
  a.fetched_at,
  a.is_read,
  a.is_saved,
  a.is_hidden,
  s.title AS source_title,
  s.category AS source_category,
  s.favicon_url AS source_favicon_url,
  s.is_demo AS source_is_demo
`;

const ARTICLE_DETAIL_COLUMNS = `
  a.*,
  s.title AS source_title,
  s.category AS source_category,
  s.favicon_url AS source_favicon_url,
  s.is_demo AS source_is_demo
`;

function mapArticleRow(row: ArticleJoinedRow): Article {
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceTitle: row.source_title,
    sourceCategory: row.source_category,
    sourceFaviconUrl: row.source_favicon_url,
    sourceIsDemo: Boolean(row.source_is_demo),
    guid: row.guid,
    title: row.title,
    link: row.link,
    author: row.author,
    summary: row.summary,
    contentHtml: row.content_html ?? '',
    fullContentHtml: row.full_content_html ?? null,
    imageUrl: row.image_url,
    publishedAt: row.published_at,
    fetchedAt: row.fetched_at,
    isRead: Boolean(row.is_read),
    isSaved: Boolean(row.is_saved),
    isHidden: Boolean(row.is_hidden),
  };
}

function buildFilterConditions(params: {
  sourceId?: string;
  category?: string;
  q?: string;
  readState?: 'all' | 'unread' | 'read';
  savedOnly?: boolean;
  dateRange?: 'all' | 'today' | 'week';
  publishedAfter?: string;
}): { clauses: string[]; values: Array<string | number> } {
  const clauses: string[] = ['a.is_hidden = 0'];
  const values: Array<string | number> = [];

  if (params.sourceId) {
    clauses.push('a.source_id = ?');
    values.push(params.sourceId);
  }

  if (params.category) {
    clauses.push('s.category = ?');
    values.push(params.category);
  }

  if (params.readState === 'unread') {
    clauses.push('a.is_read = 0');
  } else if (params.readState === 'read') {
    clauses.push('a.is_read = 1');
  }

  if (params.savedOnly) {
    clauses.push('a.is_saved = 1');
  }

  if (params.publishedAfter) {
    clauses.push('a.published_at >= ?');
    values.push(new Date(params.publishedAfter).toISOString());
  } else if (params.dateRange === 'today') {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    clauses.push('a.published_at >= ?');
    values.push(startOfToday.toISOString());
  } else if (params.dateRange === 'week') {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    clauses.push('a.published_at >= ?');
    values.push(sevenDaysAgo.toISOString());
  }

  if (params.q) {
    // Full-text index for article fields; LIKE for the (small) sources table so feed names
    // and categories still match. Wildcards are escaped so "100%" matches literally.
    const like = `%${params.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    const sourceMatch =
      "s.title LIKE ? ESCAPE '\\' COLLATE NOCASE OR s.category LIKE ? ESCAPE '\\' COLLATE NOCASE";
    const ftsQuery = buildFtsMatchQuery(params.q);
    if (ftsQuery) {
      clauses.push(
        `(a.rowid IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ?) OR ${sourceMatch})`
      );
      values.push(ftsQuery, like, like);
    } else {
      clauses.push(`(a.title LIKE ? ESCAPE '\\' COLLATE NOCASE OR ${sourceMatch})`);
      values.push(like, like, like);
    }
  }

  return { clauses, values };
}

interface KeysetCursorPayload {
  sort: 'newest' | 'oldest' | 'source';
  publishedAt: string;
  id: string;
  sourceTitle?: string;
}

function decodeKeysetCursor(
  cursor: string | undefined,
  expectedSort: 'newest' | 'oldest' | 'source'
): KeysetCursorPayload | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8')
    ) as Partial<KeysetCursorPayload>;
    if (
      decoded.sort === expectedSort &&
      typeof decoded.publishedAt === 'string' &&
      typeof decoded.id === 'string' &&
      decoded.publishedAt.length > 0 &&
      decoded.id.length > 0
    ) {
      if (expectedSort === 'source' && typeof decoded.sourceTitle !== 'string') {
        return null;
      }
      return {
        sort: decoded.sort,
        publishedAt: decoded.publishedAt,
        id: decoded.id,
        sourceTitle: decoded.sourceTitle,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function encodeKeysetCursor(payload: KeysetCursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export const articlesRouter = Router();

articlesRouter.get(
  '/',
  asyncHandler((req, res) => {
    const db = getDb();
    const query = listArticlesQuerySchema.parse(req.query);
    const keyset = decodeKeysetCursor(query.cursor, query.sort);

    const { clauses, values } = buildFilterConditions({
      sourceId: query.sourceId,
      category: query.category,
      q: query.q,
      readState: query.readState,
      savedOnly: query.savedOnly,
      dateRange: query.dateRange,
      publishedAfter: query.publishedAfter,
    });

    const baseWhereSql = clauses.join(' AND ');

    // Improved: the client only reads totalCount from the first page, so skip the full
    // COUNT(*) scan (expensive with LIKE search) on every "load more" request.
    const countRow = keyset
      ? null
      : (db
          .prepare(
            `SELECT COUNT(*) AS total
             FROM articles a
             JOIN sources s ON s.id = a.source_id
             WHERE ${baseWhereSql}`
          )
          .get(...values) as { total: number });

    const pageClauses = [...clauses];
    const pageValues = [...values];

    if (keyset) {
      if (query.sort === 'oldest') {
        pageClauses.push('(a.published_at > ? OR (a.published_at = ? AND a.id > ?))');
        pageValues.push(keyset.publishedAt, keyset.publishedAt, keyset.id);
      } else if (query.sort === 'source') {
        const srcTitle = keyset.sourceTitle ?? '';
        pageClauses.push(
          `(LOWER(s.title) > LOWER(?)
            OR (LOWER(s.title) = LOWER(?) AND a.published_at < ?)
            OR (LOWER(s.title) = LOWER(?) AND a.published_at = ? AND a.id < ?))`
        );
        pageValues.push(
          srcTitle,
          srcTitle,
          keyset.publishedAt,
          srcTitle,
          keyset.publishedAt,
          keyset.id
        );
      } else {
        pageClauses.push('(a.published_at < ? OR (a.published_at = ? AND a.id < ?))');
        pageValues.push(keyset.publishedAt, keyset.publishedAt, keyset.id);
      }
    }

    const orderBy =
      query.sort === 'oldest'
        ? 'a.published_at ASC, a.id ASC'
        : query.sort === 'source'
          ? 'LOWER(s.title) ASC, a.published_at DESC, a.id DESC'
          : 'a.published_at DESC, a.id DESC';

    const rows = db
      .prepare(
        `SELECT ${ARTICLE_LIST_COLUMNS}
         FROM articles a
         JOIN sources s ON s.id = a.source_id
         WHERE ${pageClauses.join(' AND ')}
         ORDER BY ${orderBy}
         LIMIT ?`
      )
      .all(...pageValues, query.limit + 1) as ArticleJoinedRow[];

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && lastRow
        ? encodeKeysetCursor({
            sort: query.sort,
            publishedAt: lastRow.published_at,
            id: lastRow.id,
            ...(query.sort === 'source' ? { sourceTitle: lastRow.source_title } : {}),
          })
        : null;

    const payload: PaginatedArticlesResponse = {
      articles: pageRows.map(mapArticleRow),
      nextCursor,
      totalCount: countRow ? Number(countRow.total || 0) : null,
    };

    res.json(payload);
  })
);

articlesRouter.get(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT ${ARTICLE_DETAIL_COLUMNS}
         FROM articles a
         JOIN sources s ON s.id = a.source_id
         WHERE a.id = ?`
      )
      .get(req.params.id) as ArticleJoinedRow | undefined;

    if (!row) {
      sendApiError(res, 404, 'ARTICLE_NOT_FOUND', 'Article not found.');
      return;
    }

    res.json({ article: mapArticleRow(row) });
  })
);

// Loads the full article from the original page and caches it on the article.
articlesRouter.post(
  '/:id/full-text',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const selectDetail = db.prepare(
      `SELECT ${ARTICLE_DETAIL_COLUMNS}
       FROM articles a
       JOIN sources s ON s.id = a.source_id
       WHERE a.id = ?`
    );
    const row = selectDetail.get(req.params.id) as ArticleJoinedRow | undefined;

    if (!row) {
      sendApiError(res, 404, 'ARTICLE_NOT_FOUND', 'Article not found.');
      return;
    }
    if (row.source_is_demo) {
      sendApiError(res, 400, 'DEMO_ARTICLE', 'Demo articles have no original page to load.');
      return;
    }
    if (row.full_content_html) {
      res.json({ article: mapArticleRow(row) });
      return;
    }

    try {
      const readable = await extractReadableArticle(row.link);
      db.prepare(
        'UPDATE articles SET full_content_html = ?, full_content_fetched_at = ? WHERE id = ?'
      ).run(readable.html, new Date().toISOString(), row.id);
    } catch (err) {
      if (err instanceof FeedFetchError) {
        sendApiError(res, err.statusCode === 404 ? 422 : err.statusCode, err.code, err.message);
        return;
      }
      throw err;
    }

    res.json({ article: mapArticleRow(selectDetail.get(row.id) as ArticleJoinedRow) });
  })
);

articlesRouter.patch(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const { id } = req.params;
    const input = patchArticleSchema.parse(req.body);

    const existing = db.prepare('SELECT id FROM articles WHERE id = ?').get(id);
    if (!existing) {
      sendApiError(res, 404, 'ARTICLE_NOT_FOUND', 'Article not found.');
      return;
    }

    const updates: string[] = [];
    const values: Array<number | string> = [];

    if (input.isRead !== undefined) {
      updates.push('is_read = ?');
      values.push(input.isRead ? 1 : 0);
    }
    if (input.isSaved !== undefined) {
      updates.push('is_saved = ?');
      values.push(input.isSaved ? 1 : 0);
    }
    if (input.isHidden !== undefined) {
      updates.push('is_hidden = ?');
      values.push(input.isHidden ? 1 : 0);
    }

    values.push(id);
    db.prepare(`UPDATE articles SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        `SELECT ${ARTICLE_DETAIL_COLUMNS}
         FROM articles a
         JOIN sources s ON s.id = a.source_id
         WHERE a.id = ?`
      )
      .get(id) as ArticleJoinedRow;

    res.json({ article: mapArticleRow(updated) });
  })
);

articlesRouter.post(
  '/read-all',
  asyncHandler((req, res) => {
    const db = getDb();
    const body = readAllSchema.parse(req.body);
    const targetReadVal = body.isRead ? 1 : 0;

    if (body.articleIds && body.articleIds.length > 0) {
      const placeholders = body.articleIds.map(() => '?').join(', ');
      const affected = db
        .prepare(
          `SELECT id FROM articles WHERE is_read != ? AND id IN (${placeholders})`
        )
        .all(targetReadVal, ...body.articleIds) as Array<{ id: string }>;

      const updatedIds = affected.map((r) => r.id);
      if (updatedIds.length > 0) {
        db.prepare(
          `UPDATE articles SET is_read = ? WHERE is_read != ? AND id IN (${placeholders})`
        ).run(targetReadVal, targetReadVal, ...body.articleIds);
      }

      res.json({ updatedCount: updatedIds.length, updatedIds });
      return;
    }

    const filter = body.filter!;
    const { clauses, values } = buildFilterConditions({
      sourceId: filter.sourceId,
      category: filter.category,
      q: filter.q,
      readState: body.isRead ? 'unread' : 'read',
      savedOnly: filter.savedOnly,
      dateRange: filter.dateRange,
      publishedAfter: filter.publishedAfter,
    });

    const whereSql = clauses.join(' AND ');

    const updatedIds = db.transaction(() => {
      const matching = db
        .prepare(
          `SELECT a.id
           FROM articles a
           JOIN sources s ON s.id = a.source_id
           WHERE ${whereSql}`
        )
        .all(...values) as Array<{ id: string }>;

      if (matching.length === 0) return [] as string[];

      const ids = matching.map((m) => m.id);
      const chunkSize = 400;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const ph = chunk.map(() => '?').join(', ');
        db.prepare(`UPDATE articles SET is_read = ? WHERE id IN (${ph})`).run(
          targetReadVal,
          ...chunk
        );
      }
      return ids;
    })();

    res.json({
      updatedCount: updatedIds.length,
      updatedIds: updatedIds.slice(0, 500),
    });
  })
);
