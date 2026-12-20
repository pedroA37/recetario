import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { requireUser } from '../../shared/api/authenticate.ts';
import { parse } from '../../shared/api/validation.ts';
import type { SyncService } from '../application/syncService.ts';
import { syncBody } from './payloadSchemas.ts';

export function syncRoutes(app: FastifyInstance, sync: SyncService, auth: preHandlerAsyncHookHandler) {
  app.post('/api/v1/sync', { preHandler: auth, bodyLimit: 5 * 1024 * 1024 }, async (request) => {
    const { commands } = parse(syncBody, request.body);
    return { results: await sync.process(requireUser(request), commands) };
  });
}
