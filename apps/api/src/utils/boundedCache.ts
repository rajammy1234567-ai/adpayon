/**
 * Bounded process-local TTL cache with in-flight stampede protection.
 * STRICT POLICY: Use ONLY for low-volatility, non-user-specific policy/config data
 * (e.g. RankPolicy, ReferralPolicy, Categories, public AppConfig).
 * NEVER cache authentication secrets, wallet balances, task eligibility, or sponsor assignments.
 *
 * Multi-instance limitation: Each Node process maintains its own copy; updates propagate
 * across instances when the TTL expires.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BoundedTtlCache<T = unknown> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;

  constructor(options?: { maxEntries?: number; defaultTtlMs?: number }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? 256);
    this.defaultTtlMs = Math.max(1000, options?.defaultTtlMs ?? 60_000);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs),
    });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  /**
   * Returns cached value or invokes loader with single-flight deduplication
   * so concurrent cache misses only hit MongoDB once.
   */
  async getOrLoad(key: string, loader: () => Promise<T>, ttlMs?: number): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const promise = loader()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }
}

export const policyCache = new BoundedTtlCache<any>({
  maxEntries: 64,
  defaultTtlMs: 30_000, // 30s TTL for low-volatility policies
});
