import type {} from '@fastify/multipart';
import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../shared/api/authenticate.ts';
import { AppError, NotFoundError } from '../shared/api/errors.ts';
import { parse } from '../shared/api/validation.ts';
import { InvalidImage, MAX_PHOTO_BYTES, type PhotoService } from './photoService.ts';

/** URL pública de una foto. Usa el host del pedido (detrás del proxy, `trustProxy` lo resuelve). */
export function photoUrl(request: FastifyRequest, id: string): string {
  return `${request.protocol}://${request.host}/api/v1/photos/${id}`;
}

export function photoRoutes(app: FastifyInstance, photos: PhotoService, auth: preHandlerAsyncHookHandler) {
  app.post('/api/v1/photos', { preHandler: auth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const userId = requireUser(request);
    const file = await request.file({ limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } });
    if (!file) throw new AppError('PHOTO_REQUIRED', 'Elegí una foto', 400);
    const bytes = await file.toBuffer().catch(() => {
      throw new AppError('PHOTO_TOO_LARGE', 'La foto pesa más de 5 MB', 413);
    });
    try {
      const id = await photos.store(userId, bytes);
      return reply.status(201).send({ id, url: photoUrl(request, id) });
    } catch (error) {
      if (error instanceof InvalidImage) throw new AppError('PHOTO_INVALID', 'Solo fotos JPEG, PNG o WebP', 415);
      throw error;
    }
  });

  // Público: las etiquetas <img> no mandan el token. El ID es un UUID aleatorio.
  app.get('/api/v1/photos/:id', async (request, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const photo = await photos.get(id);
    if (!photo) throw new NotFoundError('PHOTO_NOT_FOUND');
    return reply
      .header('Content-Type', photo.mimeType)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .header('Content-Security-Policy', "default-src 'none'")
      .send(photo.data);
  });
}
