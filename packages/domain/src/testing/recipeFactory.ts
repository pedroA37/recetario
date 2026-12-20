import type { Recipe, RecipeIngredient } from '../recipes/recipe.ts';
import type { Quantity, Unit } from '../shared/units.ts';

// Solo para tests.
export const q = (amount: number | null, unit: Unit): Quantity => ({ amount, unit });
export const simple = (id: string, quantity: Quantity, ingredientId = id): RecipeIngredient => ({ id, kind: 'SIMPLE', ingredientId, name: id, quantity, note: null });
export const sub = (id: string, subRecipeId: string, quantity: Quantity): RecipeIngredient => ({ id, kind: 'SUB_RECIPE', subRecipeId, name: id, quantity, note: null });

export function recipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: 'r', cookbookId: 'c', sectionId: null, forkedFromId: null, name: 'R', photoUrl: null, servings: 4, yieldQuantity: null, yieldUnit: null,
    mold: null, difficulty: null, costLevel: null, story: null, sourceUrl: null, sourceName: null, tagIds: [], tips: [], steps: [], ingredients: [],
    version: 0, updatedAt: '', updatedBy: null, ...overrides,
  };
}
