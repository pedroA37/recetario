import type { Recipe, RecipeIngredient } from './recipe.ts';

/**
 * Prototype (CU08, CU17): copia una receta para otro recetario con IDs nuevos, manteniendo
 * pasos, ingredientes (y su vínculo con los pasos), tags y consejos, con "Basada en".
 */
export function copyRecipe(
  source: Recipe,
  target: { cookbookId: string; sectionId: string | null; userId: string | null; now: Date },
  newId: () => string,
  /** IDs de recetas base ya copiadas (original → copia). */
  subRecipeIds: ReadonlyMap<string, string> = new Map(),
): Recipe {
  const ingredientIds = new Map(source.ingredients.map((i) => [i.id, newId()]));
  const ingredients = source.ingredients.map((item): RecipeIngredient => {
    const id = ingredientIds.get(item.id) ?? newId();
    if (item.kind === 'SUB_RECIPE') return { ...item, id, subRecipeId: subRecipeIds.get(item.subRecipeId) ?? item.subRecipeId };
    return { ...item, id };
  });
  return {
    ...source,
    id: newId(),
    cookbookId: target.cookbookId,
    sectionId: target.sectionId,
    forkedFromId: source.id,
    ingredients,
    steps: source.steps.map((step) => ({ ...step, id: newId(), ingredientIds: step.ingredientIds.flatMap((i) => (ingredientIds.has(i) ? [ingredientIds.get(i)!] : [])) })),
    tips: source.tips.map((tip) => ({ ...tip, id: newId() })),
    tagIds: [...source.tagIds],
    version: 0,
    updatedAt: target.now.toISOString(),
    updatedBy: target.userId,
  };
}
