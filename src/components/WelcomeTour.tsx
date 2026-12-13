import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';

/** Bump the version to show the tour again to everyone after a big UI change. */
export const TOUR_STORAGE_KEY = 'feedline.tour.v1';

export function hasSeenTour(): boolean {
  try {
    return globalThis.localStorage?.getItem(TOUR_STORAGE_KEY) === 'done';
  } catch {
    return true; // storage unavailable: don't nag on every visit
  }
}

function markTourSeen(): void {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, 'done');
  } catch {
    // Storage unavailable: the tour may show again next visit
  }
}

interface TourStep {
  /** CSS selector of the element to spotlight; omitted for a centered card. */
  target?: string;
  title: string;
  body: React.ReactNode;
}

const kbd = (key: string) => (
  <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1 font-mono text-[11px]">
    {key}
  </kbd>
);

const STEPS: TourStep[] = [
  {
    title: 'Welcome to Feedline',
    body: 'A calm reader for the sites you follow: everything new in one place, no algorithm. Here’s a 30-second look around.',
  },
  {
    target: '[data-tour="feeds"]',
    title: 'Your feeds',
    body: 'Feeds are grouped in folders by category, with unread counts. Pick a feed or folder to see only its articles, or use Unread and Starred at the top.',
  },
  {
    // Mobile: feeds live behind this button instead of a sidebar.
    target: '[data-tour="feeds-button"]',
    title: 'Your feeds',
    body: 'Tap here for your feeds and folders, Starred and Unread, and to add new sites.',
  },
  {
    target: '[data-tour="list"]',
    title: 'Articles',
    body: (
      <>
        Newest first. Filter by unread, starred or date, and mark everything read in one click. Move with {kbd('j')} / {kbd('k')} and open with {kbd('Enter')}.
      </>
    ),
  },
  {
    target: '[data-tour="search"]',
    title: 'Search everything',
    body: (
      <>
        Searches titles, summaries and full article text across every feed. Press {kbd('/')} to jump here from anywhere.
      </>
    ),
  },
  {
    target: '[data-tour="reader"]',
    title: 'Read in peace',
    body: 'Articles open here. Star the ones to keep, and when a feed only sends a preview, Full Article loads the whole piece from the site.',
  },
  {
    target: '[data-tour="add-source"]',
    title: 'Add the sites you read',
    body: 'Paste any website or feed address and Feedline finds the feed. New here? Starter packs add good feeds by topic in one click.',
  },
  {
    target: '[data-tour="shortcuts"]',
    title: 'You’re all set',
    body: (
      <>
        Press {kbd('?')} any time for keyboard shortcuts, where you can also replay this tour. Rules, retention and more live in Settings.
      </>
    ),
  },
];

const CARD_WIDTH = 320;
const GAP = 14;
const PAD = 6;

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function visibleRect(selector: string): Rect | null {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/** Places the card beside the spotlight (right, left, below, above), clamped to the viewport. */
function cardPosition(rect: Rect | null, cardHeight: number): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - 24);
  if (!rect) return { width, left: (vw - width) / 2, top: Math.max(12, (vh - cardHeight) / 2) };

  const clampTop = (t: number) => Math.min(Math.max(12, t), vh - cardHeight - 12);
  const clampLeft = (l: number) => Math.min(Math.max(12, l), vw - width - 12);
  const right = rect.left + rect.width + PAD + GAP;
  const left = rect.left - PAD - GAP - width;

  if (right + width <= vw - 12) return { width, left: right, top: clampTop(rect.top) };
  if (left >= 12) return { width, left, top: clampTop(rect.top) };
  const below = rect.top + rect.height + PAD + GAP;
  if (below + cardHeight <= vh - 12) return { width, left: clampLeft(rect.left), top: below };
  const above = rect.top - PAD - GAP - cardHeight;
  if (above >= 12) return { width, left: clampLeft(rect.left), top: above };
  // Target fills the screen (e.g. the list on mobile): float the card at the bottom.
  return { width, left: clampLeft((vw - width) / 2), top: vh - cardHeight - 12 };
}

interface WelcomeTourProps {
  onClose: () => void;
  /** Shown on the last step when the user only has demo feeds. */
  onPickStarterPacks?: () => void;
}

/**
 * First-launch coach-mark tour. Steps whose target is not on screen (e.g. the sidebar on
 * mobile) are skipped. Esc or "Skip" ends it; either way it is not shown again.
 */
export const WelcomeTour: React.FC<WelcomeTourProps> = ({ onClose, onPickStarterPacks }) => {
  const steps = useMemo(
    () => STEPS.filter((s) => !s.target || visibleRect(s.target)),
    // Computed once when the tour opens, against the layout at that moment.
    []
  );
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(200);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(cardRef, true);

  const step = steps[index];
  const isLast = index === steps.length - 1;

  const finish = useCallback(() => {
    markTourSeen();
    onClose();
  }, [onClose]);

  // Track the spotlight target through resizes and scrolling.
  useLayoutEffect(() => {
    const measure = () => setRect(step.target ? visibleRect(step.target) : null);
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [index, rect]);

  // Move focus to each step's title so screen readers announce it.
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish();
      } else if (e.key === 'ArrowRight' && !isLast) {
        e.preventDefault();
        setIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        setIndex((i) => i - 1);
      }
    };
    // Capture phase, so the app's own shortcuts (Esc closes the reader, j/k...) don't also fire.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [finish, index, isLast]);

  if (!step) return null;

  return (
    <div className="fixed inset-0 z-[60]">
      {/* Dimmed backdrop with a cut-out around the target (or plain dim for centered steps). */}
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl ring-2 ring-[var(--highlight)] transition-all duration-200 motion-reduce:transition-none"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(3, 7, 18, 0.62)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-[rgba(3,7,18,0.62)]" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="fixed rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xl transition-[top,left] duration-200 motion-reduce:transition-none"
        style={cardPosition(rect, cardHeight)}
      >
        <div className="flex items-start justify-between gap-3">
          <h2
            id="tour-title"
            ref={titleRef}
            tabIndex={-1}
            // Focused only so screen readers announce each step; not interactive, so no ring.
            // (Inline: the global :focus-visible rule is unlayered and beats utility classes.)
            style={{ outline: 'none' }}
            className="flex items-center gap-1.5 font-display text-[15px] font-semibold text-[var(--text-primary)]"
          >
            {index === 0 && <Sparkles className="h-4 w-4 text-[var(--highlight)]" aria-hidden="true" />}
            {step.title}
          </h2>
          <button
            type="button"
            onClick={finish}
            aria-label="Skip tour"
            className="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p id="tour-body" className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {step.body}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-2.5">
          <span className="whitespace-nowrap text-[11px] text-[var(--text-muted)]" aria-live="polite">
            {index + 1} of {steps.length}
          </span>
          <div className="ml-auto flex items-center gap-1.5 whitespace-nowrap">
            {index > 0 ? (
              <button
                type="button"
                onClick={() => setIndex((i) => i - 1)}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="h-8 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                Skip
              </button>
            )}
            {isLast && onPickStarterPacks && (
              <button
                type="button"
                onClick={() => {
                  finish();
                  onPickStarterPacks();
                }}
                className="h-8 rounded-lg border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                Starter packs
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? finish() : setIndex((i) => i + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:opacity-90"
            >
              {isLast ? 'Start reading' : index === 0 ? 'Show me' : 'Next'}
              {!isLast && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
