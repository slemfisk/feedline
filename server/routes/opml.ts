import { Router } from 'express';
import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import { getDb } from '../db.ts';
import { subscribeToFeeds, type FeedToSubscribe } from '../feeds/subscribe.ts';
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

type ExtractedOutlineEntry = FeedToSubscribe;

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

    await subscribeToFeeds(db, entries.slice(0, MAX_OPML_ENTRIES), result);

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
