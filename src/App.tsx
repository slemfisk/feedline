import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Bookmark,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { ArticleCard } from './components/ArticleCard';
import { OfflineBanner } from './components/OfflineBanner';
import { ReaderPanel } from './components/ReaderPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import {
  SourcesSettingsDrawer,
  type DrawerTab,
} from './components/SourcesSettingsDrawer';
import { Toolbar } from './components/Toolbar';
import { ApiClientError } from './lib/api';
import {
  useArticleById,
  useArticlesInfinite,
  useFeeds,
  useMarkReadAll,
  useRefreshAllFeeds,
  useSettings,
  useUpdateArticle,
  useUpdateSettings,
} from './lib/queries';
import type {
  Article,
  DateRangeFilter,
  Settings,
  SortOrder,
  ThemeMode,
  ViewMode,
} from './shared/types';

const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  defaultView: 'grid',
  refreshIntervalMinutes: 60,
  openLinksInNewTab: true,
  hideReadArticles: false,
  maxArticlesPerSource: 100,
  accentColor: '#8B5CF6',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export default function App() {
  const [searchParams, setSearchParams] = useSearchParams();

  // URL-synced filters
  const rawView = searchParams.get('view');
  const activeView: 'all' | 'unread' | 'saved' =
    rawView === 'unread' || rawView === 'saved' ? rawView : 'all';
  const activeCategory = searchParams.get('category') || '';
  const activeSourceId = searchParams.get('source') || '';
  const rawDate = searchParams.get('date');
  const dateRange: DateRangeFilter =
    rawDate === 'today' || rawDate === 'week' ? rawDate : 'all';
  const rawSort = searchParams.get('sort');
  const sortOrder: SortOrder =
    rawSort === 'oldest' || rawSort === 'source' ? rawSort : 'newest';
  const urlQuery = searchParams.get('q') || '';
  const openArticleId = searchParams.get('article') || null;

  const [searchDraft, setSearchDraft] = useState(urlQuery);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [drawerState, setDrawerState] = useState<{
    tab: DrawerTab;
    focusAdd: boolean;
  } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [keyboardFocusedId, setKeyboardFocusedId] = useState<string | null>(null);
  const [viewModeOverride, setViewModeOverride] = useState<ViewMode | null>(null);
  const [statusToast, setStatusToast] = useState<{
    type: 'info' | 'error';
    message: string;
    undoIds?: string[];
  } | null>(null);
  const [confirmMarkAllRead, setConfirmMarkAllRead] = useState(false);
  const [readerSnapshot, setReaderSnapshot] = useState<Article[] | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (toast: { type: 'info' | 'error'; message: string; undoIds?: string[] }, durationMs = 6000) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setStatusToast(toast);
      toastTimerRef.current = window.setTimeout(() => {
        setStatusToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  const feedsQuery = useFeeds();
  const settingsQuery = useSettings();
  const settings = settingsQuery.data ?? DEFAULT_SETTINGS;

  // Apply theme and accent color to documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', settings.accentColor || '#8B5CF6');

    const applyMode = (isDark: boolean) => {
      root.classList.toggle('dark', isDark);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', isDark ? '#0B0B0F' : '#F7F7FA');
      }
    };

    if (settings.theme === 'system') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      applyMode(mql.matches);
      const handler = (e: MediaQueryListEvent) => applyMode(e.matches);
      mql.addEventListener('change', handler);
      return () => mql.removeEventListener('change', handler);
    }

    applyMode(settings.theme === 'dark');
  }, [settings.theme, settings.accentColor]);

  // Keep search input synced when URL changes via navigation
  useEffect(() => {
    setSearchDraft(urlQuery);
  }, [urlQuery]);

  // Debounce search query -> URL parameter
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (searchDraft === urlQuery) return;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (searchDraft.trim()) {
            next.set('q', searchDraft.trim());
          } else {
            next.delete('q');
          }
          return next;
        },
        { replace: true }
      );
    }, 220);
    return () => window.clearTimeout(handle);
  }, [searchDraft, urlQuery, setSearchParams]);

  const effectiveViewMode = viewModeOverride ?? settings.defaultView;

  const effectiveReadState =
    activeView === 'unread' || (activeView === 'all' && settings.hideReadArticles)
      ? 'unread'
      : 'all';

  const articleParams = useMemo(
    () => ({
      sourceId: activeSourceId || undefined,
      category: activeCategory || undefined,
      q: urlQuery || undefined,
      readState: effectiveReadState as 'all' | 'unread' | 'read',
      savedOnly: activeView === 'saved',
      dateRange,
      sort: sortOrder,
      limit: 24,
    }),
    [
      activeSourceId,
      activeCategory,
      urlQuery,
      effectiveReadState,
      activeView,
      dateRange,
      sortOrder,
    ]
  );

  const articlesQuery = useArticlesInfinite(articleParams);
  const directArticleQuery = useArticleById(openArticleId);

  const updateArticle = useUpdateArticle();
  const markReadAll = useMarkReadAll();
  const refreshAll = useRefreshAllFeeds();
  const updateSettings = useUpdateSettings();

  const articles = useMemo(
    () => articlesQuery.data?.pages.flatMap((p) => p.articles) ?? [],
    [articlesQuery.data]
  );

  const totalMatching = articlesQuery.data?.pages[0]?.totalCount ?? 0;

  // Keep navigation queue stable while the reader is open even if opening marks an item read and removes it from Unread/hideReadArticles
  const navArticles = useMemo(() => {
    if (!openArticleId || !readerSnapshot) return articles;
    if (articles.some((a) => a.id === openArticleId)) return articles;
    const liveById = new Map(articles.map((a) => [a.id, a]));
    return readerSnapshot.map((item) => {
      if (directArticleQuery.data && directArticleQuery.data.id === item.id) {
        return directArticleQuery.data;
      }
      return liveById.get(item.id) ?? item;
    });
  }, [openArticleId, readerSnapshot, articles, directArticleQuery.data]);

  const activeArticle = useMemo(() => {
    if (!openArticleId) return null;
    if (directArticleQuery.data && directArticleQuery.data.id === openArticleId) {
      return directArticleQuery.data;
    }
    return (
      articles.find((a) => a.id === openArticleId) ??
      readerSnapshot?.find((a) => a.id === openArticleId) ??
      null
    );
  }, [openArticleId, directArticleQuery.data, articles, readerSnapshot]);

  const activeArticleIndex = useMemo(() => {
    if (!openArticleId) return -1;
    return navArticles.findIndex((a) => a.id === openArticleId);
  }, [navArticles, openArticleId]);

  // Clear reader snapshot once reader closes
  useEffect(() => {
    if (!openArticleId) {
      setReaderSnapshot(null);
    }
  }, [openArticleId]);

  const updateParams = useCallback(
    (updater: (next: URLSearchParams) => void) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        updater(next);
        return next;
      });
    },
    [setSearchParams]
  );

  const handleOpenArticle = useCallback(
    (article: Article) => {
      setDrawerState(null); // Reader and drawer are mutually exclusive
      setKeyboardFocusedId(article.id);
      setReaderSnapshot((prev) => {
        if (prev && prev.some((a) => a.id === article.id)) {
          return prev;
        }
        return articles.length > 0 ? articles : [article];
      });
      updateParams((next) => {
        next.set('article', article.id);
      });
      if (!article.isRead) {
        updateArticle.mutate(
          { id: article.id, patch: { isRead: true } },
          {
            onError: (err) => {
              showToast({
                type: 'error',
                message:
                  err instanceof ApiClientError
                    ? err.message
                    : 'Could not mark article as read.',
              });
            },
          }
        );
      }
    },
    [articles, updateParams, updateArticle, showToast]
  );

  const handleCloseReader = useCallback(() => {
    setReaderSnapshot(null);
    updateParams((next) => {
      next.delete('article');
    });
  }, [updateParams]);

  const handleOpenDrawer = useCallback(
    (tab: DrawerTab, focusAdd = false) => {
      // Mutually exclusive with Reader
      setReaderSnapshot(null);
      updateParams((next) => {
        next.delete('article');
      });
      setDrawerState({ tab, focusAdd });
    },
    [updateParams]
  );

  const handleToggleRead = useCallback(
    (article: Article) => {
      updateArticle.mutate(
        {
          id: article.id,
          patch: { isRead: !article.isRead },
        },
        {
          onError: (err) => {
            showToast({
              type: 'error',
              message:
                err instanceof ApiClientError
                  ? err.message
                  : 'Could not update read status.',
            });
          },
        }
      );
    },
    [updateArticle, showToast]
  );

  const handleToggleSave = useCallback(
    (article: Article) => {
      updateArticle.mutate(
        {
          id: article.id,
          patch: { isSaved: !article.isSaved },
        },
        {
          onError: (err) => {
            showToast({
              type: 'error',
              message:
                err instanceof ApiClientError
                  ? err.message
                  : 'Could not update saved status.',
            });
          },
        }
      );
    },
    [updateArticle, showToast]
  );

  const handleRefreshAll = useCallback(async () => {
    setStatusToast(null);
    try {
      const res = await refreshAll.mutateAsync(true);
      const addedTotal = res.results.reduce((acc, r) => acc + r.addedCount, 0);
      const errorCount = res.results.filter((r) => r.status === 'error').length;
      if (res.refreshedCount === 0) {
        showToast({
          type: 'info',
          message: 'Demo sources are offline samples. Add a live feed to fetch updates.',
        });
      } else if (errorCount > 0) {
        showToast({
          type: 'info',
          message: `Refreshed ${res.refreshedCount} sources (${addedTotal} new). ${errorCount} failed — check Sources.`,
        });
      } else {
        showToast({
          type: 'info',
          message: `Refreshed ${res.refreshedCount} sources · ${addedTotal} new articles.`,
        });
      }
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to refresh feeds right now.',
      });
    }
  }, [refreshAll, showToast]);

  const handleCycleTheme = useCallback(() => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const idx = order.indexOf(settings.theme);
    const nextTheme = order[(idx + 1) % order.length];
    updateSettings.mutate(
      { theme: nextTheme },
      {
        onError: (err) => {
          showToast({
            type: 'error',
            message:
              err instanceof ApiClientError ? err.message : 'Could not update theme.',
          });
        },
      }
    );
  }, [settings.theme, updateSettings, showToast]);

  const handleClearFilters = useCallback(() => {
    setSearchDraft('');
    setConfirmMarkAllRead(false);
    updateParams((next) => {
      next.delete('view');
      next.delete('category');
      next.delete('source');
      next.delete('date');
      next.delete('q');
    });
  }, [updateParams]);

  const executeMarkVisibleRead = useCallback(async () => {
    setConfirmMarkAllRead(false);
    const isUnfilteredAll =
      !activeSourceId && !activeCategory && !urlQuery && activeView !== 'saved' && dateRange === 'all';
    try {
      const res = await markReadAll.mutateAsync({
        filter: {
          scope: isUnfilteredAll ? 'all' : 'filtered',
          sourceId: activeSourceId || undefined,
          category: activeCategory || undefined,
          q: urlQuery || undefined,
          savedOnly: activeView === 'saved',
          dateRange,
        },
      });
      if (res.updatedCount > 0) {
        showToast(
          {
            type: 'info',
            message: `Marked ${res.updatedCount} ${res.updatedCount === 1 ? 'article' : 'articles'} as read.`,
            undoIds: res.updatedIds.length > 0 ? res.updatedIds : undefined,
          },
          8000
        );
      }
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof ApiClientError
            ? err.message
            : 'Could not mark articles as read.',
      });
    }
  }, [markReadAll, activeSourceId, activeCategory, urlQuery, activeView, dateRange, showToast]);

  const handleUndoMarkRead = useCallback(
    async (ids: string[]) => {
      setStatusToast(null);
      try {
        await markReadAll.mutateAsync({ articleIds: ids, isRead: false });
        showToast({
          type: 'info',
          message: `Restored ${ids.length} ${ids.length === 1 ? 'article' : 'articles'} to unread.`,
        });
      } catch (err) {
        showToast({
          type: 'error',
          message:
            err instanceof ApiClientError ? err.message : 'Could not undo mark read.',
        });
      }
    },
    [markReadAll, showToast]
  );

  const handleMarkVisibleRead = useCallback(() => {
    const isUnfilteredAll =
      !activeSourceId && !activeCategory && !urlQuery && activeView !== 'saved' && dateRange === 'all';
    if (isUnfilteredAll) {
      setConfirmMarkAllRead(true);
      return;
    }
    void executeMarkVisibleRead();
  }, [activeSourceId, activeCategory, urlQuery, activeView, dateRange, executeMarkVisibleRead]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (drawerState) {
          setDrawerState(null);
          return;
        }
        if (openArticleId) {
          handleCloseReader();
          return;
        }
        if (mobileNavOpen) {
          setMobileNavOpen(false);
          return;
        }
        return;
      }

      if (isEditableElement(e.target)) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (navArticles.length === 0) return;

      const currentId = openArticleId || keyboardFocusedId;
      const currentIdx = currentId
        ? navArticles.findIndex((a) => a.id === currentId)
        : -1;

      if (e.key === 'j') {
        e.preventDefault();
        const nextIdx = Math.min(navArticles.length - 1, currentIdx + 1);
        const target = navArticles[nextIdx];
        if (target) {
          setKeyboardFocusedId(target.id);
          document
            .querySelector(`[data-article-id="${target.id}"]`)
            ?.scrollIntoView({ block: 'nearest' });
          if (openArticleId) handleOpenArticle(target);
        }
        return;
      }

      if (e.key === 'k') {
        e.preventDefault();
        const prevIdx = currentIdx <= 0 ? 0 : currentIdx - 1;
        const target = navArticles[prevIdx];
        if (target) {
          setKeyboardFocusedId(target.id);
          document
            .querySelector(`[data-article-id="${target.id}"]`)
            ?.scrollIntoView({ block: 'nearest' });
          if (openArticleId) handleOpenArticle(target);
        }
        return;
      }

      const selectedArticle =
        (currentIdx >= 0 ? navArticles[currentIdx] : null) ?? activeArticle;

      if ((e.key === 'Enter' || e.key === 'o') && selectedArticle && !openArticleId) {
        e.preventDefault();
        handleOpenArticle(selectedArticle);
        return;
      }

      if (e.key === 'r' && selectedArticle) {
        e.preventDefault();
        handleToggleRead(selectedArticle);
        return;
      }

      if (e.key === 's' && selectedArticle) {
        e.preventDefault();
        handleToggleSave(selectedArticle);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    navArticles,
    activeArticle,
    drawerState,
    handleCloseReader,
    handleOpenArticle,
    handleToggleRead,
    handleToggleSave,
    keyboardFocusedId,
    mobileNavOpen,
    openArticleId,
    shortcutsOpen,
  ]);

  const sources = feedsQuery.data?.sources ?? [];
  const categories = (feedsQuery.data?.categories ?? []).map((c) => c.name);
  const failedSources = sources.filter((s) => Boolean(s.lastError));
  const hasDemoSources = feedsQuery.data?.totals.hasDemoSources ?? false;

  const hasActiveFilters = Boolean(
    activeCategory || activeSourceId || dateRange !== 'all' || urlQuery || activeView !== 'all'
  );

  const canMarkVisibleRead = articles.some((a) => !a.isRead);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        {/* Left Navigation Sidebar */}
        <Sidebar
          feedsData={feedsQuery.data}
          activeView={activeView}
          activeCategory={activeCategory}
          activeSourceId={activeSourceId}
          theme={settings.theme}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          onSelectView={(view) =>
            updateParams((next) => {
              if (view === 'all') next.delete('view');
              else next.set('view', view);
              next.delete('category');
              next.delete('source');
            })
          }
          onSelectCategory={(cat) =>
            updateParams((next) => {
              if (cat) next.set('category', cat);
              else next.delete('category');
              next.delete('source');
            })
          }
          onSelectSource={(srcId) =>
            updateParams((next) => {
              if (srcId) next.set('source', srcId);
              else next.delete('source');
              next.delete('category');
            })
          }
          onOpenAddSource={() => handleOpenDrawer('sources', true)}
          onOpenSettings={() => handleOpenDrawer('preferences')}
          onCycleTheme={handleCycleTheme}
        />

        {/* Center Main Reading Area */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Toolbar
            searchInputRef={searchInputRef}
            searchQuery={searchDraft}
            onSearchChange={setSearchDraft}
            activeView={activeView}
            onSelectView={(view) =>
              updateParams((next) => {
                if (view === 'all') next.delete('view');
                else next.set('view', view);
              })
            }
            dateRange={dateRange}
            onDateRangeChange={(val) =>
              updateParams((next) => {
                if (val === 'all') next.delete('date');
                else next.set('date', val);
              })
            }
            activeCategory={activeCategory}
            categories={categories}
            onCategoryChange={(cat) =>
              updateParams((next) => {
                if (cat) next.set('category', cat);
                else next.delete('category');
                next.delete('source');
              })
            }
            activeSourceId={activeSourceId}
            sources={sources}
            onSourceChange={(srcId) =>
              updateParams((next) => {
                if (srcId) next.set('source', srcId);
                else next.delete('source');
              })
            }
            sortOrder={sortOrder}
            onSortChange={(val) =>
              updateParams((next) => {
                if (val === 'newest') next.delete('sort');
                else next.set('sort', val);
              })
            }
            viewMode={effectiveViewMode}
            onViewModeChange={(mode) => {
              setViewModeOverride(mode);
              updateSettings.mutate({ defaultView: mode });
            }}
            lastUpdatedAt={feedsQuery.data?.totals.lastUpdatedAt ?? null}
            isRefreshing={refreshAll.isPending}
            onRefreshAll={() => void handleRefreshAll()}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onOpenSettings={() => handleOpenDrawer('sources')}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={handleClearFilters}
            canMarkVisibleRead={canMarkVisibleRead}
            isMarkingRead={markReadAll.isPending}
            onMarkVisibleRead={handleMarkVisibleRead}
          />

          <main className="flex-1 overflow-y-auto px-4 py-5 lg:px-6">
            <div className="mx-auto max-w-[1360px] space-y-4">
              {/* Quiet status & error notices */}
              {statusToast && (
                <div
                  role={statusToast.type === 'error' ? 'alert' : 'status'}
                  aria-live="polite"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                    statusToast.type === 'error'
                      ? 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span>{statusToast.message}</span>
                  {statusToast.undoIds && statusToast.undoIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleUndoMarkRead(statusToast.undoIds!)}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      Undo
                    </button>
                  )}
                </div>
              )}

              {confirmMarkAllRead && (
                <div
                  role="alertdialog"
                  aria-label="Confirm mark all articles read"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning-text)]"
                >
                  <span>Mark all unread articles across every source as read?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmMarkAllRead(false)}
                      className="rounded-md px-2.5 py-1 font-medium hover:underline"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void executeMarkVisibleRead()}
                      disabled={markReadAll.isPending}
                      className="rounded-md bg-[var(--accent)] px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      Mark all read
                    </button>
                  </div>
                </div>
              )}

              {hasDemoSources && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
                  <span>
                    Showing built-in offline demo feeds alongside any subscriptions you add.
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenDrawer('sources', true)}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      Add live feed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenDrawer('preferences')}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Manage in Settings
                    </button>
                  </div>
                </div>
              )}

              {failedSources.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2 text-xs text-[var(--status-warning-text)]">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {failedSources.length}{' '}
                      {failedSources.length === 1 ? 'source has' : 'sources have'} a fetch
                      error ({failedSources[0].title}). Other feeds continue normally.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenDrawer('sources')}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    Inspect sources
                  </button>
                </div>
              )}

              {/* Loading Skeletons */}
              {articlesQuery.isLoading && (
                <div
                  className={
                    effectiveViewMode === 'grid'
                      ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
                      : 'space-y-3'
                  }
                  aria-label="Loading articles"
                >
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-56 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"
                    >
                      <div className="h-3 w-32 rounded bg-[var(--bg-elevated)]" />
                      <div className="mt-4 h-5 w-4/5 rounded bg-[var(--bg-elevated)]" />
                      <div className="mt-2 h-3.5 w-full rounded bg-[var(--bg-elevated)]" />
                      <div className="mt-6 h-24 w-full rounded-lg bg-[var(--bg-elevated)]" />
                    </div>
                  ))}
                </div>
              )}

              {/* API Error State */}
              {articlesQuery.isError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Could not load stored articles.
                  </p>
                  <button
                    type="button"
                    onClick={() => void articlesQuery.refetch()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              )}

              {/* Empty State: No sources at all */}
              {!articlesQuery.isLoading &&
                !articlesQuery.isError &&
                sources.length === 0 && (
                  <div className="mx-auto my-12 max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Inbox className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
                      Your reading desk is empty
                    </h2>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      Subscribe to an RSS, Atom, or JSON feed, or import an OPML subscription list to start reading.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenDrawer('sources', true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
                      >
                        <Plus className="h-4 w-4" />
                        Add source
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenDrawer('preferences')}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-sm font-medium text-[var(--text-primary)]"
                      >
                        Import OPML
                      </button>
                    </div>
                  </div>
                )}

              {/* Empty State: Sources exist, but filters match nothing */}
              {!articlesQuery.isLoading &&
                !articlesQuery.isError &&
                sources.length > 0 &&
                articles.length === 0 && (
                  <div className="mx-auto my-12 max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                      {activeView === 'saved' ? (
                        <Bookmark className="h-5 w-5" />
                      ) : (
                        <SearchX className="h-5 w-5" />
                      )}
                    </div>
                    <h2 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
                      {activeView === 'saved'
                        ? 'No saved articles yet'
                        : activeView === 'unread'
                          ? 'Everything is caught up'
                          : 'No matching articles'}
                    </h2>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      {activeView === 'saved'
                        ? 'Bookmark any article from the grid or reader to keep it here.'
                        : hasActiveFilters
                          ? 'Try clearing your search query or adjusting the active category, date, or read filters.'
                          : 'Refresh your sources to check for new posts.'}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleClearFilters}
                        className="mt-5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}

              {/* Populated Articles List / Grid / Compact */}
              {articles.length > 0 && (
                <>
                  <div
                    className={
                      effectiveViewMode === 'grid'
                        ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
                        : effectiveViewMode === 'list'
                          ? 'space-y-3'
                          : 'overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]'
                    }
                  >
                    {articles.map((article) => (
                      <ArticleCard
                        key={article.id}
                        article={article}
                        viewMode={effectiveViewMode}
                        isSelected={openArticleId === article.id}
                        isKeyboardFocused={keyboardFocusedId === article.id}
                        openLinksInNewTab={settings.openLinksInNewTab}
                        onOpen={handleOpenArticle}
                        onToggleRead={handleToggleRead}
                        onToggleSave={handleToggleSave}
                      />
                    ))}
                  </div>

                  {/* Pagination Footer */}
                  <div className="flex items-center justify-between pt-2 pb-6 text-xs text-[var(--text-muted)]">
                    <span className="tabular-nums">
                      Showing {articles.length} of {totalMatching} articles
                    </span>

                    {articlesQuery.hasNextPage && (
                      <button
                        type="button"
                        onClick={() => void articlesQuery.fetchNextPage()}
                        disabled={articlesQuery.isFetchingNextPage}
                        className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                      >
                        {articlesQuery.isFetchingNextPage && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>Load more</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </main>
        </div>

        {/* Right Panel: Reader OR Sources & Settings Drawer (Mutually Exclusive) */}
        <AnimatePresence mode="wait">
          {activeArticle && !drawerState && (
            <motion.div
              key="reader-panel"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              <ReaderPanel
                article={activeArticle}
                isLoadingBody={Boolean(
                  openArticleId && !activeArticle.contentHtml && directArticleQuery.isLoading
                )}
                openLinksInNewTab={settings.openLinksInNewTab}
                hasPrev={activeArticleIndex > 0}
                hasNext={
                  activeArticleIndex >= 0 && activeArticleIndex < navArticles.length - 1
                }
                onPrev={() => {
                  if (activeArticleIndex > 0) {
                    handleOpenArticle(navArticles[activeArticleIndex - 1]);
                  }
                }}
                onNext={() => {
                  if (
                    activeArticleIndex >= 0 &&
                    activeArticleIndex < navArticles.length - 1
                  ) {
                    handleOpenArticle(navArticles[activeArticleIndex + 1]);
                  }
                }}
                onClose={handleCloseReader}
                onToggleRead={handleToggleRead}
                onToggleSave={handleToggleSave}
              />
            </motion.div>
          )}

          {drawerState && (
            <motion.div
              key="settings-drawer"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              <SourcesSettingsDrawer
                initialTab={drawerState.tab}
                focusAddInput={drawerState.focusAdd}
                sources={sources}
                categories={categories}
                settings={settings}
                hasDemoSources={hasDemoSources}
                onSourceDeleted={(deletedId) => {
                  if (activeSourceId === deletedId) {
                    updateParams((next) => {
                      next.delete('source');
                      next.delete('article');
                    });
                  }
                }}
                onClose={() => setDrawerState(null)}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
        <OfflineBanner />
      </div>
    </MotionConfig>
  );
}
