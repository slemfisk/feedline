import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { decodeSanitizerEntities } from './security/sanitize.ts';
import { CREATE_SEARCH_INDEX_SQL, rebuildSearchIndex, registerSearchFunctions } from './search.ts';
import type { Settings } from '../src/shared/types.ts';

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dbDir = path.dirname(config.databasePath);
  fs.mkdirSync(dbDir, { recursive: true });

  const db = new Database(config.databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  // Before migrations: the search-index triggers call strip_html().
  registerSearchFunctions(db);
  runMigrations(db);
  ensureDefaultSettings(db);

  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } finally {
      dbInstance = null;
    }
  }
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (row) => row.version
    )
  );

  if (!applied.has(1)) {
    const migrateV1 = db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          url TEXT NOT NULL,
          feed_url TEXT NOT NULL UNIQUE,
          site_url TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General',
          description TEXT NOT NULL DEFAULT '',
          favicon_url TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          refresh_interval_minutes INTEGER NOT NULL DEFAULT 60,
          last_fetched_at TEXT,
          last_error TEXT,
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS articles (
          id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          dedup_key TEXT NOT NULL,
          guid TEXT NOT NULL,
          title TEXT NOT NULL,
          link TEXT NOT NULL,
          author TEXT,
          summary TEXT NOT NULL DEFAULT '',
          content_html TEXT NOT NULL DEFAULT '',
          image_url TEXT,
          published_at TEXT NOT NULL,
          fetched_at TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0,
          is_saved INTEGER NOT NULL DEFAULT 0,
          is_hidden INTEGER NOT NULL DEFAULT 0,
          UNIQUE(source_id, dedup_key)
        );

        CREATE INDEX IF NOT EXISTS idx_articles_source_published
          ON articles(source_id, published_at DESC, id DESC);

        CREATE INDEX IF NOT EXISTS idx_articles_state_published
          ON articles(is_hidden, is_read, is_saved, published_at DESC);

        CREATE INDEX IF NOT EXISTS idx_articles_published
          ON articles(published_at DESC, id DESC);

        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          theme TEXT NOT NULL DEFAULT 'dark',
          default_view TEXT NOT NULL DEFAULT 'grid',
          refresh_interval_minutes INTEGER NOT NULL DEFAULT 60,
          open_links_in_new_tab INTEGER NOT NULL DEFAULT 1,
          hide_read_articles INTEGER NOT NULL DEFAULT 0,
          max_articles_per_source INTEGER NOT NULL DEFAULT 100,
          accent_color TEXT NOT NULL DEFAULT '#8B5CF6',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        1,
        new Date().toISOString()
      );
    });
    migrateV1();
  }

  if (!applied.has(2)) {
    // Improved: one-time repair of summaries/descriptions stored with literal entities
    // ("&amp;") before extractPlainSummary decoded them.
    const migrateV2 = db.transaction(() => {
      const fixArticle = db.prepare('UPDATE articles SET summary = ? WHERE id = ?');
      const articleRows = db
        .prepare("SELECT id, summary FROM articles WHERE summary LIKE '%&%'")
        .all() as Array<{ id: string; summary: string }>;
      for (const row of articleRows) {
        const decoded = decodeSanitizerEntities(row.summary);
        if (decoded !== row.summary) fixArticle.run(decoded, row.id);
      }

      const fixSource = db.prepare('UPDATE sources SET description = ? WHERE id = ?');
      const sourceRows = db
        .prepare("SELECT id, description FROM sources WHERE description LIKE '%&%'")
        .all() as Array<{ id: string; description: string }>;
      for (const row of sourceRows) {
        const decoded = decodeSanitizerEntities(row.description);
        if (decoded !== row.description) fixSource.run(decoded, row.id);
      }

      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        2,
        new Date().toISOString()
      );
    });
    migrateV2();
  }

  if (!applied.has(3)) {
    // HTTP cache validators per source, so scheduled refreshes can use conditional GETs.
    const migrateV3 = db.transaction(() => {
      db.exec(`
        ALTER TABLE sources ADD COLUMN http_etag TEXT;
        ALTER TABLE sources ADD COLUMN http_last_modified TEXT;
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        3,
        new Date().toISOString()
      );
    });
    migrateV3();
  }

  if (!applied.has(4)) {
    // Full-text search index (FTS5) over title, summary, author and article body.
    // Kept as originally shipped; migration 5 replaces the triggers.
    const migrateV4 = db.transaction(() => {
      db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
          title, summary, author, body,
          tokenize = 'unicode61 remove_diacritics 2'
        );
        CREATE TRIGGER IF NOT EXISTS articles_fts_ai AFTER INSERT ON articles BEGIN
          INSERT INTO articles_fts(rowid, title, summary, author, body)
          VALUES (new.rowid, new.title, new.summary, COALESCE(new.author, ''), strip_html(new.content_html));
        END;
        CREATE TRIGGER IF NOT EXISTS articles_fts_ad AFTER DELETE ON articles BEGIN
          DELETE FROM articles_fts WHERE rowid = old.rowid;
        END;
        CREATE TRIGGER IF NOT EXISTS articles_fts_au
        AFTER UPDATE OF title, summary, author, content_html ON articles BEGIN
          DELETE FROM articles_fts WHERE rowid = old.rowid;
          INSERT INTO articles_fts(rowid, title, summary, author, body)
          VALUES (new.rowid, new.title, new.summary, COALESCE(new.author, ''), strip_html(new.content_html));
        END;
        DELETE FROM articles_fts;
        INSERT INTO articles_fts(rowid, title, summary, author, body)
        SELECT rowid, title, summary, COALESCE(author, ''), strip_html(content_html) FROM articles;
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        4,
        new Date().toISOString()
      );
    });
    migrateV4();
  }

  if (!applied.has(5)) {
    // Full article text loaded on demand from the original page (Readability), cached per
    // article and indexed for search in place of the feed's excerpt.
    const migrateV5 = db.transaction(() => {
      db.exec(`
        ALTER TABLE articles ADD COLUMN full_content_html TEXT;
        ALTER TABLE articles ADD COLUMN full_content_fetched_at TEXT;
        DROP TRIGGER IF EXISTS articles_fts_ai;
        DROP TRIGGER IF EXISTS articles_fts_ad;
        DROP TRIGGER IF EXISTS articles_fts_au;
      `);
      db.exec(CREATE_SEARCH_INDEX_SQL);
      rebuildSearchIndex(db);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        5,
        new Date().toISOString()
      );
    });
    migrateV5();
  }

  if (!applied.has(6)) {
    // Error code and failure streak per source: lets the UI explain errors in plain words
    // and the scheduler back off from feeds that keep failing.
    const migrateV6 = db.transaction(() => {
      db.exec(`
        ALTER TABLE sources ADD COLUMN last_error_code TEXT;
        ALTER TABLE sources ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE sources ADD COLUMN last_attempt_at TEXT;
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        6,
        new Date().toISOString()
      );
    });
    migrateV6();
  }

  if (!applied.has(7)) {
    // Age-based retention setting, and tombstones so deliberately removed articles are not
    // re-added by the next refresh while the feed still lists them.
    const migrateV7 = db.transaction(() => {
      db.exec(`
        ALTER TABLE settings ADD COLUMN keep_articles_days INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE IF NOT EXISTS article_tombstones (
          source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          dedup_key TEXT NOT NULL,
          deleted_at TEXT NOT NULL,
          PRIMARY KEY (source_id, dedup_key)
        );
        CREATE INDEX IF NOT EXISTS idx_tombstones_deleted_at ON article_tombstones(deleted_at);
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        7,
        new Date().toISOString()
      );
    });
    migrateV7();
  }

  if (!applied.has(8)) {
    // Article rules (filters) that mark read, hide or star new articles by keyword.
    const migrateV8 = db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS article_rules (
          id TEXT PRIMARY KEY,
          pattern TEXT NOT NULL,
          field TEXT NOT NULL CHECK (field IN ('any', 'title', 'author')),
          source_id TEXT REFERENCES sources(id) ON DELETE CASCADE,
          action TEXT NOT NULL CHECK (action IN ('mark_read', 'hide', 'star')),
          enabled INTEGER NOT NULL DEFAULT 1,
          match_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        8,
        new Date().toISOString()
      );
    });
    migrateV8();
  }
}

function ensureDefaultSettings(db: Database.Database): void {
  const existing = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!existing) {
    db.prepare(`
      INSERT INTO settings (
        id, theme, default_view, refresh_interval_minutes,
        open_links_in_new_tab, hide_read_articles,
        max_articles_per_source, accent_color, updated_at
      ) VALUES (1, 'dark', 'grid', 60, 1, 0, 100, '#8B5CF6', ?)
    `).run(new Date().toISOString());
  }
}

export function getSettingsRow(db: Database.Database): Settings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as {
    theme: Settings['theme'];
    default_view: Settings['defaultView'];
    refresh_interval_minutes: number;
    open_links_in_new_tab: number;
    hide_read_articles: number;
    max_articles_per_source: number;
    accent_color: string;
    keep_articles_days: number;
  };

  return {
    theme: row.theme,
    defaultView: row.default_view,
    refreshIntervalMinutes: row.refresh_interval_minutes,
    openLinksInNewTab: Boolean(row.open_links_in_new_tab),
    hideReadArticles: Boolean(row.hide_read_articles),
    maxArticlesPerSource: row.max_articles_per_source,
    accentColor: row.accent_color,
    keepArticlesDays: Number(row.keep_articles_days || 0),
  };
}
