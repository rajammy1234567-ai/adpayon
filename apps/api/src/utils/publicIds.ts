import crypto from 'node:crypto';

// Unambiguous Crockford-like alphabet (32 chars, no 0/O/1/I)
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const ID_BODY_LENGTH = 12;

export const SPONSOR_ID_REGEX = /^SPN-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;
export const TASK_ID_REGEX = /^TSK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;

function randomBody(length = ID_BODY_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

/**
 * Generates a permanent, non-PII public Sponsor ID (60 bits of entropy).
 * Example: SPN-8F4K2M9X7Q6T
 */
export function generateSponsorId(): string {
  return `SPN-${randomBody(ID_BODY_LENGTH)}`;
}

/**
 * Generates a permanent, non-PII public Task ID (60 bits of entropy).
 * Example: TSK-9H7M4X2K8Q6P
 */
export function generateTaskId(): string {
  return `TSK-${randomBody(ID_BODY_LENGTH)}`;
}

export function isValidSponsorId(value: unknown): value is string {
  return typeof value === 'string' && SPONSOR_ID_REGEX.test(value.trim().toUpperCase());
}

export function isValidTaskId(value: unknown): value is string {
  return typeof value === 'string' && TASK_ID_REGEX.test(value.trim().toUpperCase());
}

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  return e.code === 11000;
}

/**
 * Executes a creation operation that generates a public ID with bounded
 * retry on MongoDB duplicate-key collisions (E11000).
 */
export async function createWithPublicIdRetry<T>(
  attemptFn: (attempt: number) => Promise<T>,
  maxAttempts = 5
): Promise<{ result: T; collisions: number }> {
  let collisions = 0;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await attemptFn(attempt);
      return { result, collisions };
    } catch (err) {
      if (isDuplicateKeyError(err) && attempt < maxAttempts) {
        collisions += 1;
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to generate a unique public identifier after maximum retries');
}
