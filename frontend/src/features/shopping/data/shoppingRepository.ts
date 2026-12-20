import { dimensionOf, findIngredient, generateShoppingItems, parseIngredientLine, type Quantity, type Recipe, type ShoppingItem, type ShoppingList, type Store, type StoreCategory } from '@recetario/domain';
import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { deleteCommand, syncQueue, upsertCommand } from '../../sync/index.ts';

/** Comercios: se sincronizan como un solo documento por usuario. */
export const STORES_ENTITY_ID = '00000000-0000-4000-8000-000000000002';

async function put(list: ShoppingList, now: Date): Promise<ShoppingList> {
  const next: ShoppingList = { ...list, updatedAt: now.toISOString() };
  await db.transaction('rw', db.shoppingLists, db.syncQueue, async () => {
    await db.shoppingLists.put(next);
    const { version: _v, ...payload } = next;
    await syncQueue.enqueue(upsertCommand('SHOPPING_LIST', next.id, next.version, payload, newId(), now));
  });
  return next;
}

/**
 * Recalcula los renglones a partir de las recetas elegidas. Conserva lo agregado a mano y lo
 * que ya estaba tachado (mismo ingrediente y tipo de unidad).
 */
async function withSources(list: ShoppingList, selections: readonly { recipeId: string; factor: number }[]): Promise<ShoppingList> {
  const [recipes, ingredients] = await Promise.all([db.recipes.toArray(), db.ingredients.toArray()]);
  const recipeById = new Map<string, Recipe>(recipes.map((r) => [r.id, r]));
  const ingredientById = new Map(ingredients.map((i) => [i.id, i]));
  const chosen = selections.flatMap((s) => {
    const recipe = recipeById.get(s.recipeId);
    return recipe ? [{ recipe, factor: s.factor }] : [];
  });
  const key = (i: ShoppingItem) => `${i.ingredientId}|${i.quantity.amount === null ? 'TO_TASTE' : dimensionOf(i.quantity.unit)}`;
  const checked = new Set(list.items.filter((i) => i.checked && i.ingredientId).map(key));
  const generated = generateShoppingItems(chosen, (id) => recipeById.get(id), (id) => ingredientById.get(id), newId).map((item) => ({ ...item, checked: checked.has(key(item)) }));
  return {
    ...list,
    items: [...generated, ...list.items.filter((i) => i.ingredientId === null)],
    sources: chosen.map((c) => ({ recipeId: c.recipe.id, name: c.recipe.name, factor: c.factor })),
  };
}

async function change(id: string, update: (list: ShoppingList) => ShoppingList, now = new Date()): Promise<ShoppingList> {
  const list = await db.shoppingLists.get(id);
  if (!list) throw new Error('LIST_NOT_FOUND');
  return put(update(list), now);
}

export const shoppingRepository = {
  all(): Promise<ShoppingList[]> {
    return db.shoppingLists.orderBy('updatedAt').reverse().toArray();
  },

  get(id: string): Promise<ShoppingList | undefined> {
    return db.shoppingLists.get(id);
  },

  /** Arma una lista con las recetas y porciones elegidas (CU14). */
  async generate(name: string, selections: readonly { recipeId: string; factor: number }[], now = new Date()): Promise<ShoppingList> {
    const empty: ShoppingList = { id: newId(), name: name.trim().slice(0, 120), items: [], sources: [], version: 0, updatedAt: '' };
    return put(await withSources(empty, selections), now);
  },

  /** La lista más reciente (la pestaña Compras muestra esa). */
  async latest(): Promise<ShoppingList | undefined> {
    return db.shoppingLists.orderBy('updatedAt').last();
  },

  /** Suma una receta a la lista (o le suma una tanda si ya estaba). */
  async addRecipe(listId: string, recipeId: string, factor = 1): Promise<ShoppingList> {
    const list = await db.shoppingLists.get(listId);
    if (!list) throw new Error('LIST_NOT_FOUND');
    const exists = list.sources.some((s) => s.recipeId === recipeId);
    const sources = exists ? list.sources.map((s) => (s.recipeId === recipeId ? { ...s, factor: s.factor + factor } : s)) : [...list.sources, { recipeId, name: '', factor }];
    return put(await withSources(list, sources), new Date());
  },

  /** Cambia las porciones de una receta de la lista (factor 0 = quitarla) y recalcula. */
  async setFactor(listId: string, recipeId: string, factor: number): Promise<ShoppingList> {
    const list = await db.shoppingLists.get(listId);
    if (!list) throw new Error('LIST_NOT_FOUND');
    const sources = list.sources.flatMap((s) => (s.recipeId !== recipeId ? [s] : factor > 0 ? [{ ...s, factor }] : []));
    return put(await withSources(list, sources), new Date());
  },

  clearChecked(listId: string): Promise<ShoppingList> {
    return change(listId, (list) => ({ ...list, items: list.items.filter((i) => !i.checked) }));
  },

  /** "1 kg de papas" → renglón con cantidad, unidad y categoría del catálogo si la conoce. */
  async addLine(listId: string, line: string): Promise<ShoppingList> {
    const parsed = parseIngredientLine(line);
    const name = parsed?.name || line.trim();
    const catalog = await db.ingredients.toArray();
    const known = findIngredient(name, catalog);
    return shoppingRepository.addItem(listId, {
      name: known?.name ?? name,
      quantity: parsed && parsed.amount !== null ? { amount: parsed.amount, unit: parsed.unit } : { amount: null, unit: 'TO_TASTE' },
      storeCategory: known?.storeCategory ?? 'OTROS',
    });
  },

  toggle(listId: string, itemId: string): Promise<ShoppingList> {
    return change(listId, (list) => ({ ...list, items: list.items.map((i) => (i.id === itemId ? { ...i, checked: !i.checked } : i)) }));
  },

  addItem(listId: string, input: { name: string; quantity: Quantity; storeCategory: StoreCategory }): Promise<ShoppingList> {
    const item: ShoppingItem = { id: newId(), ingredientId: null, name: input.name.trim().slice(0, 200), quantity: input.quantity, storeCategory: input.storeCategory, checked: false };
    return change(listId, (list) => ({ ...list, items: [...list.items, item] }));
  },

  editItem(listId: string, itemId: string, changes: Partial<Pick<ShoppingItem, 'name' | 'quantity' | 'storeCategory'>>): Promise<ShoppingList> {
    return change(listId, (list) => ({ ...list, items: list.items.map((i) => (i.id === itemId ? { ...i, ...changes } : i)) }));
  },

  removeItem(listId: string, itemId: string): Promise<ShoppingList> {
    return change(listId, (list) => ({ ...list, items: list.items.filter((i) => i.id !== itemId) }));
  },

  rename(listId: string, name: string): Promise<ShoppingList> {
    return change(listId, (list) => ({ ...list, name: name.trim().slice(0, 120) || list.name }));
  },

  async remove(id: string, now = new Date()): Promise<void> {
    await db.transaction('rw', db.shoppingLists, db.syncQueue, async () => {
      const list = await db.shoppingLists.get(id);
      await db.shoppingLists.delete(id);
      await syncQueue.enqueue(deleteCommand('SHOPPING_LIST', id, list?.version ?? 0, newId(), now));
    });
  },
};

export const storeRepository = {
  async all(): Promise<Store[]> {
    const rows = await db.stores.orderBy('position').toArray();
    return rows.map(({ position: _p, ...store }) => store);
  },

  /** Reemplaza todos los comercios con su orden (CU15). */
  async saveAll(stores: readonly Store[], now = new Date()): Promise<void> {
    await db.transaction('rw', db.stores, db.syncQueue, async () => {
      await db.stores.clear();
      await db.stores.bulkAdd(stores.map((s, position) => ({ ...s, name: s.name.trim().slice(0, 80), position })));
      await syncQueue.enqueue(upsertCommand('STORES', STORES_ENTITY_ID, 0, { stores }, newId(), now));
    });
  },
};
