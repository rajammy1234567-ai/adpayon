export type SupportedBillingCurrency = 'INR' | 'USD';

/**
 * Formats an authoritative integer points amount consistently across mobile, admin, and advertiser portals.
 * Does NOT convert currency/paise to points — callers must pass backend-derived points.
 */
export function formatPoints(
  points: number | null | undefined,
  options?: { unit?: 'PTS' | 'Points'; showSign?: boolean }
): string {
  const safe = Number.isFinite(points as number) ? Math.trunc(points as number) : 0;
  const unit = options?.unit ?? 'PTS';
  const sign = options?.showSign && safe > 0 ? '+' : '';
  return `${sign}${safe.toLocaleString('en-US')} ${unit}`;
}

/**
 * Formats an integer minor-unit monetary value (paise for INR, cents for USD)
 * strictly in its actual accounting currency.
 * Never converts or relabels INR balances as USD without an approved exchange-rate policy.
 */
export function formatCurrencyFromMinorUnits(
  minorUnits: number | null | undefined,
  currency: SupportedBillingCurrency = 'INR',
  options?: { minimumFractionDigits?: number; maximumFractionDigits?: number }
): string {
  const safe = Number.isFinite(minorUnits as number) ? (minorUnits as number) : 0;
  const major = safe / 100;
  const locale = currency === 'USD' ? 'en-US' : 'en-IN';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: options?.minimumFractionDigits ?? 2,
    maximumFractionDigits: options?.maximumFractionDigits ?? 2,
  }).format(major);
}

/**
 * Formats an advertiser budget or synthetic sandbox funding value
 * while preserving actual accounting currency and clearly tagging sandbox data.
 */
export function formatBudgetDisplay(
  minorUnits: number | null | undefined,
  currency: SupportedBillingCurrency = 'INR',
  isSynthetic = false
): string {
  const base = formatCurrencyFromMinorUnits(minorUnits, currency);
  return isSynthetic ? `${base} (Synthetic)` : base;
}
