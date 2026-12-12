import React, { useState } from 'react';
import { Bookmark, Check, Circle, ExternalLink } from 'lucide-react';
import { formatRelativeTime, getCategoryColor } from '../lib/format';
import { isSafeExternalUrl } from '../lib/sanitizeClient';
import type { Article, ViewMode } from '../shared/types';

export interface ArticleCardProps {
  article: Article;
  viewMode: ViewMode;
  isSelected: boolean;
  isKeyboardFocused: boolean;
  openLinksInNewTab: boolean;
  onOpen: (article: Article) => void;
  onToggleRead: (article: Article) => void;
  onToggleSave: (article: Article) => void;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  article,
  viewMode,
  isSelected,
  isKeyboardFocused,
  openLinksInNewTab,
  onOpen,
  onToggleRead,
  onToggleSave,
}) => {
  const [imgError, setImgError] = useState(false);
  const dotColor = getCategoryColor(article.sourceCategory);
  const relativeTime = formatRelativeTime(article.publishedAt);
  const showImage = Boolean(article.imageUrl) && !imgError;
  const hasExternalLink = !article.sourceIsDemo && isSafeExternalUrl(article.link);

  const linkProps = openLinksInNewTab
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {};

  if (viewMode === 'compact') {
    return (
      <article
        data-article-id={article.id}
        className={`group flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-2.5 transition-colors ${
          isSelected
            ? 'bg-[var(--accent-soft)]'
            : isKeyboardFocused
              ? 'bg-[var(--bg-card-hover)] ring-1 ring-inset ring-[var(--accent-border)]'
              : 'hover:bg-[var(--bg-card-hover)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: article.isRead ? 'transparent' : 'var(--accent)',
              border: article.isRead ? '1px solid var(--border-strong)' : 'none',
            }}
            aria-label={article.isRead ? 'Read' : 'Unread'}
          />
          <span className="hidden w-36 shrink-0 truncate text-xs text-[var(--text-secondary)] sm:inline">
            {article.sourceTitle}
          </span>
          <span
            className={`min-w-0 flex-1 truncate text-sm ${
              article.isRead
                ? 'font-normal text-[var(--text-secondary)]'
                : 'font-medium text-[var(--text-primary)]'
            }`}
          >
            {article.title}
          </span>
          <span className="hidden shrink-0 text-xs text-[var(--text-muted)] md:inline">
            {article.sourceCategory}
          </span>
          <span className="shrink-0 tabular-nums text-xs text-[var(--text-muted)]">
            {relativeTime}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRead(article);
            }}
            aria-label={article.isRead ? 'Mark unread' : 'Mark read'}
            title={article.isRead ? 'Mark unread' : 'Mark read'}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {article.isRead ? <Circle className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(article);
            }}
            aria-label={article.isSaved ? 'Remove from saved' : 'Save article'}
            title={article.isSaved ? 'Saved' : 'Save'}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-elevated)] ${
              article.isSaved
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${article.isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>
      </article>
    );
  }

  if (viewMode === 'list') {
    return (
      <article
        data-article-id={article.id}
        className={`group flex flex-col gap-4 rounded-xl border p-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
          isSelected
            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
            : isKeyboardFocused
              ? 'border-[var(--accent-border)] bg-[var(--bg-card-hover)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: dotColor }}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-[var(--text-secondary)]">
                {article.sourceTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate text-[var(--text-muted)]">{article.sourceCategory}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums text-[var(--text-muted)]">{relativeTime}</span>
            </div>
            {!article.isRead && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                title="Unread"
                aria-label="Unread"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpen(article)}
            className="mt-2 block w-full text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <h2
              className={`font-display text-base font-semibold leading-snug text-balance ${
                article.isRead ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {article.title}
            </h2>
            {article.summary && (
              <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                {article.summary}
              </p>
            )}
          </button>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleRead(article)}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <Check className="h-3.5 w-3.5" />
              {article.isRead ? 'Mark unread' : 'Mark read'}
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(article)}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors hover:bg-[var(--bg-elevated)] ${
                article.isSaved
                  ? 'font-medium text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${article.isSaved ? 'fill-current' : ''}`} />
              {article.isSaved ? 'Saved' : 'Save'}
            </button>
            {hasExternalLink && (
              <a
                href={article.link}
                {...linkProps}
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Original
              </a>
            )}
          </div>
        </div>

        {showImage && (
          <div
            onClick={() => onOpen(article)}
            className="h-28 w-full shrink-0 cursor-pointer overflow-hidden rounded-lg border border-[var(--border-subtle)] sm:h-24 sm:w-36"
            aria-hidden="true"
          >
            <img
              src={article.imageUrl!}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          </div>
        )}
      </article>
    );
  }

  // Default Grid view matching reference layout
  return (
    <article
      data-article-id={article.id}
      className={`group flex flex-col justify-between rounded-xl border p-4 transition-colors ${
        isSelected
          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
          : isKeyboardFocused
            ? 'border-[var(--accent-border)] bg-[var(--bg-card-hover)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]'
      }`}
    >
      <div>
        {/* Unboxed top metadata row */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <span className="truncate">{article.sourceCategory}</span>
            <span className="text-[var(--text-muted)]" aria-hidden="true">
              ·
            </span>
            <span className="truncate text-[var(--text-muted)]">{article.sourceTitle}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="tabular-nums text-[var(--text-muted)]">{relativeTime}</span>
            {!article.isRead && (
              <span
                className="h-2 w-2 rounded-full bg-[var(--accent)]"
                title="Unread"
                aria-label="Unread"
              />
            )}
          </div>
        </div>

        {/* Title & concise summary */}
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="mt-2.5 block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <h2
            className={`font-display text-[16px] font-semibold leading-snug text-balance ${
              article.isRead ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {article.title}
          </h2>
          {article.summary && (
            <p
              className={`mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)] ${
                showImage ? 'line-clamp-2' : 'line-clamp-4'
              }`}
            >
              {article.summary}
            </p>
          )}
        </button>
      </div>

      <div className="mt-3.5">
        {showImage && (
          <div
            onClick={() => onOpen(article)}
            className="block w-full cursor-pointer overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            aria-hidden="true"
          >
            <img
              src={article.imageUrl!}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="aspect-[16/9] w-full object-cover transition-transform duration-200 group-hover:scale-[1.015]"
            />
          </div>
        )}

        {/* Quiet inline actions */}
        <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleRead(article)}
              aria-label={article.isRead ? 'Mark unread' : 'Mark read'}
              className="flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{article.isRead ? 'Unread' : 'Read'}</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(article)}
              aria-label={article.isSaved ? 'Remove from saved' : 'Save article'}
              className={`flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-[var(--bg-elevated)] ${
                article.isSaved
                  ? 'font-medium text-[var(--accent)]'
                  : 'hover:text-[var(--text-primary)]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${article.isSaved ? 'fill-current' : ''}`} />
              <span>{article.isSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          {hasExternalLink && (
            <a
              href={article.link}
              {...linkProps}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open original article: ${article.title}`}
              className="flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
};
