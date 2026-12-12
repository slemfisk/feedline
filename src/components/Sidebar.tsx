import React, { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Inbox,
  Layers,
  Monitor,
  Moon,
  Plus,
  Settings as SettingsIcon,
  Sun,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { getCategoryColor } from '../lib/format';
import type { FeedsResponse, ThemeMode } from '../shared/types';

export interface SidebarProps {
  feedsData?: FeedsResponse;
  activeView: 'all' | 'unread' | 'saved';
  activeCategory: string;
  activeSourceId: string;
  theme: ThemeMode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: 'all' | 'unread' | 'saved') => void;
  onSelectCategory: (category: string) => void;
  onSelectSource: (sourceId: string) => void;
  onOpenAddSource: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  feedsData,
  activeView,
  activeCategory,
  activeSourceId,
  theme,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onSelectCategory,
  onSelectSource,
  onOpenAddSource,
  onOpenSettings,
  onCycleTheme,
}) => {
  const [categoriesOpen, setCategoriesOpen] = useState(true);
  const [sourcesOpen, setSourcesOpen] = useState(true);

  const totals = feedsData?.totals;
  const categories = feedsData?.categories || [];
  const sources = feedsData?.sources || [];

  const isAllActive = activeView === 'all' && !activeCategory && !activeSourceId;
  const isUnreadActive = activeView === 'unread' && !activeCategory && !activeSourceId;
  const isSavedActive = activeView === 'saved' && !activeCategory && !activeSourceId;

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const themeLabel =
    theme === 'dark' ? 'Dark theme' : theme === 'light' ? 'Light theme' : 'System theme';

  const navContent = (
    <div className="flex h-full flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-4">
        <button
          type="button"
          onClick={() => {
            onSelectView('all');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-left transition-colors hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <BrandMark className="h-6 w-6 shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">
            Feedline
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable navigation sections */}
      <nav aria-label="Feed navigation" className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              onSelectView('all');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              isAllActive
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5 whitespace-nowrap">
              <Layers className="h-4 w-4 shrink-0" />
              All Articles
            </span>
            <span
              className={`tabular-nums text-xs ${
                isAllActive ? 'text-white/90' : 'text-[var(--text-muted)]'
              }`}
            >
              {totals?.allArticles ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('unread');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              isUnreadActive
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5 whitespace-nowrap">
              <Inbox className="h-4 w-4 shrink-0" />
              Unread
            </span>
            <span
              className={`tabular-nums text-xs ${
                isUnreadActive ? 'text-white/90' : 'text-[var(--text-muted)]'
              }`}
            >
              {totals?.unreadArticles ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('saved');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              isSavedActive
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5 whitespace-nowrap">
              <Bookmark className="h-4 w-4 shrink-0" />
              Saved
            </span>
            <span
              className={`tabular-nums text-xs ${
                isSavedActive ? 'text-white/90' : 'text-[var(--text-muted)]'
              }`}
            >
              {totals?.savedArticles ?? 0}
            </span>
          </button>
        </div>

        {/* Categories */}
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setCategoriesOpen((prev) => !prev)}
            aria-expanded={categoriesOpen}
            className="flex w-full items-center justify-between px-2 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          >
            <span>Categories</span>
            {categoriesOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {categoriesOpen && (
            <div className="mt-1 space-y-0.5">
              {categories.length === 0 ? (
                <p className="px-3 py-1.5 text-xs text-[var(--text-muted)]">
                  No categories yet
                </p>
              ) : (
                categories.map((cat) => {
                  const active = activeCategory === cat.name;
                  const dotColor = getCategoryColor(cat.name);
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => {
                        onSelectCategory(active ? '' : cat.name);
                        onCloseMobile();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{cat.name}</span>
                      </span>
                      <span className="ml-2 shrink-0 tabular-nums text-xs text-[var(--text-muted)]">
                        {cat.unreadCount > 0 ? cat.unreadCount : cat.articleCount}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Sources */}
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setSourcesOpen((prev) => !prev)}
            aria-expanded={sourcesOpen}
            className="flex w-full items-center justify-between px-2 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          >
            <span>Sources</span>
            {sourcesOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {sourcesOpen && (
            <div className="mt-1 space-y-0.5">
              {sources.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  No feeds subscribed yet.
                </div>
              ) : (
                sources.map((src) => {
                  const active = activeSourceId === src.id;
                  const dotColor = getCategoryColor(src.category);
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        onSelectSource(active ? '' : src.id);
                        onCloseMobile();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      } ${!src.enabled ? 'opacity-55' : ''}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {src.faviconUrl ? (
                          <img
                            src={src.faviconUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-3.5 w-3.5 shrink-0 rounded-sm object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <span
                            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm text-[9px] font-semibold text-white"
                            style={{ backgroundColor: dotColor }}
                            aria-hidden="true"
                          >
                            {src.title.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="truncate">{src.title}</span>
                      </span>

                      <span className="ml-2 flex shrink-0 items-center gap-1.5">
                        {src.lastError && (
                          <span title={`Feed error: ${src.lastError}`} aria-label="Feed error">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                          </span>
                        )}
                        {src.isDemo && (
                          <span className="text-[10px] text-[var(--text-muted)]">Demo</span>
                        )}
                        <span className="tabular-nums text-xs text-[var(--text-muted)]">
                          {src.unreadCount}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </nav>

      {/* Bottom utility actions */}
      <div className="border-t border-[var(--border-subtle)] p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onOpenAddSource();
              onCloseMobile();
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            Add source
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            aria-label="Open sources and settings"
            title="Sources & Settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <SettingsIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            aria-label={themeLabel}
            title={themeLabel}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <ThemeIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden w-[228px] shrink-0 border-r border-[var(--border-subtle)] lg:block">
        {navContent}
      </aside>

      {/* Mobile / Tablet drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--border-subtle)] shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
