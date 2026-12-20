import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL = '1h';

export interface TokenService {
  accessToken(userId: string): Promise<string>;
  verifyAccessToken(token: string): Promise<string | null>;
  /** Token de recuperación sin tabla: va atado a la contraseña actual, así sirve una sola vez. */
  resetToken(userId: string, passwordHash: string): Promise<string>;
  verifyResetToken(token: string): Promise<{ userId: string; fingerprint: string } | null>;
}

export function passwordFingerprint(passwordHash: string): string {
  return sha256(passwordHash).slice(0, 32);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

/** Token opaco aleatorio de 32 bytes (Base64 URL). */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function jwtTokenService(secret: string): TokenService {
  const key = new TextEncoder().encode(secret);
  return {
    accessToken: (userId) =>
      new SignJWT({ typ: 'access' }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`).sign(key),
    async verifyAccessToken(token) {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
        return payload.typ === 'access' && typeof payload.sub === 'string' ? payload.sub : null;
      } catch {
        return null;
      }
    },
    resetToken: (userId, passwordHash) =>
      new SignJWT({ typ: 'reset', fp: passwordFingerprint(passwordHash) }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(RESET_TOKEN_TTL).sign(key),
    async verifyResetToken(token) {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
        if (payload.typ !== 'reset' || typeof payload.sub !== 'string' || typeof payload.fp !== 'string') return null;
        return { userId: payload.sub, fingerprint: payload.fp };
      } catch {
        return null;
      }
    },
  };
}
