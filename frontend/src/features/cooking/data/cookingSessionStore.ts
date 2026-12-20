import { db } from '../../../shared/db/db.ts';
import type { SessionSnapshot } from '../domain/cookingSession.ts';

// Sesión de cocina en curso: se guarda en Dexie en cada cambio para retomarla al volver.
const KEY = 'cookingSession';

export const cookingSessionStore = {
  async load(): Promise<SessionSnapshot | null> {
    const entry = await db.meta.get(KEY);
    if (!entry) return null;
    try {
      return JSON.parse(entry.value) as SessionSnapshot;
    } catch {
      return null;
    }
  },

  async save(snapshot: SessionSnapshot): Promise<void> {
    await db.meta.put({ key: KEY, value: JSON.stringify(snapshot) });
  },

  async clear(): Promise<void> {
    await db.meta.delete(KEY);
  },
};
