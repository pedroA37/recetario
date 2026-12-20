import { describe, expect, it } from 'vitest';
import { parseIngredientLine } from './ingredientLineParser.ts';

const parse = (line: string, inIngredientSection = false) => {
  const r = parseIngredientLine(line, { inIngredientSection });
  return r && { amount: r.amount, unit: r.unit, name: r.name, note: r.note };
};

describe('parseIngredientLine (CU03)', () => {
  it.each([
    ['500 g de ricota', 500, 'G', 'ricota'],
    ['1/2 taza de leche', 0.5, 'CUP', 'leche'],
    ['2 huevos', 2, 'UNIT', 'huevos'],
    ['1 cda de sal', 1, 'TBSP', 'sal'],
    ['1,5 kg harina', 1.5, 'KG', 'harina'],
    ['1.5 kg harina', 1.5, 'KG', 'harina'],
    ['200gr de manteca', 200, 'G', 'manteca'],
    ['250 cc de crema', 250, 'ML', 'crema'],
    ['1 litro de leche', 1, 'L', 'leche'],
    ['2 cditas de polvo de hornear', 2, 'TSP', 'polvo de hornear'],
    ['1 1/2 tazas de azúcar', 1.5, 'CUP', 'azúcar'],
    ['½ kg de carne picada', 0.5, 'KG', 'carne picada'],
    ['3 u de papas', 3, 'UNIT', 'papas'],
    ['1 pizca de nuez moscada', 1, 'PINCH', 'nuez moscada'],
    ['- 100 g de nueces', 100, 'G', 'nueces'],
  ])('%s', (line, amount, unit, name) => {
    expect(parse(line)).toMatchObject({ amount, unit, name });
  });

  it('"a gusto" y "c/n" no llevan cantidad', () => {
    expect(parse('Sal a gusto')).toEqual({ amount: null, unit: 'TO_TASTE', name: 'Sal', note: null });
    expect(parse('aceite c/n')).toEqual({ amount: null, unit: 'TO_TASTE', name: 'aceite', note: null });
    expect(parse('Pimienta, a gusto')).toMatchObject({ unit: 'TO_TASTE', name: 'Pimienta' });
  });

  it('separa notas entre paréntesis o después de una coma', () => {
    expect(parse('1 cebolla, picada fina')).toEqual({ amount: 1, unit: 'UNIT', name: 'cebolla', note: 'picada fina' });
    expect(parse('100 g de chocolate (opcional)')).toEqual({ amount: 100, unit: 'G', name: 'chocolate', note: 'opcional' });
  });

  it('entiende números con palabras cuando hay unidad o está en la sección de ingredientes', () => {
    expect(parse('media taza de aceite')).toMatchObject({ amount: 0.5, unit: 'CUP', name: 'aceite' });
    expect(parse('una pizca de sal')).toMatchObject({ amount: 1, unit: 'PINCH', name: 'sal' });
    expect(parse('un huevo', true)).toMatchObject({ amount: 1, unit: 'UNIT', name: 'huevo' });
    expect(parse('Una vez frío, desmoldar')).toBeNull();
  });

  it('fuera de la sección de ingredientes, un renglón sin cantidad no es ingrediente', () => {
    expect(parse('Mezclar todo')).toBeNull();
  });

  it('dentro de la sección de ingredientes, sin cantidad queda "a gusto" y marcado como dudoso', () => {
    const r = parseIngredientLine('Ralladura de limón', { inIngredientSection: true });
    expect(r).toMatchObject({ amount: null, unit: 'TO_TASTE', name: 'Ralladura de limón', uncertain: true });
  });
});
