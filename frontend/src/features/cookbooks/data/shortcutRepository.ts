import { db, type Shortcut } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { deleteCommand, syncQueue, upsertCommand } from '../../sync/index.ts';

/** Accesos directos de solo lectura a recetas de la colección base (CU08). */
export const shortcutRepository = {
  async add(recipeId: string, cookbookId: string, sectionId: string | null, now = new Date()): Promise<Shortcut> {
    return db.transaction('rw', db.shortcuts, db.syncQueue, async () => {
      const existing = await db.shortcuts.where('recipeId').equals(recipeId).filter((s) => s.cookbookId === cookbookId).first();
      if (existing) return existing;
      const shortcut: Shortcut = { id: newId(), recipeId, cookbookId, sectionId };
      await db.shortcuts.add(shortcut);
      await syncQueue.enqueue(upsertCommand('SHORTCUT', shortcut.id, 0, shortcut, newId(), now));
      return shortcut;
    });
  },

  async remove(id: string, now = new Date()): Promise<void> {
    await db.transaction('rw', db.shortcuts, db.syncQueue, async () => {
      await db.shortcuts.delete(id);
      await syncQueue.enqueue(deleteCommand('SHORTCUT', id, 0, newId(), now));
    });
  },

  forRecipe(recipeId: string): Promise<Shortcut[]> {
    return db.shortcuts.where('recipeId').equals(recipeId).toArray();
  },
};
