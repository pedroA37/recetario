import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, registerUser, type TestApp } from '../shared/testing/testApp.ts';
import { seedOfficialCollection } from './officialSeed.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

describe('Colección base (CU08)', () => {
  it('todo usuario la ve como lector, con sus 3 recetas', async () => {
    const user = await registerUser(t);
    const { cookbooks } = (await t.app.inject({ method: 'GET', url: '/api/v1/cookbooks', headers: user.auth })).json();
    expect(cookbooks).toContainEqual(expect.objectContaining({ isOfficial: true, role: 'VIEWER', name: 'Colección base' }));
    const official = (await t.app.inject({ method: 'GET', url: '/api/v1/official/recipes', headers: user.auth })).json();
    expect(official.recipes.map((r: { name: string }) => r.name).sort()).toEqual(['Chimichurri', 'Flan casero', 'Salsa de tomate básica']);
    expect(official.recipes[0].steps.length).toBeGreaterThan(0);
  });

  it('no se puede editar ni borrar', async () => {
    const user = await registerUser(t);
    const official = (await t.app.inject({ method: 'GET', url: '/api/v1/official/recipes', headers: user.auth })).json();
    const recipe = official.recipes[0];
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: user.auth,
      payload: {
        commands: [
          { operationId: randomUUID(), entity: 'RECIPE', entityId: recipe.id, operation: 'UPSERT', baseVersion: 1, payload: { ...recipe, name: 'Hackeada', version: undefined, updatedAt: undefined, updatedBy: undefined } },
          { operationId: randomUUID(), entity: 'RECIPE', entityId: recipe.id, operation: 'DELETE', baseVersion: 1, payload: null },
        ],
      },
    });
    expect(res.json().results.map((r: { status: string }) => r.status)).toEqual(['NOT_FOUND', 'NOT_FOUND']);
  });

  it('cargar el seed dos veces no duplica nada', async () => {
    await seedOfficialCollection(t.db);
    const user = await registerUser(t);
    const official = (await t.app.inject({ method: 'GET', url: '/api/v1/official/recipes', headers: user.auth })).json();
    expect(official.recipes).toHaveLength(3);
  });
});
