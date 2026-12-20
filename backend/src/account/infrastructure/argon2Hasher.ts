import { hash, verify } from '@node-rs/argon2';
import type { PasswordHasher } from '../domain/account.ts';

/** Argon2id con los parámetros recomendados por OWASP. */
export const argon2Hasher: PasswordHasher = {
  hash: (password) => hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 }),
  verify: async (passwordHash, password) => {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  },
};
