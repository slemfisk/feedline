import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LoaderCircle, Sparkles } from 'lucide-react';
import { ApiClientError } from '../lib/api';
import { useStarterPacks, useSubscribeStarterPacks } from '../lib/queries';
import type { OpmlImportResult } from '../shared/types';

interface StarterPacksProps {
  /** Expanded by default when the user has no real (non-demo) feeds yet. */
  defaultOpen: boolean;
  /** Scroll the section into view on mount (when opened from a "pick a starter pack" link). */
  scrollIntoView?: boolean;
}

/** Topic bundles of hand-picked feeds that can be subscribed to in one click. */
export const StarterPacks: React.FC<StarterPacksProps> = ({ defaultOpen, scrollIntoView = false }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (scrollIntoView) sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [scrollIntoView]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<OpmlImportResult | null>(null);
  const packsQuery = useStarterPacks(open);
  const subscribe = useSubscribeStarterPacks();

  const packs = packsQuery.data ?? [];
  const selectedFeedCount = packs
    .filter((p) => selected.has(p.id))
    .reduce((n, p) => n + p.feeds.filter((f) => !f.subscribed).length, 0);

  const toggle = (id: string) => {
    setResult(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubscribe = () => {
    if (selected.size === 0 || subscribe.isPending) return;
    subscribe.mutate([...selected], {
      onSuccess: (res) => {
        setResult(res);
        setSelected(new Set());
      },
    });
  };

  const errorMessage = subscribe.isError
    ? subscribe.error instanceof ApiClientError
      ? subscribe.error.message
      : 'Could not add the starter packs. Try again.'
    : null;

  return (
    <section ref={sectionRef} className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="feedline-starter-packs"
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--highlight)]" aria-hidden="true" />
          Starter packs
          <span className="font-normal text-[var(--text-muted)]">: pick topics, get good feeds</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id="feedline-starter-packs" className="space-y-3">
          {packsQuery.isLoading ? (
            <p className="text-xs text-[var(--text-muted)]">Loading starter packs…</p>
          ) : packsQuery.isError ? (
            <p className="text-xs text-rose-300">Could not load starter packs.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Starter packs">
              {packs.map((pack) => {
                const remaining = pack.feeds.filter((f) => !f.subscribed).length;
                const allAdded = remaining === 0;
                const isSelected = selected.has(pack.id);
                return (
                  <li key={pack.id}>
                    <button
                      type="button"
                      onClick={() => toggle(pack.id)}
                      disabled={allAdded || subscribe.isPending}
                      aria-pressed={isSelected}
                      className={`flex h-full w-full flex-col rounded-lg border p-3 text-left transition-colors disabled:cursor-default ${
                        isSelected
                          ? 'border-[var(--highlight)] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                      } ${allAdded ? 'opacity-60' : ''}`}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">{pack.title}</span>
                        {allAdded ? (
                          <span className="text-[11px] text-[var(--text-muted)]">Added</span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 items-center justify-center rounded border ${
                              isSelected
                                ? 'border-[var(--highlight)] bg-[var(--highlight)] text-[var(--bg-canvas)]'
                                : 'border-[var(--border-strong)]'
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 text-[12px] leading-snug text-[var(--text-secondary)]">
                        {pack.description}
                      </span>
                      <span className="mt-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
                        {pack.feeds.map((f) => f.title).join(' · ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSubscribe}
              disabled={selected.size === 0 || selectedFeedCount === 0 || subscribe.isPending}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40"
            >
              {subscribe.isPending && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {subscribe.isPending
                ? `Adding ${selectedFeedCount} feeds…`
                : selectedFeedCount > 0
                  ? `Add ${selectedFeedCount} ${selectedFeedCount === 1 ? 'feed' : 'feeds'}`
                  : 'Select packs to add'}
            </button>
            <span role="status" aria-live="polite" className="text-xs text-[var(--text-secondary)]">
              {result &&
                `Added ${result.added.length} ${result.added.length === 1 ? 'feed' : 'feeds'}` +
                  (result.skipped.length ? `, ${result.skipped.length} already subscribed` : '') +
                  (result.failed.length ? `, ${result.failed.length} could not be reached` : '') +
                  '.'}
            </span>
          </div>
          {errorMessage && (
            <p role="alert" className="text-xs text-rose-300">
              {errorMessage}
            </p>
          )}
          {result && result.failed.length > 0 && (
            <ul className="space-y-0.5 text-[11px] text-[var(--text-muted)]">
              {result.failed.map((f) => (
                <li key={f.feedUrl}>
                  {f.title}: {f.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
