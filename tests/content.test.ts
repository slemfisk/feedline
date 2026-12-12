import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFeedContent } from '../server/feeds/parser.ts';
import { decodeXmlAttr } from '../server/routes/opml.ts';
import { extractPlainSummary, sanitizeFeedHtml } from '../server/security/sanitize.ts';

describe('extractPlainSummary', () => {
  // Regression: summaries are rendered as React text, so entities used to show literally.
  it('returns plain text without HTML entities', () => {
    assert.equal(
      extractPlainSummary('AT&T <b>rocks</b> &quot;hi&quot; &lt;3'),
      'AT&T rocks "hi" <3'
    );
  });

  it('does not double-decode', () => {
    assert.equal(extractPlainSummary('literal &amp;lt; text'), 'literal &lt; text');
  });

  it('strips script content', () => {
    assert.equal(extractPlainSummary('<script>alert(1)</script>Hello'), 'Hello');
  });
});

describe('sanitizeFeedHtml', () => {
  it('removes scripts, event handlers and javascript: links', () => {
    const out = sanitizeFeedHtml(
      '<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><img src="https://example.com/a.png" onerror="x()">',
      'https://example.com/'
    );
    assert.doesNotMatch(out, /script|onclick|onerror|javascript:/i);
    assert.match(out, /<img src="https:\/\/example\.com\/a\.png"/);
  });

  it('never ends in a truncated tag for oversized input', () => {
    const big = '<p><a href="https://example.com/very/long/path">link</a></p>'.repeat(8000);
    const out = sanitizeFeedHtml(big, 'https://example.com/');
    assert.match(out, />$/);
    assert.doesNotMatch(out.slice(-200), /<[^>]*$/);
  });
});

const rss = (items: string) => `<?xml version="1.0"?>
<rss version="2.0"><channel><title>T</title><link>https://example.com/</link>${items}</channel></rss>`;

describe('parseFeedContent dedup keys', () => {
  it('gives undated items a stable key and flags the missing date', async () => {
    const body = rss('<item><title>No date</title><description>Same body</description></item>');
    const a = await parseFeedContent(body, 'application/rss+xml', 'https://example.com/feed');
    await new Promise((r) => setTimeout(r, 5));
    const b = await parseFeedContent(body, 'application/rss+xml', 'https://example.com/feed');
    assert.equal(a.items[0].hasPublishedDate, false);
    assert.equal(a.items[0].dedupKey, b.items[0].dedupKey);
  });

  // Regression: link-less items used to share "link:<siteUrl>" and overwrite each other.
  it('gives distinct link-less items distinct keys', async () => {
    const body = rss(
      '<item><title>One</title><description>first</description></item>' +
        '<item><title>Two</title><description>second</description></item>'
    );
    const parsed = await parseFeedContent(body, 'application/rss+xml', 'https://example.com/feed');
    assert.notEqual(parsed.items[0].dedupKey, parsed.items[1].dedupKey);
  });

  it('keeps link-based keys for normal items', async () => {
    const body = rss(
      '<item><title>A</title><link>https://example.com/a?utm_source=x</link><pubDate>Mon, 01 Dec 2025 10:00:00 GMT</pubDate></item>'
    );
    const parsed = await parseFeedContent(body, 'application/rss+xml', 'https://example.com/feed');
    assert.equal(parsed.items[0].dedupKey, 'link:https://example.com/a');
    assert.equal(parsed.items[0].hasPublishedDate, true);
  });
});

describe('decodeXmlAttr (OPML import)', () => {
  it('decodes predefined and numeric entities in feed URLs', () => {
    assert.equal(decodeXmlAttr('https://e.com/f?a=1&amp;b=2'), 'https://e.com/f?a=1&b=2');
    assert.equal(decodeXmlAttr('Tom &#38; Jerry &#x27;s'), "Tom & Jerry 's");
    assert.equal(decodeXmlAttr('&unknown; stays'), '&unknown; stays');
  });
});
