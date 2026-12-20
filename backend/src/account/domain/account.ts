export const PASSWORD_MIN_LENGTH = 8;

export interface User {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

export interface UserWithPassword extends User {
  readonly passwordHash: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

export interface EmailSender {
  send(to: string, subject: string, body: string): Promise<void>;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserWithPassword | undefined>;
  findById(id: string): Promise<UserWithPassword | undefined>;
  create(user: UserWithPassword): Promise<void>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
}

export interface RefreshTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly revoked: boolean;
}

export interface RefreshTokenRepository {
  save(record: RefreshTokenRecord & { tokenHash: string }): Promise<void>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | undefined>;
  revoke(id: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}
