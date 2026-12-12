import sanitizeHtml from 'sanitize-html';
import { sanitizePublicAssetUrl } from './ssrf.ts';

const MAX_CONTENT_HTML_LENGTH = 120_000;
const MAX_SUMMARY_LENGTH = 360;

const ALLOWED_TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'a',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'figure',
  'figcaption',
  'img',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'dl',
  'dt',
  'dd',
  'sub',
  'sup',
];

function isTrackingPixel(attribs: Record<string, string>): boolean {
  const width = Number.parseInt(attribs.width || '', 10);
  const height = Number.parseInt(attribs.height || '', 10);
  if ((Number.isFinite(width) && width <= 2) || (Number.isFinite(height) && height <= 2)) {
    return true;
  }
  const src = (attribs.src || '').toLowerCase();
  if (
    src.includes('pixel') ||
    src.includes('1x1') ||
    src.includes('/beacon') ||
    src.includes('doubleclick.net') ||
    src.includes('feedburner.com/~r/')
  ) {
    return true;
  }
  return false;
}

export function sanitizeFeedHtml(rawHtml: string | null | undefined, baseUrl?: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  const sliced = rawHtml.slice(0, MAX_CONTENT_HTML_LENGTH * 2);

  const clean = sanitizeHtml(sliced, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'rel', 'target'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      code: ['class'],
      pre: ['class'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    exclusiveFilter(frame) {
      if (frame.tag === 'img') {
        if (isTrackingPixel(frame.attribs)) return true;
        const safe = sanitizePublicAssetUrl(frame.attribs.src, baseUrl);
        if (!safe) return true;
      }
      return false;
    },
    transformTags: {
      a: (_tagName, attribs) => {
        const href = attribs.href ? sanitizePublicAssetUrl(attribs.href, baseUrl) || (attribs.href.startsWith('mailto:') ? attribs.href : '') : '';
        if (!href) {
          return { tagName: 'span', attribs: {} };
        }
        return {
          tagName: 'a',
          attribs: {
            href,
            rel: 'noopener noreferrer',
            target: '_blank',
            ...(attribs.title ? { title: attribs.title.slice(0, 200) } : {}),
          },
        };
      },
      img: (_tagName, attribs): sanitizeHtml.Tag => {
        const safeSrc = sanitizePublicAssetUrl(attribs.src, baseUrl);
        if (!safeSrc) {
          const emptyAttribs: Record<string, string> = {};
          return { tagName: 'span', attribs: emptyAttribs };
        }
        return {
          tagName: 'img',
          attribs: {
            src: safeSrc,
            alt: (attribs.alt || '').slice(0, 240),
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
          },
        };
      },
    },
  });

  // Improved: cutting the sanitized output at a character count could split a tag or
  // attribute mid-way ("<a href=\"ht"). The input is already capped above, so the output
  // is bounded; if it still runs long, cut at the last complete tag boundary instead.
  if (clean.length <= MAX_CONTENT_HTML_LENGTH * 2) return clean.trim();
  const cut = clean.slice(0, MAX_CONTENT_HTML_LENGTH * 2);
  const lastTagEnd = cut.lastIndexOf('>');
  return sanitizeHtml(lastTagEnd > 0 ? cut.slice(0, lastTagEnd + 1) : '', {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: false,
  }).trim();
}

/**
 * Improved: sanitize-html re-encodes & < > " in its text output. Summaries are rendered as
 * React text (never as HTML), so those entities showed up literally ("AT&amp;T"). Reversing
 * exactly the four entities sanitize-html emits is safe because the value is never
 * interpreted as markup. "&amp;" is decoded last so "&amp;lt;" becomes "&lt;", not "<".
 */
export function decodeSanitizerEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

export function extractPlainSummary(rawTextOrHtml: string | null | undefined): string {
  if (!rawTextOrHtml || typeof rawTextOrHtml !== 'string') return '';
  const stripped = decodeSanitizerEntities(
    sanitizeHtml(rawTextOrHtml, {
      allowedTags: [],
      allowedAttributes: {},
    })
  )
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length <= MAX_SUMMARY_LENGTH) return stripped;
  const cut = stripped.slice(0, MAX_SUMMARY_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function extractFirstImageFromHtml(rawHtml: string | null | undefined, baseUrl?: string): string | null {
  if (!rawHtml) return null;
  const matches = rawHtml.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi);
  for (const match of matches) {
    const candidate = match[1];
    if (!candidate) continue;
    const lower = candidate.toLowerCase();
    if (lower.includes('pixel') || lower.includes('1x1') || lower.includes('feedburner.com/~r/')) {
      continue;
    }
    const safe = sanitizePublicAssetUrl(candidate, baseUrl);
    if (safe) return safe;
  }
  return null;
}
