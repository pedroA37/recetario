import type {} from '@fastify/multipart';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../shared/api/authenticate.ts';
import { AppError } from '../shared/api/errors.ts';
import { parse } from '../shared/api/validation.ts';
import { InvalidImage, MAX_PHOTO_BYTES, type PhotoService } from '../photos/photoService.ts';
import { photoUrl } from '../photos/photoRoutes.ts';
import { LinkImporter } from './linkImporter.ts';
import { InvalidFile, NoRecipeFound } from './recipeImporter.ts';
import { BlockedUrlError, FetchFailedError, safeFetch, type SafeFetchOptions } from './safeFetch.ts';
import { MAX_WORD_BYTES, WordImporter } from './wordImporter.ts';

const linkBody = z.object({ url: z.string().trim().url().max(2000) });
/** Límite de importaciones (§9): descargan cosas de afuera o procesan archivos. */
const limited = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export function importRoutes(app: FastifyInstance, deps: { photos: PhotoService; fetchOptions?: Pick<SafeFetchOptions, 'resolve' | 'isBlocked' | 'allowAnyPort'> }, auth: preHandlerAsyncHookHandler) {
  app.post('/api/v1/import/link', { preHandler: auth, config: limited }, async (request) => {
    const userId = requireUser(request);
    const { url } = parse(linkBody, request.body);
    const importer = new LinkImporter({
      fetchPage: (target) => safeFetch(target, { maxBytes: 2 * 1024 * 1024, ...deps.fetchOptions }),
      savePhoto: async (imageUrl) => {
        const image = await safeFetch(imageUrl, { maxBytes: MAX_PHOTO_BYTES, accept: 'image/jpeg,image/png,image/webp', ...deps.fetchOptions });
        try {
          return photoUrl(request, await deps.photos.store(userId, image.body));
        } catch (error) {
          if (error instanceof InvalidImage) return null;
          throw error;
        }
      },
    });
    try {
      return { drafts: await importer.import(url) };
    } catch (error) {
      if (error instanceof BlockedUrlError) throw new AppError('IMPORT_URL_NOT_ALLOWED', 'Ese link no se puede abrir.', 422);
      if (error instanceof FetchFailedError) throw new AppError('IMPORT_FETCH_FAILED', 'No pudimos abrir esa página. Revisá el link.', 422);
      if (error instanceof NoRecipeFound) throw new AppError('IMPORT_NO_RECIPE', 'No pudimos leer esta receta. Copiá el texto y pegalo.', 422);
      throw error;
    }
  });

  app.post('/api/v1/import/word', { preHandler: auth, config: limited }, async (request) => {
    requireUser(request);
    const file = await request.file({ limits: { fileSize: MAX_WORD_BYTES, files: 1 } });
    if (!file) throw new AppError('FILE_REQUIRED', 'Elegí un archivo .docx', 400);
    const bytes = await file.toBuffer().catch(() => {
      throw new AppError('FILE_TOO_LARGE', 'El archivo pesa más de 10 MB', 413);
    });
    try {
      return { drafts: await new WordImporter().import(bytes) };
    } catch (error) {
      if (error instanceof InvalidFile) throw new AppError('IMPORT_INVALID_FILE', 'Ese archivo no es un Word (.docx) válido.', 415);
      if (error instanceof NoRecipeFound) throw new AppError('IMPORT_NO_RECIPE', 'No encontramos recetas en el documento.', 422);
      throw error;
    }
  });
}
