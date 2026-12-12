import crypto from 'node:crypto';
import { Router } from 'express';
import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import { getDb, getSettingsRow } from '../db.ts';
import { discoverAndParseFeed } from '../feeds/discovery.ts';
import { upsertParsedArticles } from '../feeds/refresh.ts';
import { FeedFetchError, canonicalizeFeedUrl } from '../security/ssrf.ts';
import { asyncHandler, sendApiError } from './helpers.ts';
import type { OpmlImportResult } from '../../src/shared/types.ts';

const MAX_OPML_DEPTH = 16;
const MAX_OPML_ENTRIES = 100;

const importOpmlSchema = z.object({
  opmlXml: z.string().trim().min(10, 'OPML file appears to be empty.').max(1_000_000),
});

interface OpmlOutlineNode {
  '@_text'?: string;
  '@_title'?: string;
  '@_xmlUrl'?: string;
  '@_htmlUrl'?: string;
  outline?: OpmlOutlineNode | OpmlOutlineNode[];
}

interface ExtractedOutlineEntry {
  title: string;
  feedUrl: string;
  category: string;
}

/**
 * Improved: the parser runs with processEntities:false (avoids entity-expansion attacks), which
 * left "&amp;" inside attribute values, so feed URLs with query strings ("?a=1&amp;b=2") were
 * imported broken. Decode only the predefined XML entities and numeric references, no DTDs.
 */
export function decodeXmlAttr(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, ref: string) => {
    const lower = ref.toLowerCase();
    if (lower.startsWith('#')) {
      const code = lower.startsWith('#x')
        ? Number.parseInt(lower.slice(2), 16)
        : Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[lower] ?? match;
  });
}

function collectOutlines(
  nodes: OpmlOutlineNode | OpmlOutlineNode[] | undefined,
  currentCategory: string,
  acc: ExtractedOutlineEntry[],
  depth = 0
): void {
  if (!nodes || depth > MAX_OPML_DEPTH) return;
  const list = Array.isArray(nodes) ? nodes : [nodes];

  for (const node of list) {
    if (!node || typeof node !== 'object') continue;
    const label = decodeXmlAttr(String(node['@_title'] || node['@_text'] || '')).trim();
    const xmlUrl = decodeXmlAttr(String(node['@_xmlUrl'] || '')).trim();

    if (xmlUrl) {
      acc.push({
        title: label || xmlUrl,
        feedUrl: xmlUrl,
        category: currentCategory || 'Imported',
      });
    } else if (node.outline) {
      collectOutlines(node.outline, label || currentCategory, acc, depth + 1);
    }
  }
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const opmlRouter = Router();

opmlRouter.post(
  '/import/opml',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { opmlXml } = importOpmlSchema.parse(req.body);
    const settings = getSettingsRow(db);

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      processEntities: false,
    });

    let parsed: { opml?: { body?: { outline?: OpmlOutlineNode | OpmlOutlineNode[] } } };
    try {
      parsed = parser.parse(opmlXml);
    } catch {
      sendApiError(res, 400, 'INVALID_OPML', 'The uploaded file is not valid OPML XML.');
      return;
    }

    const entries: ExtractedOutlineEntry[] = [];
    collectOutlines(parsed?.opml?.body?.outline, 'General', entries);

    if (entries.length === 0) {
      sendApiError(
        res,
        422,
        'EMPTY_OPML',
        'No feed entries with xmlUrl attributes were found in that OPML file.'
      );
      return;
    }

    const truncatedCount = Math.max(0, entries.length - MAX_OPML_ENTRIES);
    const result: OpmlImportResult = {
      added: [],
      skipped: [],
      failed: [],
      ...(truncatedCount > 0 ? { truncatedCount } : {}),
    };

    const existingRows = db.prepare('SELECT feed_url FROM sources').all() as Array<{
      feed_url: string;
    }>;
    const existingSet = new Set(existingRows.map((r) => canonicalizeFeedUrl(r.feed_url)));
    const seenInFile = new Set<string>();

    const toProcess: ExtractedOutlineEntry[] = [];
    for (const entry of entries.slice(0, MAX_OPML_ENTRIES)) {
      const normalizedKey = canonicalizeFeedUrl(entry.feedUrl);
      if (existingSet.has(normalizedKey) || seenInFile.has(normalizedKey)) {
        result.skipped.push({
          title: entry.title,
          feedUrl: entry.feedUrl,
          reason: 'Already subscribed',
        });
      } else {
        seenInFile.add(normalizedKey);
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

    res.json(result);
  })
);

opmlRouter.get(
  '/export/opml',
  asyncHandler((_req, res) => {
    const db = getDb();
    const sources = db
      .prepare(
        'SELECT title, feed_url, site_url, category FROM sources WHERE is_demo = 0 ORDER BY category ASC, title COLLATE NOCASE ASC'
      )
      .all() as Array<{
      title: string;
      feed_url: string;
      site_url: string;
      category: string;
    }>;

    // If user only has demo sources, export all sources so export still produces valid OPML
    const exportRows =
      sources.length > 0
        ? sources
        : (db
            .prepare(
              'SELECT title, feed_url, site_url, category FROM sources ORDER BY category ASC, title COLLATE NOCASE ASC'
            )
            .all() as typeof sources);

    const grouped = new Map<string, typeof exportRows>();
    for (const src of exportRows) {
      const list = grouped.get(src.category) || [];
      list.push(src);
      grouped.set(src.category, list);
    }

    const outlineGroups = Array.from(grouped.entries())
      .map(([category, list]) => {
        const children = list
          .map(
            (s) =>
              `      <outline type="rss" text="${escapeXmlAttr(s.title)}" title="${escapeXmlAttr(s.title)}" xmlUrl="${escapeXmlAttr(s.feed_url)}" htmlUrl="${escapeXmlAttr(s.site_url)}" />`
          )
          .join('\n');
        return `    <outline text="${escapeXmlAttr(category)}" title="${escapeXmlAttr(category)}">\n${children}\n    </outline>`;
      })
      .join('\n');

    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>Feedline Subscriptions</title>
    <dateCreated>${new Date().toUTCString()}</dateCreated>
  </head>
  <body>
${outlineGroups}
  </body>
</opml>
`;

    res.setHeader('Content-Type', 'text/x-opml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="feedline-subscriptions.opml"');
    res.send(opml);
  })
);
