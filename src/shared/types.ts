export type ThemeMode = 'dark' | 'light' | 'system';
export type ViewMode = 'grid' | 'list' | 'compact';
export type SortOrder = 'newest' | 'oldest' | 'source';
export type DateRangeFilter = 'all' | 'today' | 'week';
export type ReadStateFilter = 'all' | 'unread' | 'read';

export interface Source {
  id: string;
  title: string;
  url: string;
  feedUrl: string;
  siteUrl: string;
  category: string;
  description: string;
  faviconUrl: string | null;
  enabled: boolean;
  refreshIntervalMinutes: number;
  lastFetchedAt: string | null;
  lastError: string | null;
  /** Machine-readable code for lastError (e.g. HTTP_404, FETCH_TIMEOUT, INVALID_FEED). */
  lastErrorCode: string | null;
  /** Failed refreshes in a row; 0 when the last refresh worked. */
  consecutiveFailures: number;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  articleCount: number;
  unreadCount: number;
}

export interface Article {
  id: string;
  sourceId: string;
  sourceTitle: string;
  sourceCategory: string;
  sourceFaviconUrl: string | null;
  sourceIsDemo: boolean;
  guid: string;
  title: string;
  link: string;
  author: string | null;
  summary: string;
  contentHtml: string;
  /** Full article text extracted from the original page, once loaded. Detail responses only. */
  fullContentHtml: string | null;
  imageUrl: string | null;
  publishedAt: string;
  fetchedAt: string;
  isRead: boolean;
  isSaved: boolean;
  isHidden: boolean;
}

export interface Settings {
  theme: ThemeMode;
  defaultView: ViewMode;
  refreshIntervalMinutes: number;
  openLinksInNewTab: boolean;
  hideReadArticles: boolean;
  maxArticlesPerSource: number;
  accentColor: string;
  /** Remove unstarred articles older than this many days; 0 keeps them forever. */
  keepArticlesDays: number;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Record<string, string[] | string>;
  };
}

export interface FeedsResponse {
  sources: Source[];
  categories: Array<{
    name: string;
    articleCount: number;
    unreadCount: number;
  }>;
  totals: {
    allArticles: number;
    unreadArticles: number;
    savedArticles: number;
    hasDemoSources: boolean;
    lastUpdatedAt: string | null;
  };
}

export interface PaginatedArticlesResponse {
  articles: Article[];
  nextCursor: string | null;
  /** Improved: only computed on the first page (no cursor); null on later pages. */
  totalCount: number | null;
}

export interface RefreshResult {
  sourceId: string;
  title: string;
  status: 'updated' | 'unchanged' | 'skipped_demo' | 'error';
  addedCount: number;
  updatedCount: number;
  error: string | null;
  fetchedAt: string | null;
}

export interface BatchRefreshResponse {
  refreshedCount: number;
  results: RefreshResult[];
  completedAt: string;
}

export interface OpmlImportResult {
  added: Array<{ title: string; feedUrl: string; category: string }>;
  skipped: Array<{ title: string; feedUrl: string; reason: string }>;
  failed: Array<{ title: string; feedUrl: string; error: string }>;
  truncatedCount?: number;
}

export interface StarterPack {
  id: string;
  title: string;
  description: string;
  feeds: Array<{ title: string; siteUrl: string; subscribed: boolean }>;
}

export type RuleField = 'any' | 'title' | 'author';
export type RuleAction = 'mark_read' | 'hide' | 'star';

/** "When <field> contains <pattern> (in <source> or any feed), <action> new articles." */
export interface ArticleRule {
  id: string;
  pattern: string;
  field: RuleField;
  /** null: applies to every feed. */
  sourceId: string | null;
  action: RuleAction;
  enabled: boolean;
  /** Articles this rule has acted on so far. */
  matchCount: number;
  createdAt: string;
}
