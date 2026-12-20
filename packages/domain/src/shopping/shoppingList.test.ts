import { describe, expect, it } from 'vitest';
import { q, recipe, simple, sub } from '../testing/recipeFactory.ts';
import { generateShoppingItems, groupByStore, shoppingShareText, type ShoppingItem, type Store } from './shoppingList.ts';

let n = 0;
const newId = () => `i${++n}`;
const info: Record<string, { densityGPerMl: number | null; storeCategory: 'ALMACEN' | 'LACTEOS' | 'VERDULERIA' | 'OTROS' }> = {
  harina: { densityGPerMl: 0.53, storeCategory: 'ALMACEN' },
  leche: { densityGPerMl: 1.03, storeCategory: 'LACTEOS' },
  huevo: { densityGPerMl: null, storeCategory: 'LACTEOS' },
  sal: { densityGPerMl: null, storeCategory: 'ALMACEN' },
  limon: { densityGPerMl: null, storeCategory: 'VERDULERIA' },
};
const findIngredient = (id: string) => info[id];

describe('Lista de compras (CU14)', () => {
  const masa = recipe({ id: 'masa', ingredients: [simple('m1', q(500, 'G'), 'harina'), simple('m2', q(2, 'UNIT'), 'huevo')] });
  const torta = recipe({
    id: 'torta',
    ingredients: [simple('t1', q(1, 'KG'), 'harina'), simple('t2', q(1, 'CUP'), 'harina'), sub('t3', 'masa', q(1, 'UNIT')), simple('t4', q(null, 'TO_TASTE'), 'sal')],
  });
  const tarta = recipe({ id: 'tarta', ingredients: [simple('a1', q(null, 'TO_TASTE'), 'sal'), simple('a2', q(250, 'ML'), 'leche'), simple('a3', q(1, 'UNIT'), 'huevo')] });
  const find = (id: string) => ({ masa, torta, tarta })[id];

  it('suma g con kg, tazas con gramos si hay densidad e incluye las recetas base', () => {
    const items = generateShoppingItems([{ recipe: torta, factor: 1 }], find, findIngredient, newId);
    const harina = items.filter((i) => i.ingredientId === 'harina');
    expect(harina).toHaveLength(1);
    // 1000 + 127,2 (1 taza × 240 × 0,53) + 500 de la masa
    expect(harina[0]?.quantity).toEqual({ amount: 1.63, unit: 'KG' });
    expect(items.find((i) => i.ingredientId === 'huevo')?.quantity).toEqual({ amount: 2, unit: 'UNIT' });
  });

  it('"a gusto" aparece una sola vez sin cantidad y se escala con el factor', () => {
    const items = generateShoppingItems([{ recipe: torta, factor: 2 }, { recipe: tarta, factor: 1 }], find, findIngredient, newId);
    expect(items.filter((i) => i.ingredientId === 'sal')).toEqual([expect.objectContaining({ quantity: { amount: null, unit: 'TO_TASTE' } })]);
    expect(items.find((i) => i.ingredientId === 'huevo')?.quantity).toEqual({ amount: 5, unit: 'UNIT' });
  });

  it('unidades incompatibles quedan en renglones separados', () => {
    const r = recipe({ id: 'x', ingredients: [simple('x1', q(2, 'UNIT'), 'limon'), simple('x2', q(100, 'G'), 'limon')] });
    const items = generateShoppingItems([{ recipe: r, factor: 1 }], () => undefined, findIngredient, newId);
    expect(items.filter((i) => i.ingredientId === 'limon')).toHaveLength(2);
  });
});

describe('Comercios (CU15) y WhatsApp (CU16)', () => {
  const item = (name: string, storeCategory: ShoppingItem['storeCategory'], checked = false): ShoppingItem => ({ id: name, ingredientId: name, name, quantity: q(1, 'UNIT'), storeCategory, checked });
  const items = [item('Leche', 'LACTEOS'), item('Papa', 'VERDULERIA'), item('Harina', 'ALMACEN', true), item('Lavandina', 'LIMPIEZA')];
  const stores: Store[] = [
    { id: 's1', name: 'Verdulería de Juan', categories: ['VERDULERIA'] },
    { id: 's2', name: 'Súper', categories: ['ALMACEN', 'LACTEOS'] },
  ];

  it('divide por comercio en su orden; lo que no tiene comercio va en Otros', () => {
    const groups = groupByStore(items, stores);
    expect(groups.map((g) => [g.store?.name ?? 'Otros', g.items.map((i) => i.name)])).toEqual([
      ['Verdulería de Juan', ['Papa']],
      ['Súper', ['Harina', 'Leche']],
      ['Otros', ['Lavandina']],
    ]);
  });

  it('el texto para compartir tiene título, comercios y solo lo no tachado', () => {
    const text = shoppingShareText({ name: 'Compras del sábado', items }, stores, () => '1', 'Otros');
    expect(text).toBe('*Compras del sábado*\n\n*Verdulería de Juan*\n- 1 Papa\n\n*Súper*\n- 1 Leche\n\n*Otros*\n- 1 Lavandina');
  });
});
