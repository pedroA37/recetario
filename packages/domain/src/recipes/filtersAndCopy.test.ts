import { describe, expect, it } from 'vitest';
import { q, recipe, simple } from '../testing/recipeFactory.ts';
import { copyRecipe } from './copy.ts';
import { EMPTY_FILTERS, filterRecipes } from './filters.ts';
import { recipeSearchText } from './search.ts';

const withSearch = (r: ReturnType<typeof recipe>) => ({ ...r, searchText: recipeSearchText(r) });
const flan = withSearch(recipe({ id: 'flan', name: 'Flan casero', difficulty: 'EASY', costLevel: 1, tagIds: ['dish-postre'], ingredients: [simple('a', q(4, 'UNIT'), 'huevo')], steps: [{ id: 's', text: 'Hornear', type: 'WAIT', durationMinMinutes: 50, durationMaxMinutes: null, photoUrl: null, ingredientIds: ['a'] }] }));
const ñoquis = withSearch(recipe({ id: 'noquis', name: 'Ñoquis de papa', difficulty: 'MEDIUM', costLevel: 2, ingredients: [{ ...simple('b', q(1, 'KG'), 'papa'), name: 'Papá' }], steps: [{ id: 't', text: 'Hervir', type: 'PREP', durationMinMinutes: 20, durationMaxMinutes: 30, photoUrl: null, ingredientIds: [] }] }));
const all = [flan, ñoquis];
const allergens = (r: { id: string }) => new Set(r.id === 'flan' ? (['EGG'] as const) : []);

describe('Buscar y filtrar (CU10)', () => {
  it('busca por nombre o ingrediente sin tildes ni mayúsculas', () => {
    expect(filterRecipes(all, { ...EMPTY_FILTERS, query: 'NOQUIS' }, allergens, []).map((r) => r.id)).toEqual(['noquis']);
    expect(filterRecipes(all, { ...EMPTY_FILTERS, query: 'papa' }, allergens, []).map((r) => r.id)).toEqual(['noquis']);
  });

  it('filtra por tag, dificultad, costo y tiempo máximo', () => {
    expect(filterRecipes(all, { ...EMPTY_FILTERS, tagIds: ['dish-postre'] }, allergens, []).map((r) => r.id)).toEqual(['flan']);
    expect(filterRecipes(all, { ...EMPTY_FILTERS, difficulties: ['MEDIUM'] }, allergens, []).map((r) => r.id)).toEqual(['noquis']);
    expect(filterRecipes(all, { ...EMPTY_FILTERS, maxCost: 1 }, allergens, []).map((r) => r.id)).toEqual(['flan']);
    expect(filterRecipes(all, { ...EMPTY_FILTERS, maxMinutes: 30 }, allergens, []).map((r) => r.id)).toEqual(['noquis']);
  });

  it('"sin mis alérgenos" excluye las recetas que los tienen', () => {
    expect(filterRecipes(all, { ...EMPTY_FILTERS, withoutMyAllergens: true }, allergens, ['EGG']).map((r) => r.id)).toEqual(['noquis']);
  });

  it('responde en menos de 200 ms con 500 recetas', () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ ...(i % 2 ? flan : ñoquis), id: `r${i}` }));
    const start = Date.now();
    filterRecipes(many, { ...EMPTY_FILTERS, query: 'papa', maxMinutes: 60, withoutMyAllergens: true }, allergens, ['EGG']);
    expect(Date.now() - start).toBeLessThan(200);
  });
});

describe('Copiar receta (Prototype, CU08)', () => {
  it('copia con IDs nuevos, mantiene el vínculo ingrediente-paso y marca "Basada en"', () => {
    let n = 0;
    const copy = copyRecipe(flan, { cookbookId: 'mio', sectionId: null, userId: 'u', now: new Date('2026-12-20T00:00:00Z') }, () => `n${++n}`);
    expect(copy.id).not.toBe(flan.id);
    expect(copy).toMatchObject({ cookbookId: 'mio', forkedFromId: 'flan', version: 0, name: 'Flan casero' });
    expect(copy.steps[0]?.ingredientIds).toEqual([copy.ingredients[0]?.id]);
    expect(copy.ingredients[0]?.id).not.toBe('a');
  });
});
