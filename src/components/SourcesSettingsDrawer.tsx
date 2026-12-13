import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiClientError } from '../lib/api';
import { formatRelativeTime, getCategoryColor } from '../lib/format';
import {
  useAddFeed,
  useDeleteFeed,
  useImportOpml,
  useMaintenance,
  useRefreshFeed,
  useUpdateFeed,
  useUpdateSettings,
} from '../lib/queries';
import { usePWAInstall } from '../lib/usePWA';
import { FeedErrorNotice } from './FeedErrorNotice';
import { RulesSection } from './RulesSection';
import { StarterPacks } from './StarterPacks';
import type {
  OpmlImportResult,
  Settings,
  Source,
  ThemeMode,
  ViewMode,
} from '../shared/types';

export type DrawerTab = 'sources' | 'preferences';

export interface SourcesSettingsDrawerProps {
  initialTab: DrawerTab;
  focusAddInput?: boolean;
  /** Open with the starter packs expanded and scrolled into view. */
  showStarterPacks?: boolean;
  sources: Source[];
  categories: string[];
  settings: Settings;
  hasDemoSources: boolean;
  onSourceDeleted?: (sourceId: string) => void;
  onClose: () => void;
}

const ACCENT_PRESETS = [
  { label: 'Violet', value: '#8B5CF6' },
  { label: 'Cyan', value: '#0891B2' },
  { label: 'Indigo', value: '#6366F1' },
  { label: 'Emerald', value: '#10B981' },
  { label: 'Amber', value: '#F59E0B' },
  { label: 'Rose', value: '#F43F5E' },
];

const INTERVAL_OPTIONS = [
  { label: 'Every 15 minutes', value: 15 },
  { label: 'Every 30 minutes', value: 30 },
  { label: 'Every 1 hour', value: 60 },
  { label: 'Every 3 hours', value: 180 },
  { label: 'Every 6 hours', value: 360 },
  { label: 'Every 24 hours', value: 1440 },
];

export const SourcesSettingsDrawer: React.FC<SourcesSettingsDrawerProps> = ({
  initialTab,
  focusAddInput = false,
  showStarterPacks = false,
  sources,
  categories,
  settings,
  hasDemoSources,
  onSourceDeleted,
  onClose,
}) => {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const addUrlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab === 'sources' && focusAddInput) {
      addUrlInputRef.current?.focus();
    }
  }, [tab, focusAddInput]);

  // Add source form state
  const [feedUrlInput, setFeedUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [showTitleInput, setShowTitleInput] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(categories[0] || 'General');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(settings.refreshIntervalMinutes);
  const [addFeedback, setAddFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setIntervalMinutes(settings.refreshIntervalMinutes);
  }, [settings.refreshIntervalMinutes]);

  useEffect(() => {
    if (categories.length > 0 && selectedCategory === 'General' && !categories.includes('General')) {
      setSelectedCategory(categories[0]);
    }
  }, [categories, selectedCategory]);

  // Source editing / deleting state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editInterval, setEditInterval] = useState(60);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [refreshingSourceId, setRefreshingSourceId] = useState<string | null>(null);

  // OPML & maintenance state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [opmlResult, setOpmlResult] = useState<OpmlImportResult | null>(null);
  const [opmlError, setOpmlError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    'remove_demo' | 'clear_read' | 'clear_all' | null
  >(null);
  const [maintenanceMessage, setMaintenanceMessage] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const addFeed = useAddFeed();
  const updateFeed = useUpdateFeed();
  const deleteFeed = useDeleteFeed();
  const refreshFeed = useRefreshFeed();
  const importOpml = useImportOpml();
  const updateSettings = useUpdateSettings();
  const maintenance = useMaintenance();
  const pwa = usePWAInstall();

  const availableCategories = Array.from(
    new Set(['General', 'AI', 'Web Dev', 'Design', 'Tech News', 'Open Source', ...categories])
  );

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddFeedback(null);

    const category = creatingCategory
      ? newCategoryName.trim() || 'General'
      : selectedCategory || 'General';

    try {
      const res = await addFeed.mutateAsync({
        url: feedUrlInput.trim(),
        title: customTitle.trim() || undefined,
        category,
        refreshIntervalMinutes: intervalMinutes,
      });

      setAddFeedback({
        type: 'success',
        message: `Subscribed to "${res.source.title}" (${res.addedArticles} articles).`,
      });
      setFeedUrlInput('');
      setCustomTitle('');
      setShowTitleInput(false);
      setCreatingCategory(false);
      setNewCategoryName('');
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Could not discover or validate that feed URL.';
      setAddFeedback({ type: 'error', message: msg });
    }
  };

  const startEditing = (src: Source) => {
    setEditingId(src.id);
    setEditTitle(src.title);
    setEditCategory(src.category);
    setEditInterval(src.refreshIntervalMinutes);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (id: string) => {
    setActionError(null);
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setActionError('Source title cannot be empty.');
      return;
    }
    try {
      await updateFeed.mutateAsync({
        id,
        patch: {
          title: trimmedTitle,
          category: editCategory.trim() || 'General',
          refreshIntervalMinutes: editInterval,
        },
      });
      setEditingId(null);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Failed to update source.'
      );
    }
  };

  const handleToggleEnabled = async (src: Source) => {
    setActionError(null);
    try {
      await updateFeed.mutateAsync({
        id: src.id,
        patch: { enabled: !src.enabled },
      });
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Failed to update source status.'
      );
    }
  };

  const handleDeleteSource = async (id: string) => {
    setActionError(null);
    try {
      await deleteFeed.mutateAsync(id);
      setConfirmDeleteId(null);
      onSourceDeleted?.(id);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Failed to delete source.'
      );
    }
  };

  const handleRefreshOne = async (id: string) => {
    setActionError(null);
    setRefreshingSourceId(id);
    try {
      await refreshFeed.mutateAsync(id);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to refresh source right now.'
      );
    } finally {
      setRefreshingSourceId(null);
    }
  };

  const handleOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOpmlError(null);
    setOpmlResult(null);

    try {
      const text = await file.text();
      const result = await importOpml.mutateAsync(text);
      setOpmlResult(result);
    } catch (err) {
      setOpmlError(
        err instanceof ApiClientError ? err.message : 'Failed to import OPML file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleRunMaintenance = async (
    action: 'remove_demo' | 'clear_read' | 'clear_all' | 'restore_demo' | 'compact'
  ) => {
    setMaintenanceMessage(null);
    setActionError(null);
    try {
      const res = await maintenance.mutateAsync(action);
      setConfirmAction(null);

      if (action === 'remove_demo') {
        setMaintenanceMessage(`Removed ${res.affectedCount} demo sources and their articles.`);
      } else if (action === 'restore_demo') {
        setMaintenanceMessage('Restored built-in demo sources.');
      } else if (action === 'clear_read') {
        setMaintenanceMessage(`Removed ${res.affectedCount} read articles (saved kept).`);
      } else if (action === 'compact') {
        const mb = res.affectedCount / (1024 * 1024);
        setMaintenanceMessage(
          res.affectedCount > 0
            ? `Database compacted: freed ${mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.round(res.affectedCount / 1024)} KB`}.`
            : 'Database is already compact.'
        );
      } else {
        setMaintenanceMessage(`Removed ${res.affectedCount} non-saved articles.`);
      }
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Maintenance action failed.'
      );
    }
  };

  const handleUpdateSetting = (patch: Partial<Settings>) => {
    setActionError(null);
    updateSettings.mutate(patch, {
      onError: (err) => {
        setActionError(
          err instanceof ApiClientError ? err.message : 'Could not save preference.'
        );
      },
    });
  };

  return (
    <aside
      aria-label="Settings — Sources"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-surface)] shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:w-[400px] md:border-l md:border-[var(--border-subtle)]"
    >
      {/* Header matching reference image */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          {tab === 'sources' ? 'Settings — Sources' : 'Settings — Preferences'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close drawer"
          title="Close (Esc)"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="border-b border-[var(--border-subtle)] px-5 py-2.5">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-canvas)] p-1">
          <button
            type="button"
            onClick={() => setTab('sources')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'sources'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sources ({sources.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('preferences')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'preferences'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Preferences &amp; OPML
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {actionError && (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-2 rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-3 text-xs text-[var(--status-error-text)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="shrink-0 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {tab === 'sources' && (
          <div className="space-y-6">
            {/* Add source section matching reference layout */}
            <form onSubmit={handleAddSource} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="feedline-add-url"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Add source
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowTitleInput((prev) => !prev)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showTitleInput ? 'Hide title' : '+ Custom title'}
                  </button>
                </div>
                <input
                  ref={addUrlInputRef}
                  id="feedline-add-url"
                  type="text"
                  required
                  value={feedUrlInput}
                  onChange={(e) => setFeedUrlInput(e.target.value)}
                  placeholder="https://example.com/rss"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {showTitleInput && (
                <div>
                  <label
                    htmlFor="feedline-add-title"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Custom title
                  </label>
                  <input
                    id="feedline-add-title"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Uses feed title if blank"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="feedline-add-category"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Category
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatingCategory((prev) => !prev)}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    {creatingCategory ? 'Choose existing' : '+ New category'}
                  </button>
                </div>

                {creatingCategory ? (
                  <input
                    id="feedline-add-category"
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Engineering"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                ) : (
                  <select
                    id="feedline-add-category"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label
                  htmlFor="feedline-add-interval"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Refresh interval
                </label>
                <select
                  id="feedline-add-interval"
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {addFeedback && (
                <div
                  role={addFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                    addFeedback.type === 'success'
                      ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                      : 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-text)]'
                  }`}
                >
                  {addFeedback.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{addFeedback.message}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={addFeed.isPending}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                {addFeed.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Discovering &amp; validating…</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>Add source</span>
                  </>
                )}
              </button>
            </form>

            <StarterPacks
              defaultOpen={showStarterPacks || !sources.some((src) => !src.isDemo)}
              scrollIntoView={showStarterPacks}
            />

            {/* Your sources list right below Add source */}
            <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-5">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Your sources
              </h3>

              {sources.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-center text-xs text-[var(--text-secondary)]">
                  No feeds subscribed yet. Paste a website or feed URL above, pick a starter pack, or import OPML under Preferences.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sources.map((src) => {
                    const isEditing = editingId === src.id;
                    const isConfirmingDelete = confirmDeleteId === src.id;
                    const isRefreshingThis = refreshingSourceId === src.id;
                    const dotColor = getCategoryColor(src.category);

                    return (
                      <div
                        key={src.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: dotColor }}
                                aria-hidden="true"
                              />
                              <h4 className="truncate font-display text-sm font-semibold text-[var(--text-primary)]">
                                {src.title}
                              </h4>
                              {src.isDemo && (
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  Demo
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                              {src.feedUrl}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                              <span>{src.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{src.articleCount} articles</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatRelativeTime(src.lastFetchedAt)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={src.enabled}
                            aria-label={`${src.enabled ? 'Disable' : 'Enable'} ${src.title}`}
                            onClick={() => void handleToggleEnabled(src)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                              src.enabled ? 'bg-[var(--accent)]' : 'bg-[var(--bg-elevated)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                src.enabled ? 'translate-x-4.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>

                        {src.lastError && (
                          <FeedErrorNotice
                            source={src}
                            isRetrying={isRefreshingThis}
                            onRetry={() => void handleRefreshOne(src.id)}
                          />
                        )}

                        {isEditing && (
                          <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              aria-label="Source title"
                              className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editCategory}
                                onChange={(e) => setEditCategory(e.target.value)}
                                aria-label="Source category"
                                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                              />
                              <select
                                value={editInterval}
                                onChange={(e) => setEditInterval(Number(e.target.value))}
                                aria-label="Source refresh interval"
                                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                              >
                                {INTERVAL_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(src.id)}
                                disabled={updateFeed.isPending}
                                className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}

                        {isConfirmingDelete && (
                          <div className="mt-2.5 rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-2.5 text-xs">
                            <p className="text-[var(--text-primary)]">
                              Delete <strong>{src.title}</strong> and remove all{' '}
                              <span className="tabular-nums">{src.articleCount}</span> stored articles?
                            </p>
                            <div className="mt-2 flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSource(src.id)}
                                disabled={deleteFeed.isPending}
                                className="rounded-md bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        )}

                        {!isEditing && !isConfirmingDelete && (
                          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-xs">
                            <button
                              type="button"
                              onClick={() => void handleRefreshOne(src.id)}
                              disabled={isRefreshingThis || src.isDemo}
                              title={src.isDemo ? 'Demo sources are offline samples' : 'Refresh source now'}
                              className="flex items-center gap-1 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${isRefreshingThis ? 'animate-spin' : ''}`}
                              />
                              <span>{src.isDemo ? 'Offline sample' : 'Refresh'}</span>
                            </button>

                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => startEditing(src)}
                                className="flex items-center gap-1 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(src.id)}
                                className="flex items-center gap-1 py-1 text-[var(--status-error-text)] hover:underline"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'preferences' && (
          <div className="space-y-6">
            {/* Appearance */}
            <section className="space-y-3">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Appearance
              </h3>

              <div>
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Theme
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--bg-canvas)] p-1">
                  {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleUpdateSetting({ theme: mode })}
                      className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors ${
                        settings.theme === mode
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Accent color
                </span>
                <div className="mt-2 flex items-center gap-2.5">
                  {ACCENT_PRESETS.map((preset) => {
                    const active =
                      settings.accentColor.toLowerCase() === preset.value.toLowerCase();
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => handleUpdateSetting({ accentColor: preset.value })}
                        aria-label={`Set accent color to ${preset.label}`}
                        title={preset.label}
                        className={`h-8 w-8 rounded-full transition-transform ${
                          active
                            ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.value }}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  List density
                </span>
                {/* 'grid' is a legacy value from the old card layout; it shows as Comfortable. */}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg bg-[var(--bg-canvas)] p-1">
                  {([
                    { mode: 'list', label: 'Comfortable' },
                    { mode: 'compact', label: 'Compact' },
                  ] as Array<{ mode: ViewMode; label: string }>).map(({ mode, label }) => {
                    const active =
                      mode === 'compact'
                        ? settings.defaultView === 'compact'
                        : settings.defaultView !== 'compact';
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleUpdateSetting({ defaultView: mode })}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Reading & Refresh preferences */}
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Reading &amp; Refresh
              </h3>

              <label className="flex items-center justify-between gap-3 py-1">
                <span className="text-sm text-[var(--text-primary)]">
                  Hide read articles by default
                </span>
                <input
                  type="checkbox"
                  checked={settings.hideReadArticles}
                  onChange={(e) =>
                    handleUpdateSetting({ hideReadArticles: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 py-1">
                <span className="text-sm text-[var(--text-primary)]">
                  Open external links in new tab
                </span>
                <input
                  type="checkbox"
                  checked={settings.openLinksInNewTab}
                  onChange={(e) =>
                    handleUpdateSetting({ openLinksInNewTab: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="settings-refresh-interval"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Default interval
                  </label>
                  <select
                    id="settings-refresh-interval"
                    value={settings.refreshIntervalMinutes}
                    onChange={(e) =>
                      handleUpdateSetting({
                        refreshIntervalMinutes: Number(e.target.value),
                      })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-xs text-[var(--text-primary)]"
                  >
                    {INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settings-max-articles"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cap per source
                  </label>
                  <select
                    id="settings-max-articles"
                    value={settings.maxArticlesPerSource}
                    onChange={(e) =>
                      handleUpdateSetting({
                        maxArticlesPerSource: Number(e.target.value),
                      })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-xs text-[var(--text-primary)]"
                  >
                    {[50, 100, 200, 350, 500].map((cap) => (
                      <option key={cap} value={cap}>
                        {cap} articles
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-keep-days"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Keep articles
                </label>
                <select
                  id="settings-keep-days"
                  aria-describedby="settings-keep-days-hint"
                  value={settings.keepArticlesDays}
                  onChange={(e) => handleUpdateSetting({ keepArticlesDays: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-xs text-[var(--text-primary)]"
                >
                  {[
                    { value: 0, label: 'Forever' },
                    { value: 7, label: '1 week' },
                    { value: 14, label: '2 weeks' },
                    { value: 30, label: '30 days' },
                    { value: 90, label: '90 days' },
                    { value: 365, label: '1 year' },
                  ].map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p id="settings-keep-days-hint" className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Older articles are removed automatically. Starred articles are always kept.
                </p>
              </div>
            </section>

            <RulesSection sources={sources} />

            {/* OPML Import & Export */}
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                OPML Import &amp; Export
              </h3>

              <input
                ref={fileInputRef}
                type="file"
                accept=".opml,.xml,text/xml,application/xml"
                onChange={handleOpmlFile}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importOpml.isPending}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
                >
                  {importOpml.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>Import OPML</span>
                </button>

                <a
                  href="/api/export/opml"
                  download="feedline-subscriptions.opml"
                  className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export OPML</span>
                </a>
              </div>

              {opmlError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-2.5 text-xs text-[var(--status-error-text)]"
                >
                  {opmlError}
                </p>
              )}

              {opmlResult && (
                <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs">
                  <p className="font-medium text-[var(--text-primary)]">
                    OPML import finished:
                  </p>
                  <p className="font-medium text-[var(--status-success-text)] tabular-nums">
                    Added: {opmlResult.added.length}
                  </p>
                  <p className="text-[var(--text-secondary)] tabular-nums">
                    Skipped (already subscribed): {opmlResult.skipped.length}
                  </p>
                  {Boolean(opmlResult.truncatedCount && opmlResult.truncatedCount > 0) && (
                    <p className="text-[var(--status-warning-text)] tabular-nums">
                      Not imported (100-feed limit per file): {opmlResult.truncatedCount}
                    </p>
                  )}
                  {opmlResult.failed.length > 0 && (
                    <div className="pt-1 text-[var(--status-error-text)]">
                      <p className="tabular-nums">Failed: {opmlResult.failed.length}</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                        {opmlResult.failed.slice(0, 5).map((f) => (
                          <li key={f.feedUrl}>
                            {f.title}: {f.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Offline App / PWA Install */}
            {!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
              <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-5">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Offline App
                </h3>
                {pwa.isInstallable ? (
                  <button
                    type="button"
                    onClick={() => void pwa.install()}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Install Feedline for offline reading</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowIosGuide((prev) => !prev)}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Install on iPhone / iPad</span>
                  </button>
                )}
                {showIosGuide && (
                  <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-xs text-[var(--text-secondary)]">
                    Tap Safari’s Share button, then choose Add to Home Screen for offline access.
                  </p>
                )}
              </section>
            )}

            {/* Data Maintenance (Destructive Actions Separated) */}
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Data Maintenance
              </h3>

              {maintenanceMessage && (
                <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-xs text-[var(--text-secondary)]">
                  {maintenanceMessage}
                </p>
              )}

              <div className="space-y-2">
                {hasDemoSources ? (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('remove_demo')}
                    className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <span>Remove demo sources &amp; sample articles</span>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRunMaintenance('restore_demo')}
                    disabled={maintenance.isPending}
                    className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <span>Restore offline demo sources</span>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmAction('clear_read')}
                  className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <span>Remove read articles (keeps saved)</span>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => void handleRunMaintenance('compact')}
                  disabled={maintenance.isPending}
                  title="Reclaim disk space left by removed articles"
                  className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <span>Compact database</span>
                  <Archive className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmAction('clear_all')}
                  className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 text-xs text-[var(--status-error-text)] hover:opacity-90"
                >
                  <span>Remove all stored non-saved articles</span>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {confirmAction && (
                <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-3 text-xs">
                  <p className="text-[var(--text-primary)]">
                    {confirmAction === 'remove_demo'
                      ? 'This will remove all built-in demo sources and demo articles. Your added subscriptions will stay.'
                      : confirmAction === 'clear_read'
                        ? "This will delete all read articles from local storage while keeping your saved articles. They won't come back on the next refresh."
                        : 'This will delete all stored articles across every source (saved articles are preserved).'}
                  </p>
                  <div className="mt-2.5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="rounded-md px-2.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={maintenance.isPending}
                      onClick={() => void handleRunMaintenance(confirmAction)}
                      className="rounded-md bg-rose-600 px-3 py-1 font-medium text-white hover:bg-rose-500"
                    >
                      Confirm removal
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
