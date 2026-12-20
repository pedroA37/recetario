import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import type { Config } from './shared/config/config.ts';
import { errorHandler, notFoundHandler } from './shared/api/errors.ts';

export function buildApp(config: Config) {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
  });

  app.register(helmet, {
    hsts: { maxAge: 31_536_000, includeSubDomains: true },
    referrerPolicy: { policy: 'no-referrer' },
  });
  app.register(cors, { origin: config.CORS_ORIGIN, credentials: true });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  app.get('/api/v1/health', async () => ({ status: 'ok' }));

  return app;
}
