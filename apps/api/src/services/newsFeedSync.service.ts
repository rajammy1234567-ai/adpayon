import { NewsArticle } from '../models/NewsArticle';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface NewsFeedMeta {
  provider: 'newsdata';
  providerConfigured: boolean;
  language: string;
  country: string;
  lastSyncedAt: string | null;
  lastSuccessAt: string | null;
  isStale: boolean;
  lastError: string | null;
}

const feedState: NewsFeedMeta = {
  provider: 'newsdata',
  providerConfigured: Boolean(env.NEWSDATA_API_KEY && env.NEWSDATA_API_KEY.trim().length > 0),
  language: env.NEWSDATA_LANGUAGE,
  country: env.NEWSDATA_COUNTRY,
  lastSyncedAt: null,
  lastSuccessAt: null,
  isStale: false,
  lastError: null,
};

let refreshTimer: NodeJS.Timeout | null = null;
let syncInFlight: Promise<NewsFeedMeta> | null = null;

export function sanitizeFeedText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isValidHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function canonicalizeArticleUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = '';
    const dropPrefixes = ['utm_', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref'];
    for (const key of Array.from(u.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (dropPrefixes.some((p) => lower === p || lower.startsWith(p))) {
        u.searchParams.delete(key);
      }
    }
    u.hostname = u.hostname.toLowerCase();
    let normalized = u.toString();
    if (normalized.endsWith('/') && u.pathname !== '/') {
      normalized = normalized.slice(0, -1);
    }
    return normalized;
  } catch {
    return rawUrl.trim();
  }
}

export function getNewsFeedMeta(): NewsFeedMeta {
  return { ...feedState };
}

export async function upsertImportedNewsItems(items: any[]): Promise<{ imported: number; updated: number }> {
  let imported = 0;
  let updated = 0;

  for (const item of items) {
    const rawLink = item?.link || item?.url;
    if (!isValidHttpUrl(rawLink)) continue;

    const title = sanitizeFeedText(item?.title, 300);
    if (!title) continue;

    const summary =
      sanitizeFeedText(item?.description || item?.content || item?.title, 1000) || title;
    const source = sanitizeFeedText(item?.source_name || item?.source_id || 'News Publisher', 100) || 'News Publisher';
    const externalId = sanitizeFeedText(item?.article_id, 120) || undefined;
    const canonicalUrl = canonicalizeArticleUrl(rawLink);
    const imageUrl = isValidHttpUrl(item?.image_url) ? item.image_url.trim() : '';
    const category =
      Array.isArray(item?.category) && item.category.length > 0
        ? sanitizeFeedText(item.category[0], 50) || 'general'
        : sanitizeFeedText(item?.category, 50) || 'general';
    const publishedAt = item?.pubDate ? new Date(item.pubDate) : new Date();
    const safePublishedAt = Number.isNaN(publishedAt.getTime()) ? new Date() : publishedAt;

    const matchOr: Record<string, any>[] = [{ canonicalUrl }];
    if (externalId) {
      matchOr.unshift({ provider: 'newsdata', externalId });
    }

    const existing = await NewsArticle.findOne({ $or: matchOr }).select('_id').lean();
    if (existing) {
      await NewsArticle.updateOne(
        { _id: existing._id },
        {
          $set: {
            title,
            summary,
            source,
            url: rawLink.trim(),
            canonicalUrl,
            imageUrl,
            category,
            language: sanitizeFeedText(item?.language, 20) || env.NEWSDATA_LANGUAGE,
            country: env.NEWSDATA_COUNTRY,
            publishedAt: safePublishedAt,
            provider: 'newsdata',
            ...(externalId ? { externalId } : {}),
          },
        }
      );
      updated++;
      continue;
    }

    try {
      await NewsArticle.create({
        title,
        summary,
        source,
        url: rawLink.trim(),
        canonicalUrl,
        imageUrl,
        externalId,
        provider: 'newsdata',
        language: sanitizeFeedText(item?.language, 20) || env.NEWSDATA_LANGUAGE,
        country: env.NEWSDATA_COUNTRY,
        category,
        isPublished: true,
        isRewardBearing: true,
        rewardPoints: 10,
        readDurationSeconds: 30,
        priority: 0,
        publishedAt: safePublishedAt,
      });
      imported++;
    } catch (err: any) {
      // Duplicate key race on externalId / canonicalUrl -> ignore safely
      if (err?.code !== 11000) {
        logger.warn({ err: err?.message }, 'Skipped invalid NewsData article');
      }
    }
  }

  return { imported, updated };
}

export async function syncNewsFromNewsData(
  customFetch?: typeof fetch
): Promise<NewsFeedMeta> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const apiKey = env.NEWSDATA_API_KEY?.trim();
    feedState.providerConfigured = Boolean(apiKey);
    feedState.language = env.NEWSDATA_LANGUAGE;
    feedState.country = env.NEWSDATA_COUNTRY;

    if (!apiKey) {
      feedState.lastSyncedAt = new Date().toISOString();
      feedState.lastError = null;
      return getNewsFeedMeta();
    }

    const fetcher = customFetch || fetch;
    const nowIso = new Date().toISOString();
    feedState.lastSyncedAt = nowIso;

    try {
      const endpoint = new URL('https://newsdata.io/api/1/latest');
      endpoint.searchParams.set('apikey', apiKey);
      endpoint.searchParams.set('country', env.NEWSDATA_COUNTRY);
      endpoint.searchParams.set('language', env.NEWSDATA_LANGUAGE);

      const res = await fetcher(endpoint.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        throw new Error(`NewsData provider returned HTTP ${res.status}`);
      }

      const body: any = await res.json();
      if (body?.status === 'error' || !Array.isArray(body?.results)) {
        const msg = sanitizeFeedText(body?.results?.message || body?.message || 'Invalid provider payload', 200);
        throw new Error(msg || 'Invalid provider payload');
      }

      const { imported, updated } = await upsertImportedNewsItems(body.results);
      feedState.lastSuccessAt = nowIso;
      feedState.isStale = false;
      feedState.lastError = null;
      logger.info({ imported, updated, total: body.results.length }, 'NewsData feed synced');
    } catch (err: any) {
      const safeErr = sanitizeFeedText(err?.message || 'News provider unavailable', 200).replace(
        new RegExp(apiKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
        '[REDACTED]'
      );
      feedState.isStale = true;
      feedState.lastError = safeErr;
      logger.warn({ error: safeErr }, 'NewsData sync failed; preserving cached articles');
    } finally {
      syncInFlight = null;
    }

    return getNewsFeedMeta();
  })();

  return syncInFlight;
}

export function startNewsFeedScheduler(): void {
  if (refreshTimer) return;
  const intervalMs = Math.max(5, env.NEWSDATA_REFRESH_INTERVAL_MINUTES) * 60 * 1000;
  // Initial non-blocking sync on startup
  syncNewsFromNewsData().catch(() => {});
  refreshTimer = setInterval(() => {
    syncNewsFromNewsData().catch(() => {});
  }, intervalMs);
  refreshTimer.unref?.();
}

export function stopNewsFeedScheduler(): void {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}
