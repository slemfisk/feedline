export function formatRelativeTime(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Never';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'Unknown';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSeconds < 60) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(new Date(ts).getFullYear() !== new Date().getFullYear()
      ? { year: 'numeric' }
      : {}),
  }).format(new Date(ts));
}

export function formatFullDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

const CATEGORY_COLORS: Record<string, string> = {
  ai: '#8B5CF6',
  'ai & tech': '#8B5CF6',
  'music tech': '#06B6D4',
  'web dev': '#3B82F6',
  development: '#3B82F6',
  design: '#F59E0B',
  'tech news': '#10B981',
  technology: '#10B981',
  'open source': '#EC4899',
  science: '#94A3B8',
  general: '#71717A',
};

const PALETTE_SWATCHES = [
  '#8B5CF6',
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#06B6D4',
  '#EC4899',
  '#6366F1',
];

export function getCategoryColor(category: string): string {
  const key = category.trim().toLowerCase();
  if (CATEGORY_COLORS[key]) return CATEGORY_COLORS[key];

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PALETTE_SWATCHES[hash % PALETTE_SWATCHES.length];
}

export function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
