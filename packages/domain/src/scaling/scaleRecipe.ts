import type { Ingredient } from '../ingredients/ingredient.ts';
import type { Recipe, RecipeIngredient } from '../recipes/recipe.ts';
import type { Quantity } from '../shared/units.ts';
import { roundQuantity, scaleQuantity } from './quantityMath.ts';
import type { FactorResult, ScalingStrategy } from './scalingStrategy.ts';

export type FullRecipeLookup = (id: string) => Recipe | undefined;

export interface ScaledIngredient {
  readonly item: RecipeIngredient;
  readonly original: Quantity;
  readonly scaled: Quantity;
}

export interface ScaledRecipe {
  readonly factor: number;
  readonly ingredients: readonly ScaledIngredient[];
}

/** Escalar es una vista: no modifica la receta guardada (CU12). */
export function scaleRecipe(recipe: Recipe, strategy: ScalingStrategy): FactorResult & { scaled?: ScaledRecipe } {
  const result = strategy.factor(recipe);
  if (!result.ok) return result;
  return { ...result, scaled: scaleByFactor(recipe, result.factor) };
}

export function scaleByFactor(recipe: Pick<Recipe, 'ingredients'>, factor: number): ScaledRecipe {
  return {
    factor,
    ingredients: recipe.ingredients.map((item) => ({ item, original: item.quantity, scaled: roundQuantity(scaleQuantity(item.quantity, factor)) })),
  };
}

export interface FlatIngredient {
  readonly ingredientId: string;
  readonly name: string;
  readonly quantity: Quantity;
}

/**
 * Cuántas "tandas" de la receta base implica un renglón que la usa:
 * en unidades, la cantidad indicada; si la base tiene rinde en la misma unidad, cantidad / rinde; si no, 1.
 */
export function subRecipeMultiplier(item: RecipeIngredient, sub: Pick<Recipe, 'yieldQuantity' | 'yieldUnit'>): number {
  const amount = item.quantity.amount;
  if (amount === null) return 1;
  if (item.quantity.unit === 'UNIT') return amount;
  if (sub.yieldQuantity && sub.yieldUnit && sub.yieldUnit.toUpperCase() === item.quantity.unit) return amount / sub.yieldQuantity;
  return 1;
}

/**
 * Composite: aplana la receta en ingredientes simples, recorriendo las recetas base con el
 * mismo factor (CU12) para la lista de compras (CU14). No redondea: se suma y se redondea al final.
 */
export function flattenIngredients(recipe: Pick<Recipe, 'id' | 'ingredients'>, factor: number, findRecipe: FullRecipeLookup, visited: ReadonlySet<string> = new Set()): FlatIngredient[] {
  if (visited.has(recipe.id)) return [];
  const seen = new Set(visited).add(recipe.id);
  return recipe.ingredients.flatMap((item): FlatIngredient[] => {
    if (item.kind === 'SIMPLE') return [{ ingredientId: item.ingredientId, name: item.name, quantity: scaleQuantity(item.quantity, factor) }];
    const sub = findRecipe(item.subRecipeId);
    return sub ? flattenIngredients(sub, factor * subRecipeMultiplier(item, sub), findRecipe, seen) : [];
  });
}

/** Densidad del ingrediente para convertir tazas ↔ gramos. */
export function densityOf(item: RecipeIngredient, findIngredient: (id: string) => Pick<Ingredient, 'densityGPerMl'> | undefined): number | null {
  return item.kind === 'SIMPLE' ? (findIngredient(item.ingredientId)?.densityGPerMl ?? null) : null;
}
