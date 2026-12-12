import React, { useEffect, useState } from 'react';
import {
  CheckCheck,
  Clock,
  Keyboard,
  LayoutGrid,
  List,
  Menu,
  RefreshCw,
  Rows3,
  Search,
  Settings as SettingsIcon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/format';
import type { DateRangeFilter, SortOrder, Source, ViewMode } from '../shared/types';

export interface ToolbarProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeView: 'all' | 'unread' | 'saved';
  onSelectView: (view: 'all' | 'unread' | 'saved') => void;
  dateRange: DateRangeFilter;
  onDateRangeChange: (val: DateRangeFilter) => void;
  activeCategory: string;
  categories: string[];
  onCategoryChange: (val: string) => void;
  activeSourceId: string;
  sources: Source[];
  onSourceChange: (val: string) => void;
  sortOrder: SortOrder;
  onSortChange: (val: SortOrder) => void;
  viewMode: ViewMode;
  onViewModeChange: (val: ViewMode) => void;
  lastUpdatedAt: string | null;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onOpenMobileNav: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  canMarkVisibleRead: boolean;
  isMarkingRead: boolean;
  onMarkVisibleRead: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  searchInputRef,
  searchQuery,
  onSearchChange,
  activeView,
  onSelectView,
  dateRange,
  onDateRangeChange,
  activeCategory,
  categories,
  onCategoryChange,
  activeSourceId,
  sources,
  onSourceChange,
  sortOrder,
  onSortChange,
  viewMode,
  onViewModeChange,
  lastUpdatedAt,
  isRefreshing,
  onRefreshAll,
  onOpenMobileNav,
  onOpenSettings,
  onOpenShortcuts,
  hasActiveFilters,
  onClearFilters,
  canMarkVisibleRead,
  isMarkingRead,
  onMarkVisibleRead,
}) => {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [, setTimeTick] = useState(0);

  // Keep "Updated X ago" live without requiring manual interaction
  useEffect(() => {
    const id = window.setInterval(() => setTimeTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeSource = sources.find((s) => s.id === activeSourceId);
  const activeSecondaryFilterCount =
    (activeCategory ? 1 : 0) +
    (dateRange !== 'all' ? 1 : 0) +
    (sortOrder !== 'newest' ? 1 : 0) +
    (activeView !== 'all' ? 1 : 0);

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-2.5 lg:gap-3 lg:px-6 lg:py-3">
        {/* Mobile nav button */}
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Search input */}
        <div className="relative min-w-[140px] flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search articles, authors, or sources…"
            aria-label="Search articles"
            className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-12 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd
              className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline-block"
              aria-hidden="true"
            >
              /
            </kbd>
          )}
        </div>

        {/* Mobile Filters toggle */}
        <button
          type="button"
          onClick={() => setMobileFiltersOpen((prev) => !prev)}
          aria-expanded={mobileFiltersOpen}
          aria-label="Toggle article filters"
          className={`relative flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors md:hidden ${
            mobileFiltersOpen || activeSecondaryFilterCount > 0
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="sr-only sm:not-sr-only">Filters</span>
          {activeSecondaryFilterCount > 0 && (
            <span className="tabular-nums text-[11px] font-semibold text-[var(--accent)]">
              {activeSecondaryFilterCount}
            </span>
          )}
        </button>

        {/* Refresh status & trigger */}
        <div className="hidden items-center gap-2 text-xs text-[var(--text-secondary)] xl:flex">
          <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          <span className="whitespace-nowrap">
            Updated {formatRelativeTime(lastUpdatedAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isRefreshing}
          aria-label="Refresh all feeds"
          title="Refresh feeds"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        {/* Secondary filter & layout controls: always inline >= md, collapsible tray on mobile */}
        <div
          className={`${
            mobileFiltersOpen ? 'flex' : 'hidden'
          } w-full flex-wrap items-center gap-2.5 pt-1 md:flex md:w-auto md:pt-0`}
        >
          {/* Primary view segmented buttons */}
          <div
            className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
            role="group"
            aria-label="Article state filter"
          >
            {(['all', 'unread', 'saved'] as const).map((tab) => {
              const active = activeView === tab;
              const label = tab === 'all' ? 'All' : tab === 'unread' ? 'Unread' : 'Saved';
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSelectView(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                    active
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Category select */}
          <select
            aria-label="Filter by category"
            value={activeCategory}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Date range select */}
          <select
            aria-label="Filter by date"
            value={dateRange}
            onChange={(e) => onDateRangeChange(e.target.value as DateRangeFilter)}
            className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">Any time</option>
            <option value="today">Today</option>
            <option value="week">This week</option>
          </select>

          {/* Sort select */}
          <select
            aria-label="Sort articles"
            value={sortOrder}
            onChange={(e) => onSortChange(e.target.value as SortOrder)}
            className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="source">Source</option>
          </select>

          {/* View layout switcher */}
          <div
            className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
            role="group"
            aria-label="Article layout"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-label="Grid view"
              title="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors md:h-8 md:w-8 ${
                viewMode === 'grid'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-label="List view"
              title="List view"
              aria-pressed={viewMode === 'list'}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors md:h-8 md:w-8 ${
                viewMode === 'list'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('compact')}
              aria-label="Compact view"
              title="Compact view"
              aria-pressed={viewMode === 'compact'}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors md:h-8 md:w-8 ${
                viewMode === 'compact'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Rows3 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Shortcuts help */}
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:flex"
        >
          <Keyboard className="h-4 w-4" />
        </button>

        {/* Settings button */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Sources and settings"
          title="Sources & Settings"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <SettingsIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Quiet contextual sub-bar when filters are active or mark-read is useful */}
      {(hasActiveFilters || canMarkVisibleRead) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-secondary)] lg:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {activeSource && (
              <span>
                Source: <strong className="font-medium text-[var(--text-primary)]">{activeSource.title}</strong>
                <button
                  type="button"
                  onClick={() => onSourceChange('')}
                  className="ml-1.5 text-[var(--accent)] hover:underline"
                >
                  Clear
                </button>
              </span>
            )}
            {activeCategory && (
              <span>
                {activeSource ? '· ' : ''}Category:{' '}
                <strong className="font-medium text-[var(--text-primary)]">{activeCategory}</strong>
              </span>
            )}
            {dateRange !== 'all' && (
              <span>
                · Window:{' '}
                <strong className="font-medium text-[var(--text-primary)]">
                  {dateRange === 'today' ? 'Today' : 'This week'}
                </strong>
              </span>
            )}
            {searchQuery && (
              <span>
                · Query: <strong className="font-medium text-[var(--text-primary)]">“{searchQuery}”</strong>
              </span>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="ml-1 font-medium text-[var(--accent)] hover:underline"
              >
                Clear all filters
              </button>
            )}
          </div>

          {canMarkVisibleRead && (
            <button
              type="button"
              onClick={onMarkVisibleRead}
              disabled={isMarkingRead}
              className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark matching read
            </button>
          )}
        </div>
      )}
    </header>
  );
};
