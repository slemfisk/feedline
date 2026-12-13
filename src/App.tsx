import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';
import { ArticleList } from './components/ArticleList';
import type { ListDensity } from './components/ArticleRow';
import { IconRail } from './components/IconRail';
import { OfflineBanner } from './components/OfflineBanner';
import { ReaderPanel } from './components/ReaderPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { WelcomeTour, hasSeenTour } from './components/WelcomeTour';
import { Sidebar } from './components/Sidebar';
import {
  SourcesSettingsDrawer,
  type DrawerTab,
} from './components/SourcesSettingsDrawer';
import { ApiClientError } from './lib/api';
import { useFocusTrap } from './lib/useFocusTrap';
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
import { parseView, useMediaQuery, VIEW_LABELS, type ActiveView } from './lib/views';
import type {
  Article,
  DateRangeFilter,
  Settings,
  SortOrder,
  ThemeMode,
} from './shared/types';

const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  defaultView: 'list',
  refreshIntervalMinutes: 60,
  openLinksInNewTab: true,
  hideReadArticles: false,
  maxArticlesPerSource: 100,
  accentColor: '#8B5CF6',
  keepArticlesDays: 0,
};

const SIDEBAR_KEY = 'feedline.sidebarOpen';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export default function App() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Layout tiers: mobile < 768px (single view), tablet 768-1279px (overlay sidebar),
  // desktop >= 1280px (all four panes side by side).
  const isMobile = !useMediaQuery('(min-width: 768px)');
  const isWide = useMediaQuery('(min-width: 1280px)');

  // URL-synced filters (shareable, and preserved across reader open/close and reloads)
  const activeView: ActiveView = parseView(searchParams.get('view'));
  const activeCategory = searchParams.get('category') || '';
  const activeSourceId = searchParams.get('source') || '';
  const rawDate = searchParams.get('date');
  const dateRange: DateRangeFilter = rawDate === 'today' || rawDate === 'week' ? rawDate : 'all';
  const rawSort = searchParams.get('sort');
  const sortOrder: SortOrder = rawSort === 'oldest' || rawSort === 'source' ? rawSort : 'newest';
  const urlQuery = searchParams.get('q') || '';
  const openArticleId = searchParams.get('article') || null;

  const [searchDraft, setSearchDraft] = useState(urlQuery);
  const [dockedSidebarOpen, setDockedSidebarOpen] = useState(
    () => globalThis.localStorage?.getItem(SIDEBAR_KEY) !== 'false'
  );
  const [overlaySidebarOpen, setOverlaySidebarOpen] = useState(false);
  const [drawerState, setDrawerState] = useState<{
    tab: DrawerTab;
    focusAdd: boolean;
    showStarterPacks?: boolean;
  } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Welcome tour: shown once; waits for the first data load so targets have real content.
  const [tourOpen, setTourOpen] = useState(false);
  const [keyboardFocusedId, setKeyboardFocusedId] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<{
    type: 'info' | 'error';
    message: string;
    undoIds?: string[];
  } | null>(null);
  const [confirmMarkAllRead, setConfirmMarkAllRead] = useState(false);
  const [readerSnapshot, setReaderSnapshot] = useState<Article[] | null>(null);

  const sidebarOpen = isWide ? dockedSidebarOpen : overlaySidebarOpen;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const overlaySidebarRef = useRef<HTMLDivElement>(null);
  // Overlay sidebar (tablet/mobile) is a modal: keep Tab inside it, restore focus on close.
  useFocusTrap(overlaySidebarRef, !isWide && overlaySidebarOpen);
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
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', isDark ? '#0A111E' : '#F7F7FA');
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
          if (searchDraft.trim()) next.set('q', searchDraft.trim());
          else next.delete('q');
          return next;
        },
        { replace: true }
      );
    }, 220);
    return () => window.clearTimeout(handle);
  }, [searchDraft, urlQuery, setSearchParams]);

  const density: ListDensity = settings.defaultView === 'compact' ? 'compact' : 'comfortable';

  const effectiveReadState: 'all' | 'unread' | 'read' =
    activeView === 'unread' || (activeView === 'all' && settings.hideReadArticles)
      ? 'unread'
      : activeView === 'read'
        ? 'read'
        : 'all';

  const articleParams = useMemo(
    () => ({
      sourceId: activeSourceId || undefined,
      category: activeCategory || undefined,
      q: urlQuery || undefined,
      readState: effectiveReadState,
      savedOnly: activeView === 'saved',
      dateRange,
      sort: sortOrder,
      limit: 24,
    }),
    [activeSourceId, activeCategory, urlQuery, effectiveReadState, activeView, dateRange, sortOrder]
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

  const totalMatching = articlesQuery.data?.pages[0]?.totalCount ?? null;

  // Keep the navigation queue stable while the reader is open, even if opening marks an
  // item read and a refetch removes it from Unread / hideReadArticles lists.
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

  useEffect(() => {
    if (!openArticleId) setReaderSnapshot(null);
  }, [openArticleId]);

  const updateParams = useCallback(
    (updater: (next: URLSearchParams) => void, options?: { replace?: boolean }) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        updater(next);
        return next;
      }, options);
    },
    [setSearchParams]
  );

  // Latest values for the stable open handler below.
  const latestRef = useRef({ articles, openArticleId });
  latestRef.current = { articles, openArticleId };

  const handleOpenArticle = useCallback(
    (article: Article) => {
      const { articles: currentArticles, openArticleId: currentOpenId } = latestRef.current;
      setKeyboardFocusedId(article.id);
      setReaderSnapshot((prev) => {
        if (prev && prev.some((a) => a.id === article.id)) return prev;
        return currentArticles.length > 0 ? currentArticles : [article];
      });
      // Switching between articles replaces the history entry; opening from the list pushes
      // one, so the browser/Android back button returns to the list.
      updateParams((next) => next.set('article', article.id), { replace: Boolean(currentOpenId) });
      if (!article.isRead) {
        updateArticle.mutate(
          { id: article.id, patch: { isRead: true } },
          {
            onError: (err) => {
              showToast({
                type: 'error',
                message: err instanceof ApiClientError ? err.message : 'Could not mark article as read.',
              });
            },
          }
        );
      }
    },
    // updateArticle.mutate is stable; the rest is read from latestRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updateParams, showToast]
  );

  const handleCloseReader = useCallback(() => {
    const closingId = latestRef.current.openArticleId;
    setReaderSnapshot(null);
    updateParams((next) => next.delete('article'));
    // Return keyboard focus to the row that opened the article.
    if (closingId) {
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-article-id="${closingId}"]`)?.focus({ preventScroll: true });
      });
    }
  }, [updateParams]);

  const handleOpenDrawer = useCallback((tab: DrawerTab, focusAdd = false, showStarterPacks = false) => {
    setOverlaySidebarOpen(false);
    setDrawerState({ tab, focusAdd, showStarterPacks });
  }, []);

  const handleToggleSidebar = useCallback(() => {
    if (isWide) {
      setDockedSidebarOpen((prev) => {
        try {
          localStorage.setItem(SIDEBAR_KEY, String(!prev));
        } catch {
          // ignore storage errors
        }
        return !prev;
      });
    } else {
      setOverlaySidebarOpen((prev) => !prev);
    }
  }, [isWide]);

  const handleToggleRead = useCallback(
    (article: Article) => {
      updateArticle.mutate(
        { id: article.id, patch: { isRead: !article.isRead } },
        {
          onError: (err) => {
            showToast({
              type: 'error',
              message: err instanceof ApiClientError ? err.message : 'Could not update read status.',
            });
          },
        }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  const handleToggleSave = useCallback(
    (article: Article) => {
      updateArticle.mutate(
        { id: article.id, patch: { isSaved: !article.isSaved } },
        {
          onError: (err) => {
            showToast({
              type: 'error',
              message: err instanceof ApiClientError ? err.message : 'Could not update starred status.',
            });
          },
        }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  const handleRefreshAll = useCallback(async () => {
    setStatusToast(null);
    try {
      const res = await refreshAll.mutateAsync(true);
      const addedTotal = res.results.reduce((acc, r) => acc + r.addedCount, 0);
      const errorCount = res.results.filter((r) => r.status === 'error').length;
      if (res.refreshedCount === 0) {
        showToast({ type: 'info', message: 'Demo sources are offline samples. Add a live feed to fetch updates.' });
      } else if (errorCount > 0) {
        showToast({
          type: 'info',
          message: `Refreshed ${res.refreshedCount} sources (${addedTotal} new). ${errorCount} failed — check Sources.`,
        });
      } else {
        showToast({ type: 'info', message: `Refreshed ${res.refreshedCount} sources · ${addedTotal} new articles.` });
      }
    } catch (err) {
      showToast({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : 'Unable to refresh feeds right now.',
      });
    }
  }, [refreshAll, showToast]);

  const handleCycleTheme = useCallback(() => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const nextTheme = order[(order.indexOf(settings.theme) + 1) % order.length];
    updateSettings.mutate(
      { theme: nextTheme },
      {
        onError: (err) => {
          showToast({
            type: 'error',
            message: err instanceof ApiClientError ? err.message : 'Could not update theme.',
          });
        },
      }
    );
  }, [settings.theme, updateSettings, showToast]);

  const handleToggleDensity = useCallback(() => {
    updateSettings.mutate({ defaultView: density === 'compact' ? 'list' : 'compact' });
  }, [density, updateSettings]);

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

  // Choosing a scope from the sidebar or rail. Overlay sidebars close so the list is visible.
  const selectScope = useCallback(
    (scope: { view?: ActiveView; category?: string; sourceId?: string }) => {
      updateParams((next) => {
        if (scope.view !== undefined) {
          if (scope.view === 'all') next.delete('view');
          else next.set('view', scope.view);
        }
        if (scope.category) next.set('category', scope.category);
        else next.delete('category');
        if (scope.sourceId) next.set('source', scope.sourceId);
        else next.delete('source');
      });
      setOverlaySidebarOpen(false);
    },
    [updateParams]
  );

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
        message: err instanceof ApiClientError ? err.message : 'Could not mark articles as read.',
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
          message: err instanceof ApiClientError ? err.message : 'Could not undo mark read.',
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

  const handleFetchNextPage = useCallback(() => {
    void articlesQuery.fetchNextPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articlesQuery.fetchNextPage]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (shortcutsOpen) return setShortcutsOpen(false);
        if (drawerState) return setDrawerState(null);
        if (overlaySidebarOpen) return setOverlaySidebarOpen(false);
        if (openArticleId) return handleCloseReader();
        return;
      }

      // Shortcuts are off while typing or while a dialog/drawer/tour has focus.
      if (isEditableElement(e.target) || drawerState || shortcutsOpen || tourOpen) return;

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
      const currentIdx = currentId ? navArticles.findIndex((a) => a.id === currentId) : -1;

      if (e.key === 'j' || e.key === 'k') {
        e.preventDefault();
        const nextIdx =
          e.key === 'j'
            ? Math.min(navArticles.length - 1, currentIdx + 1)
            : currentIdx <= 0
              ? 0
              : currentIdx - 1;
        const target = navArticles[nextIdx];
        if (target) {
          setKeyboardFocusedId(target.id);
          document.querySelector(`[data-article-id="${target.id}"]`)?.scrollIntoView({ block: 'nearest' });
          if (openArticleId) handleOpenArticle(target);
        }
        return;
      }

      const selectedArticle = (currentIdx >= 0 ? navArticles[currentIdx] : null) ?? activeArticle;

      if ((e.key === 'Enter' || e.key === 'o') && selectedArticle && !openArticleId) {
        // Enter on a focused row button is handled by the button itself.
        if (e.key === 'Enter' && (e.target as HTMLElement)?.closest?.('button, a')) return;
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
    overlaySidebarOpen,
    openArticleId,
    shortcutsOpen,
    tourOpen,
  ]);

  const sources = feedsQuery.data?.sources ?? [];

  // First launch: start the welcome tour once feeds and articles have loaded, so every
  // spotlight has real content. Not shown over a deep link to an article.
  const firstLoadDone = feedsQuery.isSuccess && !articlesQuery.isLoading;
  useEffect(() => {
    if (!firstLoadDone || hasSeenTour() || openArticleId) return;
    const timer = window.setTimeout(() => setTourOpen(true), 500);
    return () => window.clearTimeout(timer);
    // Only on the first completed load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstLoadDone]);
  const categories = (feedsQuery.data?.categories ?? []).map((c) => c.name);
  const failedSources = sources.filter((s) => Boolean(s.lastError));
  const hasDemoSources = feedsQuery.data?.totals.hasDemoSources ?? false;
  const activeSource = sources.find((s) => s.id === activeSourceId);

  const hasActiveFilters = Boolean(
    activeCategory || activeSourceId || dateRange !== 'all' || urlQuery || activeView !== 'all'
  );

  const listTitle = activeSource
    ? activeSource.title
    : activeCategory
      ? activeCategory
      : VIEW_LABELS[activeView];

  const notices = (
    <>
      {statusToast && (
        <div
          role={statusToast.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[12px] ${
            statusToast.type === 'error'
              ? 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
          }`}
        >
          <span>{statusToast.message}</span>
          <span className="flex shrink-0 items-center gap-2">
            {statusToast.undoIds && statusToast.undoIds.length > 0 && (
              <button
                type="button"
                onClick={() => void handleUndoMarkRead(statusToast.undoIds!)}
                className="font-medium text-[var(--highlight)] hover:underline"
              >
                Undo
              </button>
            )}
            <button type="button" onClick={() => setStatusToast(null)} aria-label="Dismiss message" className="rounded p-0.5">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
      )}

      {confirmMarkAllRead && (
        <div
          role="alertdialog"
          aria-label="Confirm mark all articles read"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[12px] text-[var(--status-warning-text)]"
        >
          <span>Mark every unread article as read?</span>
          <span className="flex items-center gap-2">
            <button type="button" onClick={() => setConfirmMarkAllRead(false)} className="font-medium hover:underline">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void executeMarkVisibleRead()}
              disabled={markReadAll.isPending}
              className="rounded-md bg-[var(--accent)] px-2.5 py-1 font-medium text-white disabled:opacity-50"
            >
              Mark all read
            </button>
          </span>
        </div>
      )}

      {failedSources.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[12px] text-[var(--status-warning-text)]">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {failedSources.length} {failedSources.length === 1 ? 'feed has' : 'feeds have'} a fetch error.
          </span>
          <button type="button" onClick={() => handleOpenDrawer('sources')} className="shrink-0 font-medium hover:underline">
            Inspect
          </button>
        </div>
      )}

      {hasDemoSources && !activeSourceId && (
        <p className="px-1 text-[11px] text-[var(--text-muted)]">
          Includes offline demo feeds.{' '}
          <button type="button" onClick={() => handleOpenDrawer('sources', true)} className="font-medium text-[var(--highlight)] hover:underline">
            Add a live feed
          </button>{' '}
          or{' '}
          <button type="button" onClick={() => handleOpenDrawer('sources', false, true)} className="font-medium text-[var(--highlight)] hover:underline">
            pick a starter pack
          </button>
        </p>
      )}
    </>
  );

  const sidebar = (
    <Sidebar
      feedsData={feedsQuery.data}
      isLoading={feedsQuery.isLoading}
      activeView={activeView}
      activeCategory={activeCategory}
      activeSourceId={activeSourceId}
      theme={settings.theme}
      showUtilities={isMobile}
      isRefreshing={refreshAll.isPending}
      onClose={isWide ? undefined : () => setOverlaySidebarOpen(false)}
      onSelectView={(view) => selectScope({ view })}
      onSelectCategory={(category) => selectScope({ category })}
      onSelectSource={(sourceId) => selectScope({ sourceId })}
      onOpenAddSource={() => handleOpenDrawer('sources', true)}
      onOpenSettings={() => handleOpenDrawer('preferences')}
      onRefresh={() => void handleRefreshAll()}
      onCycleTheme={handleCycleTheme}
    />
  );

  const reader = (
    <ReaderPanel
      article={activeArticle}
      isLoadingBody={Boolean(
        activeArticle && !activeArticle.contentHtml && directArticleQuery.isLoading
      )}
      openLinksInNewTab={settings.openLinksInNewTab}
      hasPrev={activeArticleIndex > 0}
      hasNext={activeArticleIndex >= 0 && activeArticleIndex < navArticles.length - 1}
      backLabel={isMobile ? listTitle : undefined}
      onPrev={() => {
        if (activeArticleIndex > 0) handleOpenArticle(navArticles[activeArticleIndex - 1]);
      }}
      onNext={() => {
        if (activeArticleIndex >= 0 && activeArticleIndex < navArticles.length - 1) {
          handleOpenArticle(navArticles[activeArticleIndex + 1]);
        }
      }}
      onClose={handleCloseReader}
      onToggleRead={handleToggleRead}
      onToggleSave={handleToggleSave}
    />
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-rail)] text-[var(--text-primary)]">
        <IconRail
          activeView={activeView}
          hasScope={Boolean(activeCategory || activeSourceId)}
          sidebarOpen={sidebarOpen}
          theme={settings.theme}
          isRefreshing={refreshAll.isPending}
          onToggleSidebar={handleToggleSidebar}
          onSelectView={(view) => selectScope({ view })}
          onAddSource={() => handleOpenDrawer('sources', true)}
          onRefresh={() => void handleRefreshAll()}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onCycleTheme={handleCycleTheme}
          onOpenSettings={() => handleOpenDrawer('preferences')}
        />

        {/* Desktop: docked feed sidebar */}
        {isWide && dockedSidebarOpen && (
          <aside data-tour="feeds" className="w-[236px] shrink-0 border-r border-[var(--border-subtle)]">{sidebar}</aside>
        )}

        {/* Tablet: overlay beside the rail. Mobile: a full-screen "Feeds" view. */}
        {!isWide && overlaySidebarOpen && (
          <div ref={overlaySidebarRef} className="fixed inset-0 z-40 flex md:left-[52px]" role="dialog" aria-modal="true" aria-label="Feeds">
            <aside className="relative z-10 h-full w-full border-r border-[var(--border-subtle)] shadow-2xl md:w-[280px]">
              {sidebar}
            </aside>
            <div className="hidden flex-1 bg-black/50 md:block" onClick={() => setOverlaySidebarOpen(false)} aria-hidden="true" />
          </div>
        )}

        <div className="flex min-w-0 flex-1">
          <div data-tour="list" className={isMobile ? 'w-full' : 'w-[clamp(320px,33vw,460px)] shrink-0'}>
            <ArticleList
              title={listTitle}
              totalCount={totalMatching}
              articles={articles}
              isLoading={articlesQuery.isLoading}
              isError={articlesQuery.isError}
              hasNextPage={Boolean(articlesQuery.hasNextPage)}
              isFetchingNextPage={articlesQuery.isFetchingNextPage}
              hasAnySources={feedsQuery.isLoading || sources.length > 0}
              selectedId={openArticleId}
              keyboardFocusedId={keyboardFocusedId}
              showSource={!activeSourceId}
              density={density}
              activeView={activeView}
              sortOrder={sortOrder}
              dateRange={dateRange}
              searchQuery={searchDraft}
              searchInputRef={searchInputRef}
              hasActiveFilters={hasActiveFilters}
              canMarkRead={articles.some((a) => !a.isRead)}
              isMarkingRead={markReadAll.isPending}
              notices={notices}
              onBack={isMobile ? () => setOverlaySidebarOpen(true) : undefined}
              onOpen={handleOpenArticle}
              onFetchNextPage={handleFetchNextPage}
              onRetry={() => void articlesQuery.refetch()}
              onSelectView={(view) =>
                updateParams((next) => {
                  if (view === 'all') next.delete('view');
                  else next.set('view', view);
                })
              }
              onSortChange={(val) =>
                updateParams((next) => {
                  if (val === 'newest') next.delete('sort');
                  else next.set('sort', val);
                })
              }
              onDateRangeChange={(val) =>
                updateParams((next) => {
                  if (val === 'all') next.delete('date');
                  else next.set('date', val);
                })
              }
              onSearchChange={setSearchDraft}
              onClearFilters={handleClearFilters}
              onMarkRead={handleMarkVisibleRead}
              onToggleDensity={handleToggleDensity}
              onAddSource={() => handleOpenDrawer('sources', true)}
            />
          </div>

          {/* Desktop/tablet: the reader is always present and takes the remaining width. */}
          {!isMobile && reader}
        </div>

        {/* Mobile: the reader is a full-screen view stacked over the list, so the list keeps
            its scroll position, filters and selection when you go back. */}
        {isMobile && activeArticle && <div className="fixed inset-0 z-30 flex">{reader}</div>}

        {drawerState && (
          <>
            <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setDrawerState(null)} aria-hidden="true" />
            <SourcesSettingsDrawer
              initialTab={drawerState.tab}
              focusAddInput={drawerState.focusAdd}
              showStarterPacks={drawerState.showStarterPacks}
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
          </>
        )}

        {shortcutsOpen && (
          <ShortcutsModal
            onClose={() => setShortcutsOpen(false)}
            onStartTour={() => {
              setShortcutsOpen(false);
              setDrawerState(null);
              setTourOpen(true);
            }}
          />
        )}
        {tourOpen && (
          <WelcomeTour
            onClose={() => setTourOpen(false)}
            onPickStarterPacks={
              sources.some((s) => !s.isDemo) ? undefined : () => handleOpenDrawer('sources', false, true)
            }
          />
        )}
        <OfflineBanner />
      </div>
    </MotionConfig>
  );
}
