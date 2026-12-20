import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../../shared/api/authenticate.ts';
import { AppError, NotFoundError } from '../../shared/api/errors.ts';
import { parse } from '../../shared/api/validation.ts';
import type { CollaborationService } from '../application/collaborationService.ts';
import type { ShareLinkService } from '../application/shareLinkService.ts';

const id = z.string().uuid();
const createLinkBody = z.object({ targetType: z.enum(['RECIPE', 'SECTION', 'COOKBOOK']), targetId: id });
const patchLinkBody = z.object({ active: z.boolean() });
const tokenParams = z.object({ token: z.string().min(20).max(100) });
const role = z.enum(['EDITOR', 'VIEWER']);
const inviteBody = z.object({ email: z.string().trim().email().max(254), role });
const collaboratorParams = z.object({ id, userId: id });
const invitationParams = z.object({ id, invitationId: id });

/** Lectura pública por token: límite de pedidos para que no se puedan adivinar tokens a fuerza bruta. */
const publicLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };

export function sharingRoutes(app: FastifyInstance, deps: { links: ShareLinkService; collaboration: CollaborationService }, auth: preHandlerAsyncHookHandler) {
  // --- CU17: links ---
  app.post('/api/v1/share-links', { preHandler: auth }, async (request, reply) => {
    const body = parse(createLinkBody, request.body);
    const link = await deps.links.create(requireUser(request), body.targetType, body.targetId);
    if (!link) throw new NotFoundError('TARGET_NOT_FOUND');
    return reply.status(201).send(link);
  });

  app.get('/api/v1/share-links', { preHandler: auth }, async (request) => {
    const { targetId } = parse(z.object({ targetId: id }), request.query);
    return { links: await deps.links.listFor(requireUser(request), targetId) };
  });

  app.patch('/api/v1/share-links/:id', { preHandler: auth }, async (request) => {
    const params = parse(z.object({ id }), request.params);
    const link = await deps.links.setActive(requireUser(request), params.id, parse(patchLinkBody, request.body).active);
    if (!link) throw new NotFoundError('LINK_NOT_FOUND');
    return link;
  });

  app.get('/api/v1/shared/:token', { config: publicLimit }, async (request) => {
    const content = await deps.links.open(parse(tokenParams, request.params).token);
    if (!content) throw new NotFoundError('LINK_NOT_AVAILABLE', 'Este link ya no está disponible');
    return content;
  });

  // --- CU19: colaboradores ---
  app.post('/api/v1/cookbooks/:id/invitations', { preHandler: auth, config: { rateLimit: { max: 20, timeWindow: '1 hour' } } }, async (request, reply) => {
    const params = parse(z.object({ id }), request.params);
    const body = parse(inviteBody, request.body);
    const invitation = await deps.collaboration.invite(requireUser(request), params.id, body.email, body.role);
    if (!invitation) throw new NotFoundError('COOKBOOK_NOT_FOUND');
    return reply.status(201).send(invitation);
  });

  app.delete('/api/v1/cookbooks/:id/invitations/:invitationId', { preHandler: auth }, async (request, reply) => {
    const params = parse(invitationParams, request.params);
    if (!(await deps.collaboration.cancelInvitation(requireUser(request), params.id, params.invitationId))) throw new NotFoundError('INVITATION_NOT_FOUND');
    return reply.status(204).send();
  });

  app.get('/api/v1/invitations/:token', { config: publicLimit }, async (request) => {
    const preview = await deps.collaboration.preview(parse(tokenParams, request.params).token);
    if (!preview) throw new NotFoundError('INVITATION_NOT_FOUND', 'Esta invitación ya no está disponible');
    return preview;
  });

  app.post('/api/v1/invitations/:token/accept', { preHandler: auth, config: publicLimit }, async (request) => {
    const result = await deps.collaboration.accept(requireUser(request), parse(tokenParams, request.params).token);
    if (result.status === 'ACCEPTED') return { cookbookId: result.cookbookId };
    if (result.status === 'EXPIRED') throw new AppError('INVITATION_EXPIRED', 'La invitación venció. Pedile al dueño que te invite de nuevo.', 410);
    if (result.status === 'WRONG_EMAIL') throw new AppError('INVITATION_WRONG_EMAIL', 'Esta invitación es para otra cuenta. Ingresá con el email que la recibió.', 403);
    throw new NotFoundError('INVITATION_NOT_FOUND', 'Esta invitación ya no está disponible');
  });

  app.get('/api/v1/cookbooks/:id/collaborators', { preHandler: auth }, async (request) => {
    const list = await deps.collaboration.list(requireUser(request), parse(z.object({ id }), request.params).id);
    if (!list) throw new NotFoundError('COOKBOOK_NOT_FOUND');
    return list;
  });

  app.patch('/api/v1/cookbooks/:id/collaborators/:userId', { preHandler: auth }, async (request) => {
    const params = parse(collaboratorParams, request.params);
    if (!(await deps.collaboration.changeRole(requireUser(request), params.id, params.userId, parse(z.object({ role }), request.body).role))) throw new NotFoundError('COLLABORATOR_NOT_FOUND');
    return { ok: true };
  });

  app.delete('/api/v1/cookbooks/:id/collaborators/:userId', { preHandler: auth }, async (request, reply) => {
    const params = parse(collaboratorParams, request.params);
    if (!(await deps.collaboration.remove(requireUser(request), params.id, params.userId))) throw new NotFoundError('COLLABORATOR_NOT_FOUND');
    return reply.status(204).send();
  });
}
