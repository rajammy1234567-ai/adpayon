import { apiClient } from './client';

export interface NewsArticleItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  imageUrl?: string;
  category?: string;
  provider?: string;
  language?: string;
  rewardPoints?: number;
  readDurationSeconds?: number;
  publishedAt: string;
}

export interface NewsFeedMeta {
  provider: string;
  providerConfigured: boolean;
  language: string;
  country: string;
  lastSyncedAt: string | null;
  lastSuccessAt: string | null;
  isStale: boolean;
  lastError: string | null;
}

export interface NewsFeedResponse {
  success: boolean;
  data: NewsArticleItem[];
  meta?: NewsFeedMeta;
}

export async function fetchNewsFeedWithMetaApi(): Promise<{
  articles: NewsArticleItem[];
  meta: NewsFeedMeta | null;
}> {
  const response = await apiClient<NewsFeedResponse>('/news', {
    method: 'GET',
    requiresAuth: false,
  });
  return {
    articles: response.data || [],
    meta: response.meta || null,
  };
}

export async function fetchNewsFeedApi(): Promise<NewsArticleItem[]> {
  const { articles } = await fetchNewsFeedWithMetaApi();
  return articles;
}
