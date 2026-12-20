import { and, eq } from 'drizzle-orm';
import type { Database } from '../../shared/infrastructure/database.ts';
import { refreshTokens, users } from '../../shared/infrastructure/schema.ts';
import type { RefreshTokenRepository, UserRepository } from '../domain/account.ts';

export function drizzleUserRepository(db: Database): UserRepository {
  return {
    async findByEmail(email) {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row;
    },
    async findById(id) {
      const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return row;
    },
    async create(user) {
      await db.insert(users).values(user);
    },
    async updatePassword(id, passwordHash) {
      await db.update(users).set({ passwordHash }).where(eq(users.id, id));
    },
  };
}

export function drizzleRefreshTokenRepository(db: Database): RefreshTokenRepository {
  return {
    async save(record) {
      await db.insert(refreshTokens).values(record);
    },
    async findByHash(tokenHash) {
      const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash)).limit(1);
      return row;
    },
    async revoke(id) {
      await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.id, id));
    },
    async revokeAllForUser(userId) {
      await db.update(refreshTokens).set({ revoked: true }).where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.revoked, false)));
    },
  };
}
