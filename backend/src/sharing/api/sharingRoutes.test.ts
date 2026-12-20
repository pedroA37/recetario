import { BASE_INGREDIENTS } from '@recetario/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, registerUser, type TestApp } from '../../shared/testing/testApp.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

type Auth = { authorization: string };
const huevo = BASE_INGREDIENTS.find((i) => i.name === 'Huevo')!;
const command = (entity: string, entityId: string, payload: unknown, operation = 'UPSERT') => ({ operationId: randomUUID(), entity, entityId, operation, baseVersion: 0, payload });
const sync = async (auth: Auth, commands: object[]) => (await t.app.inject({ method: 'POST', url: '/api/v1/sync', headers: auth, payload: { commands } })).json().results as { status: string }[];

function recipe(id: string, cookbookId: string, extra: { sectionId?: string; ingredientId?: string; subRecipeId?: string; name?: string } = {}) {
  const lineId = randomUUID();
  return {
    id, cookbookId, sectionId: extra.sectionId ?? null, forkedFromId: null, name: extra.name ?? 'Tortilla', photoUrl: null, servings: 2, yieldQuantity: null, yieldUnit: null, mold: null,
    difficulty: null, costLevel: null, story: null, sourceUrl: null, sourceName: null, tagIds: [], tips: [],
    steps: [{ id: randomUUID(), text: 'Cocinar', type: 'PREP', durationMinMinutes: 10, durationMaxMinutes: null, photoUrl: null, ingredientIds: [lineId] }],
    ingredients: [
      extra.subRecipeId
        ? { id: lineId, kind: 'SUB_RECIPE', subRecipeId: extra.subRecipeId, name: 'Base', quantity: { amount: 1, unit: 'UNIT' }, note: null }
        : { id: lineId, kind: 'SIMPLE', ingredientId: extra.ingredientId ?? huevo.id, name: 'Huevo', quantity: { amount: 2, unit: 'UNIT' }, note: null },
    ],
  };
}

describe('Compartir por link (CU17)', () => {
  it('el link muestra la receta sin cuenta, con sus recetas base e ingredientes propios, y se puede desactivar', async () => {
    const owner = await registerUser(t);
    const ownIngredient = randomUUID();
    const base = randomUUID();
    const main = randomUUID();
    await sync(owner.auth, [
      command('INGREDIENT', ownIngredient, { name: 'Queso de cabra de mi tío', allergens: ['DAIRY'], densityGPerMl: null, storeCategory: 'LACTEOS' }),
      command('RECIPE', base, recipe(base, owner.cookbookId, { ingredientId: ownIngredient, name: 'Masa' })),
      command('RECIPE', main, recipe(main, owner.cookbookId, { subRecipeId: base, name: 'Tarta' })),
    ]);
    const created = await t.app.inject({ method: 'POST', url: '/api/v1/share-links', headers: owner.auth, payload: { targetType: 'RECIPE', targetId: main } });
    expect(created.statusCode).toBe(201);
    const link = created.json();
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Pedirlo de nuevo devuelve el mismo link activo.
    expect((await t.app.inject({ method: 'POST', url: '/api/v1/share-links', headers: owner.auth, payload: { targetType: 'RECIPE', targetId: main } })).json().id).toBe(link.id);

    const shared = await t.app.inject({ method: 'GET', url: `/api/v1/shared/${link.token}` });
    expect(shared.statusCode).toBe(200);
    const body = shared.json();
    expect(body).toMatchObject({ type: 'RECIPE', title: 'Tarta', mainIds: [main] });
    expect(body.recipes.map((r: { name: string }) => r.name).sort()).toEqual(['Masa', 'Tarta']);
    expect(body.ingredients).toEqual([expect.objectContaining({ id: ownIngredient, name: 'Queso de cabra de mi tío' })]);
    const raw = shared.body;
    expect(raw).not.toContain(owner.email);
    expect(raw).not.toContain(owner.userId);
    expect(raw).not.toContain(owner.cookbookId);

    await t.app.inject({ method: 'PATCH', url: `/api/v1/share-links/${link.id}`, headers: owner.auth, payload: { active: false } });
    const off = await t.app.inject({ method: 'GET', url: `/api/v1/shared/${link.token}` });
    expect(off.statusCode).toBe(404);
    expect(off.json().message).toBe('Este link ya no está disponible');
  });

  it('otro usuario no puede crear ni desactivar links de algo ajeno', async () => {
    const owner = await registerUser(t);
    const other = await registerUser(t);
    const id = randomUUID();
    await sync(owner.auth, [command('RECIPE', id, recipe(id, owner.cookbookId))]);
    expect((await t.app.inject({ method: 'POST', url: '/api/v1/share-links', headers: other.auth, payload: { targetType: 'RECIPE', targetId: id } })).statusCode).toBe(404);
    const link = (await t.app.inject({ method: 'POST', url: '/api/v1/share-links', headers: owner.auth, payload: { targetType: 'COOKBOOK', targetId: owner.cookbookId } })).json();
    expect((await t.app.inject({ method: 'PATCH', url: `/api/v1/share-links/${link.id}`, headers: other.auth, payload: { active: false } })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/shared/${link.token}` })).json().recipes).toHaveLength(1);
  });

  it('un token inventado responde 404', async () => {
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/shared/${'x'.repeat(43)}` })).statusCode).toBe(404);
  });
});

describe('Colaboradores (CU19)', () => {
  async function invite(owner: Auth, cookbookId: string, email: string, role = 'EDITOR') {
    const res = await t.app.inject({ method: 'POST', url: `/api/v1/cookbooks/${cookbookId}/invitations`, headers: owner, payload: { email, role } });
    return { status: res.statusCode, body: res.json() as { link: string; id: string } };
  }
  const tokenOf = (link: string) => link.split('/invitacion/')[1]!;

  it('invitación por email: el editor ve y edita, no gestiona; el dueño cambia el rol y lo quita', async () => {
    const owner = await registerUser(t);
    const friend = await registerUser(t);
    const { status, body } = await invite(owner.auth, owner.cookbookId, friend.email.toUpperCase());
    expect(status).toBe(201);
    expect(t.emails.at(-1)).toMatchObject({ to: friend.email.toUpperCase() });
    expect(t.emails.at(-1)!.body).toContain(body.link);

    const preview = await t.app.inject({ method: 'GET', url: `/api/v1/invitations/${tokenOf(body.link)}` });
    expect(preview.json()).toMatchObject({ cookbookName: 'Mi recetario', ownerName: 'Prueba', role: 'EDITOR', expired: false });
    expect(preview.body).not.toContain(friend.email);

    const accepted = await t.app.inject({ method: 'POST', url: `/api/v1/invitations/${tokenOf(body.link)}/accept`, headers: friend.auth });
    expect(accepted.json()).toEqual({ cookbookId: owner.cookbookId });
    // Ya usada.
    expect((await t.app.inject({ method: 'POST', url: `/api/v1/invitations/${tokenOf(body.link)}/accept`, headers: friend.auth })).statusCode).toBe(404);

    const { cookbooks } = (await t.app.inject({ method: 'GET', url: '/api/v1/cookbooks', headers: friend.auth })).json();
    expect(cookbooks).toContainEqual(expect.objectContaining({ id: owner.cookbookId, role: 'EDITOR' }));
    const id = randomUUID();
    expect((await sync(friend.auth, [command('RECIPE', id, recipe(id, owner.cookbookId))]))[0]!.status).toBe('APPLIED');
    // El editor no gestiona colaboradores ni borra el recetario.
    expect((await invite(friend.auth, owner.cookbookId, 'otro@test.com')).status).toBe(404);
    expect((await sync(friend.auth, [command('COOKBOOK', owner.cookbookId, null, 'DELETE')]))[0]!.status).toBe('NOT_FOUND');

    const list = (await t.app.inject({ method: 'GET', url: `/api/v1/cookbooks/${owner.cookbookId}/collaborators`, headers: friend.auth })).json();
    expect(list).toMatchObject({ myRole: 'EDITOR', collaborators: [{ userId: friend.userId, role: 'EDITOR' }] });
    expect(JSON.stringify(list)).not.toContain(owner.email);

    await t.app.inject({ method: 'PATCH', url: `/api/v1/cookbooks/${owner.cookbookId}/collaborators/${friend.userId}`, headers: owner.auth, payload: { role: 'VIEWER' } });
    const other = randomUUID();
    expect((await sync(friend.auth, [command('RECIPE', other, recipe(other, owner.cookbookId))]))[0]!.status).toBe('NOT_FOUND');

    expect((await t.app.inject({ method: 'DELETE', url: `/api/v1/cookbooks/${owner.cookbookId}/collaborators/${friend.userId}`, headers: owner.auth })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/recipes/${id}`, headers: friend.auth })).statusCode).toBe(404);
  });

  it('solo la cuenta del email invitado puede aceptar; el colaborador puede salir', async () => {
    const owner = await registerUser(t);
    const friend = await registerUser(t);
    const intruder = await registerUser(t);
    const { body } = await invite(owner.auth, owner.cookbookId, friend.email, 'VIEWER');
    expect((await t.app.inject({ method: 'POST', url: `/api/v1/invitations/${tokenOf(body.link)}/accept`, headers: intruder.auth })).statusCode).toBe(403);
    await t.app.inject({ method: 'POST', url: `/api/v1/invitations/${tokenOf(body.link)}/accept`, headers: friend.auth });
    expect((await t.app.inject({ method: 'DELETE', url: `/api/v1/cookbooks/${owner.cookbookId}/collaborators/${friend.userId}`, headers: friend.auth })).statusCode).toBe(204);
    // Un tercero no puede sacar a nadie.
    expect((await t.app.inject({ method: 'DELETE', url: `/api/v1/cookbooks/${owner.cookbookId}/collaborators/${friend.userId}`, headers: intruder.auth })).statusCode).toBe(404);
  });

  it('las invitaciones vencen a los 7 días', async () => {
    const now = { value: new Date('2026-12-01T10:00:00Z') };
    const { createTestApp: create } = await import('../../shared/testing/testApp.ts');
    const local = await create({ now: () => now.value });
    try {
      const owner = await registerUser(local);
      const friend = await registerUser(local);
      const res = await local.app.inject({ method: 'POST', url: `/api/v1/cookbooks/${owner.cookbookId}/invitations`, headers: owner.auth, payload: { email: friend.email, role: 'EDITOR' } });
      now.value = new Date('2026-12-08T10:00:01Z');
      const accept = await local.app.inject({ method: 'POST', url: `/api/v1/invitations/${tokenOf(res.json().link)}/accept`, headers: friend.auth });
      expect(accept.statusCode).toBe(410);
    } finally {
      await local.close();
    }
  });
});
