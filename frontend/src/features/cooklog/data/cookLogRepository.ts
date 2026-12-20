import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { deleteCommand, syncQueue, upsertCommand } from '../../sync/index.ts';
import type { CookLogEntry } from '../domain/cookLog.ts';

const clean = (text: string) => (text.trim() ? text.trim().slice(0, 2000) : null);

export const cookLogRepository = {
  /** Guarda cómo salió (CU13). */
  async add(input: { recipeId: string; cookedOn: string; rating: number | null; note: string; nextTime: string }, now = new Date()): Promise<CookLogEntry> {
    const entry: CookLogEntry = {
      id: newId(),
      recipeId: input.recipeId,
      cookedOn: input.cookedOn,
      rating: input.rating && input.rating >= 1 && input.rating <= 5 ? Math.round(input.rating) : null,
      note: clean(input.note),
      nextTime: clean(input.nextTime),
    };
    await db.transaction('rw', db.cookLog, db.syncQueue, async () => {
      await db.cookLog.add(entry);
      await syncQueue.enqueue(upsertCommand('COOK_LOG', entry.id, 0, entry, newId(), now));
    });
    return entry;
  },

  async remove(id: string, now = new Date()): Promise<void> {
    await db.transaction('rw', db.cookLog, db.syncQueue, async () => {
      await db.cookLog.delete(id);
      await syncQueue.enqueue(deleteCommand('COOK_LOG', id, 0, newId(), now));
    });
  },

  /** Historial de una receta, lo más reciente primero. */
  async forRecipe(recipeId: string): Promise<CookLogEntry[]> {
    const entries = await db.cookLog.where('recipeId').equals(recipeId).toArray();
    return entries.sort((a, b) => b.cookedOn.localeCompare(a.cookedOn));
  },

  /** El último "para la próxima" cargado, para mostrarlo destacado en la ficha. */
  async lastNextTime(recipeId: string): Promise<string | null> {
    return (await cookLogRepository.forRecipe(recipeId)).find((e) => e.nextTime)?.nextTime ?? null;
  },
};
