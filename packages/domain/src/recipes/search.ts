import { normalizeText } from '../shared/text.ts';
import type { Recipe } from './recipe.ts';

/** Texto normalizado para la búsqueda local (CU10): nombre + ingredientes, sin tildes ni mayúsculas. */
export function recipeSearchText(recipe: Pick<Recipe, 'name' | 'ingredients'>): string {
  return normalizeText([recipe.name, ...recipe.ingredients.map((i) => i.name)].join(' '));
}
