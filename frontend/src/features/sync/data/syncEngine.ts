import { recipeSearchText, type Ingredient, type Recipe, type ShoppingList, type Store } from '@recetario/domain';
import type Dexie from 'dexie';
import { api, OfflineError } from '../../../shared/api/httpClient.ts';
import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import type { Cookbook, Section } from '../../cookbooks/domain/cookbook.ts';
import type { CookLogEntry } from '../../cooklog/domain/cookLog.ts';
import type { Profile } from '../../profile/domain/profile.ts';
import type { Shortcut } from '../../../shared/db/db.ts';
import { upsertCommand, type SyncCommandRecord, type SyncEntity } from '../domain/syncCommand.ts';
import { syncNotices } from './notices.ts';
import { inFlight, syncQueue } from './syncQueue.ts';

// Motor de sincronización (ESPECIFICACION.md §8): sube la cola en orden y en lotes de 50,
// y baja los cambios del servidor al abrir la app, al volver la señal y cada 5 minutos.

interface SyncResult {
  operationId: string;
  entity: SyncEntity;
  entityId: string;
  status: 'APPLIED' | 'DUPLICATE' | 'NOT_FOUND' | 'INVALID';
  conflict: boolean;
  version?: number;
  data?: unknown;
}

interface CookbookView {
  id: string;
  name: string;
  coverPhotoUrl: string | null;
  isOfficial: boolean;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  version: number;
  updatedAt: string;
}

interface PersonalData {
  profile: Omit<Profile, 'version'> | null;
  sections: Section[];
  cookLog: CookLogEntry[];
  shoppingLists: ShoppingList[];
  stores: Store[];
  shortcuts: Shortcut[];
}

const BATCH = 50;
const PULL_EVERY_MS = 5 * 60 * 1000;
const DEFAULT_KEY = 'defaultCookbookId';
let isSignedIn: () => boolean = () => false;
let running: Promise<void> | null = null;

function toLocalCookbook(view: CookbookView, previous: Cookbook | undefined): Cookbook {
  return { id: view.id, ownerId: previous?.ownerId ?? null, name: view.name, coverPhotoUrl: view.coverPhotoUrl, isOfficial: view.isOfficial, role: view.role, version: view.version, updatedAt: view.updatedAt };
}

async function hasPending(entity: SyncEntity, entityId: string): Promise<boolean> {
  return (await db.syncQueue.where('entity').equals(entity).filter((c) => c.entityId === entityId).count()) > 0;
}

async function applyResult(command: SyncCommandRecord, result: SyncResult): Promise<void> {
  await db.transaction('rw', [db.syncQueue, db.recipes, db.cookbooks, db.ingredients, db.shoppingLists], async () => {
    if (command.seq !== undefined) await db.syncQueue.delete(command.seq);
    if (result.status === 'NOT_FOUND' || result.status === 'INVALID') {
      const local = command.entity === 'RECIPE' ? await db.recipes.get(command.entityId) : undefined;
      syncNotices.push('REJECTED', local?.name ?? '');
      return;
    }
    if (result.status !== 'APPLIED' || result.version === undefined) return;

    // Si mientras tanto hubo otro cambio local, se conserva y solo se actualiza su versión base.
    const newer = await db.syncQueue.where('entity').equals(command.entity).filter((c) => c.entityId === command.entityId).first();
    if (newer?.seq !== undefined) {
      await db.syncQueue.update(newer.seq, { baseVersion: result.version });
      if (command.entity === 'RECIPE') await db.recipes.update(command.entityId, { version: result.version });
      if (command.entity === 'COOKBOOK') await db.cookbooks.update(command.entityId, { version: result.version });
      if (command.entity === 'SHOPPING_LIST') await db.shoppingLists.update(command.entityId, { version: result.version });
      return;
    }

    if (command.entity === 'RECIPE') {
      const recipe = result.data as Recipe | null;
      if (recipe) await db.recipes.put({ ...recipe, searchText: recipeSearchText(recipe) });
      else await db.recipes.delete(command.entityId);
      if (result.conflict && recipe) syncNotices.push('CONFLICT', recipe.name);
    } else if (command.entity === 'COOKBOOK') {
      const view = result.data as CookbookView | null;
      if (view) await db.cookbooks.put(toLocalCookbook(view, await db.cookbooks.get(view.id)));
      else await db.cookbooks.delete(command.entityId);
    } else if (command.entity === 'INGREDIENT' && result.data) {
      await db.ingredients.put(result.data as Ingredient);
    } else if (command.entity === 'SHOPPING_LIST' && result.data) {
      await db.shoppingLists.update(command.entityId, { version: result.version });
    }
  });
}

async function flushOnce(): Promise<void> {
  for (;;) {
    const batch = await db.syncQueue.orderBy('seq').limit(BATCH).toArray();
    if (batch.length === 0) return;
    batch.forEach((c) => c.seq !== undefined && inFlight.add(c.seq));
    try {
      const { results } = await api<{ results: SyncResult[] }>('/sync', {
        method: 'POST',
        body: { commands: batch.map(({ operationId, entity, entityId, operation, baseVersion, payload }) => ({ operationId, entity, entityId, operation, baseVersion, payload })) },
      });
      for (const result of results) {
        const command = batch.find((c) => c.operationId === result.operationId);
        if (command) await applyResult(command, result);
      }
    } finally {
      batch.forEach((c) => c.seq !== undefined && inFlight.delete(c.seq));
    }
  }
}

async function pullOnce(): Promise<void> {
  const { cookbooks } = await api<{ cookbooks: CookbookView[] }>('/cookbooks');
  const remoteIds = new Set(cookbooks.map((c) => c.id));
  for (const local of await db.cookbooks.toArray()) {
    if (local.role !== null && !remoteIds.has(local.id) && !(await hasPending('COOKBOOK', local.id))) {
      await db.transaction('rw', db.cookbooks, db.recipes, async () => {
        await db.recipes.where('cookbookId').equals(local.id).delete();
        await db.cookbooks.delete(local.id);
      });
    }
  }

  for (const view of cookbooks) {
    if (!(await hasPending('COOKBOOK', view.id))) await db.cookbooks.put(toLocalCookbook(view, await db.cookbooks.get(view.id)));
    const sinceKey = `lastPull:${view.id}`;
    const since = (await db.meta.get(sinceKey))?.value;
    const changes = await api<{ recipes: Recipe[]; ids: string[]; serverTime: string }>(
      `/cookbooks/${view.id}/recipes${since ? `?updatedSince=${encodeURIComponent(since)}` : ''}`,
    );
    const alive = new Set(changes.ids);
    await db.transaction('rw', [db.recipes, db.syncQueue, db.meta], async () => {
      for (const recipe of changes.recipes) {
        // Hay un cambio local sin subir: se sube primero y el servidor decide (gana el último).
        if (await hasPending('RECIPE', recipe.id)) continue;
        await db.recipes.put({ ...recipe, searchText: recipeSearchText(recipe) });
      }
      for (const local of await db.recipes.where('cookbookId').equals(view.id).toArray()) {
        if (!alive.has(local.id) && local.version > 0 && !(await hasPending('RECIPE', local.id))) await db.recipes.delete(local.id);
      }
      await db.meta.put({ key: sinceKey, value: changes.serverTime });
    });
  }

  const { ingredients } = await api<{ ingredients: Ingredient[] }>('/ingredients');
  await db.ingredients.bulkPut(ingredients);
  await pullPersonal(new Set(cookbooks.map((c) => c.id)));
}

/** Perfil, secciones, bitácora, listas, comercios y accesos: lo del servidor, salvo lo que tiene cambios sin subir. */
async function pullPersonal(cookbookIds: Set<string>): Promise<void> {
  const data = await api<PersonalData>('/me/data');
  const pending = new Map<SyncEntity, Set<string>>();
  for (const c of await db.syncQueue.toArray()) {
    if (!pending.has(c.entity)) pending.set(c.entity, new Set());
    pending.get(c.entity)!.add(c.entityId);
  }
  const isPending = (entity: SyncEntity, id: string) => pending.get(entity)?.has(id) ?? false;
  const hasAny = (entity: SyncEntity) => (pending.get(entity)?.size ?? 0) > 0;

  await db.transaction('rw', [db.meta, db.sections, db.cookLog, db.shoppingLists, db.stores, db.shortcuts], async () => {
    if (data.profile && !hasAny('PROFILE')) {
      const local = (await db.meta.get('profile'))?.value;
      const version = local ? ((JSON.parse(local) as Partial<Profile>).version ?? 0) : 0;
      await db.meta.put({ key: 'profile', value: JSON.stringify({ ...data.profile, version }) });
    }

    // Reemplaza una tabla con lo remoto: borra lo local que ya no está (si no tiene cambios pendientes).
    async function mirror<T extends { id: string }>(table: Dexie.Table<T, string, T>, entity: SyncEntity, remote: readonly T[], scope: (row: T) => boolean = () => true) {
      const ids = new Set(remote.map((r) => r.id));
      for (const local of await table.toArray()) {
        if (scope(local) && !ids.has(local.id) && !isPending(entity, local.id)) await table.delete(local.id);
      }
      await table.bulkPut(remote.filter((r) => !isPending(entity, r.id)));
    }
    await mirror<Section>(db.sections as Dexie.Table<Section, string, Section>, 'SECTION', data.sections, (s) => cookbookIds.has(s.cookbookId));
    await mirror<CookLogEntry>(db.cookLog as Dexie.Table<CookLogEntry, string, CookLogEntry>, 'COOK_LOG', data.cookLog);
    await mirror<ShoppingList>(db.shoppingLists as Dexie.Table<ShoppingList, string, ShoppingList>, 'SHOPPING_LIST', data.shoppingLists);
    await mirror<Shortcut>(db.shortcuts as Dexie.Table<Shortcut, string, Shortcut>, 'SHORTCUT', data.shortcuts);
    if (!hasAny('STORES') && (data.stores.length > 0 || (await db.stores.count()) > 0)) {
      await db.stores.clear();
      await db.stores.bulkAdd(data.stores.map((s, position) => ({ ...s, position })));
    }
  });
}

export const syncEngine = {
  configure(options: { isSignedIn: () => boolean }) {
    isSignedIn = options.isSignedIn;
  },

  /** Sube lo pendiente y baja lo nuevo. Sin sesión o sin red no hace nada (la app sigue local). */
  run(): Promise<void> {
    if (!isSignedIn() || !navigator.onLine) return Promise.resolve();
    running ??= (async () => {
      try {
        await flushOnce();
        await pullOnce();
      } catch (error) {
        if (!(error instanceof OfflineError)) console.error('sync', error);
      } finally {
        running = null;
      }
    })();
    return running;
  },

  /**
   * Al registrarse o ingresar: lo cargado en "modo local" pasa al recetario de la cuenta (CU01).
   * Si el servidor usó el mismo ID que el recetario local, no hay nada que mover.
   */
  async adoptLocalCookbook(serverCookbookId: string, now = new Date()): Promise<void> {
    await db.transaction('rw', [db.recipes, db.cookbooks, db.syncQueue, db.meta], async () => {
      const localId = (await db.meta.get(DEFAULT_KEY))?.value;
      await db.meta.put({ key: DEFAULT_KEY, value: serverCookbookId });
      if (!localId || localId === serverCookbookId) return;
      for (const recipe of await db.recipes.where('cookbookId').equals(localId).toArray()) {
        const { searchText: _s, ...moved } = { ...recipe, cookbookId: serverCookbookId };
        await db.recipes.put({ ...moved, searchText: recipe.searchText });
        await syncQueue.enqueue(upsertCommand('RECIPE', recipe.id, recipe.version, moved, newId(), now));
      }
      await db.syncQueue.where('entity').equals('COOKBOOK').filter((c) => c.entityId === localId).delete();
      await db.cookbooks.delete(localId);
    });
  },

  /** Sincroniza al abrir, al volver la señal, al volver a la app y cada 5 minutos. */
  start(): () => void {
    const run = () => void syncEngine.run();
    window.addEventListener('online', run);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(run, PULL_EVERY_MS);
    run();
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  },
};
