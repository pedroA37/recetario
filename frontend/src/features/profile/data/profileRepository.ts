import type { Allergen } from '@recetario/domain';
import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { syncQueue, upsertCommand } from '../../sync/index.ts';
import { DEFAULT_PROFILE, type Profile } from '../domain/profile.ts';

const KEY = 'profile';
/** El servidor usa el usuario autenticado; este ID solo agrupa los cambios en la cola. */
export const PROFILE_ENTITY_ID = '00000000-0000-4000-8000-000000000001';

export class ConsentRequired extends Error {}

export const profileRepository = {
  async get(): Promise<Profile> {
    const stored = await db.meta.get(KEY);
    return stored ? { ...DEFAULT_PROFILE, ...(JSON.parse(stored.value) as Partial<Profile>) } : DEFAULT_PROFILE;
  },

  /** Guarda el perfil (CU02). Sin consentimiento no se guardan alérgenos. */
  async save(changes: Partial<Omit<Profile, 'version'>>, now = new Date()): Promise<Profile> {
    return db.transaction('rw', db.meta, db.syncQueue, async () => {
      const current = await profileRepository.get();
      const next: Profile = { ...current, ...changes };
      if (next.avoidedAllergens.length > 0 && !next.allergensConsent) throw new ConsentRequired();
      const profile: Profile = next.allergensConsent ? next : { ...next, avoidedAllergens: [] };
      await db.meta.put({ key: KEY, value: JSON.stringify(profile) });
      const { version: _v, ...payload } = profile;
      await syncQueue.enqueue(upsertCommand('PROFILE', PROFILE_ENTITY_ID, profile.version, payload, newId(), now));
      return profile;
    });
  },

  /** Retirar el consentimiento borra los alérgenos guardados. */
  withdrawConsent(): Promise<Profile> {
    return profileRepository.save({ allergensConsent: false, avoidedAllergens: [] });
  },

  setAllergens(allergens: readonly Allergen[]): Promise<Profile> {
    return profileRepository.save({ avoidedAllergens: allergens });
  },

  /** Lo que llega del servidor (sin encolar). */
  async replaceFromServer(profile: Profile): Promise<void> {
    await db.meta.put({ key: KEY, value: JSON.stringify(profile) });
  },
};

/** Aplica el tamaño de letra a toda la app (variable CSS --font-scale). */
export function applyFontScale(percent: number): void {
  document.documentElement.style.setProperty('--font-scale', String(percent / 100));
}
