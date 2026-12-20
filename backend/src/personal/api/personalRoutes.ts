import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { requireUser } from '../../shared/api/authenticate.ts';
import type { CookbookService } from '../../cookbooks/application/cookbookService.ts';
import type { PersonalService } from '../application/personalService.ts';

/** GET /me/data: perfil, bitácora, listas, comercios, accesos directos y secciones (pull de la sincronización). */
export function personalRoutes(app: FastifyInstance, deps: { cookbooks: CookbookService; personal: PersonalService }, auth: preHandlerAsyncHookHandler) {
  app.get('/api/v1/me/data', { preHandler: auth }, async (request) => {
    const userId = requireUser(request);
    const visible = await deps.cookbooks.listFor(userId);
    return deps.personal.snapshot(userId, visible.map((c) => c.id));
  });
}
