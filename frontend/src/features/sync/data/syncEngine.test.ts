import 'fake-indexeddb/auto';
import { RecipeDraftBuilder } from '@recetario/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '../../../shared/api/httpClient.ts';
import { db } from '../../../shared/db/db.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { draftToEditorState } from '../../recipes/domain/editorModel.ts';
import { ingredientRepository, recipeRepository } from '../../recipes/index.ts';
import { syncNotices } from './notices.ts';
import { syncEngine } from './syncEngine.ts';

let n = 0;
const key = () => `k${++n}`;

interface SentCommand {
  operationId: string;
  entity: string;
  entityId: string;
  operation: string;
  baseVersion: number;
  payload: { name?: string; cookbookId?: string } | null;
}

/** Servidor falso: aplica todo, versión = base + 1, y responde conflicto si se le pide. */
function fakeServer(options: { conflictFor?: string; reject?: string; remoteRecipes?: object[]; remoteIds?: string[]; personal?: object } = {}) {
  const sent: SentCommand[][] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/sync')) {
      const { commands } = JSON.parse(String(init?.body)) as { commands: SentCommand[] };
      sent.push(commands);
      return json({
        results: commands.map((c) => {
          if (c.entityId === options.reject) return { operationId: c.operationId, entity: c.entity, entityId: c.entityId, status: 'INVALID', conflict: false };
          const version = c.baseVersion + 1;
          const data = c.operation === 'DELETE' ? null : c.entity === 'COOKBOOK' ? { id: c.entityId, ...c.payload, isOfficial: false, role: 'OWNER', version, updatedAt: '' } : { ...c.payload, version };
          return { operationId: c.operationId, entity: c.entity, entityId: c.entityId, status: 'APPLIED', conflict: c.entityId === options.conflictFor, version, data };
        }),
      });
    }
    if (url.endsWith('/cookbooks')) {
      const cookbooks = await db.cookbooks.toArray();
      return json({ cookbooks: cookbooks.map((c) => ({ ...c, role: 'OWNER' })) });
    }
    if (url.includes('/recipes')) return json({ recipes: options.remoteRecipes ?? [], ids: options.remoteIds ?? (await db.recipes.toArray()).map((r) => r.id), serverTime: '2026-12-20T12:00:00Z' });
    if (url.endsWith('/ingredients')) return json({ ingredients: [] });
    if (url.endsWith('/me/data')) return json({ profile: null, sections: [], cookLog: [], shoppingLists: [], stores: [], shortcuts: [], ...options.personal });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { sent };
}

async function newRecipe(text: string) {
  const cookbook = await cookbookRepository.ensureDefault();
  return recipeRepository.create(draftToEditorState(new RecipeDraftBuilder().text(text).build(), key), cookbook.id);
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ingredientRepository.seedBaseCatalog();
  tokenStore.set('token');
  syncEngine.configure({ isSignedIn: () => true });
  syncNotices.list().forEach((notice) => syncNotices.dismiss(notice.id));
});
afterEach(() => vi.unstubAllGlobals());

describe('Sincronización (CU21)', () => {
  it('sin sesión no sube nada: queda pendiente ("modo local")', async () => {
    const { sent } = fakeServer();
    syncEngine.configure({ isSignedIn: () => false });
    await newRecipe('Té\nIngredientes\n1 taza de agua\nPasos\nHervir');
    await syncEngine.run();
    expect(sent).toHaveLength(0);
    expect(await db.syncQueue.count()).toBeGreaterThan(0);
  });

  it('dos ediciones sin internet quedan en un solo comando con la versión base original', async () => {
    fakeServer();
    const recipe = await newRecipe('Té\nIngredientes\n1 taza de agua\nPasos\nHervir');
    const state = draftToEditorState(new RecipeDraftBuilder().text('Té verde\nIngredientes\n1 taza de agua\nPasos\nHervir').build(), key);
    await recipeRepository.update(recipe.id, state);
    await recipeRepository.update(recipe.id, { ...state, name: 'Té verde con limón' });
    const commands = await db.syncQueue.where('entity').equals('RECIPE').toArray();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ baseVersion: 0, payload: expect.objectContaining({ name: 'Té verde con limón' }) });
  });

  it('sube en orden, vacía la cola y guarda la versión del servidor', async () => {
    const { sent } = fakeServer();
    const recipe = await newRecipe('Flan casero\nIngredientes\n200 g de dulce de membrillo\nPasos\nMezclar');
    await syncEngine.run();
    expect(sent[0]?.map((c) => c.entity)).toEqual(['COOKBOOK', 'INGREDIENT', 'RECIPE']);
    expect(await db.syncQueue.count()).toBe(0);
    expect((await recipeRepository.get(recipe.id))?.version).toBe(1);
  });

  it('avisa si la receta se actualizó desde otro dispositivo', async () => {
    const recipe = await newRecipe('Pan\nIngredientes\n500 g de harina 0000\nPasos\nAmasar');
    fakeServer({ conflictFor: recipe.id });
    await syncEngine.run();
    expect(syncNotices.list()).toEqual([expect.objectContaining({ kind: 'CONFLICT', name: 'Pan' })]);
  });

  it('un cambio rechazado no bloquea la cola y se avisa', async () => {
    const recipe = await newRecipe('Malo\nIngredientes\n1 huevo\nPasos\nNada');
    fakeServer({ reject: recipe.id });
    await syncEngine.run();
    expect(await db.syncQueue.count()).toBe(0);
    expect(syncNotices.list()).toEqual([expect.objectContaining({ kind: 'REJECTED', name: 'Malo' })]);
  });

  it('al ingresar, las recetas del modo local pasan al recetario de la cuenta', async () => {
    const { sent } = fakeServer();
    const recipe = await newRecipe('Sopa\nIngredientes\n1 litro de agua\nPasos\nHervir');
    const serverCookbook = '11111111-1111-4111-8111-111111111111';
    await db.cookbooks.put({ id: serverCookbook, ownerId: null, name: 'Mi recetario', coverPhotoUrl: null, isOfficial: false, role: 'OWNER', version: 1, updatedAt: '' });
    await syncEngine.adoptLocalCookbook(serverCookbook);
    expect((await recipeRepository.get(recipe.id))?.cookbookId).toBe(serverCookbook);
    expect(await cookbookRepository.defaultId()).toBe(serverCookbook);
    await syncEngine.run();
    const all = sent.flat();
    expect(all.some((c) => c.entity === 'COOKBOOK')).toBe(false);
    expect(all.find((c) => c.entity === 'RECIPE')?.payload?.cookbookId).toBe(serverCookbook);
  });

  it('baja los borrados hechos en otro dispositivo', async () => {
    fakeServer();
    const recipe = await newRecipe('Vieja\nIngredientes\n1 huevo\nPasos\nComer');
    await syncEngine.run();
    fakeServer({ remoteIds: [] });
    await syncEngine.run();
    expect(await recipeRepository.get(recipe.id)).toBeUndefined();
  });

  it('baja perfil, secciones y comercios del servidor', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const remoteSection = { id: '11111111-1111-4111-8111-111111111111', cookbookId: cookbook.id, name: 'Postres', position: 0 };
    fakeServer({
      personal: {
        profile: { avoidedAllergens: [], allergensConsent: false, unitPreference: 'US', fontScale: 115 },
        sections: [remoteSection],
        stores: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Súper', categories: ['ALMACEN'] }],
      },
    });
    await syncEngine.run();
    const sections = await db.sections.where('cookbookId').equals(cookbook.id).toArray();
    expect(sections.map((s) => s.name)).toEqual(['Postres']);
    expect(JSON.parse((await db.meta.get('profile'))!.value)).toMatchObject({ unitPreference: 'US', fontScale: 115 });
    expect(await db.stores.toArray()).toMatchObject([{ name: 'Súper', position: 0 }]);
  });
});
