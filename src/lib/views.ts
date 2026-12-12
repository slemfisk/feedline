import { useEffect, useState } from 'react';

/** State filters shown in the sidebar and the list filter bar. "saved" is shown as "Starred". */
export type ActiveView = 'all' | 'unread' | 'read' | 'saved';

export const VIEW_LABELS: Record<ActiveView, string> = {
  all: 'All Items',
  saved: 'Starred',
  unread: 'Unread',
  read: 'Read',
};

export function parseView(raw: string | null): ActiveView {
  return raw === 'unread' || raw === 'read' || raw === 'saved' ? raw : 'all';
}

/** Tracks a CSS media query; used to switch between desktop, tablet and mobile layouts. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia(query).matches
  );

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/** Estimated reading time from stored HTML (or plain text), at ~220 words per minute. */
export function estimateReadingMinutes(htmlOrText: string): number {
  const text = htmlOrText.replace(/<[^>]+>/g, ' ');
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}
