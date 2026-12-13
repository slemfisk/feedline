import type {
  ApiErrorPayload,
  ArticleRule,
  RuleAction,
  RuleField,
  Article,
  BatchRefreshResponse,
  DateRangeFilter,
  FeedsResponse,
  OpmlImportResult,
  PaginatedArticlesResponse,
  ReadStateFilter,
  RefreshResult,
  Settings,
  SortOrder,
  Source,
  StarterPack,
} from '../shared/types';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, string[] | string>;

  constructor(
    message: string,
    code = 'REQUEST_FAILED',
    status = 500,
    details?: Record<string, string[] | string>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 20_000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      // Improved: a caller-provided signal used to replace the timeout signal entirely,
      // silently disabling the timeout. Honour both.
      signal: init?.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'The request timed out. Please check your connection and try again.',
        'TIMEOUT',
        408
      );
    }
    throw new ApiClientError(
      'Unable to reach the server. Check your connection and try again.',
      'NETWORK_ERROR',
      0
    );
  } finally {
    window.clearTimeout(timer);
  }

  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      // Non-JSON error body
    }

    throw new ApiClientError(
      payload?.error?.message || `Request failed with status ${response.status}`,
      payload?.error?.code || 'HTTP_ERROR',
      response.status,
      payload?.error?.details
    );
  }

  return (await response.json()) as T;
}

export function getPublishedAfterForDateRange(dateRange?: DateRangeFilter): string | undefined {
  if (dateRange === 'today') {
    const startOfLocalDay = new Date();
    startOfLocalDay.setHours(0, 0, 0, 0);
    return startOfLocalDay.toISOString();
  }
  if (dateRange === 'week') {
    return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  return undefined;
}

export interface ArticleQueryParams {
  sourceId?: string;
  category?: string;
  q?: string;
  readState?: ReadStateFilter;
  savedOnly?: boolean;
  dateRange?: DateRangeFilter;
  publishedAfter?: string;
  sort?: SortOrder;
  cursor?: string | null;
  limit?: number;
}

export const api = {
  getFeeds: (): Promise<FeedsResponse> => requestJson('/api/feeds'),

  addFeed: (input: {
    url: string;
    title?: string;
    category?: string;
    refreshIntervalMinutes?: number;
  }): Promise<{ source: Source; addedArticles: number }> =>
    requestJson(
      '/api/feeds',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      30_000
    ),

  updateFeed: (
    id: string,
    input: Partial<Pick<Source, 'title' | 'category' | 'enabled' | 'refreshIntervalMinutes'>>
  ): Promise<{ source: Source }> =>
    requestJson(`/api/feeds/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteFeed: (id: string): Promise<{ deleted: { id: string; title: string; deletedArticles: number } }> =>
    requestJson(`/api/feeds/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  rediscoverFeed: (
    id: string
  ): Promise<{ source: Source; outcome: 'moved' | 'recovered'; previousFeedUrl: string }> =>
    requestJson(
      `/api/feeds/${encodeURIComponent(id)}/rediscover`,
      { method: 'POST', body: JSON.stringify({}) },
      45_000
    ),

  refreshFeed: (id: string): Promise<RefreshResult> =>
    requestJson(
      `/api/feeds/${encodeURIComponent(id)}/refresh`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
      30_000
    ),

  refreshAllFeeds: (force = false): Promise<BatchRefreshResponse> =>
    requestJson(
      '/api/feeds/refresh',
      {
        method: 'POST',
        body: JSON.stringify({ force }),
      },
      60_000
    ),

  getArticles: (params: ArticleQueryParams): Promise<PaginatedArticlesResponse> => {
    const sp = new URLSearchParams();
    if (params.sourceId) sp.set('sourceId', params.sourceId);
    if (params.category) sp.set('category', params.category);
    if (params.q) sp.set('q', params.q);
    if (params.readState) sp.set('readState', params.readState);
    if (params.savedOnly) sp.set('savedOnly', 'true');
    if (params.dateRange && params.dateRange !== 'all') {
      sp.set('dateRange', params.dateRange);
      const publishedAfter =
        params.publishedAfter ?? getPublishedAfterForDateRange(params.dateRange);
      if (publishedAfter) sp.set('publishedAfter', publishedAfter);
    }
    if (params.sort) sp.set('sort', params.sort);
    if (params.cursor) sp.set('cursor', params.cursor);
    if (params.limit) sp.set('limit', String(params.limit));
    return requestJson(`/api/articles?${sp.toString()}`);
  },

  getArticleById: (id: string): Promise<{ article: Article }> =>
    requestJson(`/api/articles/${encodeURIComponent(id)}`),

  loadFullText: (id: string): Promise<{ article: Article }> =>
    requestJson(
      `/api/articles/${encodeURIComponent(id)}/full-text`,
      { method: 'POST' },
      30_000
    ),

  updateArticle: (
    id: string,
    input: Partial<Pick<Article, 'isRead' | 'isSaved' | 'isHidden'>>
  ): Promise<{ article: Article }> =>
    requestJson(`/api/articles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  markReadAll: (body: {
    articleIds?: string[];
    isRead?: boolean;
    filter?: {
      scope?: 'filtered' | 'all';
      sourceId?: string;
      category?: string;
      q?: string;
      savedOnly?: boolean;
      dateRange?: DateRangeFilter;
      publishedAfter?: string;
    };
  }): Promise<{ updatedCount: number; updatedIds: string[] }> =>
    requestJson('/api/articles/read-all', {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        ...(body.filter?.dateRange && body.filter.dateRange !== 'all'
          ? {
              filter: {
                ...body.filter,
                publishedAfter:
                  body.filter.publishedAfter ??
                  getPublishedAfterForDateRange(body.filter.dateRange),
              },
            }
          : {}),
      }),
    }),

  getRules: (): Promise<{ rules: ArticleRule[] }> => requestJson('/api/rules'),

  createRule: (input: {
    pattern: string;
    field: RuleField;
    sourceId: string | null;
    action: RuleAction;
    applyToExisting: boolean;
  }): Promise<{ rule: ArticleRule; appliedCount: number }> =>
    requestJson('/api/rules', { method: 'POST', body: JSON.stringify(input) }),

  setRuleEnabled: (id: string, enabled: boolean): Promise<{ rule: ArticleRule }> =>
    requestJson(`/api/rules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),

  deleteRule: (id: string): Promise<{ deleted: boolean; restoredCount: number }> =>
    requestJson(`/api/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getStarterPacks: (): Promise<{ packs: StarterPack[] }> => requestJson('/api/starter-packs'),

  subscribeStarterPacks: (packIds: string[]): Promise<OpmlImportResult> =>
    requestJson(
      '/api/starter-packs/subscribe',
      { method: 'POST', body: JSON.stringify({ packIds }) },
      90_000
    ),

  importOpml: (opmlXml: string): Promise<OpmlImportResult> =>
    requestJson(
      '/api/import/opml',
      {
        method: 'POST',
        body: JSON.stringify({ opmlXml }),
      },
      90_000
    ),

  getSettings: (): Promise<{ settings: Settings }> => requestJson('/api/settings'),

  updateSettings: (input: Partial<Settings>): Promise<{ settings: Settings }> =>
    requestJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  runMaintenance: (
    action: 'remove_demo' | 'clear_read' | 'clear_all' | 'restore_demo' | 'compact'
  ): Promise<{ action: string; affectedCount: number }> =>
    requestJson('/api/settings/maintenance', {
      method: 'POST',
      body: JSON.stringify({ confirm: true, action }),
    }),
};
