import type { Quantity } from '../shared/units.ts';

export type StepType = 'PREP' | 'WAIT';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export const TIP_TYPES = ['STORAGE', 'FREEZING', 'REHEATING', 'LEFTOVERS', 'SUBSTITUTION', 'AUTHOR'] as const;
export type TipType = (typeof TIP_TYPES)[number];

export interface Step {
  readonly id: string;
  readonly text: string;
  readonly type: StepType;
  readonly durationMinMinutes: number | null;
  readonly durationMaxMinutes: number | null;
  readonly photoUrl: string | null;
  /** IDs de RecipeIngredient que se usan en este paso. */
  readonly ingredientIds: readonly string[];
}

interface RecipeIngredientBase {
  readonly id: string;
  readonly quantity: Quantity;
  readonly note: string | null;
  /** Nombre para mostrar (copia del catálogo o de la receta base). */
  readonly name: string;
}

/** Composite: un ingrediente es simple (del catálogo) o una receta base. */
export type RecipeIngredient =
  | (RecipeIngredientBase & { readonly kind: 'SIMPLE'; readonly ingredientId: string })
  | (RecipeIngredientBase & { readonly kind: 'SUB_RECIPE'; readonly subRecipeId: string });

export type Mold =
  | { readonly shape: 'ROUND'; readonly diameterCm: number }
  | { readonly shape: 'RECTANGULAR'; readonly widthCm: number; readonly lengthCm: number };

export interface Tip {
  readonly id: string;
  readonly type: TipType;
  readonly text: string;
}

/** Agregado receta: es también la unidad de sincronización (ESPECIFICACION.md §8). */
export interface Recipe {
  readonly id: string;
  readonly cookbookId: string;
  readonly sectionId: string | null;
  readonly forkedFromId: string | null;
  readonly name: string;
  readonly photoUrl: string | null;
  readonly servings: number | null;
  readonly yieldQuantity: number | null;
  readonly yieldUnit: string | null;
  readonly mold: Mold | null;
  readonly difficulty: Difficulty | null;
  readonly costLevel: number | null;
  readonly story: string | null;
  readonly sourceUrl: string | null;
  readonly sourceName: string | null;
  readonly tagIds: readonly string[];
  readonly tips: readonly Tip[];
  readonly steps: readonly Step[];
  readonly ingredients: readonly RecipeIngredient[];
  readonly version: number;
  readonly updatedAt: string;
  readonly updatedBy: string | null;
}

export const RECIPE_LIMITS = { name: 120, step: 2000, note: 2000, story: 5000, tip: 2000 } as const;
