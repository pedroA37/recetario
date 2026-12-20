import { BASE_INGREDIENTS, type Recipe } from '@recetario/domain';
import { describe, expect, it } from 'vitest';
import { copySharedContent } from './copyShared.ts';
import type { SharedContent } from './sharingApi.ts';

const huevo = BASE_INGREDIENTS.find((i) => i.name === 'Huevo')!;
const base = (id: string, ingredients: Recipe['ingredients']) => ({
  id, name: id, photoUrl: null, servings: 2, yieldQuantity: null, yieldUnit: null, mold: null, difficulty: null, costLevel: null,
  story: null, sourceUrl: null, sourceName: null, tagIds: [], tips: [], version: 3, updatedAt: '2026-01-01T00:00:00Z',
  steps: [{ id: `${id}-s`, text: 'Cocinar', type: 'PREP' as const, durationMinMinutes: null, durationMaxMinutes: null, photoUrl: null, ingredientIds: [ingredients[0]!.id] }],
  ingredients,
});

describe('copySharedContent (CU17)', () => {
  const content: SharedContent = {
    type: 'RECIPE',
    title: 'Tarta',
    mainIds: ['tarta'],
    ingredients: [{ id: 'queso-ajeno', name: 'Queso de mi tío', allergens: ['DAIRY'], densityGPerMl: null, storeCategory: 'LACTEOS' }],
    recipes: [
      base('tarta', [{ id: 't1', kind: 'SUB_RECIPE', subRecipeId: 'masa', name: 'Masa', quantity: { amount: 1, unit: 'UNIT' }, note: null }]),
      base('masa', [
        { id: 'm1', kind: 'SIMPLE', ingredientId: 'queso-ajeno', name: 'Queso', quantity: { amount: 100, unit: 'G' }, note: null },
        { id: 'm2', kind: 'SIMPLE', ingredientId: huevo.id, name: 'Huevo', quantity: { amount: 2, unit: 'UNIT' }, note: null },
      ]),
    ],
  };

  it('copia primero la receta base y la principal apunta a la copia', () => {
    const { recipes } = copySharedContent(content, 'mio', new Date('2026-12-20T00:00:00Z'));
    expect(recipes.map((r) => r.name)).toEqual(['masa', 'tarta']);
    const [masa, tarta] = recipes;
    expect(tarta!.ingredients[0]).toMatchObject({ kind: 'SUB_RECIPE', subRecipeId: masa!.id });
    expect(recipes.every((r) => r.cookbookId === 'mio' && r.version === 0 && r.forkedFromId === null)).toBe(true);
    expect(tarta!.steps[0]!.ingredientIds).toEqual([tarta!.ingredients[0]!.id]);
  });

  it('los ingredientes de la otra persona pasan a ser propios con ID nuevo; los globales se mantienen', () => {
    const { recipes, ingredients } = copySharedContent(content, 'mio', new Date());
    expect(ingredients).toHaveLength(1);
    expect(ingredients[0]).toMatchObject({ name: 'Queso de mi tío', allergens: ['DAIRY'], ownerId: null });
    expect(ingredients[0]!.id).not.toBe('queso-ajeno');
    const masa = recipes[0]!;
    expect(masa.ingredients.map((i) => (i.kind === 'SIMPLE' ? i.ingredientId : null))).toEqual([ingredients[0]!.id, huevo.id]);
  });
});
