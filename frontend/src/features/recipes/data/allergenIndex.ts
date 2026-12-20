import { recipeAllergens, type Allergen, type Ingredient, type Recipe } from '@recetario/domain';

/** Alérgenos de cada receta, incluyendo los heredados de recetas base (Composite). */
export function allergenIndex(recipes: readonly Recipe[], ingredients: readonly Ingredient[]): (recipe: Recipe) => ReadonlySet<Allergen> {
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const ingredientById = new Map(ingredients.map((i) => [i.id, i]));
  const cache = new Map<string, ReadonlySet<Allergen>>();
  return (recipe) => {
    let found = cache.get(recipe.id);
    if (!found) {
      found = recipeAllergens(recipe, (id) => recipeById.get(id), (id) => ingredientById.get(id));
      cache.set(recipe.id, found);
    }
    return found;
  };
}
