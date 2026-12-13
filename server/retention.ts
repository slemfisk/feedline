import type Database from 'better-sqlite3';
import { getSettingsRow } from './db.ts';
import { rebuildSearchIndex } from './search.ts';

/**
 * Article retention and database housekeeping.
 *
 * Deleting an article that is still listed in its feed would make the next refresh insert it
 * again as a new unread item. Deletions made on purpose therefore leave a tombstone
 * (source_id + dedup_key) that refreshes respect; tombstones expire after TOMBSTONE_TTL_DAYS,
 * by which time almost every feed has dropped the item.
 */
export const TOMBSTONE_TTL_DAYS = 180;

/** ISO cutoff for "older than N days", or null when articles are kept forever (0). */
export function retentionCutoffIso(keepDays: number, now = Date.now()): string | null {
  if (!keepDays || keepDays <= 0) return null;
  return new Date(now - keepDays * 24 * 60 * 60_000).toISOString();
}

/**
 * Deletes articles matching `whereSql` (over table alias-free `articles` columns) and records
 * tombstones so refreshes don't bring them back. Returns the number of articles deleted.
 */
export function deleteArticlesWithTombstones(
  db: Database.Database,
  whereSql: string,
  params: Array<string | number> = []
): number {
  const nowIso = new Date().toISOString();
  return db.transaction(() => {
    db.prepare(
      `INSERT OR REPLACE INTO article_tombstones (source_id, dedup_key, deleted_at)
       SELECT source_id, dedup_key, ? FROM articles WHERE ${whereSql}`
    ).run(nowIso, ...params);
    return db.prepare(`DELETE FROM articles WHERE ${whereSql}`).run(...params).changes;
  })();
}

/**
 * Applies the "keep articles for N days" setting: removes unstarred articles from real feeds
 * published before the cutoff, and expires old tombstones. Demo sources are left alone.
 */
export function pruneOldArticles(db: Database.Database, now = Date.now()): number {
  const tombstoneCutoff = new Date(now - TOMBSTONE_TTL_DAYS * 24 * 60 * 60_000).toISOString();
  db.prepare('DELETE FROM article_tombstones WHERE deleted_at < ?').run(tombstoneCutoff);

  const cutoff = retentionCutoffIso(getSettingsRow(db).keepArticlesDays, now);
  if (!cutoff) return 0;
  return deleteArticlesWithTombstones(
    db,
    `is_saved = 0 AND published_at < ?
     AND source_id IN (SELECT id FROM sources WHERE is_demo = 0)`,
    [cutoff]
  );
}

function databaseBytes(db: Database.Database): number {
  const pages = db.pragma('page_count', { simple: true }) as number;
  const size = db.pragma('page_size', { simple: true }) as number;
  return pages * size;
}

/**
 * Reclaims space left by deleted articles (VACUUM). The search index is keyed on implicit
 * rowids, which SQLite documents VACUUM *may* renumber; rowids are compared before and after
 * and the index is rebuilt only if any moved (a rebuild would regrow the file).
 */
export function compactDatabase(db: Database.Database): { beforeBytes: number; afterBytes: number } {
  const beforeBytes = databaseBytes(db);
  db.exec("INSERT INTO articles_fts(articles_fts) VALUES('optimize')");

  const rowids = () =>
    db.prepare('SELECT id, rowid AS r FROM articles').all() as Array<{ id: string; r: number }>;
  const before = new Map(rowids().map((row) => [row.id, row.r]));
  db.exec('VACUUM');
  const moved = rowids().some((row) => before.get(row.id) !== row.r);
  if (moved) rebuildSearchIndex(db);

  db.pragma('wal_checkpoint(TRUNCATE)');
  return { beforeBytes, afterBytes: databaseBytes(db) };
}
