import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import type { ParsedFeedItem } from '../server/feeds/parser.ts';

// config.ts reads DATABASE_PATH at import time, so set it before loading the DB modules.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'feedline-test-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');

let db: Database.Database;
let closeDb: () => void;
let upsertParsedArticles: typeof import('../server/feeds/refresh.ts').upsertParsedArticles;

const SOURCE_ID = 'src-test';

function item(overrides: Partial<ParsedFeedItem> = {}): ParsedFeedItem {
  return {
    dedupKey: 'guid:1',
    guid: '1',
    title: 'Title',
    link: 'https://example.com/1',
    author: null,
    summary: 'Summary',
    contentHtml: '<p>Body</p>',
    imageUrl: null,
    publishedAt: '2025-12-01T10:00:00.000Z',
    hasPublishedDate: true,
    ...overrides,
  };
}

before(async () => {
  const dbModule = await import('../server/db.ts');
  ({ upsertParsedArticles } = await import('../server/feeds/refresh.ts'));
  db = dbModule.getDb();
  closeDb = dbModule.closeDb;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sources (id, title, url, feed_url, site_url, created_at, updated_at)
     VALUES (?, 'Test', 'https://example.com', 'https://example.com/feed', 'https://example.com', ?, ?)`
  ).run(SOURCE_ID, now, now);
});

after(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('migrations', () => {
  it('applies v1 and v2', () => {
    const versions = (db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as Array<{ version: number }>).map((r) => r.version);
    assert.deepEqual(versions, [1, 2]);
  });
});

describe('upsertParsedArticles', () => {
  it('inserts new items, then reports no updates for an identical refresh', () => {
    const first = upsertParsedArticles(db, SOURCE_ID, [item()], 100);
    assert.deepEqual(first, { addedCount: 1, updatedCount: 0 });

    // Regression: identical content used to be rewritten and counted as "updated".
    const second = upsertParsedArticles(db, SOURCE_ID, [item()], 100);
    assert.deepEqual(second, { addedCount: 0, updatedCount: 0 });
  });

  it('counts a real content change as an update and keeps read state', () => {
    db.prepare("UPDATE articles SET is_read = 1 WHERE dedup_key = 'guid:1'").run();
    const res = upsertParsedArticles(db, SOURCE_ID, [item({ title: 'New title' })], 100);
    assert.deepEqual(res, { addedCount: 0, updatedCount: 1 });
    const row = db.prepare("SELECT title, is_read FROM articles WHERE dedup_key = 'guid:1'").get() as { title: string; is_read: number };
    assert.equal(row.title, 'New title');
    assert.equal(row.is_read, 1);
  });

  // Regression: undated items were re-stamped with "now" on every refresh.
  it('keeps the original published_at for undated items', () => {
    const original = '2025-11-01T00:00:00.000Z';
    upsertParsedArticles(db, SOURCE_ID, [item({ dedupKey: 'hash:x', guid: 'x', publishedAt: original })], 100);
    upsertParsedArticles(
      db,
      SOURCE_ID,
      [item({ dedupKey: 'hash:x', guid: 'x', publishedAt: new Date().toISOString(), hasPublishedDate: false })],
      100
    );
    const row = db.prepare("SELECT published_at FROM articles WHERE dedup_key = 'hash:x'").get() as { published_at: string };
    assert.equal(row.published_at, original);
  });

  it('trims unsaved articles beyond the per-source limit', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      item({ dedupKey: `guid:t${i}`, guid: `t${i}`, publishedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString() })
    );
    upsertParsedArticles(db, SOURCE_ID, many, 20);
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM articles WHERE source_id = ? AND is_saved = 0').get(SOURCE_ID) as { n: number };
    assert.equal(n, 20);
  });
});
