import { buildApp } from '../../app.ts';
import { loadConfig } from '../config/config.ts';
import { openDatabase } from '../infrastructure/database.ts';

export interface SentEmail {
  to: string;
  subject: string;
  body: string;
}

/** App completa con PostgreSQL real (PGlite en memoria), migraciones y datos base. */
export async function createTestApp(options: { now?: () => Date } = {}) {
  const database = await openDatabase({ url: undefined, pgliteDir: undefined });
  const emails: SentEmail[] = [];
  const config = loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(48), FRONTEND_URL: 'https://recetario.test' });
  const app = buildApp(config, {
    db: database.db,
    emailSender: { send: async (to, subject, body) => void emails.push({ to, subject, body }) },
    ...(options.now ? { now: options.now } : {}),
  });
  await app.ready();
  return {
    app,
    db: database.db,
    emails,
    async close() {
      await app.close();
      await database.close();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let counter = 0;

/** Registra un usuario nuevo y devuelve su token y su recetario por defecto. */
export async function registerUser(t: TestApp, overrides: { email?: string; localCookbookId?: string } = {}) {
  const email = overrides.email ?? `user${++counter}-${Date.now()}@test.com`;
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'clave-segura', displayName: 'Prueba', ...(overrides.localCookbookId ? { localCookbookId: overrides.localCookbookId } : {}) },
  });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.body}`);
  const body = res.json<{ accessToken: string; user: { id: string }; defaultCookbookId: string }>();
  return { email, token: body.accessToken, userId: body.user.id, cookbookId: body.defaultCookbookId, auth: { authorization: `Bearer ${body.accessToken}` } };
}

export function refreshCookieFrom(setCookie: string | string[] | undefined): string {
  const header = Array.isArray(setCookie) ? setCookie.join(';') : (setCookie ?? '');
  const match = /recetario_refresh=([^;]*)/.exec(header);
  return match?.[1] ?? '';
}
