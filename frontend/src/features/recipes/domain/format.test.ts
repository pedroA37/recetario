import { describe, expect, it } from 'vitest';
import { formatQuantity } from './format.ts';

describe('formatQuantity', () => {
  it.each([
    [{ amount: 500, unit: 'G' as const }, '500 g'],
    [{ amount: 0.5, unit: 'CUP' as const }, '½ taza'],
    [{ amount: 2, unit: 'CUP' as const }, '2 tazas'],
    [{ amount: 1.5, unit: 'KG' as const }, '1,5 kg'],
    [{ amount: 3, unit: 'UNIT' as const }, '3'],
    [{ amount: null, unit: 'TO_TASTE' as const }, 'a gusto'],
  ])('%o → %s', (quantity, expected) => {
    expect(formatQuantity(quantity)).toBe(expected);
  });
});
