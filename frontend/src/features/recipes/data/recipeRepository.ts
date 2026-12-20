import { findIngredient, hasCycle, validateRecipe, type Ingredient, type Recipe, type RecipeIngredient, type RecipeValidationError } from '@recetario/domain';
import { db, type StoredRecipe } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { deleteCommand, syncQueue, upsertCommand } from '../../sync/index.ts';
import { editorStateToRecipe, recipeSearchText, type EditorState } from '../domain/editorModel.ts';

export class RecipeValidationFailed extends Error {
  readonly errors: readonly (RecipeValidationError | 'CYCLE')[];

  constructor(errors: readonly (RecipeValidationError | 'CYCLE')[]) {
    super(errors.join(', '));
    this.errors = errors;
  }
}

function stored(recipe: Recipe): StoredRecipe {
  return { ...recipe, searchText: recipeSearchText(recipe) };
}

interface SaveOptions {
  readonly id: string;
  readonly cookbookId: string;
  readonly sectionId: string | null;
  readonly forkedFromId: string | null;
  readonly version: number;
}

async function save(state: EditorState, options: SaveOptions, now: Date): Promise<Recipe> {
  return db.transaction('rw', [db.recipes, db.ingredients, db.syncQueue], async () => {
    const catalog = await db.ingredients.toArray();
    const { recipe, newIngredients } = editorStateToRecipe(state, {
      id: options.id, cookbookId: options.cookbookId, sectionId: options.sectionId, forkedFromId: options.forkedFromId,
      version: options.version, updatedBy: null, now, catalog, newId,
    });

    const errors: (RecipeValidationError | 'CYCLE')[] = validateRecipe(recipe);
    if (recipe.ingredients.some((i) => i.kind === 'SUB_RECIPE')) {
      const all = await db.recipes.toArray();
      const byId = new Map<string, Recipe>(all.map((r) => [r.id, r]));
      byId.set(recipe.id, recipe);
      if (hasCycle(recipe, (id) => byId.get(id))) errors.push('CYCLE');
    }
    if (errors.length > 0) throw new RecipeValidationFailed(errors);

    for (const ingredient of newIngredients) {
      await db.ingredients.add(ingredient);
      await syncQueue.enqueue(upsertCommand('INGREDIENT', ingredient.id, 0, ingredient, newId(), now));
    }
    await db.recipes.put(stored(recipe));
    await syncQueue.enqueue(upsertCommand('RECIPE', recipe.id, recipe.version, recipe, newId(), now));
    return recipe;
  });
}

export const recipeRepository = {
  /**
   * Crea una receta (CU03): valida mínimos y ciclos, guarda en Dexie, crea los ingredientes
   * nuevos del usuario y encola los cambios para el servidor, todo en una transacción.
   */
  create(state: EditorState, cookbookId: string, now = new Date()): Promise<Recipe> {
    return save(state, { id: newId(), cookbookId, sectionId: null, forkedFromId: null, version: 0 }, now);
  },

  /** Edita una receta (CU04). La versión base viaja en el comando para detectar conflictos (§8). */
  async update(id: string, state: EditorState, now = new Date()): Promise<Recipe> {
    const current = await db.recipes.get(id);
    if (!current) throw new RecipeNotFound(id);
    return save(state, current, now);
  },

  /** Recetas que usan a esta como receta base (CU05). */
  async usedBy(id: string): Promise<StoredRecipe[]> {
    const all = await db.recipes.toArray();
    return all.filter((r) => r.ingredients.some((i) => i.kind === 'SUB_RECIPE' && i.subRecipeId === id));
  },

  /**
   * Borra una receta (CU05). Si otra la usa como base y no se forzó, no borra y devuelve cuáles.
   * Con `force`, esas recetas pierden el vínculo y el ingrediente queda como texto con el nombre.
   */
  async remove(id: string, force: boolean, now = new Date()): Promise<{ deleted: boolean; usedBy: StoredRecipe[] }> {
    return db.transaction('rw', [db.recipes, db.ingredients, db.syncQueue], async () => {
      const recipe = await db.recipes.get(id);
      if (!recipe) throw new RecipeNotFound(id);
      const users = await recipeRepository.usedBy(id);
      if (users.length > 0 && !force) return { deleted: false, usedBy: users };

      if (users.length > 0) {
        const catalog = await db.ingredients.toArray();
        let textIngredient = findIngredient(recipe.name, catalog);
        if (!textIngredient) {
          textIngredient = { id: newId(), ownerId: null, name: recipe.name, allergens: [], densityGPerMl: null, storeCategory: 'OTROS' };
          await db.ingredients.add(textIngredient);
          await syncQueue.enqueue(upsertCommand('INGREDIENT', textIngredient.id, 0, textIngredient, newId(), now));
        }
        const replacement = textIngredient;
        for (const user of users) {
          const ingredients: RecipeIngredient[] = user.ingredients.map((item) =>
            item.kind === 'SUB_RECIPE' && item.subRecipeId === id
              ? { id: item.id, kind: 'SIMPLE', ingredientId: replacement.id, name: replacement.name, quantity: item.quantity, note: item.note }
              : item,
          );
          const updated: Recipe = { ...withoutSearch(user), ingredients, updatedAt: now.toISOString() };
          await db.recipes.put(stored(updated));
          await syncQueue.enqueue(upsertCommand('RECIPE', updated.id, updated.version, updated, newId(), now));
        }
      }

      await db.recipes.delete(id);
      await syncQueue.enqueue(deleteCommand('RECIPE', id, recipe.version, newId(), now));
      return { deleted: true, usedBy: users };
    });
  },

  /** Mueve la receta a otra sección (o a "Sin sección") (CU09). */
  async moveToSection(id: string, sectionId: string | null, now = new Date()): Promise<void> {
    await db.transaction('rw', db.recipes, db.syncQueue, async () => {
      const current = await db.recipes.get(id);
      if (!current || current.sectionId === sectionId) return;
      const updated: Recipe = { ...withoutSearch(current), sectionId, updatedAt: now.toISOString() };
      await db.recipes.put(stored(updated));
      await syncQueue.enqueue(upsertCommand('RECIPE', id, current.version, updated, newId(), now));
    });
  },

  /**
   * Guarda copias ya armadas (CU08 copia, CU17 guardar de un link, CU20 respaldo). Los
   * ingredientes que no existan en el catálogo local se agregan como propios.
   */
  /**
   * Guarda copias (CU08, CU17). `ownIngredients` son ingredientes nuevos del usuario (copias de
   * los de otra persona) y se suben; los que falten se crean con el nombre del renglón.
   */
  async saveCopies(recipes: readonly Recipe[], ownIngredients: readonly Ingredient[] = [], now = new Date()): Promise<void> {
    await db.transaction('rw', [db.recipes, db.ingredients, db.syncQueue], async () => {
      for (const ingredient of ownIngredients) {
        if (await db.ingredients.get(ingredient.id)) continue;
        await db.ingredients.add(ingredient);
        await syncQueue.enqueue(upsertCommand('INGREDIENT', ingredient.id, 0, ingredient, newId(), now));
      }
      for (const recipe of recipes) {
        for (const item of recipe.ingredients) {
          if (item.kind !== 'SIMPLE' || (await db.ingredients.get(item.ingredientId))) continue;
          const own: Ingredient = { id: item.ingredientId, ownerId: null, name: item.name, allergens: [], densityGPerMl: null, storeCategory: 'OTROS' };
          await db.ingredients.add(own);
          await syncQueue.enqueue(upsertCommand('INGREDIENT', own.id, 0, own, newId(), now));
        }
        await db.recipes.put(stored(recipe));
        await syncQueue.enqueue(upsertCommand('RECIPE', recipe.id, recipe.version, recipe, newId(), now));
      }
    });
  },

  get(id: string): Promise<StoredRecipe | undefined> {
    return db.recipes.get(id);
  },

  async listByCookbook(cookbookId: string): Promise<StoredRecipe[]> {
    const recipes = await db.recipes.where('cookbookId').equals(cookbookId).toArray();
    return recipes.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  },

  all(): Promise<StoredRecipe[]> {
    return db.recipes.toArray();
  },
};

function withoutSearch(recipe: StoredRecipe): Recipe {
  const { searchText: _searchText, ...rest } = recipe;
  return rest;
}

export class RecipeNotFound extends Error {
  constructor(id: string) {
    super(`RECIPE_NOT_FOUND ${id}`);
  }
}
