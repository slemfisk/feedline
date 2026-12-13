import React, { useEffect, useRef } from 'react';
import {
  ArrowDownUp,
  Bookmark,
  CheckCheck,
  ChevronLeft,
  Circle,
  Filter,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  Rows3,
  Rows4,
  Search,
  SearchX,
  Star,
  X,
} from 'lucide-react';
import { ArticleRow, type ListDensity } from './ArticleRow';
import type { ActiveView } from '../lib/views';
import type { Article, DateRangeFilter, SortOrder } from '../shared/types';

export interface ArticleListProps {
  title: string;
  totalCount: number | null;
  articles: Article[];
  isLoading: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  hasAnySources: boolean;
  selectedId: string | null;
  keyboardFocusedId: string | null;
  showSource: boolean;
  density: ListDensity;
  activeView: ActiveView;
  sortOrder: SortOrder;
  dateRange: DateRangeFilter;
  searchQuery: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  hasActiveFilters: boolean;
  canMarkRead: boolean;
  isMarkingRead: boolean;
  notices?: React.ReactNode;
  /** Mobile only: return to the feeds view. */
  onBack?: () => void;
  onOpen: (article: Article) => void;
  onFetchNextPage: () => void;
  onRetry: () => void;
  onSelectView: (view: ActiveView) => void;
  onSortChange: (sort: SortOrder) => void;
  onDateRangeChange: (range: DateRangeFilter) => void;
  onSearchChange: (q: string) => void;
  onClearFilters: () => void;
  onMarkRead: () => void;
  onToggleDensity: () => void;
  onAddSource: () => void;
}

const CHIPS: Array<{ view: ActiveView; label: string; icon: React.ElementType }> = [
  { view: 'all', label: 'All', icon: Filter },
  { view: 'unread', label: 'Unread', icon: Circle },
  { view: 'saved', label: 'Starred', icon: Star },
];

const chipBase =
  'inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors';

export const ArticleList: React.FC<ArticleListProps> = (props) => {
  const {
    title,
    totalCount,
    articles,
    isLoading,
    isError,
    hasNextPage,
    isFetchingNextPage,
    hasAnySources,
    selectedId,
    keyboardFocusedId,
    showSource,
    density,
    activeView,
    sortOrder,
    dateRange,
    searchQuery,
    searchInputRef,
    hasActiveFilters,
    canMarkRead,
    isMarkingRead,
    notices,
    onBack,
    onOpen,
    onFetchNextPage,
    onRetry,
    onSelectView,
    onSortChange,
    onDateRangeChange,
    onSearchChange,
    onClearFilters,
    onMarkRead,
    onToggleDensity,
    onAddSource,
  } = props;

  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Load the next page automatically as the end of the list scrolls into view
  // (the "Load more" button stays as a keyboard/no-IntersectionObserver fallback).
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) onFetchNextPage();
      },
      { root: scrollRef.current, rootMargin: '300px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onFetchNextPage, articles.length]);

  // Arrow/Home/End keys move focus between rows (Enter or Space opens).
  const onListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const rows = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-article-row]')
    );
    if (rows.length === 0) return;
    const idx = rows.indexOf(document.activeElement as HTMLButtonElement);
    let next = idx;
    if (e.key === 'ArrowDown') next = Math.min(rows.length - 1, idx + 1);
    if (e.key === 'ArrowUp') next = Math.max(0, idx - 1);
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = rows.length - 1;
    e.preventDefault();
    rows[next]?.focus();
  };

  const countLabel =
    totalCount === null ? '' : `${totalCount} ${totalCount === 1 ? 'article' : 'articles'}`;

  return (
    <section
      aria-label="Articles"
      className="@container flex h-full min-w-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
    >
      {/* Header: feed title, count, search, filters. Stays put while rows scroll. */}
      <header className="shrink-0 border-b border-[var(--border-subtle)] px-3 pt-3 pb-2.5 sm:px-4">
        <div className="flex items-start gap-2">
          {onBack && (
            <button
              type="button"
              data-tour="feeds-button"
              onClick={onBack}
              aria-label="Back to feeds"
              className="-ml-1 flex h-9 shrink-0 items-center gap-0.5 rounded-lg pr-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-5 w-5" />
              Feeds
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-[17px] font-semibold leading-6">{title}</h1>
            <p className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
              <span aria-live="polite">{isLoading ? 'Loading…' : countLabel}</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="font-medium text-[var(--highlight)] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canMarkRead && (
              <button
                type="button"
                onClick={onMarkRead}
                disabled={isMarkingRead}
                aria-label="Mark all matching articles read"
                title="Mark all matching articles read"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleDensity}
              aria-label={density === 'compact' ? 'Show thumbnails and excerpts' : 'Compact rows'}
              aria-pressed={density === 'compact'}
              title={density === 'compact' ? 'Comfortable rows' : 'Compact rows'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              {density === 'compact' ? <Rows3 className="h-4 w-4" /> : <Rows4 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="relative mt-2.5" data-tour="search">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search articles"
            aria-label="Search articles"
            className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-9 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--highlight)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border-subtle)] px-1 font-mono text-[10px] text-[var(--text-muted)] sm:block" aria-hidden="true">
              /
            </kbd>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1" role="group" aria-label="Filter and sort">
          {CHIPS.map(({ view, label, icon: Icon }) => {
            const active = activeView === view;
            return (
              <button
                key={view}
                type="button"
                onClick={() => onSelectView(view)}
                aria-pressed={active}
                className={`${chipBase} ${
                  active
                    ? 'border-[var(--highlight)] bg-[var(--highlight-soft)] text-[var(--highlight)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className={`h-3 w-3 ${active && view === 'saved' ? 'fill-current' : ''}`} aria-hidden="true" />
                {label}
              </button>
            );
          })}

          <label className={`${chipBase} relative border-[var(--border-subtle)] text-[var(--text-secondary)] focus-within:border-[var(--highlight)]`}>
            <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only">Sort articles</span>
            <select
              value={sortOrder}
              onChange={(e) => onSortChange(e.target.value as SortOrder)}
              className="cursor-pointer appearance-none bg-transparent pr-0.5 text-[11px] font-medium focus:outline-none"
            >
              <option value="newest">Sort: Date</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="source">Sort: Source</option>
            </select>
          </label>

          <label className={`${chipBase} border-[var(--border-subtle)] text-[var(--text-secondary)] focus-within:border-[var(--highlight)]`}>
            <span className="sr-only">Date range</span>
            <select
              value={dateRange}
              onChange={(e) => onDateRangeChange(e.target.value as DateRangeFilter)}
              className="cursor-pointer appearance-none bg-transparent text-[11px] font-medium focus:outline-none"
            >
              <option value="all">Any time</option>
              <option value="today">Today</option>
              <option value="week">This week</option>
            </select>
          </label>
        </div>
      </header>

      {/* Rows scroll independently of the header and of the reader. */}
      <div ref={scrollRef} className="relative flex-1 overflow-y-auto px-2 py-2 sm:px-3">
        {notices && <div className="mb-2 space-y-2">{notices}</div>}

        {isLoading && (
          <ul className="space-y-1.5" aria-label="Loading articles">
            {Array.from({ length: 8 }).map((_, i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                <div className="h-[52px] w-[92px] animate-pulse rounded-md bg-[var(--bg-elevated)]" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--bg-elevated)]" />
                  <div className="h-2.5 w-full animate-pulse rounded bg-[var(--bg-elevated)]" />
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-[var(--bg-elevated)]" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {isError && (
          <div role="alert" className="m-3 rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-4 text-center text-[13px]">
            <p className="font-medium text-[var(--text-primary)]">Could not load articles.</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {!isLoading && !isError && articles.length === 0 && (
          <div className="mx-auto my-10 max-w-xs px-4 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              {!hasAnySources ? <Inbox className="h-5 w-5" /> : activeView === 'saved' ? <Bookmark className="h-5 w-5" /> : <SearchX className="h-5 w-5" />}
            </div>
            <h2 className="mt-3 font-display text-[15px] font-semibold">
              {!hasAnySources
                ? 'No feeds yet'
                : activeView === 'saved'
                  ? 'No starred articles'
                  : activeView === 'unread'
                    ? 'All caught up'
                    : 'No matching articles'}
            </h2>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              {!hasAnySources
                ? 'Add an RSS, Atom or JSON feed, or import OPML.'
                : hasActiveFilters
                  ? 'Try clearing the search or filters.'
                  : 'Refresh your feeds to check for new posts.'}
            </p>
            {!hasAnySources ? (
              <button type="button" onClick={onAddSource} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
                <Plus className="h-3.5 w-3.5" />
                Add source
              </button>
            ) : (
              hasActiveFilters && (
                <button type="button" onClick={onClearFilters} className="mt-4 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
                  Clear filters
                </button>
              )
            )}
          </div>
        )}

        {articles.length > 0 && (
          <ul className="space-y-1" aria-label={`${title} articles`} onKeyDown={onListKeyDown}>
            {articles.map((article) => (
              <li key={article.id}>
                <ArticleRow
                  article={article}
                  isSelected={selectedId === article.id}
                  isKeyboardFocused={keyboardFocusedId === article.id}
                  showSource={showSource}
                  density={density}
                  onOpen={onOpen}
                />
              </li>
            ))}
          </ul>
        )}

        <div ref={sentinelRef} aria-hidden="true" />
        {hasNextPage && articles.length > 0 && (
          <div className="flex justify-center py-3">
            <button
              type="button"
              onClick={onFetchNextPage}
              disabled={isFetchingNextPage}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
            >
              {isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isFetchingNextPage ? 'Loading more…' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
