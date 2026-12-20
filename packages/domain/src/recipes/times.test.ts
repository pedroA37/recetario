import { describe, expect, it } from 'vitest';
import { formatMinutes, recipeTimes } from './times.ts';

const prep = (min: number | null, max: number | null = null) => ({ type: 'PREP' as const, durationMinMinutes: min, durationMaxMinutes: max });
const wait = (min: number | null, max: number | null = null) => ({ type: 'WAIT' as const, durationMinMinutes: min, durationMaxMinutes: max });

describe('recipeTimes (CU03)', () => {
  it('solo pasos de preparación: total = preparación y no muestra espera', () => {
    expect(recipeTimes([prep(10), prep(15), prep(null)])).toEqual({ prepMinutes: 25, waitMinutes: 0, totalMinutes: 25, showWait: false });
  });

  it('preparación + espera', () => {
    expect(recipeTimes([prep(20), wait(60), prep(5)])).toEqual({ prepMinutes: 25, waitMinutes: 60, totalMinutes: 85, showWait: true });
  });

  it('con rango usa el máximo', () => {
    expect(recipeTimes([prep(3, 5), wait(30, 40)])).toEqual({ prepMinutes: 5, waitMinutes: 40, totalMinutes: 45, showWait: true });
  });

  it('espera = 0 oculta la espera', () => {
    expect(recipeTimes([prep(10), wait(0)]).showWait).toBe(false);
  });

  it('formatea minutos', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1 h');
    expect(formatMinutes(85)).toBe('1 h 25 min');
  });
});
