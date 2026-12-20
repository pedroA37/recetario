import { AppError } from '../../shared/api/errors.ts';
import type { CookbookService } from '../../cookbooks/application/cookbookService.ts';
import {
  normalizeEmail,
  PASSWORD_MIN_LENGTH,
  type EmailSender,
  type PasswordHasher,
  type RefreshTokenRepository,
  type User,
  type UserRepository,
} from '../domain/account.ts';
import { passwordFingerprint, randomToken, REFRESH_TOKEN_TTL_MS, sha256, type TokenService } from '../infrastructure/tokens.ts';

export interface Session {
  readonly user: User;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly refreshExpiresAt: Date;
  readonly defaultCookbookId?: string;
}

interface Deps {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  hasher: PasswordHasher;
  tokens: TokenService;
  email: EmailSender;
  cookbooks: CookbookService;
  frontendUrl: string;
  newId: () => string;
  now: () => Date;
}

const invalidCredentials = () => new AppError('INVALID_CREDENTIALS', 'Email o contraseña incorrectos', 401);
const publicUser = (u: User): User => ({ id: u.id, email: u.email, displayName: u.displayName });

/** Controlador (GRASP): un método por caso de uso de CU01. */
export function accountService(deps: Deps) {
  async function issueSession(user: User): Promise<Omit<Session, 'defaultCookbookId'>> {
    const refreshToken = randomToken();
    const refreshExpiresAt = new Date(deps.now().getTime() + REFRESH_TOKEN_TTL_MS);
    await deps.refreshTokens.save({ id: deps.newId(), userId: user.id, tokenHash: sha256(refreshToken), expiresAt: refreshExpiresAt, revoked: false });
    return { user: publicUser(user), accessToken: await deps.tokens.accessToken(user.id), refreshToken, refreshExpiresAt };
  }

  function checkPassword(password: string) {
    if (password.length < PASSWORD_MIN_LENGTH) throw new AppError('PASSWORD_TOO_SHORT', `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`, 400);
  }

  return {
    async register(input: { email: string; password: string; displayName: string; localCookbookId?: string | undefined }): Promise<Session> {
      checkPassword(input.password);
      const email = normalizeEmail(input.email);
      if (await deps.users.findByEmail(email)) throw new AppError('EMAIL_TAKEN', 'Ya hay una cuenta con ese email', 409);
      const user = { id: deps.newId(), email, displayName: input.displayName.trim(), passwordHash: await deps.hasher.hash(input.password) };
      await deps.users.create(user);
      const defaultCookbookId = await deps.cookbooks.createDefault(user.id, input.localCookbookId, deps.newId);
      return { ...(await issueSession(user)), defaultCookbookId };
    },

    async login(input: { email: string; password: string }): Promise<Session> {
      const user = await deps.users.findByEmail(normalizeEmail(input.email));
      if (!user || !(await deps.hasher.verify(user.passwordHash, input.password))) throw invalidCredentials();
      return issueSession(user);
    },

    /** Rota el refresh token en cada uso. Si llega uno ya revocado (robado y reusado), revoca todos. */
    async refresh(refreshToken: string): Promise<Session> {
      const record = await deps.refreshTokens.findByHash(sha256(refreshToken));
      const expired = () => new AppError('INVALID_REFRESH_TOKEN', 'Tu sesión venció. Volvé a ingresar.', 401);
      if (!record) throw expired();
      if (record.revoked) {
        await deps.refreshTokens.revokeAllForUser(record.userId);
        throw expired();
      }
      if (record.expiresAt <= deps.now()) throw expired();
      const user = await deps.users.findById(record.userId);
      if (!user) throw expired();
      await deps.refreshTokens.revoke(record.id);
      return issueSession(user);
    },

    async logout(refreshToken: string | undefined): Promise<void> {
      if (!refreshToken) return;
      const record = await deps.refreshTokens.findByHash(sha256(refreshToken));
      if (record) await deps.refreshTokens.revoke(record.id);
    },

    /** Siempre responde igual, exista o no el email (no revela qué cuentas existen). */
    async requestPasswordReset(rawEmail: string): Promise<void> {
      const user = await deps.users.findByEmail(normalizeEmail(rawEmail));
      if (!user) return;
      const token = await deps.tokens.resetToken(user.id, user.passwordHash);
      const link = `${deps.frontendUrl.replace(/\/$/, '')}/restablecer?token=${encodeURIComponent(token)}`;
      await deps.email.send(user.email, 'Recuperá tu contraseña de Recetario', `Para elegir una contraseña nueva entrá a: ${link}\nEl link vence en 1 hora.`);
    },

    async resetPassword(input: { token: string; password: string }): Promise<void> {
      checkPassword(input.password);
      const invalid = () => new AppError('INVALID_RESET_TOKEN', 'El link para cambiar la contraseña no es válido o ya venció', 400);
      const payload = await deps.tokens.verifyResetToken(input.token);
      if (!payload) throw invalid();
      const user = await deps.users.findById(payload.userId);
      if (!user || passwordFingerprint(user.passwordHash) !== payload.fingerprint) throw invalid();
      await deps.users.updatePassword(user.id, await deps.hasher.hash(input.password));
      await deps.refreshTokens.revokeAllForUser(user.id);
    },
  };
}

export type AccountService = ReturnType<typeof accountService>;
