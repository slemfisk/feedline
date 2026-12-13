import React, { useCallback, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Inbox,
  List,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Rss,
  Settings as SettingsIcon,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { VIEW_LABELS, type ActiveView } from '../lib/views';
import { explainFeedError } from '../lib/feedErrors';
import type { FeedsResponse, Source, ThemeMode } from '../shared/types';

export interface SidebarProps {
  feedsData?: FeedsResponse;
  isLoading: boolean;
  activeView: ActiveView;
  activeCategory: string;
  activeSourceId: string;
  theme: ThemeMode;
  /** Mobile/overlay: show a close button and the utility actions the rail normally holds. */
  showUtilities: boolean;
  isRefreshing: boolean;
  onClose?: () => void;
  onSelectView: (view: ActiveView) => void;
  onSelectCategory: (category: string) => void;
  onSelectSource: (sourceId: string) => void;
  onOpenAddSource: () => void;
  onOpenSettings: () => void;
  onRefresh: () => void;
  onCycleTheme: () => void;
}

const COLLAPSED_KEY = 'feedline.collapsedFolders';

function loadCollapsed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(COLLAPSED_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

const VIEW_ICONS: Record<ActiveView, React.ElementType> = {
  all: List,
  saved: Star,
  unread: Inbox,
  read: CheckCircle2,
};

function UnreadBadge({ count, active }: { count: number; active: boolean }) {
  if (count <= 0) return null;
  return (
    <span
      className={`ml-2 min-w-[22px] shrink-0 rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums ${
        active
          ? 'bg-[var(--highlight)] text-[#06202a]'
          : 'bg-[var(--accent)] text-white'
      }`}
    >
      <span className="sr-only">, </span>
      {count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

export const Sidebar: React.FC<SidebarProps> = ({
  feedsData,
  isLoading,
  activeView,
  activeCategory,
  activeSourceId,
  theme,
  showUtilities,
  isRefreshing,
  onClose,
  onSelectView,
  onSelectCategory,
  onSelectSource,
  onOpenAddSource,
  onOpenSettings,
  onRefresh,
  onCycleTheme,
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(loadCollapsed);
  const [feedsOpen, setFeedsOpen] = useState(true);

  const toggleFolder = useCallback((name: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      try {
        window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        // Storage unavailable (private mode): keep in-memory state only
      }
      return next;
    });
  }, []);

  const totals = feedsData?.totals;
  const sources = feedsData?.sources ?? [];
  const categories = feedsData?.categories ?? [];
  const hasScope = Boolean(activeCategory || activeSourceId);

  const viewCounts: Record<ActiveView, number> = {
    all: totals?.allArticles ?? 0,
    saved: totals?.savedArticles ?? 0,
    unread: totals?.unreadArticles ?? 0,
    read: Math.max(0, (totals?.allArticles ?? 0) - (totals?.unreadArticles ?? 0)),
  };

  const sourcesByCategory = new Map<string, Source[]>();
  for (const src of sources) {
    const list = sourcesByCategory.get(src.category) ?? [];
    list.push(src);
    sourcesByCategory.set(src.category, list);
  }

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  const rowBase =
    'flex w-full items-center rounded-md text-left text-[13px] transition-colors';
  const rowIdle =
    'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]';
  const rowActive =
    'bg-[var(--highlight-soft)] font-medium text-[var(--text-primary)] shadow-[inset_2px_0_0_var(--highlight)]';

  return (
    <div className="flex h-full flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Dashboard title */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => onSelectView('all')}
          className="flex items-center gap-2 rounded-md text-left"
        >
          <BrandMark className="h-5 w-5 shrink-0" />
          <span className="font-display text-[15px] font-bold uppercase tracking-[0.06em]">
            Feedline
          </span>
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feeds"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav aria-label="Feeds" className="relative flex-1 overflow-y-auto px-2.5 pb-4">
        {/* Global views */}
        <ul className="space-y-0.5">
          {(['all', 'saved', 'unread', 'read'] as const).map((view) => {
            const Icon = VIEW_ICONS[view];
            const active = !hasScope && activeView === view;
            return (
              <li key={view}>
                <button
                  type="button"
                  onClick={() => onSelectView(view)}
                  aria-current={active ? 'page' : undefined}
                  className={`${rowBase} justify-between px-2.5 py-[7px] uppercase tracking-[0.04em] ${active ? rowActive : rowIdle}`}
                >
                  <span className="flex items-center gap-2.5 text-[12px]">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {VIEW_LABELS[view]}
                  </span>
                  <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                    {viewCounts[view]}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {/* Feeds heading */}
        <div className="mt-5 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setFeedsOpen((v) => !v)}
            aria-expanded={feedsOpen}
            className={`${rowBase} justify-between px-2.5 py-1.5 text-[12px] uppercase tracking-[0.04em] text-[var(--text-secondary)] hover:text-[var(--text-primary)]`}
          >
            <span className="flex items-center gap-2.5">
              <Rss className="h-4 w-4" aria-hidden="true" />
              Feeds
            </span>
            {feedsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>

          {feedsOpen && (
            <div className="mt-1">
              {isLoading && (
                <div className="space-y-2 px-2.5 py-2" aria-label="Loading feeds">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-4 animate-pulse rounded bg-[var(--bg-elevated)]" />
                  ))}
                </div>
              )}

              {!isLoading && sources.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                  No feeds yet.{' '}
                  <button type="button" onClick={onOpenAddSource} className="font-medium text-[var(--highlight)] hover:underline">
                    Add a source
                  </button>
                </p>
              )}

              <ul className="space-y-0.5">
                {categories.map((cat) => {
                  const isCollapsed = collapsed.has(cat.name);
                  const folderActive = activeCategory === cat.name && !activeSourceId;
                  const list = sourcesByCategory.get(cat.name) ?? [];
                  const FolderIcon = isCollapsed ? Folder : FolderOpen;
                  return (
                    <li key={cat.name}>
                      <div className={`${rowBase} ${folderActive ? rowActive : rowIdle}`}>
                        <button
                          type="button"
                          onClick={() => toggleFolder(cat.name)}
                          aria-expanded={!isCollapsed}
                          aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${cat.name} folder`}
                          className="flex h-8 w-7 shrink-0 items-center justify-center rounded-md"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectCategory(cat.name)}
                          aria-current={folderActive ? 'page' : undefined}
                          className="flex min-w-0 flex-1 items-center justify-between py-1.5 pr-2.5 text-left"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FolderIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{cat.name}</span>
                          </span>
                          <UnreadBadge count={isCollapsed ? cat.unreadCount : 0} active={folderActive} />
                        </button>
                      </div>

                      {!isCollapsed && (
                        <ul className="mt-0.5 space-y-0.5">
                          {list.map((src) => {
                            const active = activeSourceId === src.id;
                            return (
                              <li key={src.id}>
                                <button
                                  type="button"
                                  onClick={() => onSelectSource(src.id)}
                                  aria-current={active ? 'page' : undefined}
                                  title={src.title}
                                  className={`${rowBase} justify-between py-1.5 pl-7 pr-2 ${active ? rowActive : rowIdle} ${
                                    src.enabled ? '' : 'opacity-60'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    {src.faviconUrl ? (
                                      <img
                                        src={src.faviconUrl}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="h-4 w-4 shrink-0 rounded-sm object-cover"
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                        }}
                                      />
                                    ) : (
                                      <Rss className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    )}
                                    <span className="truncate">{src.title}</span>
                                    {!src.enabled && <span className="sr-only"> (paused)</span>}
                                    {src.isDemo && <span className="sr-only"> (offline demo)</span>}
                                  </span>
                                  <span className="flex shrink-0 items-center">
                                    {src.lastError && (
                                      <AlertTriangle
                                        className="ml-1.5 h-3.5 w-3.5 text-amber-400"
                                        aria-label={`Feed problem: ${explainFeedError(src).title}`}
                                      />
                                    )}
<UnreadBadge count={src.unreadCount} active={active} />
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </nav>

      {/* On mobile the icon rail is hidden, so its utility actions live here. */}
      {showUtilities && (
        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3">
          <button
            type="button"
            onClick={onOpenAddSource}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs font-medium"
          >
            <Plus className="h-4 w-4" />
            Add source
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh all feeds"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Sources and settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]"
          >
            <SettingsIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCycleTheme}
            aria-label={`Theme: ${theme} (click to change)`}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]"
          >
            <ThemeIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
