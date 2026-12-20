import { describe, expect, it } from 'vitest';
import { ALLERGENS, UNITS } from './index.ts';

describe('catálogos del dominio', () => {
  it('tiene las 10 unidades válidas de la especificación', () => {
    expect(UNITS).toHaveLength(10);
    expect(UNITS).toContain('TO_TASTE');
  });

  it('tiene los 9 alérgenos válidos de la especificación', () => {
    expect(ALLERGENS).toHaveLength(9);
  });
});
