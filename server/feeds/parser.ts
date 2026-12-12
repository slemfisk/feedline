import crypto from 'node:crypto';
import Parser from 'rss-parser';
import {
  extractFirstImageFromHtml,
  extractPlainSummary,
  sanitizeFeedHtml,
} from '../security/sanitize.ts';
import { FeedFetchError, sanitizePublicAssetUrl } from '../security/ssrf.ts';

export interface ParsedFeedItem {
  dedupKey: string;
  guid: string;
  title: string;
  link: string;
  author: string | null;
  summary: string;
  contentHtml: string;
  imageUrl: string | null;
  publishedAt: string;
  /** Improved: false when the feed gave no usable date and publishedAt is "now". */
  hasPublishedDate: boolean;
}

export interface ParsedFeed {
  title: string;
  siteUrl: string;
  description: string;
  faviconUrl: string | null;
  items: ParsedFeedItem[];
}

const xmlParser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

function canonicalizeUrl(rawUrl: string, baseUrl: string): string {
  try {
    const url = new URL(rawUrl, baseUrl);
    url.hash = '';
    const trackingParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
    ];
    for (const key of trackingParams) {
      url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return rawUrl.trim();
  }
}

// Improved: reports whether the date came from the feed, so refreshes can keep the original
// timestamp of undated items instead of bumping them to "now" every time.
function normalizeIsoDate(rawDate: string | undefined | null): { iso: string; known: boolean } {
  const parsed = rawDate ? Date.parse(rawDate) : Number.NaN;
  if (!Number.isFinite(parsed)) return { iso: new Date().toISOString(), known: false };
  return { iso: new Date(parsed).toISOString(), known: true };
}

/**
 * Improved: callers pass the item's own link (not the site-URL fallback), so link-less items
 * no longer all collapse onto one "link:<siteUrl>" key and overwrite each other. The hash
 * fallback takes the feed-provided date or '' (never a generated "now"), so undated items keep
 * a stable key across refreshes instead of duplicating.
 */
function computeDedupKey(
  guid: string | undefined | null,
  link: string | undefined | null,
  title: string,
  publishedAt: string,
  summary: string,
  baseUrl: string
): { dedupKey: string; normalizedGuid: string } {
  const cleanGuid = (guid || '').trim();
  if (cleanGuid) {
    return {
      dedupKey: `guid:${cleanGuid.slice(0, 500)}`,
      normalizedGuid: cleanGuid.slice(0, 500),
    };
  }

  const cleanLink = link ? canonicalizeUrl(link, baseUrl) : '';
  if (cleanLink) {
    return {
      dedupKey: `link:${cleanLink.slice(0, 500)}`,
      normalizedGuid: cleanLink.slice(0, 500),
    };
  }

  const hash = crypto
    .createHash('sha256')
    .update(`${title}|${publishedAt}|${summary}`)
    .digest('hex');

  return {
    dedupKey: `hash:${hash}`,
    normalizedGuid: hash,
  };
}

interface JsonFeedDocument {
  version?: string;
  title?: string;
  home_page_url?: string;
  description?: string;
  icon?: string;
  favicon?: string;
  items?: Array<{
    id?: string | number;
    url?: string;
    external_url?: string;
    title?: string;
    content_html?: string;
    content_text?: string;
    summary?: string;
    image?: string;
    banner_image?: string;
    date_published?: string;
    date_modified?: string;
    author?: { name?: string };
    authors?: Array<{ name?: string }>;
    attachments?: Array<{ url?: string; mime_type?: string }>;
  }>;
}

function parseJsonFeed(body: string, feedUrl: string): ParsedFeed {
  let doc: JsonFeedDocument;
  try {
    doc = JSON.parse(body) as JsonFeedDocument;
  } catch {
    throw new FeedFetchError('INVALID_FEED', 'Response looks like JSON but could not be parsed.', 422);
  }

  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.items)) {
    throw new FeedFetchError('INVALID_FEED', 'JSON document is not a valid JSON Feed (missing items).', 422);
  }

  const siteUrl = sanitizePublicAssetUrl(doc.home_page_url, feedUrl) || new URL(feedUrl).origin;
  const faviconUrl =
    sanitizePublicAssetUrl(doc.favicon || doc.icon, siteUrl) || null;

  const items: ParsedFeedItem[] = doc.items.slice(0, 150).map((item) => {
    const title = (item.title || '').trim() || extractPlainSummary(item.content_text || item.summary) || 'Untitled';
    const rawLink = item.url || item.external_url || siteUrl;
    const link = sanitizePublicAssetUrl(rawLink, siteUrl) || siteUrl;
    const rawHtml =
      item.content_html ||
      (item.content_text
        ? `<p>${item.content_text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n\n+/g, '</p><p>')}</p>`
        : '');
    const contentHtml = sanitizeFeedHtml(rawHtml, link);
    const summary = extractPlainSummary(item.summary || item.content_text || contentHtml);
    const date = normalizeIsoDate(item.date_published || item.date_modified);
    const publishedAt = date.iso;
    const author =
      item.authors?.[0]?.name?.trim() || item.author?.name?.trim() || null;

    const attachmentImage = item.attachments?.find((a) =>
      a.mime_type?.startsWith('image/')
    )?.url;
    const imageUrl =
      sanitizePublicAssetUrl(item.image || item.banner_image || attachmentImage, link) ||
      extractFirstImageFromHtml(rawHtml, link);

    const ownLink = sanitizePublicAssetUrl(item.url || item.external_url, siteUrl);
    const { dedupKey, normalizedGuid } = computeDedupKey(
      item.id !== undefined ? String(item.id) : undefined,
      ownLink,
      title,
      date.known ? publishedAt : '',
      summary,
      siteUrl
    );

    return {
      dedupKey,
      guid: normalizedGuid,
      title: title.slice(0, 300),
      link,
      author: author ? author.slice(0, 120) : null,
      summary,
      contentHtml,
      imageUrl,
      publishedAt,
      hasPublishedDate: date.known,
    };
  });

  return {
    title: (doc.title || new URL(feedUrl).hostname).trim().slice(0, 160),
    siteUrl,
    description: extractPlainSummary(doc.description || ''),
    faviconUrl,
    items,
  };
}

function extractXmlItemImage(item: Record<string, unknown>, baseUrl: string): string | null {
  const enclosure = item.enclosure as { url?: string; type?: string } | undefined;
  if (enclosure?.url && (!enclosure.type || enclosure.type.startsWith('image/'))) {
    const safe = sanitizePublicAssetUrl(enclosure.url, baseUrl);
    if (safe) return safe;
  }

  const mediaContent = item.mediaContent as Array<{ $?: { url?: string; medium?: string; type?: string } }> | undefined;
  if (Array.isArray(mediaContent)) {
    for (const m of mediaContent) {
      const url = m?.$?.url;
      const type = m?.$?.type || '';
      const medium = m?.$?.medium || '';
      if (url && (medium === 'image' || type.startsWith('image/') || /\.(jpg|jpeg|png|webp|avif)(\?|$)/i.test(url))) {
        const safe = sanitizePublicAssetUrl(url, baseUrl);
        if (safe) return safe;
      }
    }
  }

  const mediaThumb = item.mediaThumbnail as { $?: { url?: string } } | undefined;
  if (mediaThumb?.$?.url) {
    const safe = sanitizePublicAssetUrl(mediaThumb.$.url, baseUrl);
    if (safe) return safe;
  }

  return null;
}

export async function parseFeedContent(
  body: string,
  contentType: string,
  feedUrl: string
): Promise<ParsedFeed> {
  const trimmed = body.trim();
  if (!trimmed) {
    throw new FeedFetchError('EMPTY_FEED', 'The feed URL returned an empty response.', 422);
  }

  const looksLikeJson =
    contentType.includes('json') || trimmed.startsWith('{');

  if (looksLikeJson) {
    return parseJsonFeed(trimmed, feedUrl);
  }

  let parsedXml: Awaited<ReturnType<typeof xmlParser.parseString>>;
  try {
    parsedXml = await xmlParser.parseString(trimmed);
  } catch {
    throw new FeedFetchError(
      'INVALID_FEED',
      'This URL did not return a valid RSS, Atom, or JSON Feed.',
      422
    );
  }

  const siteUrl =
    sanitizePublicAssetUrl(parsedXml.link, feedUrl) || new URL(feedUrl).origin;
  const faviconUrl =
    sanitizePublicAssetUrl(parsedXml.image?.url, siteUrl) || null;

  const items: ParsedFeedItem[] = (parsedXml.items || []).slice(0, 150).map((rawItem) => {
    const item = rawItem as unknown as Record<string, unknown>;
    const rawTitle = typeof item.title === 'string' ? item.title : '';
    const title = rawTitle.trim() || 'Untitled';
    const rawLink = typeof item.link === 'string' ? item.link : siteUrl;
    const link = sanitizePublicAssetUrl(rawLink, siteUrl) || siteUrl;

    const rawBodyHtml =
      (typeof item.contentEncoded === 'string' && item.contentEncoded) ||
      (typeof item.content === 'string' && item.content) ||
      (typeof item.summary === 'string' && item.summary) ||
      '';

    const contentHtml = sanitizeFeedHtml(rawBodyHtml, link);
    const summarySource =
      (typeof item.contentSnippet === 'string' && item.contentSnippet) ||
      (typeof item.summary === 'string' && item.summary) ||
      contentHtml;
    const summary = extractPlainSummary(summarySource);

    const date = normalizeIsoDate(
      (typeof item.isoDate === 'string' && item.isoDate) ||
        (typeof item.pubDate === 'string' && item.pubDate) ||
        null
    );
    const publishedAt = date.iso;

    const authorObj = item.author as { name?: string } | Array<{ name?: string }> | undefined;
    const rawAuthor =
      (typeof item.creator === 'string' && item.creator) ||
      (typeof item.author === 'string' && item.author) ||
      (Array.isArray(authorObj) && typeof authorObj[0]?.name === 'string' && authorObj[0].name) ||
      (authorObj && !Array.isArray(authorObj) && typeof authorObj.name === 'string' && authorObj.name) ||
      null;

    const imageUrl =
      extractXmlItemImage(item, link) || extractFirstImageFromHtml(rawBodyHtml, link);

    const rawGuid =
      (typeof item.guid === 'string' && item.guid) ||
      (typeof item.id === 'string' && item.id) ||
      null;

    const ownLink =
      typeof item.link === 'string' ? sanitizePublicAssetUrl(item.link, siteUrl) : null;
    const { dedupKey, normalizedGuid } = computeDedupKey(
      rawGuid,
      ownLink,
      title,
      date.known ? publishedAt : '',
      summary,
      siteUrl
    );

    return {
      dedupKey,
      guid: normalizedGuid,
      title: title.slice(0, 300),
      link,
      author: rawAuthor ? rawAuthor.trim().slice(0, 120) : null,
      summary,
      contentHtml,
      imageUrl,
      publishedAt,
      hasPublishedDate: date.known,
    };
  });

  return {
    title: (parsedXml.title || new URL(feedUrl).hostname).trim().slice(0, 160),
    siteUrl,
    description: extractPlainSummary(parsedXml.description || ''),
    faviconUrl,
    items,
  };
}
