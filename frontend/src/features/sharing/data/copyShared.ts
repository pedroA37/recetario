import { BASE_INGREDIENTS, copyRecipe, type Ingredient, type Recipe } from '@recetario/domain';
import { newId } from '../../../shared/ids.ts';
import type { SharedContent } from './sharingApi.ts';

/**
 * "Guardar en mi recetario" desde un link (CU17): copia las recetas (las base primero, para
 * que las copias apunten a las copias) y crea como propios los ingredientes de la otra persona.
 */
export function copySharedContent(content: SharedContent, cookbookId: string, now: Date): { recipes: Recipe[]; ingredients: Ingredient[] } {
  const ingredientMap = new Map<string, string>();
  const ingredients: Ingredient[] = content.ingredients
    .filter((i) => !BASE_INGREDIENTS.some((b) => b.id === i.id))
    .map((i) => {
      const id = newId();
      ingredientMap.set(i.id, id);
      return { ...i, id, ownerId: null };
    });

  const byId = new Map(content.recipes.map((r) => [r.id, r]));
  const copies = new Map<string, string>();
  const result: Recipe[] = [];
  const visit = (id: string, trail: Set<string>) => {
    const source = byId.get(id);
    if (!source || copies.has(id) || trail.has(id)) return;
    trail.add(id);
    for (const item of source.ingredients) if (item.kind === 'SUB_RECIPE') visit(item.subRecipeId, trail);
    const full: Recipe = { ...source, cookbookId, sectionId: null, forkedFromId: null, updatedBy: null };
    const copy = copyRecipe(full, { cookbookId, sectionId: null, userId: null, now }, newId, copies);
    copies.set(id, copy.id);
    // La original no es visible para quien copia: no se marca "Basada en".
    result.push({
      ...copy,
      forkedFromId: null,
      ingredients: copy.ingredients.map((item) => (item.kind === 'SIMPLE' ? { ...item, ingredientId: ingredientMap.get(item.ingredientId) ?? item.ingredientId } : item)),
    });
  };
  for (const id of content.mainIds) visit(id, new Set());
  return { recipes: result, ingredients };
}
