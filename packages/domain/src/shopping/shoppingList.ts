import type { Ingredient, StoreCategory } from '../ingredients/ingredient.ts';
import type { Recipe } from '../recipes/recipe.ts';
import { addQuantities, convertQuantity, dimensionOf, roundQuantity, type Dimension } from '../scaling/quantityMath.ts';
import { flattenIngredients, type FullRecipeLookup } from '../scaling/scaleRecipe.ts';
import type { Quantity } from '../shared/units.ts';

// Lista de compras (CU14), comercios (CU15) y texto para compartir (CU16).

export interface ShoppingItem {
  readonly id: string;
  /** null = renglón agregado a mano (texto libre). */
  readonly ingredientId: string | null;
  readonly name: string;
  readonly quantity: Quantity;
  readonly storeCategory: StoreCategory;
  readonly checked: boolean;
}

export interface ShoppingList {
  readonly id: string;
  readonly name: string;
  readonly items: readonly ShoppingItem[];
  /** Recetas y porciones con las que se armó (para mostrarlo). */
  readonly sources: readonly { readonly recipeId: string; readonly name: string; readonly factor: number }[];
  readonly version: number;
  readonly updatedAt: string;
}

export interface Store {
  readonly id: string;
  readonly name: string;
  /** Categorías que compro en este comercio, en el orden en que recorro el local. */
  readonly categories: readonly StoreCategory[];
}

export interface ShoppingSelection {
  readonly recipe: Recipe;
  readonly factor: number;
}

type IngredientInfo = Pick<Ingredient, 'densityGPerMl' | 'storeCategory'>;

/**
 * Arma la lista: aplana recetas base (Composite) y suma por ingrediente + dimensión (masa,
 * volumen, unidades). Si el ingrediente tiene densidad, tazas y cucharas pasan a gramos para
 * poder sumarse con la masa. Lo incompatible queda en renglones separados. "A gusto" aparece
 * una vez, sin cantidad.
 */
export function generateShoppingItems(
  selections: readonly ShoppingSelection[],
  findRecipe: FullRecipeLookup,
  findIngredient: (id: string) => IngredientInfo | undefined,
  newId: () => string,
): ShoppingItem[] {
  const groups = new Map<string, { ingredientId: string; name: string; quantity: Quantity }>();
  for (const { recipe, factor } of selections) {
    for (const flat of flattenIngredients(recipe, factor, findRecipe)) {
      const density = findIngredient(flat.ingredientId)?.densityGPerMl ?? null;
      let quantity: Quantity = flat.quantity.amount === null || flat.quantity.unit === 'TO_TASTE' ? { amount: null, unit: 'TO_TASTE' } : flat.quantity;
      if (density && quantity.amount !== null && dimensionOf(quantity.unit) === 'VOLUME') quantity = convertQuantity(quantity, 'G', density) ?? quantity;
      const dimension: Dimension = quantity.amount === null ? 'TO_TASTE' : dimensionOf(quantity.unit);
      const key = `${flat.ingredientId}|${dimension}`;
      const same = groups.get(key);
      if (!same) groups.set(key, { ingredientId: flat.ingredientId, name: flat.name, quantity });
      else if (dimension !== 'TO_TASTE') same.quantity = addQuantities(same.quantity, quantity) ?? same.quantity;
    }
  }
  return [...groups.values()].map((g) => ({
    id: newId(),
    ingredientId: g.ingredientId,
    name: g.name,
    quantity: g.quantity.amount === null ? g.quantity : roundQuantity(nicerUnit(g.quantity)),
    storeCategory: findIngredient(g.ingredientId)?.storeCategory ?? 'OTROS',
    checked: false,
  }));
}

/** 1500 g → 1,5 kg; 1200 ml → 1,2 l. */
function nicerUnit(quantity: Quantity): Quantity {
  if (quantity.amount === null) return quantity;
  if (quantity.unit === 'G' && quantity.amount >= 1000) return convertQuantity(quantity, 'KG', null) ?? quantity;
  if (quantity.unit === 'ML' && quantity.amount >= 1000) return convertQuantity(quantity, 'L', null) ?? quantity;
  return quantity;
}

export interface StoreGroup {
  /** null = "Otros" (sin comercio asignado). */
  readonly store: Store | null;
  readonly items: readonly ShoppingItem[];
}

/** Divide la lista por comercio, en el orden de los comercios y de sus categorías (CU15). */
export function groupByStore(items: readonly ShoppingItem[], stores: readonly Store[]): StoreGroup[] {
  const remaining = new Set(items);
  const groups: StoreGroup[] = [];
  for (const store of stores) {
    const inStore: ShoppingItem[] = [];
    for (const category of store.categories) {
      for (const item of items) {
        if (remaining.has(item) && item.storeCategory === category) {
          inStore.push(item);
          remaining.delete(item);
        }
      }
    }
    if (inStore.length) groups.push({ store, items: inStore });
  }
  if (remaining.size) groups.push({ store: null, items: [...remaining] });
  return groups;
}

/** Texto para WhatsApp (CU16): título, cada comercio como encabezado y lo que falta comprar. */
export function shoppingShareText(
  list: Pick<ShoppingList, 'name' | 'items'>,
  stores: readonly Store[],
  formatQuantity: (q: Quantity) => string,
  otherLabel: string,
): string {
  const pending = list.items.filter((i) => !i.checked);
  const lines = [`*${list.name}*`];
  for (const group of groupByStore(pending, stores)) {
    lines.push('', `*${group.store?.name ?? otherLabel}*`);
    for (const item of group.items) {
      const qty = formatQuantity(item.quantity);
      lines.push(`- ${qty ? `${qty} ` : ''}${item.name}`.trimEnd());
    }
  }
  return lines.join('\n');
}
