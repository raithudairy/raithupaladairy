import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { PASSWORD_MAX_BYTES, type UserRole } from '@raithupaladairy/shared';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'rpd_refresh' as const;

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  tokenVersion: number;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  tokenVersion: number;
  jti: string;
  type: 'refresh';
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateTemporaryPassword(length = 12): string {
  // All characters in the alphabet below are 1-byte ASCII, so cap length at bcrypt's 72-byte limit.
  const safeLength = Math.max(8, Math.min(length, PASSWORD_MAX_BYTES));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)]!,
    lower[crypto.randomInt(lower.length)]!,
    digits[crypto.randomInt(digits.length)]!,
    symbols[crypto.randomInt(symbols.length)]!,
  ];
  for (let i = chars.length; i < safeLength; i++) {
    chars.push(all[crypto.randomInt(all.length)]!);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

export function signAccessToken(payload: {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}): string {
  const body: AccessTokenPayload = {
    sub: payload.userId,
    role: payload.role,
    tokenVersion: payload.tokenVersion,
    type: 'access',
  };
  return jwt.sign(body, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: {
  userId: string;
  tokenVersion: number;
}): { token: string; expiresAt: Date } {
  const jti = crypto.randomUUID();
  const body: RefreshTokenPayload = {
    sub: payload.userId,
    tokenVersion: payload.tokenVersion,
    jti,
    type: 'refresh',
  };
  const token = jwt.sign(body, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL as SignOptions['expiresIn'],
  });
  const decoded = jwt.decode(token) as { exp?: number } | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return { token, expiresAt };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    (decoded as AccessTokenPayload).type !== 'access' ||
    typeof (decoded as AccessTokenPayload).sub !== 'string' ||
    typeof (decoded as AccessTokenPayload).tokenVersion !== 'number'
  ) {
    throw new Error('Invalid access token payload');
  }
  return decoded as AccessTokenPayload;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    (decoded as RefreshTokenPayload).type !== 'refresh' ||
    typeof (decoded as RefreshTokenPayload).sub !== 'string' ||
    typeof (decoded as RefreshTokenPayload).tokenVersion !== 'number'
  ) {
    throw new Error('Invalid refresh token payload');
  }
  return decoded as RefreshTokenPayload;
}
