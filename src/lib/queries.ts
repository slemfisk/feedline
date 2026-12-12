import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api, type ArticleQueryParams } from './api';
import type { Article, Settings } from '../shared/types';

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
    onSuccess: ({ article }) => {
      qc.setQueryData(queryKeys.article(article.id), article);
      void qc.invalidateQueries({ queryKey: ['articles'] });
      void qc.invalidateQueries({ queryKey: queryKeys.feeds });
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
