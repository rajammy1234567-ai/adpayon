import { env } from '../../config/env';
import { Offer18ProviderConfig } from '../../models';

export interface EffectiveOffer18Settings {
  enabled: boolean;
  accountType: 'AFFILIATE' | 'NETWORK';
  apiUrl: string;
  mid: string;
  affiliateId: string;
  apiKey: string;
  secretKey: string;
  postbackSecret: string;
  onlyIncentivizedAuthorized: boolean;
  allowedCountries: string[];
  allowedDevices: string[];
  dailyConversionCap: number;
  hasApiCredentials: boolean;
  hasPostbackSecret: boolean;
  lastSyncAt?: Date | null;
  lastSyncStatus?: string;
  lastSyncMessage?: string;
  lastSyncCount?: number;
}

export interface NormalizedOffer18Item {
  offerId: string;
  name: string;
  description: string;
  trackingUrl: string;
  previewUrl: string;
  logoUrl: string;
  payout: number;
  currency: string;
  countries: string[];
  devices: string[];
  incentivizedAllowed: boolean;
  status: string;
}

export function maskSecretValue(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

export async function getEffectiveOffer18Settings(): Promise<EffectiveOffer18Settings> {
  const doc = await Offer18ProviderConfig.findOne({ key: 'offer18' })
    .select('+apiKey +secretKey +postbackSecret')
    .lean();

  const accountType: 'AFFILIATE' | 'NETWORK' =
    doc?.accountType || (env.OFFER18_ACCOUNT_TYPE === 'AFFILIATE' ? 'AFFILIATE' : 'AFFILIATE');
  const mid = String(doc?.mid || env.OFFER18_MID || '').trim();
  const affiliateId = String(doc?.affiliateId || env.OFFER18_AFFILIATE_ID || '').trim();
  const apiKey = String(doc?.apiKey || env.OFFER18_API_KEY || '').trim();
  const secretKey = String(doc?.secretKey || env.OFFER18_SECRET_KEY || '').trim();
  const postbackSecret = String(doc?.postbackSecret || env.OFFER18_POSTBACK_SECRET || '').trim();

  const apiUrl = String(
    doc?.apiUrl ||
      (accountType === 'AFFILIATE'
        ? 'https://api.offer18.com/api/af/offers'
        : env.OFFER18_API_URL || 'https://api.offer18.com/api/m/offers')
  ).trim();

  const hasApiCredentials =
    accountType === 'NETWORK'
      ? Boolean(mid && apiKey && secretKey)
      : Boolean(mid && affiliateId && apiKey);

  return {
    enabled: Boolean(doc?.enabled),
    accountType,
    apiUrl,
    mid,
    affiliateId,
    apiKey,
    secretKey,
    postbackSecret,
    onlyIncentivizedAuthorized: doc?.onlyIncentivizedAuthorized !== false,
    allowedCountries: doc?.allowedCountries?.length ? doc.allowedCountries : ['IN'],
    allowedDevices: doc?.allowedDevices?.length ? doc.allowedDevices : ['ANDROID', 'IOS', 'WEB'],
    dailyConversionCap: typeof doc?.dailyConversionCap === 'number' ? doc.dailyConversionCap : 200,
    hasApiCredentials,
    hasPostbackSecret: Boolean(postbackSecret),
    lastSyncAt: doc?.lastSyncAt || null,
    lastSyncStatus: doc?.lastSyncStatus || 'NOT_CONNECTED',
    lastSyncMessage: doc?.lastSyncMessage || '',
    lastSyncCount: doc?.lastSyncCount || 0,
  };
}

/**
 * Fetches offers from official Offer18 Affiliate API (https://knowledgebase.offer18.com/affiliate/affiliate-apis)
 * or Network API. Enforces enabled provider & explicit incentivized-traffic authorization checks.
 */
export async function fetchNormalizedOffer18Catalog(
  filters: { country?: string; category?: string; page?: number } = {}
): Promise<{
  offers: NormalizedOffer18Item[];
  httpStatus: number;
}> {
  const cfg = await getEffectiveOffer18Settings();
  if (!cfg.enabled) {
    throw Object.assign(
      new Error('Offer18 integration is disabled by Administrator.'),
      { httpStatus: 503, code: 'OFFER18_DISABLED' }
    );
  }
  if (!cfg.hasApiCredentials) {
    throw Object.assign(
      new Error('Offer18 API credentials are not configured on the server.'),
      { httpStatus: 409, code: 'OFFER18_NOT_CONFIGURED' }
    );
  }

  const url = new URL(cfg.apiUrl);
  url.searchParams.set('mid', cfg.mid);
  if (cfg.accountType === 'NETWORK') {
    url.searchParams.set('api-key', cfg.apiKey);
    url.searchParams.set('secret-key', cfg.secretKey);
    url.searchParams.set('action', 'list');
  } else {
    // Official Offer18 Affiliate Offers API query contract
    url.searchParams.set('aid', cfg.affiliateId);
    url.searchParams.set('key', cfg.apiKey);
    url.searchParams.set('offer_status', '1');
    url.searchParams.set('authorized', '1');
  }

  if (filters.country) url.searchParams.set('country', filters.country);
  if (filters.category) url.searchParams.set('category', filters.category);
  if (filters.page) url.searchParams.set('page', String(filters.page));

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload: any = await response.json().catch(() => ({}));

  if (!response.ok || (payload?.response && Number(payload.response) >= 400)) {
    const status = payload?.response ? Number(payload.response) : response.status;
    throw Object.assign(
      new Error(String(payload?.error || payload?.message || `Offer18 API HTTP ${status}`)),
      { httpStatus: 502, code: 'OFFER18_API_ERROR', upstreamStatus: status }
    );
  }

  const rawOffers: any[] = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.offers)
    ? payload.offers
    : payload?.data && typeof payload.data === 'object'
    ? Object.values(payload.data)
    : [];

  const normalized: NormalizedOffer18Item[] = rawOffers.map((item: any) => {
    const kpiText = String(item.kpi || item.description || item.traffic_allowed || '').toLowerCase();
    const rawIncentFlag =
      item.incentive === true ||
      item.incentive === 1 ||
      item.incentive === '1' ||
      item.incent === 'allowed' ||
      item.is_incentive === true ||
      kpiText.includes('incent');

    const countriesRaw = Array.isArray(item.country)
      ? item.country
      : typeof item.country === 'string' && item.country
      ? item.country.split(',').map((c: string) => c.trim().toUpperCase())
      : ['IN'];

    const devicesRaw = Array.isArray(item.device)
      ? item.device
      : typeof item.device === 'string' && item.device
      ? item.device.split(',').map((d: string) => d.trim().toUpperCase())
      : ['ANDROID', 'IOS'];

    return {
      offerId: String(item.offerid || item.offer_id || item.id || ''),
      name: String(item.name || item.title || 'Untitled Offer18 Offer'),
      description: String(item.description || item.kpi || ''),
      trackingUrl: String(item.click_url || item.tracking_url || item.url || ''),
      previewUrl: String(item.preview_url || ''),
      logoUrl: String(item.logo || item.icon || ''),
      payout: Number(item.payout || item.price || 0),
      currency: String(item.currency || 'INR'),
      countries: countriesRaw,
      devices: devicesRaw,
      incentivizedAllowed: Boolean(rawIncentFlag),
      status: String(item.status || 'active'),
    };
  });

  const filtered = cfg.onlyIncentivizedAuthorized
    ? normalized.filter((o) => o.incentivizedAllowed)
    : normalized;

  return { offers: filtered, httpStatus: response.status };
}
