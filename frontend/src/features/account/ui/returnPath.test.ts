import { describe, expect, it } from 'vitest';
import { returnPath, withReturn } from './returnPath.ts';

describe('returnPath', () => {
  const of = (q: string) => returnPath(new URLSearchParams(q));
  it('vuelve a rutas internas', () => {
    expect(of(withReturn('/ingresar', '/s/abc').split('?')[1]!)).toBe('/s/abc');
    expect(of('')).toBe('/recetas');
  });
  it('no permite redirecciones a otros sitios', () => {
    expect(of('volver=https://malo.test')).toBe('/recetas');
    expect(of('volver=//malo.test')).toBe('/recetas');
    expect(of('volver=/\\malo.test')).toBe('/recetas');
  });
});
