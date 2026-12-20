import { describe, expect, it } from 'vitest';
import type { Recipe, RecipeIngredient } from '../recipes/recipe.ts';
import type { Quantity, Unit } from '../shared/units.ts';
import { addQuantities, convertQuantity, roundForUnit, toCups, toGrams } from './quantityMath.ts';
import { flattenIngredients, scaleByFactor, scaleRecipe } from './scaleRecipe.ts';
import { LimitingIngredientScaling, RectangularMoldScaling, RoundMoldScaling, ServingsScaling } from './scalingStrategy.ts';

const q = (amount: number | null, unit: Unit): Quantity => ({ amount, unit });
const simple = (id: string, quantity: Quantity, ingredientId = id): RecipeIngredient => ({ id, kind: 'SIMPLE', ingredientId, name: id, quantity, note: null });
const sub = (id: string, subRecipeId: string, quantity: Quantity): RecipeIngredient => ({ id, kind: 'SUB_RECIPE', subRecipeId, name: id, quantity, note: null });

function recipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: 'r', cookbookId: 'c', sectionId: null, forkedFromId: null, name: 'R', photoUrl: null, servings: 4, yieldQuantity: null, yieldUnit: null,
    mold: null, difficulty: null, costLevel: null, story: null, sourceUrl: null, sourceName: null, tagIds: [], tips: [], steps: [], ingredients: [],
    version: 0, updatedAt: '', updatedBy: null, ...overrides,
  };
}

const factorOf = (result: ReturnType<typeof scaleRecipe>) => (result.ok ? result.factor : result.error);

describe('Estrategias de escalado (CU12)', () => {
  it('por porciones: de 4 a 6 multiplica por 1,5', () => {
    expect(factorOf(scaleRecipe(recipe({ servings: 4 }), new ServingsScaling(6)))).toBe(1.5);
  });

  it('por porciones sin porciones cargadas: error', () => {
    expect(factorOf(scaleRecipe(recipe({ servings: null }), new ServingsScaling(6)))).toBe('NO_SERVINGS');
  });

  it('molde redondo: (diámetro nuevo / original)²', () => {
    const r = recipe({ mold: { shape: 'ROUND', diameterCm: 20 } });
    expect(factorOf(scaleRecipe(r, new RoundMoldScaling(24)))).toBeCloseTo(1.44);
  });

  it('molde rectangular: área nueva / área original', () => {
    const r = recipe({ mold: { shape: 'RECTANGULAR', widthCm: 20, lengthCm: 30 } });
    expect(factorOf(scaleRecipe(r, new RectangularMoldScaling(30, 40)))).toBe(2);
  });

  it('de redondo a rectangular: π·r² contra largo × ancho', () => {
    const r = recipe({ mold: { shape: 'ROUND', diameterCm: 20 } });
    expect(factorOf(scaleRecipe(r, new RectangularMoldScaling(20, 30)))).toBeCloseTo(600 / (Math.PI * 100));
  });

  it('sin molde cargado: error', () => {
    expect(factorOf(scaleRecipe(recipe({}), new RoundMoldScaling(24)))).toBe('NO_MOLD');
  });

  it('ingrediente limitante: disponible / original, convirtiendo kg a g', () => {
    const r = recipe({ ingredients: [simple('harina', q(500, 'G'))] });
    expect(factorOf(scaleRecipe(r, new LimitingIngredientScaling('harina', q(750, 'G'))))).toBe(1.5);
    expect(factorOf(scaleRecipe(r, new LimitingIngredientScaling('harina', q(0.25, 'KG'))))).toBe(0.5);
    expect(factorOf(scaleRecipe(r, new LimitingIngredientScaling('harina', q(2, 'UNIT'))))).toBe('INCOMPATIBLE_UNIT');
  });

  it('"a gusto" no sirve como limitante', () => {
    const r = recipe({ ingredients: [simple('sal', q(null, 'TO_TASTE'))] });
    expect(factorOf(scaleRecipe(r, new LimitingIngredientScaling('sal', q(10, 'G'))))).toBe('INCOMPATIBLE_UNIT');
  });

  it('escalar es una vista: no modifica la receta', () => {
    const r = recipe({ ingredients: [simple('harina', q(500, 'G'))] });
    scaleRecipe(r, new ServingsScaling(8));
    expect(r.ingredients[0]?.quantity).toEqual(q(500, 'G'));
  });
});

describe('Redondeos por unidad (CU12)', () => {
  it.each([
    [2.3, 'UNIT', 2.5],
    [0.2, 'UNIT', 0.5],
    [2.74, 'UNIT', 2.5],
    [333.33, 'G', 333],
    [187.6, 'ML', 188],
    [0.6, 'CUP', 0.5],
    [0.63, 'CUP', 0.75],
    [1.1, 'TBSP', 1],
    [0.05, 'TSP', 0.25],
    [1.234, 'KG', 1.23],
  ] as const)('%d %s → %d', (amount, unit, expected) => {
    expect(roundForUnit(amount, unit)).toBe(expected);
  });

  it('"a gusto" queda igual y se escala el resto', () => {
    const scaled = scaleByFactor({ ingredients: [simple('sal', q(null, 'TO_TASTE')), simple('huevo', q(3, 'UNIT')), simple('harina', q(500, 'G'))] }, 1 / 3);
    expect(scaled.ingredients.map((i) => i.scaled)).toEqual([q(null, 'TO_TASTE'), q(1, 'UNIT'), q(167, 'G')]);
  });
});

describe('Recetas base (Composite)', () => {
  const masa = recipe({ id: 'masa', ingredients: [simple('harina', q(300, 'G')), simple('manteca', q(150, 'G'))] });
  const salsa = recipe({ id: 'salsa', yieldQuantity: 500, yieldUnit: 'G', ingredients: [simple('tomate', q(4, 'UNIT'))] });
  const tarta = recipe({ id: 'tarta', ingredients: [sub('m', 'masa', q(1, 'UNIT')), sub('s', 'salsa', q(250, 'G')), simple('queso', q(200, 'G'))] });
  const find = (id: string) => ({ masa, salsa, tarta })[id as 'masa' | 'salsa' | 'tarta'];

  it('se escalan con el mismo factor y respetan cuánto de la base se usa', () => {
    const flat = flattenIngredients(tarta, 2, find);
    expect(flat.map((i) => [i.ingredientId, i.quantity.amount])).toEqual([
      ['harina', 600],
      ['manteca', 300],
      ['tomate', 4],
      ['queso', 400],
    ]);
  });

  it('no entra en bucle si hubiera un ciclo', () => {
    const a = recipe({ id: 'a', ingredients: [sub('x', 'b', q(1, 'UNIT'))] });
    const b = recipe({ id: 'b', ingredients: [sub('y', 'a', q(1, 'UNIT')), simple('sal', q(1, 'PINCH'))] });
    const lookup = (id: string) => ({ a, b })[id as 'a' | 'b'];
    expect(flattenIngredients(a, 1, lookup)).toHaveLength(1);
  });
});

describe('Conversión (CU12)', () => {
  it('taza → gramos con densidad (harina 0,53 g/ml)', () => {
    expect(toGrams(q(1, 'CUP'), 0.53)).toEqual(q(127, 'G'));
    expect(toGrams(q(2, 'TBSP'), 0.85)).toEqual(q(26, 'G'));
  });

  it('sin densidad no se convierte', () => {
    expect(toGrams(q(1, 'CUP'), null)).toEqual(q(1, 'CUP'));
    expect(convertQuantity(q(100, 'G'), 'CUP', null)).toBeNull();
  });

  it('gramos → tazas o cucharas, la medida más cómoda', () => {
    expect(toCups(q(200, 'G'), 0.85)).toEqual(q(1, 'CUP'));
    expect(toCups(q(15, 'G'), 1)).toEqual(q(1, 'TBSP'));
    expect(toCups(q(100, 'G'), null)).toEqual(q(100, 'G'));
  });

  it('dentro de la misma dimensión siempre convierte', () => {
    expect(convertQuantity(q(1.5, 'KG'), 'G', null)).toEqual(q(1500, 'G'));
    expect(convertQuantity(q(1, 'CUP'), 'ML', null)).toEqual(q(240, 'ML'));
  });

  it('suma g + kg y no suma unidades incompatibles', () => {
    expect(addQuantities(q(500, 'G'), q(1, 'KG'))).toEqual(q(1500, 'G'));
    expect(addQuantities(q(500, 'G'), q(2, 'UNIT'))).toBeNull();
  });
});
