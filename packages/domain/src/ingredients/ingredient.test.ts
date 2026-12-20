import { describe, expect, it } from 'vitest';
import { BASE_INGREDIENTS } from './baseCatalog.ts';
import { findIngredient } from './ingredient.ts';
import { matchKey } from '../shared/text.ts';

describe('findIngredient (CU03)', () => {
  it.each([
    ['huevos', 'Huevo'],
    ['AZUCAR', 'Azúcar'],
    ['limones', 'Limón'],
    ['nueces', 'Nuez'],
    ['Tomates', 'Tomate'],
    ['morrones', 'Morrón'],
    ['papas', 'Papa'],
  ])('"%s" encuentra "%s" ignorando tildes, mayúsculas y plurales', (query, expected) => {
    expect(findIngredient(query, BASE_INGREDIENTS)?.name).toBe(expected);
  });

  it('si no existe devuelve undefined (se crea un ingrediente del usuario)', () => {
    expect(findIngredient('dulce de membrillo', BASE_INGREDIENTS)).toBeUndefined();
  });

  it('el catálogo no tiene nombres repetidos', () => {
    const keys = BASE_INGREDIENTS.map((i) => matchKey(i.name));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
