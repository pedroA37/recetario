import { BASE_INGREDIENTS, type Ingredient } from '@recetario/domain';
import { db } from '../../../shared/db/db.ts';

export const ingredientRepository = {
  /** Carga el catálogo global inicial en el celular (idempotente). */
  async seedBaseCatalog(): Promise<void> {
    await db.ingredients.bulkPut([...BASE_INGREDIENTS]);
  },

  all(): Promise<Ingredient[]> {
    return db.ingredients.toArray();
  },
};
