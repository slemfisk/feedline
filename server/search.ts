import type Database from 'better-sqlite3';
import { decodeSanitizerEntities } from './security/sanitize.ts';

/**
 * Full-text search over articles, backed by an SQLite FTS5 table (`articles_fts`).
 *
 * The index is kept in sync by triggers on `articles` (migrations 4 and 5 in db.ts), so every
 * code path that inserts, edits or trims articles stays searchable without extra calls.
 * Article bodies are indexed as plain text via the `strip_html` SQL function registered below;
 * when the full article has been loaded from the original page, that text is indexed instead.
 *
 * FTS rows share the article's implicit rowid. VACUUM may renumber rowids of tables without
 * an INTEGER PRIMARY KEY, so call rebuildSearchIndex() after any VACUUM.
 */

/** Converts stored (already sanitized) article HTML to plain text for indexing. */
export function stripHtmlForIndex(html: string | null | undefined): string {
  if (!html) return '';
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;|&apos;/g, "'");
  return decodeSanitizerEntities(text).replace(/\s+/g, ' ').trim();
}

/** Registers SQL functions the FTS triggers depend on. Must run on every connection that writes articles. */
export function registerSearchFunctions(db: Database.Database): void {
  db.function('strip_html', { deterministic: true }, (html: unknown) =>
    stripHtmlForIndex(typeof html === 'string' ? html : '')
  );
}

/**
 * Turns free-text user input into a safe FTS5 MATCH expression: every word must appear
 * (in any indexed column), and each word also matches as a prefix ("sql" finds "sqlite").
 * Returns null when the input has no searchable words (e.g. only punctuation).
 */
export function buildFtsMatchQuery(input: string): string | null {
  const tokens = input.match(/[\p{L}\p{N}]+/gu);
  if (!tokens || tokens.length === 0) return null;
  return tokens
    .slice(0, 12)
    .map((t) => `"${t.replace(/"/g, '""')}"*`)
    .join(' ');
}

export const CREATE_SEARCH_INDEX_SQL = `
  CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
    title, summary, author, body,
    tokenize = 'unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER IF NOT EXISTS articles_fts_ai AFTER INSERT ON articles BEGIN
    INSERT INTO articles_fts(rowid, title, summary, author, body)
    VALUES (new.rowid, new.title, new.summary, COALESCE(new.author, ''), strip_html(COALESCE(new.full_content_html, new.content_html)));
  END;

  CREATE TRIGGER IF NOT EXISTS articles_fts_ad AFTER DELETE ON articles BEGIN
    DELETE FROM articles_fts WHERE rowid = old.rowid;
  END;

  CREATE TRIGGER IF NOT EXISTS articles_fts_au
  AFTER UPDATE OF title, summary, author, content_html, full_content_html ON articles BEGIN
    DELETE FROM articles_fts WHERE rowid = old.rowid;
    INSERT INTO articles_fts(rowid, title, summary, author, body)
    VALUES (new.rowid, new.title, new.summary, COALESCE(new.author, ''), strip_html(COALESCE(new.full_content_html, new.content_html)));
  END;
`;

/** Rebuilds the whole search index from the articles table. */
export function rebuildSearchIndex(db: Database.Database): void {
  db.transaction(() => {
    db.exec('DELETE FROM articles_fts');
    db.exec(`
      INSERT INTO articles_fts(rowid, title, summary, author, body)
      SELECT rowid, title, summary, COALESCE(author, ''),
             strip_html(COALESCE(full_content_html, content_html))
      FROM articles
    `);
  })();
}
