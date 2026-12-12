import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Circle,
  ExternalLink,
  X,
} from 'lucide-react';
import { formatFullDate, getCategoryColor } from '../lib/format';
import { isSafeExternalUrl, sanitizeClientHtmlBoundary } from '../lib/sanitizeClient';
import type { Article } from '../shared/types';

export interface ReaderPanelProps {
  article: Article;
  isLoadingBody?: boolean;
  openLinksInNewTab: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleRead: (article: Article) => void;
  onToggleSave: (article: Article) => void;
}

export const ReaderPanel: React.FC<ReaderPanelProps> = ({
  article,
  isLoadingBody = false,
  openLinksInNewTab,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onToggleRead,
  onToggleSave,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [heroError, setHeroError] = useState(false);

  useEffect(() => {
    setHeroError(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [article.id]);

  const safeHtml = useMemo(
    () => sanitizeClientHtmlBoundary(article.contentHtml),
    [article.contentHtml]
  );

  const dotColor = getCategoryColor(article.sourceCategory);
  const hasExternalLink = !article.sourceIsDemo && isSafeExternalUrl(article.link);
  const linkProps = openLinksInNewTab
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {};

  // Avoid showing duplicate featured image if the same URL (raw or &amp;-encoded) appears inside contentHtml
  const normalizedHtmlForCompare = safeHtml.replace(/&amp;/g, '&');
  const showHeroImage =
    Boolean(article.imageUrl) &&
    !heroError &&
    !normalizedHtmlForCompare.includes(article.imageUrl || '__none__');

  return (
    <aside
      aria-label="Article reader"
      className="fixed inset-0 z-30 flex flex-col bg-[var(--bg-surface)] lg:static lg:z-auto lg:w-[460px] lg:shrink-0 lg:border-l lg:border-[var(--border-subtle)] xl:w-[540px]"
    >
      {/* Reader Top Action Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            aria-label="Previous article"
            title="Previous article (k)"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            aria-label="Next article"
            title="Next article (j)"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleRead(article)}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {article.isRead ? (
              <>
                <Circle className="h-3.5 w-3.5" />
                <span>Mark unread</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Mark read</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(article)}
            aria-label={article.isSaved ? 'Remove from saved' : 'Save article'}
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              article.isSaved
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${article.isSaved ? 'fill-current' : ''}`} />
            <span>{article.isSaved ? 'Saved' : 'Save'}</span>
          </button>

          {hasExternalLink && (
            <a
              href={article.link}
              {...linkProps}
              aria-label="Open original article"
              title="Open original article"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader"
            title="Close reader (Esc)"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Reader Content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-6 sm:px-7">
        <div className="mx-auto max-w-[62ch]">
          {/* Source & publication metadata */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <span className="font-medium text-[var(--text-primary)]">
              {article.sourceTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span>{article.sourceCategory}</span>
            {article.author && (
              <>
                <span aria-hidden="true">·</span>
                <span>By {article.author}</span>
              </>
            )}
          </div>

          <div className="mt-1.5 text-xs tabular-nums text-[var(--text-muted)]">
            {formatFullDate(article.publishedAt)}
            {article.sourceIsDemo ? ' · Offline demo sample' : ''}
          </div>

          <h1 className="mt-4 font-display text-2xl font-semibold leading-tight tracking-tight text-[var(--text-primary)] text-balance">
            {article.title}
          </h1>

          {showHeroImage && (
            <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <img
                src={article.imageUrl!}
                alt={article.title}
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>
          )}

          <div className="mt-6">
            {safeHtml ? (
              <div
                className="feedline-prose"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : isLoadingBody ? (
              <div className="space-y-3" aria-label="Loading article body">
                {article.summary && (
                  <p className="text-base leading-relaxed text-[var(--text-secondary)]">
                    {article.summary}
                  </p>
                )}
                <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-elevated)]" />
                <div className="h-3.5 w-11/12 animate-pulse rounded bg-[var(--bg-elevated)]" />
                <div className="h-3.5 w-4/5 animate-pulse rounded bg-[var(--bg-elevated)]" />
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-base leading-relaxed text-[var(--text-secondary)]">
                  {article.summary || 'This feed entry includes a headline and link without embedded article body text.'}
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-[var(--border-subtle)] pt-5">
            {article.sourceIsDemo ? (
              <p className="text-xs text-[var(--text-muted)]">
                Sample article from the built-in Feedline demo collection. Subscribe to real RSS, Atom, or JSON feeds in Sources &amp; Settings.
              </p>
            ) : hasExternalLink ? (
              <a
                href={article.link}
                {...linkProps}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
              >
                <span>Open original article</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  );
};
