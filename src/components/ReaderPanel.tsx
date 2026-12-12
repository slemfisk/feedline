import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  Circle,
  ExternalLink,
  FileText,
  Newspaper,
  Share2,
  Star,
  Type,
  X,
} from 'lucide-react';
import { formatFullDate } from '../lib/format';
import { isSafeExternalUrl, sanitizeClientHtmlBoundary } from '../lib/sanitizeClient';
import { estimateReadingMinutes } from '../lib/views';
import type { Article } from '../shared/types';

export interface ReaderPanelProps {
  article: Article | null;
  isLoadingBody?: boolean;
  openLinksInNewTab: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  /** Mobile: the reader is a full-screen view with a back button labelled with the list title. */
  backLabel?: string;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleRead: (article: Article) => void;
  onToggleSave: (article: Article) => void;
}

const TEXT_SIZES = [
  { label: 'Small', value: '0.9375rem' },
  { label: 'Medium', value: '1.0625rem' },
  { label: 'Large', value: '1.1875rem' },
] as const;
const TEXT_SIZE_KEY = 'feedline.readerTextSize';

function loadTextSize(): number {
  const stored = Number(globalThis.localStorage?.getItem(TEXT_SIZE_KEY));
  return Number.isInteger(stored) && stored >= 0 && stored < TEXT_SIZES.length ? stored : 1;
}

const actionBtn =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40';
const iconBtn =
  'inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35';

export const ReaderPanel: React.FC<ReaderPanelProps> = ({
  article,
  isLoadingBody = false,
  openLinksInNewTab,
  hasPrev,
  hasNext,
  backLabel,
  onPrev,
  onNext,
  onClose,
  onToggleRead,
  onToggleSave,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [heroError, setHeroError] = useState(false);
  const [textSize, setTextSize] = useState(loadTextSize);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  useEffect(() => {
    setHeroError(false);
    setShareStatus(null);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [article?.id]);

  // On mobile the reader replaces the list, so move focus to the article heading.
  useEffect(() => {
    if (article && backLabel) headingRef.current?.focus({ preventScroll: true });
  }, [article?.id, backLabel]);

  // Sanitized body. When the lead image also appears in the body, it is lifted out so it can
  // be shown once as the wide hero (as in the reference layout) instead of being skipped.
  const { safeHtml, bodyText } = useMemo(() => {
    const html = article ? sanitizeClientHtmlBoundary(article.contentHtml) : '';
    if (!html) return { safeHtml: "", bodyText: "" };
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (article?.imageUrl) {
      const dup = Array.from(doc.body.querySelectorAll('img')).find(
        (img) => img.getAttribute('src') === article.imageUrl
      );
      if (dup) {
        // Remove the image (and an otherwise-empty wrapper paragraph/figure).
        const wrapper = dup.parentElement;
        dup.remove();
        if (wrapper && wrapper !== doc.body && !wrapper.textContent?.trim() && !wrapper.querySelector('img')) {
          wrapper.remove();
        }
      }
    }
    return {
      safeHtml: doc.body.innerHTML,
      bodyText: (doc.body.textContent || '').replace(/\s+/g, ' ').trim(),
    };
  }, [article?.contentHtml, article?.imageUrl]);

  if (!article) {
    return (
      <section aria-label="Reader" className="flex h-full flex-1 flex-col items-center justify-center bg-[var(--bg-surface)] px-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
          <Newspaper className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold">Select an article to start reading</h2>
        <p className="mt-1.5 max-w-sm text-[13px] text-[var(--text-muted)]">
          Choose a row from the list, or press <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[11px]">j</kbd> /{' '}
          <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[11px]">k</kbd> to move and{' '}
          <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[11px]">Enter</kbd> to open.
        </p>
      </section>
    );
  }

  const hasExternalLink = !article.sourceIsDemo && isSafeExternalUrl(article.link);
  const linkProps = openLinksInNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  const readingMinutes = estimateReadingMinutes(article.contentHtml || article.summary);

  const showHeroImage = Boolean(article.imageUrl) && !heroError;

  // The feed's own excerpt as a summary card, only when it adds something: there is a body,
  // and the body doesn't simply open with the same text.
  const summaryHead = article.summary.replace(/…$/, '').slice(0, 80);
  const showSummaryCard = Boolean(
    article.summary && safeHtml && article.summary.length > 40 && !bodyText.startsWith(summaryHead)
  );

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: article.title, url: article.link });
        return;
      }
      await navigator.clipboard.writeText(article.link);
      setShareStatus('Link copied');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return; // user cancelled
      setShareStatus('Could not share');
    }
    window.setTimeout(() => setShareStatus(null), 2500);
  };

  const cycleTextSize = () => {
    const next = (textSize + 1) % TEXT_SIZES.length;
    setTextSize(next);
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(next));
    } catch {
      // Storage unavailable: size applies for this session only
    }
  };

  return (
    <article
      aria-label="Reader"
      className="relative flex h-full min-w-0 flex-1 flex-col bg-[var(--bg-surface)]"
    >
      {/* Header: title, metadata and actions stay visible while the body scrolls. */}
      <header className="shrink-0 border-b border-[var(--border-subtle)] px-4 pt-3 pb-3 sm:px-5">
        {backLabel && (
          <button
            type="button"
            onClick={onClose}
            className="-ml-1.5 mb-1 flex h-8 items-center gap-0.5 rounded-md pr-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            <span className="max-w-[60vw] truncate">{backLabel}</span>
          </button>
        )}

        <div className="flex items-start justify-between gap-3">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-[18px] font-semibold leading-snug tracking-tight text-balance focus:outline-none xl:text-[22px]"
          >
            {article.title}
          </h1>
          <div className="flex shrink-0 items-center">
            <button type="button" onClick={onPrev} disabled={!hasPrev} aria-label="Previous article" title="Previous article (k)" className={iconBtn}>
              <ArrowUp className="h-4 w-4" />
            </button>
            <button type="button" onClick={onNext} disabled={!hasNext} aria-label="Next article" title="Next article (j)" className={iconBtn}>
              <ArrowDown className="h-4 w-4" />
            </button>
            {!backLabel && (
              <button type="button" onClick={onClose} aria-label="Close article" title="Close article (Esc)" className={iconBtn}>
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-[var(--text-muted)]">
          <span className="text-[var(--text-secondary)]">{article.sourceTitle}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={article.publishedAt}>{formatFullDate(article.publishedAt)}</time>
          <span aria-hidden="true">·</span>
          <span>{readingMinutes} min read</span>
          {article.author && (
            <>
              <span aria-hidden="true">·</span>
              <span>By {article.author}</span>
            </>
          )}
          {article.sourceIsDemo && (
            <>
              <span aria-hidden="true">·</span>
              <span>Offline demo</span>
            </>
          )}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Article actions">
          <button
            type="button"
            onClick={() => onToggleSave(article)}
            aria-pressed={article.isSaved}
            title="Star (s)"
            className={`${actionBtn} ${article.isSaved ? 'border-amber-400/50 text-amber-300' : ''}`}
          >
            <Star className={`h-3.5 w-3.5 ${article.isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
            {article.isSaved ? 'Starred' : 'Star'}
          </button>
          <button type="button" onClick={() => onToggleRead(article)} title="Toggle read (r)" className={actionBtn}>
            {article.isRead ? <Circle className="h-3.5 w-3.5" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            {article.isRead ? 'Mark Unread' : 'Mark Read'}
          </button>
          {hasExternalLink && (
            <button type="button" onClick={() => void handleShare()} className={actionBtn}>
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              {shareStatus ?? 'Share'}
            </button>
          )}
          <button
            type="button"
            onClick={cycleTextSize}
            aria-label={`Text size: ${TEXT_SIZES[textSize].label}. Change text size`}
            className={actionBtn}
          >
            <Type className="h-3.5 w-3.5" aria-hidden="true" />
            Text Size
          </button>
          {hasExternalLink && (
            <a href={article.link} {...linkProps} className={actionBtn}>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Original
            </a>
          )}
          <span className="sr-only" aria-live="polite">{shareStatus ?? ''}</span>
        </div>
      </header>

      {/* Body scrolls independently of the article list. */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto"
        style={{ '--reader-font-size': TEXT_SIZES[textSize].value } as React.CSSProperties}
      >
        {showHeroImage && (
          <img
            src={article.imageUrl!}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="block h-[clamp(160px,30vh,300px)] w-full border-b border-[var(--border-subtle)] object-cover"
          />
        )}

        <div className="mx-auto max-w-[68ch] px-5 py-6 sm:px-8">
          {showSummaryCard && (
            <aside aria-label="Feed summary" className="mb-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Summary
              </p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-primary)]">{article.summary}</p>
            </aside>
          )}

          {safeHtml ? (
            <div
              className={`feedline-prose ${/^[A-Za-z]/.test(bodyText) ? 'feedline-dropcap' : ''}`}
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          ) : isLoadingBody ? (
            <div className="space-y-3" aria-label="Loading article body">
              <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-elevated)]" />
              <div className="h-3.5 w-11/12 animate-pulse rounded bg-[var(--bg-elevated)]" />
              <div className="h-3.5 w-4/5 animate-pulse rounded bg-[var(--bg-elevated)]" />
            </div>
          ) : (
            <p className="text-[length:var(--reader-font-size)] leading-relaxed text-[var(--text-secondary)]">
              {article.summary || 'This feed entry has a headline and link but no article text.'}
            </p>
          )}

          <div className="mt-10 border-t border-[var(--border-subtle)] pt-5">
            {article.sourceIsDemo ? (
              <p className="text-xs text-[var(--text-muted)]">
                Sample article from the built-in demo collection. Add real feeds from Sources &amp; Settings.
              </p>
            ) : hasExternalLink ? (
              <a
                href={article.link}
                {...linkProps}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
              >
                Read on the original site
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
};
