import type { Mold, Recipe } from '../recipes/recipe.ts';
import type { Quantity } from '../shared/units.ts';
import { convertQuantity } from './quantityMath.ts';

// Strategy: distintas formas de calcular el factor de escala (CU12).

export type ScalingError = 'NO_SERVINGS' | 'NO_MOLD' | 'INGREDIENT_NOT_FOUND' | 'INCOMPATIBLE_UNIT' | 'INVALID_TARGET';
export type FactorResult = { readonly ok: true; readonly factor: number } | { readonly ok: false; readonly error: ScalingError };

export interface ScalingStrategy {
  factor(recipe: Pick<Recipe, 'servings' | 'mold' | 'ingredients'>): FactorResult;
}

const ok = (factor: number): FactorResult => ({ ok: true, factor });
const fail = (error: ScalingError): FactorResult => ({ ok: false, error });

export function moldArea(mold: Mold): number {
  return mold.shape === 'ROUND' ? Math.PI * (mold.diameterCm / 2) ** 2 : mold.widthCm * mold.lengthCm;
}

/** De 4 a 6 porciones multiplica todo por 1,5. */
export class ServingsScaling implements ScalingStrategy {
  private readonly targetServings: number;

  constructor(targetServings: number) {
    this.targetServings = targetServings;
  }

  factor(recipe: Pick<Recipe, 'servings'>): FactorResult {
    if (!recipe.servings) return fail('NO_SERVINGS');
    if (!(this.targetServings > 0)) return fail('INVALID_TARGET');
    return ok(this.targetServings / recipe.servings);
  }
}

/** Factor = área del molde nuevo / área del original (redondo: π·r²). Sirve también de redondo a rectangular. */
abstract class MoldScaling implements ScalingStrategy {
  protected abstract target(): Mold;

  factor(recipe: Pick<Recipe, 'mold'>): FactorResult {
    if (!recipe.mold) return fail('NO_MOLD');
    const target = this.target();
    const area = moldArea(target);
    if (!(area > 0)) return fail('INVALID_TARGET');
    return ok(area / moldArea(recipe.mold));
  }
}

export class RoundMoldScaling extends MoldScaling {
  private readonly targetDiameterCm: number;

  constructor(targetDiameterCm: number) {
    super();
    this.targetDiameterCm = targetDiameterCm;
  }

  protected target(): Mold {
    return { shape: 'ROUND', diameterCm: this.targetDiameterCm };
  }
}

export class RectangularMoldScaling extends MoldScaling {
  private readonly targetWidthCm: number;
  private readonly targetLengthCm: number;

  constructor(targetWidthCm: number, targetLengthCm: number) {
    super();
    this.targetWidthCm = targetWidthCm;
    this.targetLengthCm = targetLengthCm;
  }

  protected target(): Mold {
    return { shape: 'RECTANGULAR', widthCm: this.targetWidthCm, lengthCm: this.targetLengthCm };
  }
}

/** Factor = disponible / cantidad original (llevado a la misma unidad). */
export class LimitingIngredientScaling implements ScalingStrategy {
  private readonly recipeIngredientId: string;
  private readonly available: Quantity;

  constructor(recipeIngredientId: string, available: Quantity) {
    this.recipeIngredientId = recipeIngredientId;
    this.available = available;
  }

  factor(recipe: Pick<Recipe, 'ingredients'>): FactorResult {
    const item = recipe.ingredients.find((i) => i.id === this.recipeIngredientId);
    if (!item) return fail('INGREDIENT_NOT_FOUND');
    if (item.quantity.amount === null || !item.quantity.amount) return fail('INCOMPATIBLE_UNIT');
    if (this.available.amount === null || !(this.available.amount > 0)) return fail('INVALID_TARGET');
    const available = convertQuantity(this.available, item.quantity.unit, null);
    if (!available || available.amount === null) return fail('INCOMPATIBLE_UNIT');
    return ok(available.amount / item.quantity.amount);
  }
}
