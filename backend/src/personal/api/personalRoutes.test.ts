import { BASE_INGREDIENTS } from '@recetario/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, registerUser, type TestApp } from '../../shared/testing/testApp.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const huevo = BASE_INGREDIENTS.find((i) => i.name === 'Huevo')!;
const command = (entity: string, entityId: string, payload: unknown, baseVersion = 0, operation = 'UPSERT') => ({ operationId: randomUUID(), entity, entityId, operation, baseVersion, payload });

async function sync(auth: { authorization: string }, commands: object[]) {
  const res = await t.app.inject({ method: 'POST', url: '/api/v1/sync', headers: auth, payload: { commands } });
  return res.json().results as { status: string; conflict: boolean; version?: number; data?: unknown }[];
}
const me = async (auth: { authorization: string }) => (await t.app.inject({ method: 'GET', url: '/api/v1/me/data', headers: auth })).json();

function recipe(id: string, cookbookId: string, sectionId: string | null = null) {
  const ingredientId = randomUUID();
  return {
    id, cookbookId, sectionId, forkedFromId: null, name: 'Huevo duro', photoUrl: null, servings: 2, yieldQuantity: null, yieldUnit: null, mold: null,
    difficulty: null, costLevel: null, story: null, sourceUrl: null, sourceName: null, tagIds: [], tips: [],
    steps: [{ id: randomUUID(), text: 'Hervir', type: 'PREP', durationMinMinutes: 10, durationMaxMinutes: null, photoUrl: null, ingredientIds: [] }],
    ingredients: [{ id: ingredientId, kind: 'SIMPLE', ingredientId: huevo.id, name: 'Huevo', quantity: { amount: 2, unit: 'UNIT' }, note: null }],
  };
}

describe('datos personales por sincronización', () => {
  it('secciones: se crean en un recetario propio y bajan en /me/data', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    const [r] = await sync(user.auth, [command('SECTION', id, { cookbookId: user.cookbookId, name: 'Postres', position: 0 })]);
    expect(r).toMatchObject({ status: 'APPLIED' });
    expect((await me(user.auth)).sections.filter((s: { cookbookId: string }) => s.cookbookId === user.cookbookId)).toEqual([{ id, cookbookId: user.cookbookId, name: 'Postres', position: 0 }]);

    const other = await registerUser(t);
    const [foreign] = await sync(other.auth, [command('SECTION', randomUUID(), { cookbookId: user.cookbookId, name: 'Intruso', position: 1 })]);
    expect(foreign).toMatchObject({ status: 'NOT_FOUND' });
    const [rename] = await sync(other.auth, [command('SECTION', id, { cookbookId: other.cookbookId, name: 'Robada', position: 0 })]);
    expect(rename).toMatchObject({ status: 'NOT_FOUND' });
  });

  it('perfil: sin consentimiento no se guardan alérgenos', async () => {
    const user = await registerUser(t);
    await sync(user.auth, [command('PROFILE', randomUUID(), { avoidedAllergens: ['GLUTEN'], allergensConsent: false, unitPreference: 'US', fontScale: 115 })]);
    expect((await me(user.auth)).profile).toEqual({ avoidedAllergens: [], allergensConsent: false, unitPreference: 'US', fontScale: 115 });
    await sync(user.auth, [command('PROFILE', randomUUID(), { avoidedAllergens: ['GLUTEN'], allergensConsent: true, unitPreference: 'METRIC', fontScale: 100 })]);
    expect((await me(user.auth)).profile.avoidedAllergens).toEqual(['GLUTEN']);
  });

  it('bitácora: privada de cada usuario y solo de recetas que puede ver', async () => {
    const user = await registerUser(t);
    const recipeId = randomUUID();
    await sync(user.auth, [command('RECIPE', recipeId, recipe(recipeId, user.cookbookId))]);
    const entryId = randomUUID();
    const entry = { recipeId, cookedOn: '2026-12-20', rating: 5, note: 'Salió bien', nextTime: 'Menos sal' };
    expect((await sync(user.auth, [command('COOK_LOG', entryId, entry)]))[0]).toMatchObject({ status: 'APPLIED' });
    expect((await me(user.auth)).cookLog).toEqual([{ id: entryId, ...entry }]);

    const other = await registerUser(t);
    expect((await sync(other.auth, [command('COOK_LOG', randomUUID(), entry)]))[0]).toMatchObject({ status: 'NOT_FOUND' });
    expect((await sync(other.auth, [command('COOK_LOG', entryId, entry)]))[0]).toMatchObject({ status: 'NOT_FOUND' });
    expect((await me(other.auth)).cookLog).toEqual([]);

    await sync(user.auth, [command('COOK_LOG', entryId, null, 0, 'DELETE')]);
    expect((await me(user.auth)).cookLog).toEqual([]);
  });

  it('listas de compras: versión, renglones en orden y conflicto', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    const list = {
      name: 'Compras del sábado',
      sources: [],
      items: [
        { id: randomUUID(), ingredientId: huevo.id, name: 'Huevo', quantity: { amount: 6, unit: 'UNIT' }, storeCategory: 'LACTEOS', checked: false },
        { id: randomUUID(), ingredientId: null, name: 'Servilletas', quantity: { amount: null, unit: 'UNIT' }, storeCategory: 'OTROS', checked: true },
      ],
    };
    const [first] = await sync(user.auth, [command('SHOPPING_LIST', id, list)]);
    expect(first).toMatchObject({ status: 'APPLIED', version: 1, conflict: false });
    const [stale] = await sync(user.auth, [command('SHOPPING_LIST', id, { ...list, name: 'Otra' }, 0)]);
    expect(stale).toMatchObject({ version: 2, conflict: true });
    const lists = (await me(user.auth)).shoppingLists;
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ name: 'Otra', version: 2, items: [{ name: 'Huevo', quantity: { amount: 6 } }, { name: 'Servilletas', checked: true }] });

    const other = await registerUser(t);
    expect((await sync(other.auth, [command('SHOPPING_LIST', id, list)]))[0]).toMatchObject({ status: 'NOT_FOUND' });
  });

  it('comercios: se reemplazan enteros con sus categorías en orden', async () => {
    const user = await registerUser(t);
    const stores = [{ id: randomUUID(), name: 'Verdulería', categories: ['VERDULERIA'] }, { id: randomUUID(), name: 'Súper', categories: ['ALMACEN', 'LACTEOS'] }];
    await sync(user.auth, [command('STORES', randomUUID(), { stores })]);
    expect((await me(user.auth)).stores).toEqual(stores);
    await sync(user.auth, [command('STORES', randomUUID(), { stores: [stores[1]] })]);
    expect((await me(user.auth)).stores).toEqual([stores[1]]);
  });

  it('accesos directos: receta visible en un recetario propio', async () => {
    const owner = await registerUser(t);
    const recipeId = randomUUID();
    await sync(owner.auth, [command('RECIPE', recipeId, recipe(recipeId, owner.cookbookId))]);
    const user = await registerUser(t);
    // No ve la receta: no puede crear un acceso.
    expect((await sync(user.auth, [command('SHORTCUT', randomUUID(), { recipeId, cookbookId: user.cookbookId, sectionId: null })]))[0]).toMatchObject({ status: 'NOT_FOUND' });
    const own = randomUUID();
    await sync(owner.auth, [command('RECIPE', own, recipe(own, owner.cookbookId))]);
    const id = randomUUID();
    expect((await sync(owner.auth, [command('SHORTCUT', id, { recipeId: own, cookbookId: owner.cookbookId, sectionId: null })]))[0]).toMatchObject({ status: 'APPLIED' });
    expect((await me(owner.auth)).shortcuts).toEqual([{ id, recipeId: own, cookbookId: owner.cookbookId, sectionId: null }]);
  });
});
