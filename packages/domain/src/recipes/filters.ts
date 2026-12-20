import type { Allergen } from '../ingredients/ingredient.ts';
import { normalizeText } from '../shared/text.ts';
import type { Difficulty, Recipe } from './recipe.ts';
import { recipeTimes } from './times.ts';

// Buscar y filtrar (CU10): todo local, sin red.

export interface RecipeFilters {
  readonly query: string;
  readonly tagIds: readonly string[];
  readonly difficulties: readonly Difficulty[];
  /** Costo máximo (1–5); null = cualquiera. */
  readonly maxCost: number | null;
  /** Tiempo total máximo en minutos; null = cualquiera. */
  readonly maxMinutes: number | null;
  /** Excluir recetas con los alérgenos que evito. */
  readonly withoutMyAllergens: boolean;
}

export const EMPTY_FILTERS: RecipeFilters = { query: '', tagIds: [], difficulties: [], maxCost: null, maxMinutes: null, withoutMyAllergens: false };

export function activeFilterCount(f: RecipeFilters): number {
  return f.tagIds.length + f.difficulties.length + (f.maxCost ? 1 : 0) + (f.maxMinutes ? 1 : 0) + (f.withoutMyAllergens ? 1 : 0);
}

export function filterRecipes<R extends Recipe & { readonly searchText: string }>(
  recipes: readonly R[],
  filters: RecipeFilters,
  allergensOf: (recipe: R) => ReadonlySet<Allergen>,
  avoided: readonly Allergen[],
): R[] {
  const needle = normalizeText(filters.query.trim());
  return recipes.filter((recipe) => {
    if (needle && !recipe.searchText.includes(needle)) return false;
    if (filters.tagIds.length && !filters.tagIds.every((tag) => recipe.tagIds.includes(tag))) return false;
    if (filters.difficulties.length && (!recipe.difficulty || !filters.difficulties.includes(recipe.difficulty))) return false;
    if (filters.maxCost && (recipe.costLevel === null || recipe.costLevel > filters.maxCost)) return false;
    if (filters.maxMinutes) {
      const total = recipeTimes(recipe.steps).totalMinutes;
      if (total === 0 || total > filters.maxMinutes) return false;
    }
    if (filters.withoutMyAllergens && avoided.length) {
      const has = allergensOf(recipe);
      if (avoided.some((a) => has.has(a))) return false;
    }
    return true;
  });
}
