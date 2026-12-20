/** Entrada de la bitácora (CU13): privada, solo del usuario que cocinó. */
export interface CookLogEntry {
  readonly id: string;
  readonly recipeId: string;
  /** Fecha en formato AAAA-MM-DD. */
  readonly cookedOn: string;
  readonly rating: number | null;
  readonly note: string | null;
  readonly nextTime: string | null;
}

export const COOK_LOG_LIMITS = { note: 2000, nextTime: 2000 } as const;
