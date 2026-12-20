import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parse } from '../../shared/api/validation.ts';
import type { AccountService, Session } from '../application/accountService.ts';
import { ACCESS_TOKEN_TTL_SECONDS } from '../infrastructure/tokens.ts';

export const REFRESH_COOKIE = 'recetario_refresh';
const COOKIE_PATH = '/api/v1/auth';

const email = z.string().trim().email().max(254);
const password = z.string().min(1).max(200);
const registerBody = z.object({ email, password, displayName: z.string().trim().min(1).max(120), localCookbookId: z.string().uuid().optional() });
const loginBody = z.object({ email, password });
const resetRequestBody = z.object({ email });
const resetConfirmBody = z.object({ token: z.string().min(10).max(2000), password });

/** 5 intentos por minuto por IP y email (ESPECIFICACION.md CU01 y §9). */
const limited = {
  rateLimit: {
    max: 5,
    timeWindow: '1 minute',
    // Después de leer el body, para poder limitar por IP + email.
    hook: 'preHandler' as const,
    keyGenerator: (request: FastifyRequest) => {
      const body = request.body as { email?: unknown } | undefined;
      return `${request.ip}|${typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''}`;
    },
  },
};

export function authRoutes(app: FastifyInstance, service: AccountService, cookieSecure: boolean) {
  function sendSession(reply: FastifyReply, session: Session, status = 200) {
    reply.setCookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: 'strict',
      path: COOKIE_PATH,
      expires: session.refreshExpiresAt,
    });
    return reply.status(status).send({
      user: session.user,
      accessToken: session.accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      ...(session.defaultCookbookId ? { defaultCookbookId: session.defaultCookbookId } : {}),
    });
  }

  app.post('/api/v1/auth/register', { config: limited }, async (request, reply) => {
    const body = parse(registerBody, request.body);
    return sendSession(reply, await service.register(body), 201);
  });

  app.post('/api/v1/auth/login', { config: limited }, async (request, reply) => {
    return sendSession(reply, await service.login(parse(loginBody, request.body)));
  });

  app.post('/api/v1/auth/refresh', async (request, reply) => {
    return sendSession(reply, await service.refresh(request.cookies[REFRESH_COOKIE] ?? ''));
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    await service.logout(request.cookies[REFRESH_COOKIE]);
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return reply.status(204).send();
  });

  app.post('/api/v1/auth/password-reset', { config: limited }, async (request, reply) => {
    await service.requestPasswordReset(parse(resetRequestBody, request.body).email);
    return reply.status(204).send();
  });

  app.post('/api/v1/auth/password-reset/confirm', { config: limited }, async (request, reply) => {
    await service.resetPassword(parse(resetConfirmBody, request.body));
    return reply.status(204).send();
  });
}
