import { db } from '../../../shared/db/db.ts';
import { api, refreshSession, tokenStore } from '../../../shared/api/httpClient.ts';

export interface AccountUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

interface AuthResponse {
  readonly user: AccountUser;
  readonly accessToken: string;
  readonly defaultCookbookId?: string;
}

// Guardamos el usuario (no los tokens) para saber offline que hay sesión.
// El access token vive solo en memoria; el refresh token, en una cookie HttpOnly.
const KEY = 'user';
type Listener = () => void;
let current: AccountUser | null = null;
const listeners = new Set<Listener>();

function setUser(user: AccountUser | null) {
  current = user;
  listeners.forEach((l) => l());
}

export const session = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  user: () => current,

  /** Al abrir la app: recupera el usuario guardado y, si hay red, renueva el access token. */
  async restore(): Promise<void> {
    const stored = await db.meta.get(KEY);
    if (!stored) return;
    setUser(JSON.parse(stored.value) as AccountUser);
    tokenStore.onExpired(() => void session.clearLocal());
    await refreshSession().catch(() => false);
  },

  async register(input: { email: string; password: string; displayName: string; localCookbookId: string | null }): Promise<AuthResponse> {
    const res = await api<AuthResponse>('/auth/register', {
      method: 'POST',
      auth: false,
      body: { email: input.email, password: input.password, displayName: input.displayName, ...(input.localCookbookId ? { localCookbookId: input.localCookbookId } : {}) },
    });
    await signedIn(res);
    return res;
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await api<AuthResponse>('/auth/login', { method: 'POST', auth: false, body: { email, password } });
    await signedIn(res);
    return res;
  },

  async logout(): Promise<void> {
    await api('/auth/logout', { method: 'POST', auth: false }).catch(() => undefined);
    await session.clearLocal();
  },

  async clearLocal(): Promise<void> {
    tokenStore.set(null);
    await db.meta.delete(KEY);
    setUser(null);
  },

  requestPasswordReset(email: string): Promise<void> {
    return api('/auth/password-reset', { method: 'POST', auth: false, body: { email } });
  },

  resetPassword(token: string, password: string): Promise<void> {
    return api('/auth/password-reset/confirm', { method: 'POST', auth: false, body: { token, password } });
  },
};

async function signedIn(res: AuthResponse) {
  tokenStore.set(res.accessToken);
  tokenStore.onExpired(() => void session.clearLocal());
  await db.meta.put({ key: KEY, value: JSON.stringify(res.user) });
  setUser(res.user);
}
