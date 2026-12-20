import { describe, expect, it } from 'vitest';
import { validateRecipe } from './validation.ts';

const step = (text: string, min: number | null = null, max: number | null = null) => ({ text, durationMinMinutes: min, durationMaxMinutes: max });

describe('validateRecipe (CU03)', () => {
  it('acepta el mínimo: nombre, 1 ingrediente y 1 paso', () => {
    expect(validateRecipe({ name: 'Té', ingredients: [{}], steps: [step('Servir')] })).toEqual([]);
  });

  it('exige nombre, ingrediente y paso', () => {
    expect(validateRecipe({ name: '  ', ingredients: [], steps: [step('   ')] })).toEqual(['NAME_REQUIRED', 'INGREDIENT_REQUIRED', 'STEP_REQUIRED']);
  });

  it('controla largos máximos', () => {
    const errors = validateRecipe({ name: 'x'.repeat(121), ingredients: [{ note: 'n'.repeat(2001) }], steps: [step('p'.repeat(2001))] });
    expect(errors).toEqual(['NAME_TOO_LONG', 'STEP_TOO_LONG', 'NOTE_TOO_LONG']);
  });

  it('rechaza rangos invertidos y costos fuera de 1 a 5', () => {
    expect(validateRecipe({ name: 'a', costLevel: 6, ingredients: [{}], steps: [step('a', 5, 3)] })).toEqual(['INVALID_DURATION_RANGE', 'INVALID_COST_LEVEL']);
  });
});
