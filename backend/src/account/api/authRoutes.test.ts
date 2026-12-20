import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cookbooks, users } from '../../shared/infrastructure/schema.ts';
import { createTestApp, refreshCookieFrom, registerUser, type TestApp } from '../../shared/testing/testApp.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const post = (url: string, payload?: object, cookie?: string) =>
  t.app.inject({ method: 'POST', url, ...(payload ? { payload } : {}), ...(cookie ? { cookies: { recetario_refresh: cookie } } : {}) });

describe('Registro (CU01)', () => {
  it('crea la cuenta, "Mi recetario", y devuelve access token + refresh en cookie segura', async () => {
    const res = await post('/api/v1/auth/register', { email: '  Ana@Mail.com ', password: 'clave-segura', displayName: 'Ana' });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user).toEqual({ id: expect.any(String), email: 'ana@mail.com', displayName: 'Ana' });
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.expiresIn).toBe(900);

    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');

    const [stored] = await t.db.select().from(users).where(eq(users.email, 'ana@mail.com'));
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    const [cookbook] = await t.db.select().from(cookbooks).where(eq(cookbooks.id, body.defaultCookbookId));
    expect(cookbook).toMatchObject({ ownerId: body.user.id, name: 'Mi recetario' });
  });

  it('usa el ID del recetario local para subir lo cargado antes de registrarse', async () => {
    const localCookbookId = randomUUID();
    const { cookbookId } = await registerUser(t, { localCookbookId });
    expect(cookbookId).toBe(localCookbookId);
  });

  it('rechaza email repetido y contraseña corta', async () => {
    await registerUser(t, { email: 'repetido@test.com' });
    expect((await post('/api/v1/auth/register', { email: 'REPETIDO@test.com', password: 'clave-segura', displayName: 'X' })).json().code).toBe('EMAIL_TAKEN');
    const short = await post('/api/v1/auth/register', { email: 'corta@test.com', password: '1234567', displayName: 'X' });
    expect(short.statusCode).toBe(400);
    expect(short.json().code).toBe('PASSWORD_TOO_SHORT');
  });

  it('valida la entrada', async () => {
    const res = await post('/api/v1/auth/register', { email: 'no-es-email', password: 'clave-segura', displayName: 'X' });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION_ERROR');
  });
});

describe('Inicio de sesión, refresh y cierre (CU01)', () => {
  it('ingresa con la contraseña correcta y rechaza la incorrecta sin revelar cuál falló', async () => {
    const { email } = await registerUser(t);
    expect((await post('/api/v1/auth/login', { email, password: 'clave-segura' })).statusCode).toBe(200);
    const wrong = await post('/api/v1/auth/login', { email, password: 'otra-clave' });
    const unknown = await post('/api/v1/auth/login', { email: 'nadie@test.com', password: 'otra-clave' });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
  });

  it('rota el refresh token y detecta el reuso de uno viejo', async () => {
    const { email } = await registerUser(t);
    const first = refreshCookieFrom((await post('/api/v1/auth/login', { email, password: 'clave-segura' })).headers['set-cookie']);
    const refreshed = await post('/api/v1/auth/refresh', undefined, first);
    expect(refreshed.statusCode).toBe(200);
    const second = refreshCookieFrom(refreshed.headers['set-cookie']);
    expect(second).not.toBe(first);

    expect((await post('/api/v1/auth/refresh', undefined, first)).statusCode).toBe(401);
    // El reuso revocó toda la familia: el token nuevo tampoco sirve.
    expect((await post('/api/v1/auth/refresh', undefined, second)).statusCode).toBe(401);
  });

  it('cerrar sesión invalida el refresh token', async () => {
    const { email } = await registerUser(t);
    const cookie = refreshCookieFrom((await post('/api/v1/auth/login', { email, password: 'clave-segura' })).headers['set-cookie']);
    expect((await post('/api/v1/auth/logout', undefined, cookie)).statusCode).toBe(204);
    expect((await post('/api/v1/auth/refresh', undefined, cookie)).statusCode).toBe(401);
  });

  it('limita a 5 intentos por minuto por IP y email', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await post('/api/v1/auth/login', { email: 'fuerza@bruta.com', password: 'x' })).statusCode);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
  });
});

describe('Recuperar contraseña (CU01)', () => {
  it('manda un link, cambia la contraseña y el link no sirve dos veces', async () => {
    const { email } = await registerUser(t);
    expect((await post('/api/v1/auth/password-reset', { email })).statusCode).toBe(204);
    const sent = t.emails.find((e) => e.to === email);
    const token = decodeURIComponent(/token=([^\s]+)/.exec(sent?.body ?? '')?.[1] ?? '');
    expect(sent?.body).toContain('https://recetario.test/restablecer?token=');

    expect((await post('/api/v1/auth/password-reset/confirm', { token, password: 'nueva-clave-1' })).statusCode).toBe(204);
    expect((await post('/api/v1/auth/login', { email, password: 'nueva-clave-1' })).statusCode).toBe(200);
    expect((await post('/api/v1/auth/password-reset/confirm', { token, password: 'otra-clave-2' })).json().code).toBe('INVALID_RESET_TOKEN');
  });

  it('responde igual aunque el email no exista', async () => {
    const before = t.emails.length;
    expect((await post('/api/v1/auth/password-reset', { email: 'no-existe@test.com' })).statusCode).toBe(204);
    expect(t.emails.length).toBe(before);
  });
});
