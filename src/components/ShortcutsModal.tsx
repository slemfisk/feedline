import React, { useRef } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';

const SHORTCUTS = [
  { key: '/', label: 'Focus search bar' },
  { key: 'j', label: 'Select next article' },
  { key: 'k', label: 'Select previous article' },
  { key: '↑ ↓', label: 'Move between rows in the list' },
  { key: 'Enter', label: 'Open selected article' },
  { key: 'r', label: 'Toggle read / unread' },
  { key: 's', label: 'Toggle starred' },
  { key: 'Esc', label: 'Close reader or drawer' },
  { key: '?', label: 'Show or hide this help' },
];

export const ShortcutsModal: React.FC<{ onClose: () => void; onStartTour?: () => void }> = ({
  onClose,
  onStartTour,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-heading"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-sm rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-heading" className="font-display text-base font-semibold text-[var(--text-primary)]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="mt-4 divide-y divide-[var(--border-subtle)]">
          {SHORTCUTS.map((item) => (
            <div key={item.key} className="flex items-center justify-between py-2.5 text-sm">
              <dt className="text-[var(--text-secondary)]">{item.label}</dt>
              <dd>
                <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                  {item.key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>

        {onStartTour && (
          <button
            type="button"
            onClick={onStartTour}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--highlight)] hover:underline"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Take the welcome tour again
          </button>
        )}
      </div>
    </div>
  );
};
