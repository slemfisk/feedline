import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { sanitizeFeedHtml } from '../security/sanitize.ts';
import { FeedFetchError, safeFetchText } from '../security/ssrf.ts';
import { stripHtmlForIndex } from '../search.ts';

const MIN_READABLE_TEXT_CHARS = 250;

export interface ReadableArticle {
  /** Sanitized article HTML, safe to store and render like feed content. */
  html: string;
  textLength: number;
  finalUrl: string;
}

/**
 * Fetches an article page (through the SSRF-safe fetcher) and extracts its main content
 * with Mozilla Readability, the engine behind Firefox Reader View.
 */
export async function extractReadableArticle(link: string): Promise<ReadableArticle> {
  const res = await safeFetchText(link, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5');

  if (res.contentType && !/html|xml/.test(res.contentType)) {
    throw new FeedFetchError(
      'UNSUPPORTED_CONTENT',
      'The original page is not a web article (it may be a PDF or a file download).',
      422
    );
  }

  const { document } = parseHTML(res.body);
  // Readability mutates the document it is given; it is a throwaway parse here.
  const parsed = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
  const html = parsed?.content ? sanitizeFeedHtml(parsed.content, res.finalUrl) : '';
  const textLength = stripHtmlForIndex(html).length;

  if (textLength < MIN_READABLE_TEXT_CHARS) {
    throw new FeedFetchError(
      'NO_READABLE_CONTENT',
      'Could not find the article text on the original page. Open it on the site instead.',
      422
    );
  }

  return { html, textLength, finalUrl: res.finalUrl };
}
