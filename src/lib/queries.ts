import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api, type ArticleQueryParams } from './api';
import type { Article, PaginatedArticlesResponse, Settings } from '../shared/types';

export const queryKeys = {
  feeds: ['feeds'] as const,
  settings: ['settings'] as const,
  articles: (params: Omit<ArticleQueryParams, 'cursor'>) => ['articles', params] as const,
  article: (id: string) => ['article', id] as const,
};

export function useFeeds() {
  return useQuery({
    queryKey: queryKeys.feeds,
    queryFn: api.getFeeds,
    staleTime: 30_000,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => {
      const res = await api.getSettings();
      return res.settings;
    },
    staleTime: 60_000,
  });
}

export function useArticlesInfinite(params: Omit<ArticleQueryParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: queryKeys.articles(params),
    queryFn: ({ pageParam }) =>
      api.getArticles({
        ...params,
        cursor: pageParam ?? undefined,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 20_000,
  });
}

export function useArticleById(id: string | null) {
  return useQuery({
    queryKey: queryKeys.article(id || ''),
    queryFn: async () => {
      const res = await api.getArticleById(id!);
      return res.article;
    },
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

export function useUpdateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<Pick<Article, 'isRead' | 'isSaved' | 'isHidden'>>;
    }) => api.updateArticle(id, patch),
    onSuccess: ({ article }, { patch }) => {
      qc.setQueryData(queryKeys.article(article.id), article);
      if (patch.isHidden !== undefined) {
        // Hiding removes rows from lists, which only the server can recompute.
        void qc.invalidateQueries({ queryKey: ['articles'] });
      } else {
        // Improved: patch the article inside every cached list page instead of refetching
        // all loaded pages (opening one article with 3 pages loaded used to cost 5 requests).
        // Rows stay in place until the list is next refetched, so the list doesn't jump
        // under the reader when an Unread-view article becomes read.
        const { contentHtml: _body, fullContentHtml: _full, ...listFields } = article;
        qc.setQueriesData<InfiniteData<PaginatedArticlesResponse>>(
          { queryKey: ['articles'] },
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                articles: page.articles.map((a) =>
                  a.id === article.id ? { ...a, ...listFields, contentHtml: a.contentHtml } : a
                ),
              })),
            }
        );
        // Lists may now be stale for other filters (e.g. Unread); refetch when next viewed.
        void qc.invalidateQueries({ queryKey: ['articles'], refetchType: 'none' });
      }
      // Sidebar unread counts: one small request.
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
    },
  });
}

/** Loads the full article from its original page; the server caches it on the article. */
export function useLoadFullText() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.loadFullText(id),
    onSuccess: ({ article }) => {
      qc.setQueryData(queryKeys.article(article.id), article);
    },
  });
}

export function useMarkReadAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.markReadAll,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['articles'] });
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
    },
  });
}

export function useAddFeed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.addFeed,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useUpdateFeed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Parameters<typeof api.updateFeed>[1];
    }) => api.updateFeed(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useDeleteFeed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteFeed,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useRefreshFeed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.refreshFeed,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

/** Looks for a moved or broken feed's current address on its website. */
export function useRediscoverFeed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.rediscoverFeed,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useRefreshAllFeeds() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (force: boolean) => api.refreshAllFeeds(force),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useRules() {
  return useQuery({
    queryKey: ['rules'],
    queryFn: async () => (await api.getRules()).rules,
    staleTime: 30_000,
  });
}

export function useRuleMutations() {
  const qc = useQueryClient();
  const onRulesChanged = () => void qc.invalidateQueries({ queryKey: ['rules'] });
  return {
    create: useMutation({
      mutationFn: api.createRule,
      onSuccess: ({ appliedCount }) => {
        onRulesChanged();
        if (appliedCount > 0) {
          void qc.invalidateQueries({ queryKey: ['articles'] });
          void qc.invalidateQueries({ queryKey: queryKeys.feeds });
        }
      },
    }),
    setEnabled: useMutation({
      mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
        api.setRuleEnabled(id, enabled),
      onSuccess: onRulesChanged,
    }),
    remove: useMutation({
      mutationFn: api.deleteRule,
      onSuccess: ({ restoredCount }) => {
        onRulesChanged();
        if (restoredCount > 0) {
          void qc.invalidateQueries({ queryKey: ['articles'] });
          void qc.invalidateQueries({ queryKey: queryKeys.feeds });
        }
      },
    }),
  };
}

export function useStarterPacks(enabled = true) {
  return useQuery({
    queryKey: ['starter-packs'],
    queryFn: async () => (await api.getStarterPacks()).packs,
    enabled,
    staleTime: 60_000,
  });
}

export function useSubscribeStarterPacks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (packIds: string[]) => api.subscribeStarterPacks(packIds),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['starter-packs'] });
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useImportOpml() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.importOpml,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Settings>) => api.updateSettings(patch),
    onSuccess: ({ settings }) => {
      qc.setQueryData(queryKeys.settings, settings);
    },
  });
}

export function useMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.runMaintenance,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
      void qc.invalidateQueries({ queryKey: ['articles'] });
    },
  });
}
