import { ISmsProvider, SendSmsResult } from './smsProvider.interface';
import { logger } from '../../config/logger';

export type CustomSmsNumberFormat = '10_digit' | '91_prefix' | 'e164';

export interface CustomGatewaySmsConfig {
  baseUrl: string;
  endpointPath: string;
  username: string;
  apiKey: string;
  senderId: string;
  smsType: string;
  peId: string;
  templateId: string;
  numberFormat?: CustomSmsNumberFormat;
  timeoutMs?: number;
  allowInsecureHttp?: boolean;
  allowedHttpRecipients?: string[];
}

export interface ParsedGatewayResponse {
  accepted: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Redacts sensitive query parameters and gateway URLs before logging or surfacing errors.
 */
export function redactGatewaySecrets(input: string): string {
  return input
    .replace(/https?:\/\/[^\s'"]+/gi, '[REDACTED_GATEWAY_URL]')
    .replace(/(apikey|password|token|secret|message)=([^&\s]+)/gi, '$1=[REDACTED]');
}

/**
 * Validates Indian mobile number and formats it for the custom transactional SMS gateway.
 */
export function formatIndianMobileForGateway(
  rawMobile: string,
  format: CustomSmsNumberFormat = '10_digit'
): string {
  const digits = rawMobile.replace(/\D/g, '');
  let tenDigits: string;

  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    tenDigits = digits;
  } else if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    tenDigits = digits.slice(2);
  } else {
    throw new Error('Invalid Indian mobile number for SMS gateway');
  }

  if (format === '91_prefix') return `91${tenDigits}`;
  if (format === 'e164') return `+91${tenDigits}`;
  return tenDigits;
}

/**
 * Builds the exact DLT-registered SMS message wording.
 * Registered template:
 * Dear Customer, Your login OTP is {#var} for Adpayon. Do not share with anyone..
 */
export function buildRegisteredOtpMessage(otp: string): string {
  const sanitizedOtp = otp.trim();
  if (!/^\d{6}$/.test(sanitizedOtp)) {
    throw new Error('OTP must be a 6-digit numeric code');
  }
  return `Dear Customer, Your login OTP is ${sanitizedOtp} for Adpayon. Do not share with anyone..`;
}

/**
 * Validates the custom SMS gateway URL.
 * Enforces strict HTTPS by default; HTTP is permitted only when allowInsecureHttp is explicitly true
 * for isolated staging tests. Rejects embedded credentials and unexpected URL parts.
 */
export function validateGatewayUrl(
  rawBaseUrl: string,
  endpointPath: string,
  options?: { allowInsecureHttp?: boolean }
): URL {
  if (!rawBaseUrl || rawBaseUrl.trim() === '') {
    throw new Error('CUSTOM_SMS_BASE_URL is required');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl.trim());
  } catch {
    throw new Error('CUSTOM_SMS_BASE_URL is not a valid URL');
  }

  const allowInsecureHttp = options?.allowInsecureHttp === true;
  if (parsed.protocol === 'https:') {
    // Allowed
  } else if (parsed.protocol === 'http:' && allowInsecureHttp) {
    // Explicitly opted-in HTTP compatibility for isolated staging tests only
  } else {
    throw new Error('CUSTOM_SMS_BASE_URL must use HTTPS with valid TLS');
  }

  if (parsed.username || parsed.password) {
    throw new Error('CUSTOM_SMS_BASE_URL must not contain embedded credentials');
  }

  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  return new URL(normalizedPath, parsed.origin);
}

/**
 * Enforces strict HTTPS transport without embedded credentials or silent HTTP fallback.
 */
export function validateHttpsGatewayUrl(rawBaseUrl: string, endpointPath: string): URL {
  return validateGatewayUrl(rawBaseUrl, endpointPath, { allowInsecureHttp: false });
}

/**
 * Parses gateway response without blindly treating HTTP 200 as SMS acceptance.
 */
export function parseCustomGatewayResponse(httpStatus: number, rawBody: string): ParsedGatewayResponse {
  if (httpStatus < 200 || httpStatus >= 300) {
    return { accepted: false, error: `SMS gateway rejected request with HTTP ${httpStatus}` };
  }

  const trimmed = (rawBody || '').trim();
  if (!trimmed) {
    return { accepted: false, error: 'SMS gateway returned an empty response' };
  }

  try {
    const parsedJson = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsedJson) && parsedJson.length === 0) {
      return { accepted: false, error: 'SMS gateway returned an empty response array' };
    }
    const firstItem = Array.isArray(parsedJson) ? parsedJson[0] : parsedJson;
    if (!firstItem || typeof firstItem !== 'object' || Array.isArray(firstItem)) {
      return { accepted: false, error: 'SMS gateway returned a malformed JSON response' };
    }
    const json = firstItem as Record<string, any>;
    const statusText = String(json.status ?? json.Status ?? '').trim().toLowerCase();
    const errorCode = json.ErrorCode ?? json.errorCode ?? json.errcode;
    const errorText = json.ErrorMessage ?? json.errorMessage ?? json.error ?? json.errormsg;
    const msgText = typeof json.msg === 'string' ? json.msg.trim() : typeof json.message === 'string' ? json.message.trim() : '';

    if (json.success === false) {
      return { accepted: false, error: 'SMS gateway reported failure' };
    }
    if (['error', 'failed', 'fail', 'rejected', 'invalid'].includes(statusText)) {
      return { accepted: false, error: `SMS gateway rejected message (${statusText})` };
    }
    if (
      errorCode !== undefined &&
      errorCode !== null &&
      !['0', '000', '200', '3001', ''].includes(String(errorCode).trim())
    ) {
      return { accepted: false, error: `SMS gateway error code ${String(errorCode).slice(0, 20)}` };
    }
    if (typeof errorText === 'string' && errorText.trim() !== '') {
      return { accepted: false, error: 'SMS gateway returned an error message' };
    }
    if (
      msgText &&
      !['success', 'ok', 'accepted', 'submitted', 'sent', 'queued'].includes(statusText) &&
      /\b(error|fail|failed|invalid|unauthori[sz]ed|denied|insufficient|reject|rejected|blocked)\b/i.test(msgText)
    ) {
      return { accepted: false, error: 'SMS gateway rejected message' };
    }

    const rawId =
      json.msgid ??
      json.msgId ??
      json.messageId ??
      json.message_id ??
      json.requestId ??
      json.request_id ??
      json.jobId ??
      json.jobid ??
      json.campid ??
      json.id ??
      json.data?.id ??
      json.data?.messageId;

    const sanitizedId =
      rawId !== undefined && rawId !== null && String(rawId).trim() !== ''
        ? String(rawId).replace(/[^\w.-]/g, '').slice(0, 80)
        : undefined;

    const codeText = String(json.responseCode ?? json.ResponseCode ?? json.code ?? '').trim();
    const hasExplicitSuccess =
      json.success === true ||
      ['success', 'ok', 'accepted', 'submitted', 'sent', 'queued'].includes(statusText) ||
      (['200', '3001', '0', '000'].includes(codeText) && Boolean(sanitizedId));

    if (!hasExplicitSuccess) {
      return { accepted: false, error: 'SMS gateway response lacked explicit acceptance confirmation' };
    }

    return { accepted: true, messageId: sanitizedId };
  } catch {
    // Plain-text response handling
    if (/\b(error|fail|failed|invalid|unauthori[sz]ed|denied|insufficient|reject|rejected|blocked)\b/i.test(trimmed)) {
      return { accepted: false, error: 'SMS gateway rejected request' };
    }
    if (/\b(success|submitted|accepted|sent|queued|msgid|jobid)\b/i.test(trimmed)) {
      const idMatch = trimmed.match(/(?:msgid|messageid|jobid|id)\s*[:=]\s*([A-Za-z0-9._-]+)/i);
      return {
        accepted: true,
        messageId: idMatch ? idMatch[1].slice(0, 80) : undefined,
      };
    }
    return { accepted: false, error: 'Unrecognized SMS gateway response format' };
  }
}

/**
 * Custom Transactional SMS Gateway Provider (GET /v2/sendSMS over HTTPS).
 * - Enforces HTTPS + TLS verification
 * - Bounded timeout with zero automatic retries (prevents duplicate SMS)
 * - Redacts API keys, OTPs, and full URLs from all logs and error messages
 */
export class CustomGatewaySmsProvider implements ISmsProvider {
  public readonly name = 'CustomGatewaySmsProvider';
  private readonly endpointUrl: URL;
  private readonly numberFormat: CustomSmsNumberFormat;
  private readonly timeoutMs: number;
  private readonly allowedHttpRecipients: Set<string> | null;

  constructor(
    private readonly config: CustomGatewaySmsConfig,
    private readonly fetchFn: typeof fetch = globalThis.fetch
  ) {
    if (!config.username?.trim()) {
      throw new Error('CustomGatewaySmsProvider initialization failed: username is required');
    }
    if (!config.apiKey?.trim()) {
      throw new Error('CustomGatewaySmsProvider initialization failed: apiKey is required');
    }
    if (!config.senderId?.trim() || !config.smsType?.trim() || !config.peId?.trim() || !config.templateId?.trim()) {
      throw new Error('CustomGatewaySmsProvider initialization failed: senderId, smsType, peId, and templateId are required');
    }

    this.endpointUrl = validateGatewayUrl(config.baseUrl, config.endpointPath || '/v2/sendSMS', {
      allowInsecureHttp: config.allowInsecureHttp === true,
    });
    this.numberFormat = config.numberFormat || '10_digit';
    this.timeoutMs = config.timeoutMs || 8000;
    this.allowedHttpRecipients = Array.isArray(config.allowedHttpRecipients)
      ? new Set(
          config.allowedHttpRecipients
            .map((m) => formatIndianMobileForGateway(m, '10_digit'))
        )
      : null;
  }

  public buildRequestUrl(mobile: string, otp: string): string {
    const formattedNumber = formatIndianMobileForGateway(mobile, this.numberFormat);
    const message = buildRegisteredOtpMessage(otp);

    const params = new URLSearchParams({
      username: this.config.username.trim(),
      message,
      sendername: this.config.senderId.trim(),
      smstype: this.config.smsType.trim(),
      numbers: formattedNumber,
      apikey: this.config.apiKey.trim(),
      peid: this.config.peId.trim(),
      templateid: this.config.templateId.trim(),
    });

    const fullUrl = new URL(this.endpointUrl.toString());
    fullUrl.search = params.toString();
    return fullUrl.toString();
  }

  public async sendOtp(mobile: string, otp: string, purpose: string): Promise<SendSmsResult> {
    let requestUrl: string;
    let maskedMobile: string;

    try {
      const tenDigitMobile = formatIndianMobileForGateway(mobile, '10_digit');
      if (
        this.endpointUrl.protocol === 'http:' &&
        this.allowedHttpRecipients !== null &&
        !this.allowedHttpRecipients.has(tenDigitMobile)
      ) {
        logger.warn(
          { provider: this.name, purpose, mobile: `${tenDigitMobile.slice(0, 2)}••••••${tenDigitMobile.slice(-2)}` },
          'Blocked HTTP SMS dispatch to non-allowlisted mobile in staging HTTP testing mode'
        );
        return {
          success: false,
          error: 'Recipient mobile is not authorized for staging HTTP SMS testing',
        };
      }
      const formatted = formatIndianMobileForGateway(mobile, this.numberFormat);
      maskedMobile = `${formatted.slice(0, 2)}••••••${formatted.slice(-2)}`;
      requestUrl = this.buildRequestUrl(mobile, otp);
    } catch (err: unknown) {
      const msg = err instanceof Error ? redactGatewaySecrets(err.message) : 'Invalid SMS parameters';
      logger.error({ provider: this.name, purpose, err: msg }, 'Custom SMS gateway parameter validation failed');
      return { success: false, error: msg };
    }

    const logContext = {
      provider: this.name,
      gatewayHost: this.endpointUrl.host,
      endpoint: this.endpointUrl.pathname,
      mobile: maskedMobile,
      purpose,
    };

    const parsedRequestUrl = new URL(requestUrl);
    if (
      parsedRequestUrl.origin !== this.endpointUrl.origin ||
      parsedRequestUrl.pathname !== this.endpointUrl.pathname
    ) {
      logger.error(logContext, 'Custom SMS gateway request URL mismatched configured host/endpoint');
      return { success: false, error: 'SMS gateway host or endpoint mismatch' };
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(requestUrl, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
        },
      });
      clearTimeout(timeoutHandle);

      if (response.redirected || (response.status >= 300 && response.status < 400)) {
        logger.error(
          { ...logContext, httpStatus: response.status },
          'Custom SMS gateway attempted redirect; rejected for security'
        );
        return {
          success: false,
          error: 'SMS gateway redirects are not permitted',
        };
      }

      const rawBody = await response.text();
      const parsed = parseCustomGatewayResponse(response.status, rawBody);

      if (!parsed.accepted) {
        logger.error(
          { ...logContext, httpStatus: response.status, reason: parsed.error },
          'Custom SMS gateway did not accept OTP request'
        );
        return {
          success: false,
          error: parsed.error || 'SMS provider rejected the request',
        };
      }

      logger.info(
        { ...logContext, accepted: true, messageId: parsed.messageId },
        'Custom SMS gateway accepted OTP request for transmission'
      );

      return {
        success: true,
        messageId: parsed.messageId || `custom-gw-accepted-${Date.now()}`,
      };
    } catch (err: unknown) {
      clearTimeout(timeoutHandle);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const safeError = isTimeout
        ? 'SMS provider request timed out'
        : redactGatewaySecrets(err instanceof Error ? err.message : 'SMS gateway network error');

      // Do NOT retry on timeout/ambiguous failure to avoid duplicate SMS dispatch
      logger.error({ ...logContext, isTimeout, err: safeError }, 'Custom SMS gateway transport error');
      return {
        success: false,
        error: safeError,
      };
    }
  }
}
