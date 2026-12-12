import React, { memo, useState } from 'react';
import { Rss, Star } from 'lucide-react';
import type { Article } from '../shared/types';

export type ListDensity = 'comfortable' | 'compact';

export interface ArticleRowProps {
  article: Article;
  isSelected: boolean;
  isKeyboardFocused: boolean;
  showSource: boolean;
  density: ListDensity;
  onOpen: (article: Article) => void;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'numeric',
  day: 'numeric',
  year: 'numeric',
});

function formatRowDate(iso: string): string {
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? dateFormatter.format(new Date(ts)) : '';
}

/**
 * Dense article row. Memoized: opening an article re-renders only the rows whose
 * selection or read state changed, not the whole list.
 */
export const ArticleRow = memo(function ArticleRow({
  article,
  isSelected,
  isKeyboardFocused,
  showSource,
  density,
  onOpen,
}: ArticleRowProps) {
  const [imgError, setImgError] = useState(false);
  const showImage = density === 'comfortable' && Boolean(article.imageUrl) && !imgError;
  const unread = !article.isRead;

  return (
    <button
      type="button"
      data-article-id={article.id}
      data-article-row=""
      onClick={() => onOpen(article)}
      aria-current={isSelected ? 'true' : undefined}
      className={`group relative flex w-full gap-3 rounded-lg border text-left transition-colors ${
        density === 'compact' ? 'px-3 py-2' : 'p-1.5 pr-2'
      } ${
        isSelected
          ? 'border-[var(--highlight)] bg-[var(--bg-card-hover)] shadow-[0_0_0_1px_var(--highlight),0_0_18px_-6px_var(--highlight)]'
          : isKeyboardFocused
            ? 'border-[var(--border-strong)] bg-[var(--bg-card-hover)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]'
      }`}
    >
      {density === 'comfortable' && (
        <span className="relative h-[52px] w-[92px] shrink-0 overflow-hidden rounded-md bg-[var(--bg-elevated)]">
          {showImage ? (
            <img
              src={article.imageUrl!}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            // Stable placeholder keeps row height identical when there is no image.
            <span className="flex h-full w-full items-center justify-center text-[var(--text-muted)]" aria-hidden="true">
              <Rss className="h-5 w-5 opacity-60" />
            </span>
          )}
        </span>
      )}

      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-start gap-1.5">
            {/* Unread marker: dot plus bold title plus screen-reader text, not colour alone. */}
            {unread && (
              <span
                className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--highlight)]"
                aria-hidden="true"
              />
            )}
            <span
              className={`line-clamp-2 text-[13px] leading-5 @[400px]:line-clamp-1 ${
                unread
                  ? 'font-semibold text-[var(--text-primary)]'
                  : 'font-normal text-[var(--text-secondary)]'
              }`}
            >
              {unread && <span className="sr-only">Unread: </span>}
              {article.title}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 pt-px text-[11px] tabular-nums text-[var(--text-muted)]">
            {article.isSaved && (
              <Star className="h-3 w-3 fill-current text-amber-400" aria-label="Starred" />
            )}
            <time dateTime={article.publishedAt}>{formatRowDate(article.publishedAt)}</time>
          </span>
        </span>

        {density === 'comfortable' ? (
          <span className="mt-0.5 line-clamp-1 text-[12px] leading-[18px] text-[var(--text-muted)] @[400px]:line-clamp-2">
            {showSource && (
              <span className="font-medium text-[var(--text-secondary)]">{article.sourceTitle} · </span>
            )}
            {article.summary || 'No excerpt available.'}
          </span>
        ) : (
          showSource && (
            <span className="mt-0.5 block truncate text-[11px] text-[var(--text-muted)]">
              {article.sourceTitle}
            </span>
          )
        )}
      </span>
    </button>
  );
});
