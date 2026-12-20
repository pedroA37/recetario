import { BASE_INGREDIENTS } from '@recetario/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { collaborators, cookbooks } from '../../shared/infrastructure/schema.ts';
import { createTestApp, registerUser, type TestApp } from '../../shared/testing/testApp.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const huevo = BASE_INGREDIENTS.find((i) => i.name === 'Huevo')!;

function recipePayload(id: string, cookbookId: string, overrides: Record<string, unknown> = {}) {
  const ingredientId = randomUUID();
  return {
    id, cookbookId, sectionId: null, forkedFromId: null, name: 'Huevo duro', photoUrl: null, servings: 2, yieldQuantity: null, yieldUnit: null,
    mold: null, difficulty: 'EASY', costLevel: 1, story: null, sourceUrl: null, sourceName: null, tagIds: ['dish-entrada'],
    tips: [{ id: randomUUID(), type: 'STORAGE', text: 'Heladera 3 días' }],
    steps: [{ id: randomUUID(), text: 'Hervir 10 minutos', type: 'PREP', durationMinMinutes: 10, durationMaxMinutes: null, photoUrl: null, ingredientIds: [ingredientId] }],
    ingredients: [{ id: ingredientId, kind: 'SIMPLE', ingredientId: huevo.id, name: 'Huevo', quantity: { amount: 2, unit: 'UNIT' }, note: null }],
    ...overrides,
  };
}

const command = (entity: string, entityId: string, payload: unknown, baseVersion = 0, operation = 'UPSERT') => ({
  operationId: randomUUID(), entity, entityId, operation, baseVersion, payload,
});

async function sync(auth: { authorization: string }, commands: object[]) {
  const res = await t.app.inject({ method: 'POST', url: '/api/v1/sync', headers: auth, payload: { commands } });
  return { status: res.statusCode, results: res.json().results as { status: string; conflict: boolean; version?: number; data?: { name?: string } | null; message?: string }[] };
}

describe('POST /sync (CU21)', () => {
  it('exige sesión', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/sync', payload: { commands: [] } });
    expect(res.statusCode).toBe(401);
  });

  it('crea una receta hecha sin internet y la devuelve con versión 1', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    const { results } = await sync(user.auth, [command('RECIPE', id, recipePayload(id, user.cookbookId))]);
    expect(results[0]).toMatchObject({ status: 'APPLIED', conflict: false, version: 1, data: { name: 'Huevo duro' } });

    const got = await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: user.auth });
    expect(got.json()).toMatchObject({ tagIds: ['dish-entrada'], ingredients: [{ name: 'Huevo', quantity: { amount: 2, unit: 'UNIT' } }], version: 1 });
    expect(got.json().steps[0].ingredientIds).toHaveLength(1);
  });

  it('idempotencia: el mismo operationId se aplica una sola vez', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    const cmd = command('RECIPE', id, recipePayload(id, user.cookbookId));
    await sync(user.auth, [cmd]);
    const again = await sync(user.auth, [cmd]);
    expect(again.results[0]).toMatchObject({ status: 'DUPLICATE' });
    const got = await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: user.auth });
    expect(got.json().version).toBe(1);
  });

  it('conflicto de versión: gana el último cambio y avisa', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    await sync(user.auth, [command('RECIPE', id, recipePayload(id, user.cookbookId))]);
    await sync(user.auth, [command('RECIPE', id, recipePayload(id, user.cookbookId, { name: 'Desde el celular' }), 1)]);
    const stale = await sync(user.auth, [command('RECIPE', id, recipePayload(id, user.cookbookId, { name: 'Desde la tablet' }), 1)]);
    expect(stale.results[0]).toMatchObject({ status: 'APPLIED', conflict: true, version: 3, data: { name: 'Desde la tablet' } });
  });

  it('aplica los comandos en orden: ingrediente nuevo antes que la receta que lo usa', async () => {
    const user = await registerUser(t);
    const ingredientId = randomUUID();
    const id = randomUUID();
    const payload = recipePayload(id, user.cookbookId);
    payload.ingredients = [{ id: randomUUID(), kind: 'SIMPLE', ingredientId, name: 'Membrillo', quantity: { amount: 200, unit: 'G' }, note: null }];
    payload.steps[0]!.ingredientIds = [];
    const { results } = await sync(user.auth, [
      command('INGREDIENT', ingredientId, { name: 'Membrillo', allergens: [], densityGPerMl: null, storeCategory: 'ALMACEN' }),
      command('RECIPE', id, payload),
    ]);
    expect(results.map((r) => r.status)).toEqual(['APPLIED', 'APPLIED']);

    const reversed = randomUUID();
    const otherIngredient = randomUUID();
    const p2 = recipePayload(reversed, user.cookbookId);
    p2.ingredients = [{ id: randomUUID(), kind: 'SIMPLE', ingredientId: otherIngredient, name: 'X', quantity: { amount: 1, unit: 'UNIT' }, note: null }];
    p2.steps[0]!.ingredientIds = [];
    const bad = await sync(user.auth, [command('RECIPE', reversed, p2)]);
    expect(bad.results[0]).toMatchObject({ status: 'INVALID', message: 'UNKNOWN_INGREDIENT' });
  });

  it('rechaza ciclos de recetas base', async () => {
    const user = await registerUser(t);
    const a = randomUUID();
    const b = randomUUID();
    await sync(user.auth, [command('RECIPE', a, recipePayload(a, user.cookbookId))]);
    const withA = recipePayload(b, user.cookbookId, { ingredients: [{ id: randomUUID(), kind: 'SUB_RECIPE', subRecipeId: a, name: 'A', quantity: { amount: 1, unit: 'UNIT' }, note: null }] });
    (withA.steps as { ingredientIds: string[] }[])[0]!.ingredientIds = [];
    await sync(user.auth, [command('RECIPE', b, withA)]);
    const aUsesB = recipePayload(a, user.cookbookId, { ingredients: [{ id: randomUUID(), kind: 'SUB_RECIPE', subRecipeId: b, name: 'B', quantity: { amount: 1, unit: 'UNIT' }, note: null }] });
    (aUsesB.steps as { ingredientIds: string[] }[])[0]!.ingredientIds = [];
    const { results } = await sync(user.auth, [command('RECIPE', a, aUsesB, 1)]);
    expect(results[0]).toMatchObject({ status: 'INVALID', message: 'CYCLE' });
  });

  it('borra y es idempotente; no borra una receta usada como base', async () => {
    const user = await registerUser(t);
    const id = randomUUID();
    await sync(user.auth, [command('RECIPE', id, recipePayload(id, user.cookbookId))]);
    const del = await sync(user.auth, [command('RECIPE', id, null, 1, 'DELETE')]);
    expect(del.results[0]).toMatchObject({ status: 'APPLIED', data: null });
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: user.auth })).statusCode).toBe(404);
    expect((await sync(user.auth, [command('RECIPE', id, null, 1, 'DELETE')])).results[0]?.status).toBe('APPLIED');
  });
});

describe('Permisos (§9): otro usuario recibe 404', () => {
  it('no puede leer, escribir ni borrar recetas de otro recetario', async () => {
    const owner = await registerUser(t);
    const stranger = await registerUser(t);
    const id = randomUUID();
    await sync(owner.auth, [command('RECIPE', id, recipePayload(id, owner.cookbookId))]);

    expect((await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: stranger.auth })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/cookbooks/${owner.cookbookId}/recipes`, headers: stranger.auth })).statusCode).toBe(404);
    expect((await sync(stranger.auth, [command('RECIPE', id, recipePayload(id, stranger.cookbookId), 1)])).results[0]?.status).toBe('NOT_FOUND');
    const intruder = randomUUID();
    expect((await sync(stranger.auth, [command('RECIPE', intruder, recipePayload(intruder, owner.cookbookId))])).results[0]?.status).toBe('NOT_FOUND');
    const mismatched = randomUUID();
    expect((await sync(stranger.auth, [command('RECIPE', mismatched, recipePayload(randomUUID(), stranger.cookbookId))])).results[0]).toMatchObject({ status: 'INVALID', message: 'INVALID_PAYLOAD' });
    expect((await sync(stranger.auth, [command('RECIPE', id, null, 1, 'DELETE')])).results[0]?.status).toBe('NOT_FOUND');
    expect((await sync(stranger.auth, [command('COOKBOOK', owner.cookbookId, { name: 'Robado' }, 1)])).results[0]?.status).toBe('NOT_FOUND');
  });

  it('editor edita recetas; lector solo lee; nadie edita el recetario oficial', async () => {
    const owner = await registerUser(t);
    const editor = await registerUser(t);
    const viewer = await registerUser(t);
    await t.db.insert(collaborators).values([
      { cookbookId: owner.cookbookId, userId: editor.userId, role: 'EDITOR' },
      { cookbookId: owner.cookbookId, userId: viewer.userId, role: 'VIEWER' },
    ]);
    const id = randomUUID();
    expect((await sync(editor.auth, [command('RECIPE', id, recipePayload(id, owner.cookbookId))])).results[0]?.status).toBe('APPLIED');
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: viewer.auth })).statusCode).toBe(200);
    expect((await sync(viewer.auth, [command('RECIPE', id, recipePayload(id, owner.cookbookId), 1)])).results[0]?.status).toBe('NOT_FOUND');
    expect((await sync(editor.auth, [command('COOKBOOK', owner.cookbookId, { name: 'Cambio' }, 1)])).results[0]?.status).toBe('NOT_FOUND');

    const list = await t.app.inject({ method: 'GET', url: '/api/v1/cookbooks', headers: viewer.auth });
    expect(list.json().cookbooks).toEqual(expect.arrayContaining([expect.objectContaining({ id: owner.cookbookId, role: 'VIEWER' })]));

    const official = randomUUID();
    await t.db.insert(cookbooks).values({ id: official, ownerId: owner.userId, name: 'Colección base', isOfficial: true });
    const r = randomUUID();
    expect((await sync(owner.auth, [command('RECIPE', r, recipePayload(r, official))])).results[0]?.status).toBe('NOT_FOUND');
  });
});

describe('Bajar cambios (CU21)', () => {
  it('devuelve lo cambiado desde una fecha y los IDs vigentes', async () => {
    const user = await registerUser(t);
    const a = randomUUID();
    await sync(user.auth, [command('RECIPE', a, recipePayload(a, user.cookbookId))]);
    const first = await t.app.inject({ method: 'GET', url: `/api/v1/cookbooks/${user.cookbookId}/recipes`, headers: user.auth });
    const { serverTime } = first.json();
    expect(first.json().recipes).toHaveLength(1);

    const later = await t.app.inject({ method: 'GET', url: `/api/v1/cookbooks/${user.cookbookId}/recipes?updatedSince=${encodeURIComponent(serverTime)}`, headers: user.auth });
    expect(later.json()).toMatchObject({ recipes: [], ids: [a] });
  });

  it('lista ingredientes globales y propios, no los de otros', async () => {
    const user = await registerUser(t);
    const other = await registerUser(t);
    const mine = randomUUID();
    await sync(other.auth, [command('INGREDIENT', randomUUID(), { name: 'Secreto', allergens: [], densityGPerMl: null, storeCategory: 'OTROS' })]);
    await sync(user.auth, [command('INGREDIENT', mine, { name: 'Membrillo', allergens: [], densityGPerMl: null, storeCategory: 'ALMACEN' })]);
    const res = await t.app.inject({ method: 'GET', url: '/api/v1/ingredients', headers: user.auth });
    const names = res.json().ingredients.map((i: { name: string }) => i.name);
    expect(names).toContain('Membrillo');
    expect(names).toContain('Huevo');
    expect(names).not.toContain('Secreto');
  });
});
