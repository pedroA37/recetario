import type { Step } from './recipe.ts';

export interface RecipeTimes {
  readonly prepMinutes: number;
  readonly waitMinutes: number;
  readonly totalMinutes: number;
  /** Si la espera es 0, solo se muestra el total. */
  readonly showWait: boolean;
}

/** Duración efectiva de un paso: si hay rango se usa el máximo. */
export function effectiveDuration(step: Pick<Step, 'durationMinMinutes' | 'durationMaxMinutes'>): number {
  return step.durationMaxMinutes ?? step.durationMinMinutes ?? 0;
}

/** Experto en información: preparación = Σ PREP, espera = Σ WAIT, total = ambas. */
export function recipeTimes(steps: readonly Pick<Step, 'type' | 'durationMinMinutes' | 'durationMaxMinutes'>[]): RecipeTimes {
  let prepMinutes = 0;
  let waitMinutes = 0;
  for (const step of steps) {
    if (step.type === 'WAIT') waitMinutes += effectiveDuration(step);
    else prepMinutes += effectiveDuration(step);
  }
  return { prepMinutes, waitMinutes, totalMinutes: prepMinutes + waitMinutes, showWait: waitMinutes > 0 };
}

/** "45 min", "1 h", "1 h 25 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
