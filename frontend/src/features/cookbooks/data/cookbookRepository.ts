import { db } from '../../../shared/db/db.ts';
import { newId } from '../../../shared/ids.ts';
import { deleteCommand, syncQueue, upsertCommand } from '../../sync/index.ts';
import { DEFAULT_COOKBOOK_NAME, type Cookbook, type Section } from '../domain/cookbook.ts';

const DEFAULT_KEY = 'defaultCookbookId';
const CURRENT_KEY = 'currentCookbookId';

const sectionPayload = (s: Section) => ({ cookbookId: s.cookbookId, name: s.name, position: s.position });

export const cookbookRepository = {
  /** Lectura sin efectos (apta para useLiveQuery): el ID de "Mi recetario", si ya existe. */
  async defaultId(): Promise<string | null> {
    return (await db.meta.get(DEFAULT_KEY))?.value ?? null;
  },

  get(id: string): Promise<Cookbook | undefined> {
    return db.cookbooks.get(id);
  },

  /** Devuelve "Mi recetario"; lo crea la primera vez (CU01 lo crea también al registrarse). */
  async ensureDefault(now = new Date()): Promise<Cookbook> {
    return db.transaction('rw', db.cookbooks, db.meta, db.syncQueue, async () => {
      const meta = await db.meta.get(DEFAULT_KEY);
      const existing = meta ? await db.cookbooks.get(meta.value) : undefined;
      if (existing) return existing;
      const cookbook: Cookbook = {
        id: newId(),
        ownerId: null,
        name: DEFAULT_COOKBOOK_NAME,
        coverPhotoUrl: null,
        isOfficial: false,
        role: 'OWNER',
        version: 0,
        updatedAt: now.toISOString(),
      };
      await db.cookbooks.add(cookbook);
      await db.meta.put({ key: DEFAULT_KEY, value: cookbook.id });
      await syncQueue.enqueue(upsertCommand('COOKBOOK', cookbook.id, 0, { name: cookbook.name, coverPhotoUrl: cookbook.coverPhotoUrl }, newId(), now));
      return cookbook;
    });
  },

  /** Recetario que se está mirando (el propio o uno compartido conmigo). */
  async currentId(): Promise<string | null> {
    const current = (await db.meta.get(CURRENT_KEY))?.value;
    if (current && (await db.cookbooks.get(current))) return current;
    return cookbookRepository.defaultId();
  },

  async setCurrent(id: string): Promise<void> {
    await db.meta.put({ key: CURRENT_KEY, value: id });
  },

  /** Propios primero; después los compartidos conmigo (CU19) y al final la colección base (CU08). */
  async all(): Promise<Cookbook[]> {
    const rank = (c: Cookbook) => (c.isOfficial ? 2 : c.role === 'OWNER' || c.role === null ? 0 : 1);
    const all = await db.cookbooks.toArray();
    return all.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
  },

  canEdit(cookbook: Pick<Cookbook, 'role' | 'isOfficial'> | undefined): boolean {
    return !!cookbook && !cookbook.isOfficial && (cookbook.role === null || cookbook.role === 'OWNER' || cookbook.role === 'EDITOR');
  },

  /** Nombre y portada (CU09). Solo el dueño. */
  async rename(id: string, name: string, now = new Date()): Promise<void> {
    await db.transaction('rw', db.cookbooks, db.syncQueue, async () => {
      const cookbook = await db.cookbooks.get(id);
      if (!cookbook) return;
      const updated: Cookbook = { ...cookbook, name: name.trim().slice(0, 120) || cookbook.name, updatedAt: now.toISOString() };
      await db.cookbooks.put(updated);
      await syncQueue.enqueue(upsertCommand('COOKBOOK', id, cookbook.version, { name: updated.name, coverPhotoUrl: updated.coverPhotoUrl }, newId(), now));
    });
  },

  sections(cookbookId: string): Promise<Section[]> {
    return db.sections.where('[cookbookId+position]').between([cookbookId, -Infinity], [cookbookId, Infinity]).toArray();
  },

  async addSection(cookbookId: string, name: string, now = new Date()): Promise<Section> {
    return db.transaction('rw', db.sections, db.syncQueue, async () => {
      const existing = await cookbookRepository.sections(cookbookId);
      const section: Section = { id: newId(), cookbookId, name: name.trim().slice(0, 120), position: (existing.at(-1)?.position ?? -1) + 1 };
      await db.sections.add(section);
      await syncQueue.enqueue(upsertCommand('SECTION', section.id, 0, sectionPayload(section), newId(), now));
      return section;
    });
  },

  async renameSection(id: string, name: string, now = new Date()): Promise<void> {
    await db.transaction('rw', db.sections, db.syncQueue, async () => {
      const section = await db.sections.get(id);
      if (!section || !name.trim()) return;
      const updated = { ...section, name: name.trim().slice(0, 120) };
      await db.sections.put(updated);
      await syncQueue.enqueue(upsertCommand('SECTION', id, 0, sectionPayload(updated), newId(), now));
    });
  },

  /** Reordena: recibe los IDs en el orden nuevo y reescribe las posiciones (CU09). */
  async reorderSections(cookbookId: string, orderedIds: readonly string[], now = new Date()): Promise<void> {
    await db.transaction('rw', db.sections, db.syncQueue, async () => {
      const sections = await cookbookRepository.sections(cookbookId);
      for (const section of sections) {
        const position = orderedIds.indexOf(section.id);
        if (position === -1 || position === section.position) continue;
        const updated = { ...section, position };
        await db.sections.put(updated);
        await syncQueue.enqueue(upsertCommand('SECTION', section.id, 0, sectionPayload(updated), newId(), now));
      }
    });
  },

  /**
   * Borra una sección (CU09). Con `deleteRecipes` borra también sus recetas; si no, pasan a
   * "Sin sección".
   */
  async removeSection(id: string, deleteRecipes: boolean, now = new Date()): Promise<void> {
    await db.transaction('rw', [db.sections, db.recipes, db.syncQueue], async () => {
      const recipes = await db.recipes.where('sectionId').equals(id).toArray();
      for (const recipe of recipes) {
        if (deleteRecipes) {
          await db.recipes.delete(recipe.id);
          await syncQueue.enqueue(deleteCommand('RECIPE', recipe.id, recipe.version, newId(), now));
        } else {
          const { searchText: _s, ...rest } = recipe;
          const moved = { ...rest, sectionId: null, updatedAt: now.toISOString() };
          await db.recipes.put({ ...moved, searchText: recipe.searchText });
          await syncQueue.enqueue(upsertCommand('RECIPE', recipe.id, recipe.version, moved, newId(), now));
        }
      }
      await db.sections.delete(id);
      await syncQueue.enqueue(deleteCommand('SECTION', id, 0, newId(), now));
    });
  },
};
