import type { Allergen } from '@recetario/domain';

/** Perfil (CU02). Los alérgenos son datos de salud: solo se guardan con consentimiento. */
export interface Profile {
  readonly avoidedAllergens: readonly Allergen[];
  readonly allergensConsent: boolean;
  readonly unitPreference: 'METRIC' | 'US';
  /** Porcentaje del tamaño de letra: 100 = normal. */
  readonly fontScale: number;
  readonly version: number;
}

export const DEFAULT_PROFILE: Profile = { avoidedAllergens: [], allergensConsent: false, unitPreference: 'METRIC', fontScale: 100, version: 0 };
export const FONT_SCALES = [90, 100, 115, 130] as const;
