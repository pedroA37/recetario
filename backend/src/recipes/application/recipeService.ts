import { hasCycle, validateRecipe, type Recipe } from '@recetario/domain';
import type { AuthorizationService } from '../../cookbooks/application/authorization.ts';
import type { MutationResult } from '../../cookbooks/application/cookbookService.ts';
import type { IngredientService } from '../../ingredients/application/ingredientService.ts';
import type { RecipeRepository } from '../infrastructure/drizzleRecipeRepository.ts';

export type RecipePayload = Omit<Recipe, 'version' | 'updatedAt' | 'updatedBy'>;

export function recipeService(repo: RecipeRepository, auth: AuthorizationService, ingredients: IngredientService) {
  async function readable(userId: string, recipeId: string) {
    const meta = await repo.findMeta(recipeId);
    return meta && (await auth.canRead(userId, meta.cookbookId)) ? meta : undefined;
  }

  return {
    async get(userId: string, id: string): Promise<Recipe | undefined> {
      return (await readable(userId, id)) ? repo.find(id) : undefined;
    },

    /** GET /cookbooks/{id}/recipes?updatedSince=: cambios + IDs vigentes (para detectar borrados). */
    async changesSince(userId: string, cookbookId: string, since: Date | null): Promise<{ recipes: Recipe[]; ids: string[] } | undefined> {
      if (!(await auth.canRead(userId, cookbookId))) return undefined;
      const [recipes, ids] = await Promise.all([repo.listUpdatedSince(cookbookId, since), repo.listIds(cookbookId)]);
      return { recipes, ids };
    },

    /**
     * CU03/CU04 vía sincronización. Exige ser dueño o editor del recetario (el de origen y el de destino
     * si la receta se mueve), valida mínimos, ingredientes usables, recetas base legibles y ciclos.
     * Si la versión base no coincide, gana el último cambio y se avisa con `conflict` (§8).
     */
    async upsert(userId: string, payload: RecipePayload, baseVersion: number, now: Date): Promise<MutationResult<Recipe>> {
      const existing = await repo.findMeta(payload.id);
      if (existing && !(await auth.canEdit(userId, existing.cookbookId))) return { status: 'NOT_FOUND' };
      if (!(await auth.canEdit(userId, payload.cookbookId))) return { status: 'NOT_FOUND' };

      const errors = validateRecipe(payload);
      if (errors.length) return { status: 'INVALID', message: errors.join(', ') };
      for (const item of payload.ingredients) {
        if (item.kind === 'SIMPLE' && !(await ingredients.isUsable(userId, item.ingredientId))) return { status: 'INVALID', message: 'UNKNOWN_INGREDIENT' };
        if (item.kind === 'SUB_RECIPE' && !(await readable(userId, item.subRecipeId))) return { status: 'INVALID', message: 'UNKNOWN_SUB_RECIPE' };
      }

      const subsById = new Map<string, Pick<Recipe, 'id' | 'ingredients'>>();
      const loadSubs = async (id: string): Promise<void> => {
        if (subsById.has(id) || id === payload.id) return;
        const subIds = await repo.subRecipeIds(id);
        subsById.set(id, { id, ingredients: subIds.map((sub) => ({ id: sub, kind: 'SUB_RECIPE', subRecipeId: sub, name: '', quantity: { amount: 1, unit: 'UNIT' }, note: null })) });
        await Promise.all(subIds.map(loadSubs));
      };
      await Promise.all(payload.ingredients.flatMap((i) => (i.kind === 'SUB_RECIPE' ? [loadSubs(i.subRecipeId)] : [])));
      if (hasCycle(payload, (id) => (id === payload.id ? payload : subsById.get(id)))) return { status: 'INVALID', message: 'CYCLE' };

      const current = existing?.version ?? 0;
      const version = current + 1;
      await repo.save({ ...payload, version, updatedAt: now.toISOString(), updatedBy: userId }, version, userId, now);
      return { status: 'APPLIED', conflict: baseVersion !== current, version, data: (await repo.find(payload.id)) ?? null };
    },

    /** CU05: el cliente ya reemplazó las referencias; si alguna receta todavía la usa como base, se rechaza. */
    async delete(userId: string, id: string, baseVersion: number): Promise<MutationResult<Recipe>> {
      const existing = await repo.findMeta(id);
      if (!existing) return { status: 'APPLIED', conflict: false, version: 0, data: null };
      if (!(await auth.canEdit(userId, existing.cookbookId))) return { status: 'NOT_FOUND' };
      if ((await repo.usedAsBaseBy(id)).length > 0) return { status: 'INVALID', message: 'USED_AS_BASE' };
      await repo.delete(id);
      return { status: 'APPLIED', conflict: baseVersion !== existing.version, version: existing.version, data: null };
    },
  };
}

export type RecipeService = ReturnType<typeof recipeService>;
