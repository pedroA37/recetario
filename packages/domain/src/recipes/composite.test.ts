import { describe, expect, it } from 'vitest';
import type { RecipeIngredient } from './recipe.ts';
import { createsCycle, hasCycle, recipeAllergens } from './composite.ts';

const q = { amount: 1, unit: 'UNIT' as const };
const simple = (ingredientId: string): RecipeIngredient => ({ id: `ri-${ingredientId}`, kind: 'SIMPLE', ingredientId, name: ingredientId, quantity: q, note: null });
const sub = (subRecipeId: string): RecipeIngredient => ({ id: `ri-${subRecipeId}`, kind: 'SUB_RECIPE', subRecipeId, name: subRecipeId, quantity: q, note: null });

const recipes = {
  masa: { id: 'masa', ingredients: [simple('harina'), simple('huevo')] },
  relleno: { id: 'relleno', ingredients: [simple('ricota'), sub('masa')] },
  tarta: { id: 'tarta', ingredients: [sub('relleno'), simple('nuez')] },
};
const findRecipe = (id: string) => recipes[id as keyof typeof recipes];
const allergensById: Record<string, ('GLUTEN' | 'EGG' | 'DAIRY' | 'TREE_NUTS')[]> = {
  harina: ['GLUTEN'], huevo: ['EGG'], ricota: ['DAIRY'], nuez: ['TREE_NUTS'],
};
const findIngredient = (id: string) => ({ allergens: allergensById[id] ?? [] });

describe('Composite: alérgenos heredados', () => {
  it('suma los alérgenos de las recetas base en todos los niveles', () => {
    expect(recipeAllergens(recipes.tarta, findRecipe, findIngredient)).toEqual(new Set(['GLUTEN', 'EGG', 'DAIRY', 'TREE_NUTS']));
  });
});

describe('Composite: detección de ciclos', () => {
  it('una receta no puede contenerse a sí misma', () => {
    expect(createsCycle('masa', 'masa', findRecipe)).toBe(true);
  });

  it('detecta ciclos indirectos', () => {
    expect(createsCycle('masa', 'tarta', findRecipe)).toBe(true);
  });

  it('permite recetas base sin ciclo', () => {
    expect(createsCycle('tarta', 'masa', findRecipe)).toBe(false);
    expect(hasCycle(recipes.tarta, findRecipe)).toBe(false);
  });
});
