import { env } from '../../config/env';
import { logger } from '../../config/logger';

export interface PushMessagePayload {
  to: string;
  title: string;
  body: string;
  channelId?: string;
  sound?: 'default';
  priority?: 'default' | 'high';
  data?: Record<string, unknown>;
}

export interface PushTicketResult {
  token: string;
  status: 'ok' | 'error' | 'skipped';
  ticketId?: string;
  errorCode?: string;
  errorMessage?: string;
  transient?: boolean;
  invalidToken?: boolean;
}

export interface PushReceiptResult {
  ticketId: string;
  status: 'ok' | 'error' | 'pending';
  errorCode?: string;
  errorMessage?: string;
  invalidToken?: boolean;
  transient?: boolean;
}

export interface IPushProvider {
  readonly name: 'expo_fcm' | 'mock' | 'disabled';
  readonly isEnabled: boolean;
  sendBatch(messages: PushMessagePayload[]): Promise<PushTicketResult[]>;
  fetchReceipts(ticketIds: string[]): Promise<PushReceiptResult[]>;
}

const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,128}\]$/;
const MOCK_TOKEN_REGEX = /^MockPushToken\[[A-Za-z0-9_-]{4,128}\]$/;

export function isValidPushToken(token: string, allowMock: boolean): boolean {
  const trimmed = token.trim();
  if (EXPO_TOKEN_REGEX.test(trimmed)) return true;
  if (allowMock && MOCK_TOKEN_REGEX.test(trimmed)) return true;
  return false;
}

export function maskPushToken(token: string): string {
  if (!token || token.length < 12) return '***';
  return `${token.slice(0, 10)}...${token.slice(-6)}`;
}

/**
 * Explicit disabled provider: never simulates successful push delivery.
 */
export class DisabledPushProvider implements IPushProvider {
  readonly name = 'disabled' as const;
  readonly isEnabled = false;

  async sendBatch(messages: PushMessagePayload[]): Promise<PushTicketResult[]> {
    return messages.map((m) => ({
      token: m.to,
      status: 'skipped',
      errorCode: 'PUSH_DISABLED',
      errorMessage: 'Push provider is explicitly disabled (no FCM v1 credentials configured).',
    }));
  }

  async fetchReceipts(_ticketIds: string[]): Promise<PushReceiptResult[]> {
    return [];
  }
}

/**
 * Real Expo Push Service (FCM v1 backend). Bounded chunks of 100.
 */
export class ExpoFcmPushProvider implements IPushProvider {
  readonly name = 'expo_fcm' as const;
  readonly isEnabled = true;

  private readonly sendUrl = 'https://exp.host/--/api/v2/push/send';
  private readonly receiptsUrl = 'https://exp.host/--/api/v2/push/getReceipts';

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (env.EXPO_ACCESS_TOKEN) {
      headers.Authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
    }
    return headers;
  }

  async sendBatch(messages: PushMessagePayload[]): Promise<PushTicketResult[]> {
    const results: PushTicketResult[] = [];
    const CHUNK_SIZE = 100;

    for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
      const chunk = messages.slice(i, i + CHUNK_SIZE);
      const validChunk: PushMessagePayload[] = [];

      for (const msg of chunk) {
        if (!EXPO_TOKEN_REGEX.test(msg.to)) {
          results.push({
            token: msg.to,
            status: 'error',
            errorCode: 'INVALID_TOKEN',
            errorMessage: 'Push token does not match Expo format.',
            invalidToken: true,
          });
        } else {
          validChunk.push(msg);
        }
      }

      if (validChunk.length === 0) continue;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(this.sendUrl, {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify(
            validChunk.map((m) => ({
              to: m.to,
              title: m.title,
              body: m.body,
              channelId: m.channelId || 'default',
              sound: m.sound || 'default',
              priority: m.priority || 'high',
              data: m.data || {},
            }))
          ),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (res.status === 429 || res.status >= 500) {
          logger.warn({ status: res.status, count: validChunk.length }, 'Expo Push transient HTTP error');
          for (const msg of validChunk) {
            results.push({
              token: msg.to,
              status: 'error',
              errorCode: res.status === 429 ? 'RATE_LIMITED' : `HTTP_${res.status}`,
              errorMessage: `Expo Push transient error (${res.status})`,
              transient: true,
            });
          }
          continue;
        }

        const json = (await res.json()) as { data?: Array<any> };
        const tickets = Array.isArray(json?.data) ? json.data : [];

        for (let idx = 0; idx < validChunk.length; idx++) {
          const msg = validChunk[idx];
          const ticket = tickets[idx];
          if (ticket?.status === 'ok' && ticket?.id) {
            results.push({ token: msg.to, status: 'ok', ticketId: String(ticket.id) });
          } else {
            const errCode = String(ticket?.details?.error || 'EXPO_SEND_ERROR');
            const isInvalid = errCode === 'DeviceNotRegistered';
            results.push({
              token: msg.to,
              status: 'error',
              errorCode: errCode,
              errorMessage: String(ticket?.message || 'Push send rejected by Expo'),
              invalidToken: isInvalid,
              transient: errCode === 'MessageRateExceeded',
            });
          }
        }
      } catch (err: any) {
        logger.warn({ errName: err?.name, count: validChunk.length }, 'Expo Push network failure');
        for (const msg of validChunk) {
          results.push({
            token: msg.to,
            status: 'error',
            errorCode: 'NETWORK_ERROR',
            errorMessage: 'Network or timeout error contacting Expo Push Service',
            transient: true,
          });
        }
      }
    }

    return results;
  }

  async fetchReceipts(ticketIds: string[]): Promise<PushReceiptResult[]> {
    const results: PushReceiptResult[] = [];
    const CHUNK_SIZE = 300;

    for (let i = 0; i < ticketIds.length; i += CHUNK_SIZE) {
      const chunk = ticketIds.slice(i, i + CHUNK_SIZE);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(this.receiptsUrl, {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({ ids: chunk }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (res.status === 429 || res.status >= 500) {
          for (const id of chunk) {
            results.push({
              ticketId: id,
              status: 'pending',
              errorCode: `HTTP_${res.status}`,
              transient: true,
            });
          }
          continue;
        }

        const json = (await res.json()) as { data?: Record<string, any> };
        const receipts = json?.data && typeof json.data === 'object' ? json.data : {};

        for (const id of chunk) {
          const receipt = receipts[id];
          if (!receipt) {
            results.push({ ticketId: id, status: 'pending' });
          } else if (receipt.status === 'ok') {
            results.push({ ticketId: id, status: 'ok' });
          } else {
            const errCode = String(receipt?.details?.error || 'EXPO_RECEIPT_ERROR');
            results.push({
              ticketId: id,
              status: 'error',
              errorCode: errCode,
              errorMessage: String(receipt?.message || 'Push receipt error'),
              invalidToken: errCode === 'DeviceNotRegistered',
              transient: errCode === 'MessageRateExceeded',
            });
          }
        }
      } catch {
        for (const id of chunk) {
          results.push({ ticketId: id, status: 'pending', errorCode: 'NETWORK_ERROR', transient: true });
        }
      }
    }

    return results;
  }
}

/**
 * Isolated mock provider strictly for automated tests (adpayon_test) and local sandbox verification.
 */
export class MockPushProvider implements IPushProvider {
  readonly name = 'mock' as const;
  readonly isEnabled = true;

  public sentMessages: PushMessagePayload[] = [];
  public behaviorByToken: Map<
    string,
    'ok' | 'transient' | 'permanent' | 'device_not_registered' | 'receipt_device_not_registered' | 'receipt_error'
  > = new Map();
  private ticketBehaviors: Map<string, string> = new Map();
  private seq = 0;

  reset(): void {
    this.sentMessages = [];
    this.behaviorByToken.clear();
    this.ticketBehaviors.clear();
    this.seq = 0;
  }

  async sendBatch(messages: PushMessagePayload[]): Promise<PushTicketResult[]> {
    const out: PushTicketResult[] = [];
    for (const m of messages) {
      this.sentMessages.push(m);
      const mode = this.behaviorByToken.get(m.to) || 'ok';
      if (mode === 'transient') {
        out.push({
          token: m.to,
          status: 'error',
          errorCode: 'MOCK_TRANSIENT_ERROR',
          errorMessage: 'Simulated transient provider error',
          transient: true,
        });
      } else if (mode === 'permanent') {
        out.push({
          token: m.to,
          status: 'error',
          errorCode: 'MOCK_PERMANENT_ERROR',
          errorMessage: 'Simulated permanent provider error',
          transient: false,
        });
      } else if (mode === 'device_not_registered') {
        out.push({
          token: m.to,
          status: 'error',
          errorCode: 'DeviceNotRegistered',
          errorMessage: 'Simulated unregistered device',
          invalidToken: true,
        });
      } else {
        const ticketId = `mock-ticket-${++this.seq}`;
        this.ticketBehaviors.set(ticketId, mode);
        out.push({ token: m.to, status: 'ok', ticketId });
      }
    }
    return out;
  }

  async fetchReceipts(ticketIds: string[]): Promise<PushReceiptResult[]> {
    return ticketIds.map((ticketId) => {
      const mode = this.ticketBehaviors.get(ticketId) || 'ok';
      if (mode === 'receipt_device_not_registered') {
        return {
          ticketId,
          status: 'error',
          errorCode: 'DeviceNotRegistered',
          errorMessage: 'Simulated receipt DeviceNotRegistered',
          invalidToken: true,
        };
      }
      if (mode === 'receipt_error') {
        return {
          ticketId,
          status: 'error',
          errorCode: 'MOCK_RECEIPT_FAILURE',
          errorMessage: 'Simulated receipt error',
        };
      }
      return { ticketId, status: 'ok' };
    });
  }
}

let activeProviderOverride: IPushProvider | null = null;
const disabledProvider = new DisabledPushProvider();
const expoFcmProvider = new ExpoFcmPushProvider();

export function setPushProviderOverride(provider: IPushProvider | null): void {
  activeProviderOverride = provider;
}

export function getPushProvider(): IPushProvider {
  if (activeProviderOverride) return activeProviderOverride;
  if (env.PUSH_PROVIDER === 'expo_fcm' && env.EXPO_PUSH_ENABLED) {
    return expoFcmProvider;
  }
  if (env.PUSH_PROVIDER === 'mock' && (env.NODE_ENV === 'test' || env.NODE_ENV === 'sandbox' || env.APP_ENV === 'sandbox')) {
    return mockSingleton;
  }
  return disabledProvider;
}

const mockSingleton = new MockPushProvider();

export function getPushProviderDiagnostics() {
  const provider = getPushProvider();
  return {
    configuredProvider: env.PUSH_PROVIDER,
    expoPushEnabled: env.EXPO_PUSH_ENABLED,
    hasExpoAccessToken: Boolean(env.EXPO_ACCESS_TOKEN),
    activeProvider: provider.name,
    isEnabled: provider.isEnabled,
    workerEnabled: env.NOTIFICATION_WORKER_ENABLED,
    workerIntervalMs: env.NOTIFICATION_WORKER_INTERVAL_MS,
  };
}
