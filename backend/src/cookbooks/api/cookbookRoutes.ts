import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../../shared/api/authenticate.ts';
import { NotFoundError } from '../../shared/api/errors.ts';
import { parse } from '../../shared/api/validation.ts';
import type { IngredientService } from '../../ingredients/application/ingredientService.ts';
import type { RecipeService } from '../../recipes/application/recipeService.ts';
import type { CookbookService } from '../application/cookbookService.ts';

const idParams = z.object({ id: z.string().uuid() });
const sinceQuery = z.object({ updatedSince: z.string().datetime({ offset: true }).optional() });
const searchQuery = z.object({ q: z.string().max(120).optional() });

/** Lectura para la sincronización y la pantalla (CU10, CU21). Lo ajeno responde 404, nunca 403. */
export function readRoutes(app: FastifyInstance, deps: { cookbooks: CookbookService; recipes: RecipeService; ingredients: IngredientService }, auth: preHandlerAsyncHookHandler) {
  app.get('/api/v1/cookbooks', { preHandler: auth }, async (request) => ({ cookbooks: await deps.cookbooks.listFor(requireUser(request)) }));

  app.get('/api/v1/cookbooks/:id/recipes', { preHandler: auth }, async (request) => {
    const { id } = parse(idParams, request.params);
    const { updatedSince } = parse(sinceQuery, request.query);
    const changes = await deps.recipes.changesSince(requireUser(request), id, updatedSince ? new Date(updatedSince) : null);
    if (!changes) throw new NotFoundError('COOKBOOK_NOT_FOUND');
    return { ...changes, serverTime: new Date().toISOString() };
  });

  /** CU08: la colección base completa (solo lectura). */
  app.get('/api/v1/official/recipes', { preHandler: auth }, async (request) => {
    const userId = requireUser(request);
    const official = (await deps.cookbooks.listFor(userId)).filter((c) => c.isOfficial);
    const all = await Promise.all(official.map(async (c) => (await deps.recipes.changesSince(userId, c.id, null))?.recipes ?? []));
    return { cookbooks: official, recipes: all.flat() };
  });

  app.get('/api/v1/recipes/:id', { preHandler: auth }, async (request) => {
    const recipe = await deps.recipes.get(requireUser(request), parse(idParams, request.params).id);
    if (!recipe) throw new NotFoundError('RECIPE_NOT_FOUND');
    return recipe;
  });

  app.get('/api/v1/ingredients', { preHandler: auth }, async (request) => ({
    ingredients: await deps.ingredients.search(requireUser(request), parse(searchQuery, request.query).q),
  }));
}
