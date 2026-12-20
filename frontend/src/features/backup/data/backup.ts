import { BASE_INGREDIENTS, type Ingredient, type Recipe, type RecipeIngredient, type ShoppingList, type Store } from '@recetario/domain';
import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import type { Cookbook, Section } from '../../cookbooks/domain/cookbook.ts';
import type { CookLogEntry } from '../../cooklog/domain/cookLog.ts';
import { syncQueue, upsertCommand } from '../../sync/index.ts';
import { recipeSearchText } from '../../recipes/domain/editorModel.ts';
import { STORES_ENTITY_ID } from '../../shopping/data/shoppingRepository.ts';

// Respaldo (CU20): todo lo propio en un JSON; al importar se crean copias nuevas sin pisar nada.

export interface Backup {
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly cookbooks: readonly Pick<Cookbook, 'id' | 'name' | 'coverPhotoUrl'>[];
  readonly sections: readonly Section[];
  readonly recipes: readonly Recipe[];
  readonly ingredients: readonly Ingredient[];
  readonly cookLog: readonly CookLogEntry[];
  readonly shoppingLists: readonly ShoppingList[];
  readonly stores: readonly Store[];
}

export class InvalidBackup extends Error {}

const strip = <T extends { searchText?: string }>({ searchText: _s, ...rest }: T) => rest;

export async function exportBackup(now = new Date()): Promise<Backup> {
  const cookbooks = (await db.cookbooks.toArray()).filter((c) => !c.isOfficial && (c.role === 'OWNER' || c.role === null));
  const ids = new Set(cookbooks.map((c) => c.id));
  const [sections, recipes, ingredients, cookLog, shoppingLists, stores] = await Promise.all([
    db.sections.toArray(),
    db.recipes.toArray(),
    db.ingredients.toArray(),
    db.cookLog.toArray(),
    db.shoppingLists.toArray(),
    db.stores.orderBy('position').toArray(),
  ]);
  const mine = recipes.filter((r) => ids.has(r.cookbookId)).map((r) => strip(r) as Recipe);
  const usedIngredients = new Set(mine.flatMap((r) => r.ingredients.flatMap((i) => (i.kind === 'SIMPLE' ? [i.ingredientId] : []))));
  return {
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    cookbooks: cookbooks.map(({ id, name, coverPhotoUrl }) => ({ id, name, coverPhotoUrl })),
    sections: sections.filter((s) => ids.has(s.cookbookId)),
    recipes: mine,
    // Del catálogo global alcanza con el ID (ya está en toda instalación); de los propios va todo.
    ingredients: ingredients.filter((i) => usedIngredients.has(i.id) && !BASE_INGREDIENTS.some((b) => b.id === i.id)),
    cookLog,
    shoppingLists,
    stores: stores.map(({ position: _p, ...s }) => s),
  };
}

function isBackup(value: unknown): value is Backup {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return b.schemaVersion === 1 && ['cookbooks', 'sections', 'recipes', 'ingredients', 'cookLog', 'shoppingLists', 'stores'].every((k) => Array.isArray(b[k]));
}

/** Importa un respaldo como copias nuevas (IDs nuevos). Devuelve cuántas recetas importó. */
export async function importBackup(raw: string, now = new Date()): Promise<number> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidBackup();
  }
  if (!isBackup(parsed)) throw new InvalidBackup();
  const backup = parsed;
  const map = new Map<string, string>();
  const remap = (id: string) => {
    let next = map.get(id);
    if (!next) {
      next = newId();
      map.set(id, next);
    }
    return next;
  };
  const stamp = now.toISOString();

  await db.transaction('rw', [db.cookbooks, db.sections, db.recipes, db.ingredients, db.cookLog, db.shoppingLists, db.stores, db.syncQueue], async () => {
    // Ingredientes: los del catálogo global se reutilizan; los propios se copian con ID nuevo.
    const global = new Set(BASE_INGREDIENTS.map((i) => i.id));
    for (const ingredient of backup.ingredients) {
      if (global.has(ingredient.id)) {
        map.set(ingredient.id, ingredient.id);
        continue;
      }
      const copy: Ingredient = { ...ingredient, id: remap(ingredient.id), ownerId: null };
      await db.ingredients.add(copy);
      await syncQueue.enqueue(upsertCommand('INGREDIENT', copy.id, 0, copy, newId(), now));
    }
    for (const cookbook of backup.cookbooks) {
      const copy: Cookbook = { id: remap(cookbook.id), ownerId: null, name: String(cookbook.name).slice(0, 120), coverPhotoUrl: cookbook.coverPhotoUrl ?? null, isOfficial: false, role: 'OWNER', version: 0, updatedAt: stamp };
      await db.cookbooks.add(copy);
      await syncQueue.enqueue(upsertCommand('COOKBOOK', copy.id, 0, { name: copy.name, coverPhotoUrl: copy.coverPhotoUrl }, newId(), now));
    }
    for (const section of backup.sections) {
      if (!map.has(section.cookbookId)) continue;
      const copy: Section = { id: remap(section.id), cookbookId: remap(section.cookbookId), name: section.name, position: section.position };
      await db.sections.add(copy);
      await syncQueue.enqueue(upsertCommand('SECTION', copy.id, 0, { cookbookId: copy.cookbookId, name: copy.name, position: copy.position }, newId(), now));
    }
    // Primero se asignan todos los IDs de recetas, para que las recetas base apunten a la copia.
    for (const recipe of backup.recipes) remap(recipe.id);
    // Las recetas base van antes que las que las usan (el servidor valida que existan).
    const ordered = [...backup.recipes].sort((a, b) => Number(a.ingredients.some((i) => i.kind === 'SUB_RECIPE')) - Number(b.ingredients.some((i) => i.kind === 'SUB_RECIPE')));
    for (const recipe of ordered) {
      if (!map.has(recipe.cookbookId)) continue;
      const ingredientIds = new Map(recipe.ingredients.map((i) => [i.id, newId()]));
      const copy: Recipe = {
        ...recipe,
        id: remap(recipe.id),
        cookbookId: remap(recipe.cookbookId),
        sectionId: recipe.sectionId && map.has(recipe.sectionId) ? remap(recipe.sectionId) : null,
        forkedFromId: null,
        ingredients: recipe.ingredients.map((item): RecipeIngredient =>
          item.kind === 'SIMPLE'
            ? { ...item, id: ingredientIds.get(item.id)!, ingredientId: map.get(item.ingredientId) ?? item.ingredientId }
            : { ...item, id: ingredientIds.get(item.id)!, subRecipeId: map.get(item.subRecipeId) ?? item.subRecipeId },
        ),
        steps: recipe.steps.map((s) => ({ ...s, id: newId(), ingredientIds: s.ingredientIds.flatMap((i) => (ingredientIds.has(i) ? [ingredientIds.get(i)!] : [])) })),
        tips: recipe.tips.map((tip) => ({ ...tip, id: newId() })),
        version: 0,
        updatedAt: stamp,
        updatedBy: null,
      };
      await db.recipes.add({ ...copy, searchText: recipeSearchText(copy) });
      await syncQueue.enqueue(upsertCommand('RECIPE', copy.id, 0, copy, newId(), now));
    }
    for (const entry of backup.cookLog) {
      if (!map.has(entry.recipeId)) continue;
      const copy: CookLogEntry = { ...entry, id: newId(), recipeId: remap(entry.recipeId) };
      await db.cookLog.add(copy);
      await syncQueue.enqueue(upsertCommand('COOK_LOG', copy.id, 0, copy, newId(), now));
    }
    for (const list of backup.shoppingLists) {
      const copy: ShoppingList = {
        ...list,
        id: newId(),
        version: 0,
        updatedAt: stamp,
        items: list.items.map((i) => ({ ...i, id: newId(), ingredientId: i.ingredientId ? (map.get(i.ingredientId) ?? i.ingredientId) : null })),
        sources: list.sources.flatMap((s) => (map.has(s.recipeId) ? [{ ...s, recipeId: remap(s.recipeId) }] : [])),
      };
      await db.shoppingLists.add(copy);
      const { version: _v, ...payload } = copy;
      await syncQueue.enqueue(upsertCommand('SHOPPING_LIST', copy.id, 0, payload, newId(), now));
    }
    if (backup.stores.length) {
      const existing = await db.stores.orderBy('position').toArray();
      const merged: Store[] = [...existing.map(({ position: _p, ...s }) => s), ...backup.stores.map((s) => ({ ...s, id: newId() }))];
      await db.stores.clear();
      await db.stores.bulkAdd(merged.map((s, position) => ({ ...s, position })));
      await syncQueue.enqueue(upsertCommand('STORES', STORES_ENTITY_ID, 0, { stores: merged }, newId(), now));
    }
  });
  return backup.recipes.filter((r) => backup.cookbooks.some((c) => c.id === r.cookbookId)).length;
}

export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
