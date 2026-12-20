import type { Ingredient } from '@recetario/domain';
import { and, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import type { Database } from '../../shared/infrastructure/database.ts';
import { collaborators, cookbooks, ingredients, recipeIngredients, recipes } from '../../shared/infrastructure/schema.ts';
import type { MutationResult } from '../../cookbooks/application/cookbookService.ts';

export type IngredientPayload = Pick<Ingredient, 'name' | 'allergens' | 'densityGPerMl' | 'storeCategory'>;

const toDomain = (row: typeof ingredients.$inferSelect): Ingredient => ({
  id: row.id,
  ownerId: row.ownerId,
  name: row.name,
  allergens: row.allergens as Ingredient['allergens'],
  densityGPerMl: row.densityGPerMl,
  storeCategory: row.storeCategory as Ingredient['storeCategory'],
});

/** Catálogo (Flyweight): ingredientes globales + los que crea cada usuario. */
export function ingredientService(db: Database) {
  /**
   * Ingredientes propios de otra persona que aparecen en recetarios que el usuario puede ver
   * (compartidos conmigo o la colección base): hacen falta para mostrar alérgenos y para editar.
   */
  function usedInReadableCookbooks(userId: string) {
    const readable = db
      .select({ id: cookbooks.id })
      .from(cookbooks)
      .where(or(eq(cookbooks.ownerId, userId), eq(cookbooks.isOfficial, true), inArray(cookbooks.id, db.select({ id: collaborators.cookbookId }).from(collaborators).where(eq(collaborators.userId, userId)))));
    return db
      .select({ id: recipeIngredients.ingredientId })
      .from(recipeIngredients)
      .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
      .where(inArray(recipes.cookbookId, readable));
  }

  return {
    /** GET /ingredients?q=: globales, propios y los usados en recetarios que puedo ver. */
    async search(userId: string, q: string | undefined): Promise<Ingredient[]> {
      const visible = or(isNull(ingredients.ownerId), eq(ingredients.ownerId, userId), inArray(ingredients.id, usedInReadableCookbooks(userId)));
      const where = q ? and(visible, ilike(ingredients.name, `%${q.replace(/[%_\\]/g, '\\$&')}%`)) : visible;
      return (await db.select().from(ingredients).where(where).limit(500)).map(toDomain);
    },

    async isUsable(userId: string, id: string): Promise<boolean> {
      const [row] = await db.select({ ownerId: ingredients.ownerId }).from(ingredients).where(eq(ingredients.id, id)).limit(1);
      if (!row) return false;
      if (row.ownerId === null || row.ownerId === userId) return true;
      const [used] = await db.select({ id: ingredients.id }).from(ingredients).where(and(eq(ingredients.id, id), inArray(ingredients.id, usedInReadableCookbooks(userId)))).limit(1);
      return !!used;
    },

    /** Los ingredientes no tienen versión en el modelo: siempre gana el último cambio. */
    async upsert(userId: string, id: string, payload: IngredientPayload): Promise<MutationResult<Ingredient>> {
      const [existing] = await db.select().from(ingredients).where(eq(ingredients.id, id)).limit(1);
      if (existing && existing.ownerId !== userId) return existing.ownerId === null ? { status: 'APPLIED', conflict: false, version: 0, data: toDomain(existing) } : { status: 'NOT_FOUND' };
      const values = { name: payload.name, allergens: [...payload.allergens], densityGPerMl: payload.densityGPerMl, storeCategory: payload.storeCategory };
      await db.insert(ingredients).values({ id, ownerId: userId, ...values }).onConflictDoUpdate({ target: ingredients.id, set: values });
      return { status: 'APPLIED', conflict: false, version: 0, data: { id, ownerId: userId, ...payload } };
    },
  };
}

export type IngredientService = ReturnType<typeof ingredientService>;
