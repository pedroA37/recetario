import type { Recipe, RecipeIngredient, Step } from '@recetario/domain';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import type { Database } from '../../shared/infrastructure/database.ts';
import { ingredients as ingredientsTable, recipeIngredients, recipeIngredientSteps, recipes, recipeTags, steps, tips } from '../../shared/infrastructure/schema.ts';

type RecipeRow = typeof recipes.$inferSelect;

/** Guarda y lee el agregado receta completo (pasos, ingredientes, tags, consejos). */
export function drizzleRecipeRepository(db: Database) {
  async function assemble(rows: RecipeRow[]): Promise<Recipe[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [stepRows, ingredientRows, linkRows, tagRows, tipRows] = await Promise.all([
      db.select().from(steps).where(inArray(steps.recipeId, ids)).orderBy(asc(steps.position)),
      db.select().from(recipeIngredients).where(inArray(recipeIngredients.recipeId, ids)).orderBy(asc(recipeIngredients.position)),
      db
        .select({ recipeIngredientId: recipeIngredientSteps.recipeIngredientId, stepId: recipeIngredientSteps.stepId })
        .from(recipeIngredientSteps)
        .innerJoin(steps, eq(steps.id, recipeIngredientSteps.stepId))
        .where(inArray(steps.recipeId, ids)),
      db.select().from(recipeTags).where(inArray(recipeTags.recipeId, ids)),
      db.select().from(tips).where(inArray(tips.recipeId, ids)),
    ]);

    const ingredientIds = [...new Set(ingredientRows.flatMap((i) => (i.ingredientId ? [i.ingredientId] : [])))];
    const subIds = [...new Set(ingredientRows.flatMap((i) => (i.subRecipeId ? [i.subRecipeId] : [])))];
    const [ingredientNames, subNames] = await Promise.all([
      ingredientIds.length ? db.select({ id: ingredientsTable.id, name: ingredientsTable.name }).from(ingredientsTable).where(inArray(ingredientsTable.id, ingredientIds)) : [],
      subIds.length ? db.select({ id: recipes.id, name: recipes.name }).from(recipes).where(inArray(recipes.id, subIds)) : [],
    ]);
    const nameById = new Map([...ingredientNames, ...subNames].map((r) => [r.id, r.name]));

    return rows.map((row) => {
      const recipeSteps: Step[] = stepRows
        .filter((s) => s.recipeId === row.id)
        .map((s) => ({
          id: s.id,
          text: s.text,
          type: s.type as Step['type'],
          durationMinMinutes: s.durationMinMinutes,
          durationMaxMinutes: s.durationMaxMinutes,
          photoUrl: s.photoUrl,
          ingredientIds: linkRows.filter((l) => l.stepId === s.id).map((l) => l.recipeIngredientId),
        }));
      const ingredients: RecipeIngredient[] = ingredientRows
        .filter((i) => i.recipeId === row.id)
        .map((i) => {
          const base = { id: i.id, quantity: { amount: i.quantity, unit: i.unit as RecipeIngredient['quantity']['unit'] }, note: i.note, name: nameById.get(i.subRecipeId ?? i.ingredientId ?? '') ?? '' };
          return i.subRecipeId
            ? { ...base, kind: 'SUB_RECIPE' as const, subRecipeId: i.subRecipeId }
            : { ...base, kind: 'SIMPLE' as const, ingredientId: i.ingredientId ?? '' };
        });
      return {
        id: row.id,
        cookbookId: row.cookbookId,
        sectionId: row.sectionId,
        forkedFromId: row.forkedFromId,
        name: row.name,
        photoUrl: row.photoUrl,
        servings: row.servings,
        yieldQuantity: row.yieldQuantity,
        yieldUnit: row.yieldUnit,
        mold:
          row.moldShape === 'ROUND' && row.moldDiameterCm
            ? { shape: 'ROUND', diameterCm: row.moldDiameterCm }
            : row.moldShape === 'RECTANGULAR' && row.moldWidthCm && row.moldLengthCm
              ? { shape: 'RECTANGULAR', widthCm: row.moldWidthCm, lengthCm: row.moldLengthCm }
              : null,
        difficulty: row.difficulty as Recipe['difficulty'],
        costLevel: row.costLevel,
        story: row.story,
        sourceUrl: row.sourceUrl,
        sourceName: row.sourceName,
        tagIds: tagRows.filter((t) => t.recipeId === row.id).map((t) => t.tagId),
        tips: tipRows.filter((t) => t.recipeId === row.id).map((t) => ({ id: t.id, type: t.type as Recipe['tips'][number]['type'], text: t.text })),
        steps: recipeSteps,
        ingredients,
        version: row.version,
        updatedAt: row.updatedAt.toISOString(),
        updatedBy: row.updatedBy,
      };
    });
  }

  return {
    async findMeta(id: string): Promise<Pick<RecipeRow, 'id' | 'cookbookId' | 'version'> | undefined> {
      const [row] = await db.select({ id: recipes.id, cookbookId: recipes.cookbookId, version: recipes.version }).from(recipes).where(eq(recipes.id, id)).limit(1);
      return row;
    },

    async find(id: string): Promise<Recipe | undefined> {
      const rows = await db.select().from(recipes).where(eq(recipes.id, id)).limit(1);
      return (await assemble(rows))[0];
    },

    async listUpdatedSince(cookbookId: string, since: Date | null): Promise<Recipe[]> {
      const where = since ? and(eq(recipes.cookbookId, cookbookId), gt(recipes.updatedAt, since)) : eq(recipes.cookbookId, cookbookId);
      return assemble(await db.select().from(recipes).where(where));
    },

    async listIds(cookbookId: string): Promise<string[]> {
      return (await db.select({ id: recipes.id }).from(recipes).where(eq(recipes.cookbookId, cookbookId))).map((r) => r.id);
    },

    /** Recetas base que usa cada receta (para detectar ciclos). */
    async subRecipeIds(recipeId: string): Promise<string[]> {
      const rows = await db.select({ sub: recipeIngredients.subRecipeId }).from(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId));
      return rows.flatMap((r) => (r.sub ? [r.sub] : []));
    },

    async usedAsBaseBy(recipeId: string): Promise<string[]> {
      const rows = await db.select({ id: recipeIngredients.recipeId }).from(recipeIngredients).where(eq(recipeIngredients.subRecipeId, recipeId));
      return [...new Set(rows.map((r) => r.id))];
    },

    /** Reemplaza el agregado completo (la receta es la unidad de sincronización). */
    async save(recipe: Recipe, version: number, updatedBy: string, updatedAt: Date): Promise<void> {
      await db.transaction(async (tx) => {
        const values = {
          id: recipe.id,
          cookbookId: recipe.cookbookId,
          sectionId: recipe.sectionId,
          forkedFromId: recipe.forkedFromId,
          name: recipe.name,
          photoUrl: recipe.photoUrl,
          servings: recipe.servings,
          yieldQuantity: recipe.yieldQuantity,
          yieldUnit: recipe.yieldUnit,
          moldShape: recipe.mold?.shape ?? null,
          moldDiameterCm: recipe.mold?.shape === 'ROUND' ? recipe.mold.diameterCm : null,
          moldWidthCm: recipe.mold?.shape === 'RECTANGULAR' ? recipe.mold.widthCm : null,
          moldLengthCm: recipe.mold?.shape === 'RECTANGULAR' ? recipe.mold.lengthCm : null,
          difficulty: recipe.difficulty,
          costLevel: recipe.costLevel,
          story: recipe.story,
          sourceUrl: recipe.sourceUrl,
          sourceName: recipe.sourceName,
          version,
          updatedAt,
          updatedBy,
        };
        await tx.insert(recipes).values(values).onConflictDoUpdate({ target: recipes.id, set: values });
        await tx.delete(steps).where(eq(steps.recipeId, recipe.id));
        await tx.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipe.id));
        await tx.delete(recipeTags).where(eq(recipeTags.recipeId, recipe.id));
        await tx.delete(tips).where(eq(tips.recipeId, recipe.id));

        if (recipe.steps.length) {
          await tx.insert(steps).values(
            recipe.steps.map((s, position) => ({
              id: s.id, recipeId: recipe.id, position, text: s.text, type: s.type,
              durationMinMinutes: s.durationMinMinutes, durationMaxMinutes: s.durationMaxMinutes, photoUrl: s.photoUrl,
            })),
          );
        }
        if (recipe.ingredients.length) {
          await tx.insert(recipeIngredients).values(
            recipe.ingredients.map((i, position) => ({
              id: i.id, recipeId: recipe.id, position, quantity: i.quantity.amount, unit: i.quantity.unit, note: i.note,
              ingredientId: i.kind === 'SIMPLE' ? i.ingredientId : null,
              subRecipeId: i.kind === 'SUB_RECIPE' ? i.subRecipeId : null,
            })),
          );
        }
        const ingredientIds = new Set(recipe.ingredients.map((i) => i.id));
        const links = recipe.steps.flatMap((s) => s.ingredientIds.filter((id) => ingredientIds.has(id)).map((id) => ({ recipeIngredientId: id, stepId: s.id })));
        if (links.length) await tx.insert(recipeIngredientSteps).values(links);
        if (recipe.tagIds.length) await tx.insert(recipeTags).values([...new Set(recipe.tagIds)].map((tagId) => ({ recipeId: recipe.id, tagId })));
        if (recipe.tips.length) await tx.insert(tips).values(recipe.tips.map((t) => ({ id: t.id, recipeId: recipe.id, type: t.type, text: t.text })));
      });
    },

    async delete(id: string): Promise<void> {
      await db.delete(recipes).where(eq(recipes.id, id));
    },
  };
}

export type RecipeRepository = ReturnType<typeof drizzleRecipeRepository>;
