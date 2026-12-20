import { RECIPE_LIMITS } from './recipe.ts';

export type RecipeValidationError =
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'INGREDIENT_REQUIRED'
  | 'STEP_REQUIRED'
  | 'STEP_TOO_LONG'
  | 'NOTE_TOO_LONG'
  | 'INVALID_DURATION_RANGE'
  | 'INVALID_COST_LEVEL';

interface Validatable {
  readonly name: string;
  readonly costLevel?: number | null;
  readonly ingredients: readonly { readonly note?: string | null }[];
  readonly steps: readonly {
    readonly text: string;
    readonly durationMinMinutes: number | null;
    readonly durationMaxMinutes: number | null;
  }[];
}

/** Mínimo para guardar: nombre, 1 ingrediente y 1 paso (CU03), más los largos máximos (§9). */
export function validateRecipe(recipe: Validatable): RecipeValidationError[] {
  const errors: RecipeValidationError[] = [];
  const name = recipe.name.trim();
  if (!name) errors.push('NAME_REQUIRED');
  if (name.length > RECIPE_LIMITS.name) errors.push('NAME_TOO_LONG');
  if (recipe.ingredients.length === 0) errors.push('INGREDIENT_REQUIRED');
  const steps = recipe.steps.filter((step) => step.text.trim());
  if (steps.length === 0) errors.push('STEP_REQUIRED');
  if (steps.some((step) => step.text.length > RECIPE_LIMITS.step)) errors.push('STEP_TOO_LONG');
  if (recipe.ingredients.some((i) => (i.note?.length ?? 0) > RECIPE_LIMITS.note)) errors.push('NOTE_TOO_LONG');
  if (
    recipe.steps.some(
      (s) =>
        (s.durationMinMinutes !== null && s.durationMinMinutes < 0) ||
        (s.durationMaxMinutes !== null && s.durationMaxMinutes < 0) ||
        (s.durationMinMinutes !== null && s.durationMaxMinutes !== null && s.durationMaxMinutes < s.durationMinMinutes),
    )
  ) {
    errors.push('INVALID_DURATION_RANGE');
  }
  const cost = recipe.costLevel;
  if (cost !== undefined && cost !== null && (!Number.isInteger(cost) || cost < 1 || cost > 5)) errors.push('INVALID_COST_LEVEL');
  return errors;
}
