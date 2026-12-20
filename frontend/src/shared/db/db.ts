import Dexie, { type EntityTable } from 'dexie';
import type { Ingredient, Recipe, ShoppingList, Store } from '@recetario/domain';
import type { CookLogEntry } from '../../features/cooklog/domain/cookLog.ts';
import type { SyncCommandRecord } from '../../features/sync/domain/syncCommand.ts';
import type { Cookbook, Section } from '../../features/cookbooks/domain/cookbook.ts';

/** Receta tal como se guarda en el celular: el agregado + texto normalizado para buscar (CU10). */
export interface StoredRecipe extends Recipe {
  readonly searchText: string;
}

/** Acceso directo de solo lectura a una receta de otro recetario (CU08). */
export interface Shortcut {
  readonly id: string;
  readonly recipeId: string;
  readonly cookbookId: string;
  readonly sectionId: string | null;
}

export interface MetaEntry {
  readonly key: string;
  readonly value: string;
}

/** Base local: la UI lee siempre de acá (ESPECIFICACION.md §3.2 y §8). */
export class RecetarioDb extends Dexie {
  cookbooks!: EntityTable<Cookbook, 'id'>;
  sections!: EntityTable<Section, 'id'>;
  recipes!: EntityTable<StoredRecipe, 'id'>;
  ingredients!: EntityTable<Ingredient, 'id'>;
  syncQueue!: EntityTable<SyncCommandRecord, 'seq'>;
  meta!: EntityTable<MetaEntry, 'key'>;
  cookLog!: EntityTable<CookLogEntry, 'id'>;
  shoppingLists!: EntityTable<ShoppingList, 'id'>;
  stores!: EntityTable<Store & { readonly position: number }, 'id'>;
  shortcuts!: EntityTable<Shortcut, 'id'>;

  constructor(name = 'recetario') {
    super(name);
    this.version(1).stores({
      cookbooks: 'id, ownerId',
      sections: 'id, cookbookId, [cookbookId+position]',
      recipes: 'id, cookbookId, sectionId, [cookbookId+updatedAt], *tagIds',
      ingredients: 'id, ownerId, name',
      syncQueue: '++seq, operationId, entity',
      meta: 'key',
    });
    this.version(2).stores({
      cookLog: 'id, recipeId, cookedOn',
      shoppingLists: 'id, updatedAt',
      stores: 'id, position',
      shortcuts: 'id, recipeId, cookbookId',
    });
  }
}

export const db = new RecetarioDb();
