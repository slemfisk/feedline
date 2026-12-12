const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'CODE',
  'UL',
  'OL',
  'LI',
  'A',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'DEL',
  'FIGURE',
  'FIGCAPTION',
  'IMG',
  'HR',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  'DL',
  'DT',
  'DD',
  'SUB',
  'SUP',
  'SPAN',
]);

const SAFE_LOCAL_ASSET_RE = /^\/src\/assets\/images\/[a-zA-Z0-9._-]+$/;

export function isSafeExternalUrl(href: string | null | undefined): boolean {
  if (!href || typeof href !== 'string') return false;
  const trimmed = href.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:')
  );
}

function isSafeImgSrc(src: string): boolean {
  const trimmed = src.trim();
  if (SAFE_LOCAL_ASSET_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return lower.startsWith('https://') || lower.startsWith('http://');
}

/**
 * Defense-in-depth client rendering boundary over already-server-sanitized HTML.
 */
export function sanitizeClientHtmlBoundary(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return '';
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');

  const walk = (node: Element): void => {
    const children = Array.from(node.children);
    for (const child of children) {
      if (!ALLOWED_TAGS.has(child.tagName)) {
        child.remove();
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'style') {
          child.removeAttribute(attr.name);
          continue;
        }
        if (child.tagName === 'A') {
          if (!['href', 'title', 'rel', 'target'].includes(name)) {
            child.removeAttribute(attr.name);
          }
        } else if (child.tagName === 'IMG') {
          if (!['src', 'alt', 'title', 'loading', 'referrerpolicy'].includes(name)) {
            child.removeAttribute(attr.name);
          }
        } else if (child.tagName === 'TH' || child.tagName === 'TD') {
          if (!['colspan', 'rowspan'].includes(name)) {
            child.removeAttribute(attr.name);
          }
        } else if (child.tagName === 'CODE' || child.tagName === 'PRE') {
          if (name !== 'class') {
            child.removeAttribute(attr.name);
          }
        } else {
          child.removeAttribute(attr.name);
        }
      }

      if (child.tagName === 'A') {
        const href = child.getAttribute('href') || '';
        if (!isSafeHref(href)) {
          child.removeAttribute('href');
        } else {
          child.setAttribute('rel', 'noopener noreferrer');
          child.setAttribute('target', '_blank');
        }
      }

      if (child.tagName === 'IMG') {
        const src = child.getAttribute('src') || '';
        if (!isSafeImgSrc(src)) {
          child.remove();
          continue;
        }
        child.setAttribute('referrerpolicy', 'no-referrer');
        child.setAttribute('loading', 'lazy');
      }

      walk(child);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
