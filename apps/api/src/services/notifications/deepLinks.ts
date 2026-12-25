import { INotificationDeepLink } from '../../models/NotificationCampaign';

export const ALLOWLISTED_NOTIFICATION_SCREENS = [
  'Notifications',
  'MainTabs',
  'Earn',
  'Wallet',
  'Team',
  'MyRank',
  'VideoWatchTask',
  'YouTubeLearningTask',
  'ArticleReadTask',
  'AppInstallTask',
  'OfferDetails',
  'VideoWall',
  'NewsTasks',
  'ReferralInvite',
  'ShoppingCashback',
  'MobileRecharge',
  'LiveMeetings',
  'SocialMedia',
  'BusinessPromotion',
  'Academy',
  'MarketingMaterials',
  'FinancialCatalogue',
  'HelpSupport',
] as const;

export type AllowlistedNotificationScreen = (typeof ALLOWLISTED_NOTIFICATION_SCREENS)[number];

const ALLOWLIST_SET = new Set<string>(ALLOWLISTED_NOTIFICATION_SCREENS);

const SAFE_PARAM_KEY = /^[a-zA-Z0-9_]{1,32}$/;
const UNSAFE_VALUE_PATTERN = /(javascript:|data:|vbscript:|file:|https?:\/\/)/i;

/**
 * Validates and sanitizes notification deep-link payloads.
 * Rejects arbitrary URLs, unknown screen names, or oversized parameters.
 */
export function validateDeepLink(
  input?: { screen?: string; params?: Record<string, unknown> } | null
): { valid: boolean; value?: INotificationDeepLink; error?: string } {
  if (!input || !input.screen) {
    return { valid: true, value: { screen: 'Notifications' } };
  }

  const screen = String(input.screen).trim();
  if (!ALLOWLIST_SET.has(screen)) {
    return { valid: false, error: `Screen "${screen}" is not in the notification allowlist.` };
  }

  const cleanParams: Record<string, string> = {};
  if (input.params && typeof input.params === 'object') {
    const entries = Object.entries(input.params);
    if (entries.length > 8) {
      return { valid: false, error: 'Too many deep-link parameters (max 8).' };
    }
    for (const [key, rawValue] of entries) {
      if (!SAFE_PARAM_KEY.test(key)) {
        return { valid: false, error: `Invalid deep-link parameter key "${key}".` };
      }
      const value = String(rawValue ?? '').trim();
      if (value.length > 128) {
        return { valid: false, error: `Deep-link parameter "${key}" exceeds 128 characters.` };
      }
      if (UNSAFE_VALUE_PATTERN.test(value)) {
        return { valid: false, error: `Deep-link parameter "${key}" cannot contain a URL or script scheme.` };
      }
      if (value.length > 0) {
        cleanParams[key] = value;
      }
    }
  }

  return {
    valid: true,
    value: Object.keys(cleanParams).length > 0 ? { screen, params: cleanParams } : { screen },
  };
}
