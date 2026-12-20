import type { Allergen, Ingredient } from '../ingredients/ingredient.ts';
import type { Recipe } from './recipe.ts';

export type RecipeLookup = (recipeId: string) => Pick<Recipe, 'id' | 'ingredients'> | undefined;
export type IngredientLookup = (ingredientId: string) => Pick<Ingredient, 'allergens'> | undefined;

/** Alérgenos de la receta, incluidos los heredados de sus recetas base (Composite). */
export function recipeAllergens(
  recipe: Pick<Recipe, 'id' | 'ingredients'>,
  findRecipe: RecipeLookup,
  findIngredient: IngredientLookup,
): Set<Allergen> {
  const result = new Set<Allergen>();
  const visited = new Set<string>();
  const walk = (current: Pick<Recipe, 'id' | 'ingredients'>) => {
    if (visited.has(current.id)) return;
    visited.add(current.id);
    for (const item of current.ingredients) {
      if (item.kind === 'SIMPLE') {
        findIngredient(item.ingredientId)?.allergens.forEach((a) => result.add(a));
      } else {
        const sub = findRecipe(item.subRecipeId);
        if (sub) walk(sub);
      }
    }
  };
  walk(recipe);
  return result;
}

/**
 * ¿Usar `subRecipeId` como base dentro de `recipeId` generaría un ciclo?
 * Una receta no puede contenerse a sí misma, ni directa ni indirectamente.
 */
export function createsCycle(recipeId: string, subRecipeId: string, findRecipe: RecipeLookup): boolean {
  const pending = [subRecipeId];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (current === recipeId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const item of findRecipe(current)?.ingredients ?? []) {
      if (item.kind === 'SUB_RECIPE') pending.push(item.subRecipeId);
    }
  }
  return false;
}

/** Valida todas las recetas base de una receta. */
export function hasCycle(recipe: Pick<Recipe, 'id' | 'ingredients'>, findRecipe: RecipeLookup): boolean {
  return recipe.ingredients.some((item) => item.kind === 'SUB_RECIPE' && createsCycle(recipe.id, item.subRecipeId, findRecipe));
}
