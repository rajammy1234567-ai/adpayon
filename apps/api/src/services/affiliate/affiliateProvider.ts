import crypto from 'node:crypto';

export type AffiliateNetworkName = 'disabled' | 'admitad' | 'cuelinks';

export type NormalizedConversionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVERSED';

export interface AffiliateOfferSyncItem {
  externalCampaignId: string;
  merchantName: string;
  category: string;
  destinationUrl: string;
  commissionSummary: string;
  cashbackPermitted: boolean;
  network: AffiliateNetworkName;
}

export interface AffiliateConversionEvent {
  network: AffiliateNetworkName;
  externalConversionId: string;
  opaqueTrackingRef: string; // Opaque subid — NEVER phone number or PII
  externalCampaignId: string;
  orderValueMinorUnits: number;
  currency: 'INR' | 'USD';
  commissionMinorUnits: number;
  status: NormalizedConversionStatus;
  occurredAt: Date;
}

export interface IAffiliateProvider {
  readonly name: AffiliateNetworkName;
  readonly isEnabled: boolean;
  buildOpaqueTrackingRef(userId: string, merchantId: string): string;
  buildAffiliateDeepLink(baseUrl: string, opaqueRef: string): string;
  syncAuthorizedOffers(): Promise<AffiliateOfferSyncItem[]>;
  parsePostbackConversion(payload: Record<string, unknown>): AffiliateConversionEvent;
}

function buildOpaqueSubId(userId: string, merchantId: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${userId}:${merchantId}:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`)
    .digest('hex')
    .slice(0, 20)
    .toUpperCase();
  return `ADP-${digest}`;
}

export class DisabledAffiliateProvider implements IAffiliateProvider {
  readonly name = 'disabled' as const;
  readonly isEnabled = false;

  buildOpaqueTrackingRef(userId: string, merchantId: string): string {
    return buildOpaqueSubId(userId, merchantId);
  }
  buildAffiliateDeepLink(baseUrl: string, _opaqueRef: string): string {
    return baseUrl;
  }
  async syncAuthorizedOffers(): Promise<AffiliateOfferSyncItem[]> {
    return [];
  }
  parsePostbackConversion(): AffiliateConversionEvent {
    throw new Error('AFFILIATE_PROVIDER_DISABLED: No external affiliate provider is configured.');
  }
}

/**
 * Admitad Publisher API / S2S Postback Adapter.
 * Requires ADMITAD_CLIENT_ID, ADMITAD_CLIENT_SECRET, ADMITAD_WEBSITE_ID, and ADMITAD_POSTBACK_SECRET.
 */
export class AdmitadAffiliateProvider implements IAffiliateProvider {
  readonly name = 'admitad' as const;
  readonly isEnabled: boolean;

  constructor(
    private readonly clientId = process.env.ADMITAD_CLIENT_ID || '',
    private readonly clientSecret = process.env.ADMITAD_CLIENT_SECRET || '',
    private readonly websiteId = process.env.ADMITAD_WEBSITE_ID || ''
  ) {
    this.isEnabled = Boolean(this.clientId && this.clientSecret && this.websiteId);
  }

  buildOpaqueTrackingRef(userId: string, merchantId: string): string {
    return buildOpaqueSubId(userId, merchantId);
  }

  buildAffiliateDeepLink(baseUrl: string, opaqueRef: string): string {
    const u = new URL(baseUrl);
    u.searchParams.set('subid', opaqueRef);
    return u.toString();
  }

  async syncAuthorizedOffers(): Promise<AffiliateOfferSyncItem[]> {
    if (!this.isEnabled) {
      throw new Error('ADMITAD_NOT_CONFIGURED: Missing Admitad OAuth2 credentials.');
    }
    // Live OAuth2 sync with https://api.admitad.com/advcampaigns/website/{website_id}/ happens once credentials are provisioned.
    return [];
  }

  parsePostbackConversion(payload: Record<string, unknown>): AffiliateConversionEvent {
    const rawStatus = String(payload.payment_status || payload.status || '').toLowerCase();
    const status: NormalizedConversionStatus =
      rawStatus === 'approved' || rawStatus === 'confirmed'
        ? 'APPROVED'
        : rawStatus === 'declined' || rawStatus === 'rejected'
        ? 'REJECTED'
        : rawStatus === 'reversed' || rawStatus === 'cancelled'
        ? 'REVERSED'
        : 'PENDING';

    const opaqueTrackingRef = String(payload.subid || '');
    if (!opaqueTrackingRef.startsWith('ADP-')) {
      throw new Error('INVALID_OPAQUE_TRACKING_REF');
    }

    return {
      network: 'admitad',
      externalConversionId: String(payload.action_id || payload.order_id || ''),
      opaqueTrackingRef,
      externalCampaignId: String(payload.campaign_id || ''),
      orderValueMinorUnits: Math.max(0, Math.round(Number(payload.order_sum || 0) * 100)),
      currency: String(payload.currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR',
      commissionMinorUnits: Math.max(0, Math.round(Number(payload.payment_sum || 0) * 100)),
      status,
      occurredAt: new Date(),
    };
  }
}

/**
 * Cuelinks V3 Publisher API / Postback Adapter.
 * Base URL: https://developers.cuelinks.com/pub_api/v3
 * Requires CUELINKS_API_KEY and CUELINKS_POSTBACK_SECRET.
 */
export class CuelinksAffiliateProvider implements IAffiliateProvider {
  readonly name = 'cuelinks' as const;
  readonly isEnabled: boolean;

  constructor(private readonly apiKey = process.env.CUELINKS_API_KEY || '') {
    this.isEnabled = Boolean(this.apiKey);
  }

  buildOpaqueTrackingRef(userId: string, merchantId: string): string {
    return buildOpaqueSubId(userId, merchantId);
  }

  buildAffiliateDeepLink(baseUrl: string, opaqueRef: string): string {
    const u = new URL(baseUrl);
    u.searchParams.set('subid', opaqueRef);
    return u.toString();
  }

  async syncAuthorizedOffers(): Promise<AffiliateOfferSyncItem[]> {
    if (!this.isEnabled) {
      throw new Error('CUELINKS_NOT_CONFIGURED: Missing CUELINKS_API_KEY.');
    }
    return [];
  }

  parsePostbackConversion(payload: Record<string, unknown>): AffiliateConversionEvent {
    const rawStatus = String(payload.status || '').toLowerCase();
    const status: NormalizedConversionStatus =
      rawStatus === 'validated' || rawStatus === 'approved' || rawStatus === 'payable'
        ? 'APPROVED'
        : rawStatus === 'rejected' || rawStatus === 'declined'
        ? 'REJECTED'
        : rawStatus === 'cancelled' || rawStatus === 'reversed'
        ? 'REVERSED'
        : 'PENDING';

    const opaqueTrackingRef = String(payload.subid || payload.aff_sub || '');
    if (!opaqueTrackingRef.startsWith('ADP-')) {
      throw new Error('INVALID_OPAQUE_TRACKING_REF');
    }

    return {
      network: 'cuelinks',
      externalConversionId: String(payload.transaction_id || payload.id || ''),
      opaqueTrackingRef,
      externalCampaignId: String(payload.campaign_id || ''),
      orderValueMinorUnits: Math.max(0, Math.round(Number(payload.sale_amount || 0) * 100)),
      currency: String(payload.currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR',
      commissionMinorUnits: Math.max(0, Math.round(Number(payload.user_commission || payload.commission || 0) * 100)),
      status,
      occurredAt: new Date(),
    };
  }
}

export function getAffiliateProvider(): IAffiliateProvider {
  const configured = (process.env.AFFILIATE_PROVIDER || 'disabled').toLowerCase();
  if (configured === 'admitad') {
    const p = new AdmitadAffiliateProvider();
    return p.isEnabled ? p : new DisabledAffiliateProvider();
  }
  if (configured === 'cuelinks') {
    const p = new CuelinksAffiliateProvider();
    return p.isEnabled ? p : new DisabledAffiliateProvider();
  }
  return new DisabledAffiliateProvider();
}
