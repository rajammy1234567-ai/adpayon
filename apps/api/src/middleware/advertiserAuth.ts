import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AdvertiserAccount, IAdvertiserAccount } from '../models';

export const ADVERTISER_JWT_ISSUER = 'adpayon-advertiser';
export const ADVERTISER_TOKEN_EXPIRY = '2h';

export interface AdvertiserTokenPayload {
  advertiserId: string;
  role: 'ADVERTISER';
  mobile: string;
}

export interface AdvertiserAuthenticatedRequest extends Request {
  advertiser?: IAdvertiserAccount;
  advertiserToken?: AdvertiserTokenPayload;
}

export function generateAdvertiserAccessToken(payload: AdvertiserTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: ADVERTISER_TOKEN_EXPIRY,
    issuer: ADVERTISER_JWT_ISSUER,
  });
}

export function verifyAdvertiserAccessToken(token: string): AdvertiserTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ADVERTISER_JWT_ISSUER,
    }) as AdvertiserTokenPayload;
    if (decoded.role !== 'ADVERTISER' || !decoded.advertiserId) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Verifies advertiser JWT (strictly separate issuer/role from customer & Admin tokens)
 * and reloads current database state.
 */
export async function requireAdvertiserAuth(
  req: AdvertiserAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Advertiser authentication required' },
    });
    return;
  }

  const token = authHeader.substring(7).trim();
  const payload = verifyAdvertiserAccessToken(token);
  if (!payload) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_ADVERTISER_TOKEN', message: 'Invalid or expired advertiser token' },
    });
    return;
  }

  const account = await AdvertiserAccount.findById(payload.advertiserId);
  if (!account) {
    res.status(401).json({
      success: false,
      error: { code: 'ACCOUNT_NOT_FOUND', message: 'Advertiser account not found' },
    });
    return;
  }

  req.advertiser = account;
  req.advertiserToken = payload;
  next();
}

/**
 * Requires ACTIVE approved advertiser account with assigned canonical Sponsor identity.
 */
export async function requireActiveAdvertiser(
  req: AdvertiserAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const account = req.advertiser;
  if (!account) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Advertiser authentication required' },
    });
    return;
  }
  if (account.status !== 'ACTIVE' || !account.sponsorRef || !account.sponsorId) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ADVERTISER_NOT_ACTIVE',
        message: `Advertiser account is currently ${account.status}. Approval and Sponsor ID assignment required.`,
      },
    });
    return;
  }
  next();
}
