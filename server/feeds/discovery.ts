import { FeedFetchError, normalizeHttpUrl, safeFetchText, sanitizePublicAssetUrl } from '../security/ssrf.ts';
import { parseFeedContent, type ParsedFeed } from './parser.ts';

export interface DiscoveredFeed {
  feedUrl: string;
  parsed: ParsedFeed;
}

const COMMON_FEED_PATHS = [
  '/feed',
  '/rss.xml',
  '/atom.xml',
  '/feed.xml',
  '/feed.json',
];

function extractAlternateFeedLinks(html: string, baseUrl: string): string[] {
  const candidates: string[] = [];
  const linkTags = html.matchAll(/<link\b[^>]*>/gi);

  for (const match of linkTags) {
    const tag = match[0];
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
    if (!relMatch || !relMatch[1].toLowerCase().split(/\s+/).includes('alternate')) {
      continue;
    }

    const typeMatch = tag.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const type = (typeMatch?.[1] || '').toLowerCase();
    const isFeedType =
      type.includes('rss+xml') ||
      type.includes('atom+xml') ||
      type.includes('feed+json') ||
      type.includes('application/xml') ||
      type.includes('text/xml');

    if (!isFeedType) continue;

    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;

    const resolved = sanitizePublicAssetUrl(hrefMatch[1], baseUrl);
    if (resolved && !candidates.includes(resolved)) {
      candidates.push(resolved);
    }
    if (candidates.length >= 4) break;
  }

  return candidates;
}

function extractFaviconFromHtml(html: string, baseUrl: string): string | null {
  const linkTags = html.matchAll(/<link\b[^>]*>/gi);
  for (const match of linkTags) {
    const tag = match[0];
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const rel = (relMatch?.[1] || '').toLowerCase();
    if (!rel.includes('icon')) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch?.[1]) {
      const safe = sanitizePublicAssetUrl(hrefMatch[1], baseUrl);
      if (safe) return safe;
    }
  }
  return null;
}

export async function discoverAndParseFeed(rawInputUrl: string): Promise<DiscoveredFeed> {
  const normalized = normalizeHttpUrl(rawInputUrl);
  const initial = await safeFetchText(normalized.toString());

  const looksLikeHtml =
    initial.contentType.includes('text/html') ||
    initial.contentType.includes('application/xhtml+xml') ||
    /^\s*<!doctype\s+html|^\s*<html/i.test(initial.body.slice(0, 400));

  if (!looksLikeHtml) {
    const parsed = await parseFeedContent(initial.body, initial.contentType, initial.finalUrl);
    return { feedUrl: initial.finalUrl, parsed };
  }

  const pageFavicon = extractFaviconFromHtml(initial.body, initial.finalUrl);
  const alternateLinks = extractAlternateFeedLinks(initial.body, initial.finalUrl);

  const origin = new URL(initial.finalUrl).origin;
  const fallbackLinks =
    alternateLinks.length > 0
      ? []
      : COMMON_FEED_PATHS.map((p) => `${origin}${p}`);

  const candidates = [...alternateLinks, ...fallbackLinks];

  for (const candidateUrl of candidates) {
    try {
      const res = await safeFetchText(candidateUrl);
      const resLooksHtml =
        res.contentType.includes('text/html') ||
        /^\s*<!doctype\s+html|^\s*<html/i.test(res.body.slice(0, 400));
      if (resLooksHtml) continue;

      const parsed = await parseFeedContent(res.body, res.contentType, res.finalUrl);
      if (!parsed.faviconUrl && pageFavicon) {
        parsed.faviconUrl = pageFavicon;
      }
      return { feedUrl: res.finalUrl, parsed };
    } catch {
      // Try next candidate
    }
  }

  throw new FeedFetchError(
    'NO_FEED_FOUND',
    'No RSS, Atom, or JSON Feed could be discovered at that address. Try pasting the direct feed URL.',
    422
  );
}
