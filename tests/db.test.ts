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
let refreshSingleSource: typeof import('../server/feeds/refresh.ts').refreshSingleSource;
let nextRefreshDelayMs: typeof import('../server/feeds/refresh.ts').nextRefreshDelayMs;
let retention: typeof import('../server/retention.ts');
let buildFtsMatchQuery: typeof import('../server/search.ts').buildFtsMatchQuery;
let stripHtmlForIndex: typeof import('../server/search.ts').stripHtmlForIndex;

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
  ({ upsertParsedArticles, refreshSingleSource, nextRefreshDelayMs } = await import(
    '../server/feeds/refresh.ts'
  ));
  ({ buildFtsMatchQuery, stripHtmlForIndex } = await import('../server/search.ts'));
  retention = await import('../server/retention.ts');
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
  it('applies all migrations in order', () => {
    const versions = (db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as Array<{ version: number }>).map((r) => r.version);
    assert.deepEqual(versions, [1, 2, 3, 4, 5, 6, 7, 8]);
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

describe('full-text search index', () => {
  const search = (q: string) => {
    const match = buildFtsMatchQuery(q);
    assert.ok(match);
    return (
      db
        .prepare(
          'SELECT a.dedup_key AS k FROM articles a WHERE a.rowid IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ?) ORDER BY k'
        )
        .all(match) as Array<{ k: string }>
    ).map((r) => r.k);
  };

  it('indexes article bodies as plain text, with prefix and diacritic-insensitive matching', () => {
    upsertParsedArticles(
      db,
      SOURCE_ID,
      [
        item({
          dedupKey: 'guid:fts1',
          guid: 'fts1',
          title: 'Release notes',
          contentHtml: '<p class="lead">Tuning the <strong>Café</strong> database engine &amp; friends</p>',
        }),
      ],
      100
    );
    assert.deepEqual(search('cafe datab'), ['guid:fts1']);
    // HTML tag and attribute names are not indexed.
    assert.deepEqual(search('lead'), []);
    assert.deepEqual(search('strong'), []);
  });

  it('follows title updates and deletions', () => {
    upsertParsedArticles(db, SOURCE_ID, [item({ dedupKey: 'guid:fts1', guid: 'fts1', title: 'Quantum update' })], 100);
    assert.deepEqual(search('quantum'), ['guid:fts1']);
    assert.deepEqual(search('release'), []);

    db.prepare("DELETE FROM articles WHERE dedup_key = 'guid:fts1'").run();
    assert.deepEqual(search('quantum'), []);
  });

  it('indexes the loaded full article instead of the feed excerpt', () => {
    upsertParsedArticles(db, SOURCE_ID, [item({ dedupKey: 'guid:fts2', guid: 'fts2', contentHtml: '<p>Short teaser</p>' })], 100);
    assert.deepEqual(search('photosynthesis'), []);
    db.prepare("UPDATE articles SET full_content_html = '<p>A long piece about photosynthesis</p>' WHERE dedup_key = 'guid:fts2'").run();
    assert.deepEqual(search('photosynthesis'), ['guid:fts2']);
  });

  it('does not reindex on read-state changes', () => {
    const before = (db.prepare('SELECT COUNT(*) AS n FROM articles_fts').get() as { n: number }).n;
    db.prepare('UPDATE articles SET is_read = 1 - is_read').run();
    const afterCount = (db.prepare('SELECT COUNT(*) AS n FROM articles_fts').get() as { n: number }).n;
    assert.equal(afterCount, before);
  });
});

describe('buildFtsMatchQuery', () => {
  it('quotes each word as a prefix term', () => {
    assert.equal(buildFtsMatchQuery('snake_case 100%'), '"snake"* "case"* "100"*');
  });
  it('neutralizes FTS syntax in user input', () => {
    assert.equal(buildFtsMatchQuery('title:foo OR "bar'), '"title"* "foo"* "OR"* "bar"*');
  });
  it('returns null when there are no words', () => {
    assert.equal(buildFtsMatchQuery('%%% ---'), null);
  });
});

describe('stripHtmlForIndex', () => {
  it('drops tags, scripts and decodes entities', () => {
    assert.equal(stripHtmlForIndex('<style>p{}</style><p>A&nbsp;&amp;&#39;B</p><br>C'), "A &'B C");
  });
});

describe('refresh failure tracking', () => {
  it('records the error code and counts consecutive failures', async () => {
    const now = new Date().toISOString();
    // A loopback feed URL is rejected by the SSRF guard without touching the network.
    db.prepare(
      `INSERT INTO sources (id, title, url, feed_url, site_url, created_at, updated_at)
       VALUES ('src-bad', 'Bad', 'http://127.0.0.1/feed', 'http://127.0.0.1/feed', 'http://127.0.0.1', ?, ?)`
    ).run(now, now);

    const first = await refreshSingleSource(db, 'src-bad');
    assert.equal(first.status, 'error');
    await refreshSingleSource(db, 'src-bad');

    const row = db
      .prepare('SELECT last_error_code, consecutive_failures, last_attempt_at FROM sources WHERE id = ?')
      .get('src-bad') as { last_error_code: string; consecutive_failures: number; last_attempt_at: string | null };
    assert.equal(row.last_error_code, 'BLOCKED_IP');
    assert.equal(row.consecutive_failures, 2);
    assert.ok(row.last_attempt_at);
  });
});

describe('nextRefreshDelayMs', () => {
  const hour = 60 * 60_000;
  it('uses the normal interval when healthy and on the first failure', () => {
    assert.equal(nextRefreshDelayMs(60, 0), hour);
    assert.equal(nextRefreshDelayMs(60, 1), hour);
  });
  it('doubles per further failure and caps at 24 hours', () => {
    assert.equal(nextRefreshDelayMs(60, 2), 2 * hour);
    assert.equal(nextRefreshDelayMs(60, 4), 8 * hour);
    assert.equal(nextRefreshDelayMs(60, 9), 24 * hour);
  });
  it('never shortens an interval longer than the cap', () => {
    assert.equal(nextRefreshDelayMs(1440, 5), 24 * hour);
  });
});

describe('retention and tombstones', () => {
  const SRC = 'src-ret';
  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60_000).toISOString();
  const keys = () =>
    (db.prepare('SELECT dedup_key AS k FROM articles WHERE source_id = ? ORDER BY k').all(SRC) as Array<{ k: string }>).map((r) => r.k);

  before(() => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO sources (id, title, url, feed_url, site_url, created_at, updated_at)
       VALUES (?, 'Ret', 'https://ret.example/feed', 'https://ret.example/feed', 'https://ret.example', ?, ?)`
    ).run(SRC, now, now);
  });

  it('prunes unstarred articles older than the window and keeps starred ones', () => {
    retention.deleteArticlesWithTombstones(db, 'source_id = ?', [SRC]);
    db.prepare('DELETE FROM article_tombstones WHERE source_id = ?').run(SRC);
    upsertParsedArticles(
      db,
      SRC,
      [
        item({ dedupKey: 'r:new', guid: 'r:new', publishedAt: daysAgo(1) }),
        item({ dedupKey: 'r:old', guid: 'r:old', publishedAt: daysAgo(40) }),
        item({ dedupKey: 'r:oldstar', guid: 'r:oldstar', publishedAt: daysAgo(40) }),
      ],
      100,
      0
    );
    db.prepare("UPDATE articles SET is_saved = 1 WHERE dedup_key = 'r:oldstar'").run();
    db.prepare('UPDATE settings SET keep_articles_days = 30 WHERE id = 1').run();

    assert.ok(retention.pruneOldArticles(db) >= 1);
    assert.deepEqual(keys(), ['r:new', 'r:oldstar']);
  });

  it('does not re-add pruned or too-old items on the next refresh', () => {
    const res = upsertParsedArticles(db, SRC, [
      item({ dedupKey: 'r:old', guid: 'r:old', publishedAt: daysAgo(40) }),
      item({ dedupKey: 'r:older', guid: 'r:older', publishedAt: daysAgo(50) }),
    ], 100);
    assert.equal(res.addedCount, 0);
    assert.deepEqual(keys(), ['r:new', 'r:oldstar']);
    db.prepare('UPDATE settings SET keep_articles_days = 0 WHERE id = 1').run();
  });

  it('keeps removed read articles from coming back as unread', () => {
    db.prepare("UPDATE articles SET is_read = 1 WHERE dedup_key = 'r:new'").run();
    retention.deleteArticlesWithTombstones(db, 'is_read = 1 AND is_saved = 0 AND source_id = ?', [SRC]);
    const res = upsertParsedArticles(db, SRC, [item({ dedupKey: 'r:new', guid: 'r:new', publishedAt: daysAgo(1) })], 100);
    assert.equal(res.addedCount, 0);
    assert.deepEqual(keys(), ['r:oldstar']);
  });

  it('keeps search working after compacting', () => {
    upsertParsedArticles(db, SRC, [item({ dedupKey: 'r:zeppelin', guid: 'r:zeppelin', title: 'Zeppelin weekly', publishedAt: daysAgo(2) })], 100);
    retention.compactDatabase(db);
    const rows = db
      .prepare('SELECT a.dedup_key AS k FROM articles a WHERE a.rowid IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ?)')
      .all(buildFtsMatchQuery('zeppelin')) as Array<{ k: string }>;
    assert.deepEqual(rows.map((r) => r.k), ['r:zeppelin']);
  });
});

describe('article rules on insert', () => {
  it('applies matching rules to new articles and counts matches', async () => {
    const { applyRuleToExisting } = await import('../server/rules.ts');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO article_rules (id, pattern, field, source_id, action, enabled, match_count, created_at)
       VALUES ('rule-hide', 'sponsored', 'title', NULL, 'hide', 1, 0, ?),
              ('rule-star', 'zebra', 'any', NULL, 'star', 1, 0, ?)`
    ).run(now, now);

    const res = upsertParsedArticles(db, SOURCE_ID, [
      item({ dedupKey: 'rule:1', guid: 'rule:1', title: 'Sponsored: buy now', publishedAt: now }),
      item({ dedupKey: 'rule:2', guid: 'rule:2', title: 'Zoo news', contentHtml: '<p>A zebra escaped</p>', publishedAt: now }),
    ], 100, 0);
    assert.equal(res.addedCount, 1, 'hidden articles are not counted as new');

    const flags = (k: string) =>
      db.prepare('SELECT is_read, is_hidden, is_saved FROM articles WHERE dedup_key = ?').get(k) as Record<string, number>;
    assert.deepEqual(flags('rule:1'), { is_read: 1, is_hidden: 1, is_saved: 0 });
    assert.deepEqual(flags('rule:2'), { is_read: 0, is_hidden: 0, is_saved: 1 });

    const counts = db.prepare('SELECT id, match_count FROM article_rules ORDER BY id').all();
    assert.deepEqual(counts, [{ id: 'rule-hide', match_count: 1 }, { id: 'rule-star', match_count: 1 }]);

    // Applying to existing articles changes nothing new for already-starred ones.
    assert.equal(applyRuleToExisting(db, 'rule-star'), 0);
    db.prepare('DELETE FROM article_rules').run();
  });
});
