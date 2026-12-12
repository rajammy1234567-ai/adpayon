import { ISmsProvider, SendSmsResult } from './smsProvider.interface';
import { DevOtpProvider, devOtpProvider } from './devOtpProvider';
import { Msg91SmsProvider } from './msg91SmsProvider';
import {
  CustomGatewaySmsProvider,
  validateGatewayUrl,
  validateHttpsGatewayUrl,
} from './customGatewaySmsProvider';
import { MockSmsProvider, mockSmsProvider } from './mockSmsProvider';
import { StagingManualOtpProvider } from './stagingManualOtpProvider';
import { TerminalOtpProvider } from './terminalOtpProvider';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export * from './smsProvider.interface';
export * from './devOtpProvider';
export * from './msg91SmsProvider';
export * from './customGatewaySmsProvider';
export * from './mockSmsProvider';
export * from './stagingManualOtpProvider';
export * from './terminalOtpProvider';

class FailClosedSmsProvider implements ISmsProvider {
  public readonly name = 'FailClosedSmsProvider';
  public async sendOtp(mobile: string, _otp: string, purpose: string): Promise<SendSmsResult> {
    logger.error(
      { provider: this.name, mobile: `${mobile.slice(0, 4)}••••${mobile.slice(-2)}`, purpose },
      'SMS delivery blocked: Valid SMS gateway is not configured or failed HTTPS validation.'
    );
    return {
      success: false,
      error: 'SMS service is temporarily unavailable. Please contact support.',
    };
  }
}

class ClientStagingOtpProvider implements ISmsProvider {
  public readonly name = 'ClientStagingOtpProvider';
  public async sendOtp(mobile: string, _otp: string, purpose: string): Promise<SendSmsResult> {
    const maskedMobile = `${mobile.slice(0, 4)}••••${mobile.slice(-2)}`;
    logger.info(
      { provider: this.name, mobile: maskedMobile, purpose },
      'Client staging in-app OTP dispatched successfully'
    );
    return {
      success: true,
      messageId: `staging-inapp-${Date.now()}`,
    };
  }
}

const clientStagingOtpProvider = new ClientStagingOtpProvider();

function isProductionRuntime(): boolean {
  return (
    env.APP_ENV === 'production' ||
    (env.NODE_ENV === 'production' &&
      env.APP_ENV !== 'client_staging' &&
      env.APP_ENV !== 'staging' &&
      env.APP_ENV !== 'test' &&
      env.APP_ENV !== 'sandbox')
  );
}

function getStagingHttpAllowlist(): string[] {
  return (env.CUSTOM_SMS_STAGING_HTTP_ALLOWLIST || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isInsecureHttpAllowedForCustomGateway(): boolean {
  return env.CUSTOM_SMS_ALLOW_INSECURE_HTTP === true && !isProductionRuntime();
}

const failClosedProvider = new FailClosedSmsProvider();

let testProviderOverride: ISmsProvider | null = null;
let stagingManualInstance: StagingManualOtpProvider | null = null;
let terminalOtpInstance: TerminalOtpProvider | null = null;
let msg91Instance: Msg91SmsProvider | null = null;
let customGatewayInstance: CustomGatewaySmsProvider | null = null;

/**
 * Resolves the active SMS provider instance based on runtime environment configuration.
 */
export function getSmsProvider(): ISmsProvider {
  if (testProviderOverride) {
    return testProviderOverride;
  }

  if (env.TERMINAL_OTP_ENABLED) {
    if (!terminalOtpInstance) {
      const allowlist = (env.TERMINAL_OTP_ALLOWLIST_MOBILES || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      terminalOtpInstance = new TerminalOtpProvider({
        enabled: true,
        allowlistedMobiles: allowlist,
      });
    }
    return terminalOtpInstance;
  }

  if (env.SMS_PROVIDER === 'mock') {
    return mockSmsProvider;
  }

  if (env.SMS_PROVIDER === 'staging_manual') {
    if (!stagingManualInstance) {
      const allowlist = (env.STAGING_REVIEWER_MOBILES || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      stagingManualInstance = new StagingManualOtpProvider({
        operatorSecret: env.STAGING_OPERATOR_SECRET || env.OTP_HMAC_SECRET,
        allowlistedMobiles: allowlist,
      });
    }
    return stagingManualInstance;
  }

  if (env.SMS_PROVIDER === 'custom_gateway') {
    if (!customGatewayInstance) {
      if (
        !env.CUSTOM_SMS_BASE_URL ||
        !env.CUSTOM_SMS_USERNAME ||
        !env.CUSTOM_SMS_API_KEY ||
        !env.CUSTOM_SMS_PE_ID ||
        !env.CUSTOM_SMS_TEMPLATE_ID
      ) {
        logger.error('SMS_PROVIDER is set to custom_gateway but required CUSTOM_SMS_* variables are missing. Failing closed.');
        return failClosedProvider;
      }
      try {
        const allowInsecureHttp = isInsecureHttpAllowedForCustomGateway();
        if (env.CUSTOM_SMS_ALLOW_INSECURE_HTTP && isProductionRuntime()) {
          logger.error(
            'CUSTOM_SMS_ALLOW_INSECURE_HTTP=true is strictly prohibited in production. Failing closed.'
          );
          return failClosedProvider;
        }
        const stagingAllowlist = getStagingHttpAllowlist();
        const allowedHttpRecipients =
          (env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging') && stagingAllowlist.length > 0
            ? stagingAllowlist
            : undefined;
        if (allowInsecureHttp && !allowedHttpRecipients) {
          logger.warn(
            'Plaintext HTTP SMS gateway compatibility is active in client_staging for unrestricted valid Indian mobile numbers. Rotate API key and switch to HTTPS before production.'
          );
        }
        customGatewayInstance = new CustomGatewaySmsProvider({
          baseUrl: env.CUSTOM_SMS_BASE_URL,
          endpointPath: env.CUSTOM_SMS_ENDPOINT_PATH,
          username: env.CUSTOM_SMS_USERNAME,
          apiKey: env.CUSTOM_SMS_API_KEY,
          senderId: env.CUSTOM_SMS_SENDER_ID,
          smsType: env.CUSTOM_SMS_TYPE,
          peId: env.CUSTOM_SMS_PE_ID,
          templateId: env.CUSTOM_SMS_TEMPLATE_ID,
          numberFormat: env.CUSTOM_SMS_NUMBER_FORMAT,
          timeoutMs: env.CUSTOM_SMS_TIMEOUT_MS,
          allowInsecureHttp,
          allowedHttpRecipients,
        });
      } catch (err: unknown) {
        logger.error(
          { err: err instanceof Error ? err.message : 'Invalid custom_gateway config' },
          'SMS_PROVIDER=custom_gateway initialization failed (HTTPS/config check). Falling closed.'
        );
        return failClosedProvider;
      }
    }
    return customGatewayInstance;
  }

  if (env.SMS_PROVIDER === 'msg91') {
    if (!msg91Instance) {
      if (!env.MSG91_AUTH_KEY) {
        logger.error('SMS_PROVIDER is set to msg91 but MSG91_AUTH_KEY is not configured. Falling closed.');
        return failClosedProvider;
      }
      msg91Instance = new Msg91SmsProvider({
        authKey: env.MSG91_AUTH_KEY,
        flowId: env.MSG91_FLOW_ID,
        dltTemplateId: env.MSG91_DLT_TE_ID,
        senderId: env.MSG91_SENDER_ID,
      });
    }
    return msg91Instance;
  }

  if (env.DEV_OTP_ENABLED && env.NODE_ENV !== 'production') {
    return devOtpProvider;
  }

  if (env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging') {
    return clientStagingOtpProvider;
  }

  return failClosedProvider;
}

/**
 * Registers an isolated provider for unit or integration testing.
 * Pass null to restore default behavior.
 */
export function setSmsProviderForTesting(provider: ISmsProvider | null): void {
  testProviderOverride = provider;
  if (!provider) {
    customGatewayInstance = null;
  }
}

/**
 * Returns sanitized SMS provider readiness diagnostics for startup logging.
 * Never exposes API keys, credentials, or query strings.
 */
export function getSmsProviderDiagnostics() {
  const hasAllCustomFields = Boolean(
    env.CUSTOM_SMS_BASE_URL &&
      env.CUSTOM_SMS_USERNAME &&
      env.CUSTOM_SMS_API_KEY &&
      env.CUSTOM_SMS_PE_ID &&
      env.CUSTOM_SMS_TEMPLATE_ID
  );

  let httpsValid = false;
  let httpAllowedAndValid = false;
  let gatewayHost: string | null = null;
  let transportProtocol: string | null = null;
  const allowInsecureHttp = isInsecureHttpAllowedForCustomGateway();

  if (env.CUSTOM_SMS_BASE_URL) {
    try {
      const parsed = validateHttpsGatewayUrl(env.CUSTOM_SMS_BASE_URL, env.CUSTOM_SMS_ENDPOINT_PATH);
      httpsValid = true;
      gatewayHost = parsed.host;
      transportProtocol = parsed.protocol;
    } catch {
      httpsValid = false;
      if (allowInsecureHttp) {
        try {
          const parsedHttp = validateGatewayUrl(env.CUSTOM_SMS_BASE_URL, env.CUSTOM_SMS_ENDPOINT_PATH, {
            allowInsecureHttp: true,
          });
          httpAllowedAndValid = true;
          gatewayHost = parsedHttp.host;
          transportProtocol = parsedHttp.protocol;
        } catch {
          httpAllowedAndValid = false;
        }
      }
    }
  }

  const active = getSmsProvider();
  return {
    smsProviderEnv: env.SMS_PROVIDER,
    appEnv: env.APP_ENV,
    selectedProvider: active.name,
    customGatewayConfigured: hasAllCustomFields,
    customGatewayHttpsValid: httpsValid,
    customGatewayInsecureHttpAllowed: allowInsecureHttp,
    customGatewayHttpValid: httpAllowedAndValid,
    stagingHttpAllowlistCount: getStagingHttpAllowlist().length,
    transportProtocol,
    gatewayHost,
    endpointPath: env.CUSTOM_SMS_ENDPOINT_PATH,
    numberFormat: env.CUSTOM_SMS_NUMBER_FORMAT,
    timeoutMs: env.CUSTOM_SMS_TIMEOUT_MS,
    warning:
      hasAllCustomFields && env.SMS_PROVIDER !== 'custom_gateway'
        ? 'CUSTOM_SMS_* variables detected but SMS_PROVIDER is not set to custom_gateway'
        : httpAllowedAndValid
          ? getStagingHttpAllowlist().length > 0
            ? 'Insecure HTTP SMS gateway compatibility is active for allowlisted staging numbers only; rotate API key and switch to HTTPS before production.'
            : 'Insecure HTTP SMS gateway compatibility is active in client_staging for unrestricted valid Indian mobile numbers; rotate API key and switch to HTTPS before production.'
          : undefined,
  };
}
