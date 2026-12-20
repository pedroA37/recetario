import { matchKey } from '../shared/text.ts';

export const ALLERGENS = ['GLUTEN', 'DAIRY', 'EGG', 'TREE_NUTS', 'PEANUT', 'SOY', 'FISH', 'SHELLFISH', 'SESAME'] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const STORE_CATEGORIES = [
  'VERDULERIA', 'CARNICERIA', 'PESCADERIA', 'LACTEOS', 'ALMACEN',
  'PANADERIA', 'CONGELADOS', 'BEBIDAS', 'LIMPIEZA', 'OTROS',
] as const;
export type StoreCategory = (typeof STORE_CATEGORIES)[number];

/** Ingrediente del catálogo (Flyweight): las recetas guardan referencia + cantidad. */
export interface Ingredient {
  readonly id: string;
  /** null = catálogo global. */
  readonly ownerId: string | null;
  readonly name: string;
  readonly allergens: readonly Allergen[];
  readonly densityGPerMl: number | null;
  readonly storeCategory: StoreCategory;
}

/** Busca en el catálogo ignorando tildes, mayúsculas y plurales simples. */
export function findIngredient(name: string, catalog: readonly Ingredient[]): Ingredient | undefined {
  const key = matchKey(name);
  if (!key) return undefined;
  return catalog.find((ingredient) => matchKey(ingredient.name) === key);
}
