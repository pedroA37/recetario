import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { authRoutes } from './account/api/authRoutes.ts';
import { accountService } from './account/application/accountService.ts';
import type { EmailSender } from './account/domain/account.ts';
import { argon2Hasher } from './account/infrastructure/argon2Hasher.ts';
import { drizzleRefreshTokenRepository, drizzleUserRepository } from './account/infrastructure/drizzleAccountRepositories.ts';
import { logEmailSender } from './account/infrastructure/logEmailSender.ts';
import { jwtTokenService } from './account/infrastructure/tokens.ts';
import { readRoutes } from './cookbooks/api/cookbookRoutes.ts';
import { authorizationService } from './cookbooks/application/authorization.ts';
import { cookbookService } from './cookbooks/application/cookbookService.ts';
import { ingredientService } from './ingredients/application/ingredientService.ts';
import { importRoutes } from './importing/importRoutes.ts';
import type { SafeFetchOptions } from './importing/safeFetch.ts';
import { photoRoutes } from './photos/photoRoutes.ts';
import { photoService } from './photos/photoService.ts';
import { personalRoutes } from './personal/api/personalRoutes.ts';
import { personalService } from './personal/application/personalService.ts';
import { recipeService } from './recipes/application/recipeService.ts';
import { drizzleRecipeRepository } from './recipes/infrastructure/drizzleRecipeRepository.ts';
import { authenticate } from './shared/api/authenticate.ts';
import { sharingRoutes } from './sharing/api/sharingRoutes.ts';
import { collaborationService } from './sharing/application/collaborationService.ts';
import { shareLinkService } from './sharing/application/shareLinkService.ts';
import { syncRoutes } from './sync/api/syncRoutes.ts';
import { syncService } from './sync/application/syncService.ts';
import { AppError, errorHandler, notFoundHandler } from './shared/api/errors.ts';
import type { Config } from './shared/config/config.ts';
import type { Database } from './shared/infrastructure/database.ts';

export interface AppDeps {
  readonly db: Database;
  readonly emailSender?: EmailSender;
  readonly now?: () => Date;
  /** Solo tests: DNS y bloqueo de IPs para probar la protección SSRF. */
  readonly fetchOptions?: Pick<SafeFetchOptions, 'resolve' | 'isBlocked' | 'allowAnyPort'>;
}

export function buildApp(config: Config, deps: AppDeps) {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] },
    trustProxy: config.NODE_ENV === 'production',
  });

  app.register(helmet, {
    hsts: { maxAge: 31_536_000, includeSubDomains: true },
    referrerPolicy: { policy: 'no-referrer' },
  });
  app.register(cors, { origin: config.CORS_ORIGIN, credentials: true });
  app.register(cookie);
  app.register(multipart, { limits: { files: 1, fields: 5, fileSize: 10 * 1024 * 1024 } });
  app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AppError('TOO_MANY_REQUESTS', 'Demasiados intentos. Esperá un minuto y probá de nuevo.', 429),
  });
  app.decorateRequest('userId', null);

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  // Sin JWT_SECRET (solo desarrollo y tests) se usa uno aleatorio por proceso.
  const tokens = jwtTokenService(config.JWT_SECRET ?? randomBytes(48).toString('base64url'));
  const now = deps.now ?? (() => new Date());
  const authorization = authorizationService(deps.db);
  const cookbooks = cookbookService(deps.db, authorization);
  const ingredients = ingredientService(deps.db);
  const recipes = recipeService(drizzleRecipeRepository(deps.db), authorization, ingredients);
  const personal = personalService(deps.db, authorization);
  const sync = syncService({ db: deps.db, cookbooks, recipes, ingredients, personal, now });
  const requireAuth = authenticate(tokens);
  const photos = photoService(deps.db, randomUUID);
  const emailSender = deps.emailSender ?? logEmailSender(app.log);
  const links = shareLinkService(deps.db, authorization, recipes, randomUUID);
  const collaboration = collaborationService({ db: deps.db, auth: authorization, email: emailSender, frontendUrl: config.FRONTEND_URL, newId: randomUUID, now });
  const accounts = accountService({
    users: drizzleUserRepository(deps.db),
    refreshTokens: drizzleRefreshTokenRepository(deps.db),
    hasher: argon2Hasher,
    tokens,
    email: emailSender,
    cookbooks,
    frontendUrl: config.FRONTEND_URL,
    newId: randomUUID,
    now,
  });

  app.get('/api/v1/health', async () => ({ status: 'ok' }));
  app.register(async (scope) => authRoutes(scope, accounts, config.COOKIE_SECURE));
  app.register(async (scope) => syncRoutes(scope, sync, requireAuth));
  app.register(async (scope) => readRoutes(scope, { cookbooks, recipes, ingredients }, requireAuth));
  app.register(async (scope) => photoRoutes(scope, photos, requireAuth));
  app.register(async (scope) => importRoutes(scope, { photos, ...(deps.fetchOptions ? { fetchOptions: deps.fetchOptions } : {}) }, requireAuth));
  app.register(async (scope) => sharingRoutes(scope, { links, collaboration }, requireAuth));
  app.register(async (scope) => personalRoutes(scope, { cookbooks, personal }, requireAuth));

  return Object.assign(app, { tokens });
}
