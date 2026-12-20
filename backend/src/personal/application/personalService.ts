import { and, asc, eq, inArray } from 'drizzle-orm';
import type { AuthorizationService } from '../../cookbooks/application/authorization.ts';
import type { MutationResult } from '../../cookbooks/application/cookbookService.ts';
import type { Database } from '../../shared/infrastructure/database.ts';
import {
  cookLogEntries,
  ingredients,
  profiles,
  recipes,
  sections,
  shoppingListItems,
  shoppingLists,
  shortcuts,
  storeCategories,
  stores,
} from '../../shared/infrastructure/schema.ts';
import type { z } from 'zod';
import type { cookLogPayload, profilePayload, sectionPayload, shoppingListPayload, shortcutPayload, storesPayload } from '../../sync/api/payloadSchemas.ts';

type Section = z.infer<typeof sectionPayload>;
type ProfileData = z.infer<typeof profilePayload>;
type CookLog = z.infer<typeof cookLogPayload>;
type ShoppingListData = z.infer<typeof shoppingListPayload>;
type StoresData = z.infer<typeof storesPayload>;
type Shortcut = z.infer<typeof shortcutPayload>;

const applied = <T>(data: T | null, version = 1, conflict = false): MutationResult<T> => ({ status: 'APPLIED', conflict, version, data });
const notFound = { status: 'NOT_FOUND' } as const;

/**
 * Secciones y datos personales (perfil, bitácora, listas, comercios, accesos directos).
 * Lo de otro usuario responde NOT_FOUND. Salvo las listas, gana siempre el último cambio
 * (son datos de una sola persona y casi nunca se editan desde dos equipos a la vez).
 */
export function personalService(db: Database, auth: AuthorizationService) {
  async function cookbookOfRecipe(recipeId: string): Promise<string | null> {
    const [row] = await db.select({ cookbookId: recipes.cookbookId }).from(recipes).where(eq(recipes.id, recipeId)).limit(1);
    return row?.cookbookId ?? null;
  }

  async function listView(id: string) {
    const [list] = await db.select().from(shoppingLists).where(eq(shoppingLists.id, id)).limit(1);
    if (!list) return null;
    const items = await db.select().from(shoppingListItems).where(eq(shoppingListItems.listId, id)).orderBy(asc(shoppingListItems.position));
    return {
      id: list.id,
      name: list.name,
      sources: list.sources as ShoppingListData['sources'],
      version: list.version,
      updatedAt: list.updatedAt.toISOString(),
      items: items.map((i) => ({
        id: i.id,
        ingredientId: i.ingredientId,
        name: i.freeText,
        quantity: { amount: i.quantity, unit: i.unit },
        storeCategory: i.storeCategory,
        checked: i.checked,
      })),
    };
  }

  return {
    async upsertSection(userId: string, id: string, payload: Section): Promise<MutationResult<Section & { id: string }>> {
      const [existing] = await db.select().from(sections).where(eq(sections.id, id)).limit(1);
      if (existing && !(await auth.canEdit(userId, existing.cookbookId))) return notFound;
      if (!(await auth.canEdit(userId, payload.cookbookId))) return notFound;
      await db
        .insert(sections)
        .values({ id, ...payload })
        .onConflictDoUpdate({ target: sections.id, set: payload });
      return applied({ id, ...payload });
    },

    async deleteSection(userId: string, id: string): Promise<MutationResult<never>> {
      const [existing] = await db.select().from(sections).where(eq(sections.id, id)).limit(1);
      if (!existing) return applied(null);
      if (!(await auth.canEdit(userId, existing.cookbookId))) return notFound;
      await db.delete(sections).where(eq(sections.id, id));
      return applied(null);
    },

    async saveProfile(userId: string, payload: ProfileData): Promise<MutationResult<ProfileData>> {
      // Sin consentimiento no se guardan alérgenos (dato de salud, §9).
      const data = { ...payload, avoidedAllergens: payload.allergensConsent ? payload.avoidedAllergens : [] };
      await db
        .insert(profiles)
        .values({ userId, ...data })
        .onConflictDoUpdate({ target: profiles.userId, set: data });
      return applied(data);
    },

    async upsertCookLog(userId: string, id: string, payload: CookLog): Promise<MutationResult<CookLog & { id: string }>> {
      const [existing] = await db.select({ userId: cookLogEntries.userId }).from(cookLogEntries).where(eq(cookLogEntries.id, id)).limit(1);
      if (existing && existing.userId !== userId) return notFound;
      const cookbookId = await cookbookOfRecipe(payload.recipeId);
      if (!cookbookId || !(await auth.canRead(userId, cookbookId))) return notFound;
      await db
        .insert(cookLogEntries)
        .values({ id, userId, ...payload })
        .onConflictDoUpdate({ target: cookLogEntries.id, set: payload });
      return applied({ id, ...payload });
    },

    async deleteCookLog(userId: string, id: string): Promise<MutationResult<never>> {
      await db.delete(cookLogEntries).where(and(eq(cookLogEntries.id, id), eq(cookLogEntries.userId, userId)));
      return applied(null);
    },

    async upsertShoppingList(userId: string, id: string, baseVersion: number, payload: ShoppingListData, now: Date) {
      const [existing] = await db.select().from(shoppingLists).where(eq(shoppingLists.id, id)).limit(1);
      if (existing && existing.userId !== userId) return notFound;
      const current = existing?.version ?? 0;
      const version = current + 1;
      const wanted = [...new Set(payload.items.flatMap((i) => (i.ingredientId ? [i.ingredientId] : [])))];
      const known = new Set(wanted.length ? (await db.select({ id: ingredients.id }).from(ingredients).where(inArray(ingredients.id, wanted))).map((r) => r.id) : []);
      await db.transaction(async (tx) => {
        await tx
          .insert(shoppingLists)
          .values({ id, userId, name: payload.name, sources: payload.sources, version, updatedAt: now })
          .onConflictDoUpdate({ target: shoppingLists.id, set: { name: payload.name, sources: payload.sources, version, updatedAt: now } });
        await tx.delete(shoppingListItems).where(eq(shoppingListItems.listId, id));
        if (payload.items.length) {
          await tx.insert(shoppingListItems).values(
            payload.items.map((item, position) => ({
              id: item.id,
              listId: id,
              ingredientId: item.ingredientId && known.has(item.ingredientId) ? item.ingredientId : null,
              freeText: item.name,
              quantity: item.quantity.amount,
              unit: item.quantity.unit,
              storeCategory: item.storeCategory,
              checked: item.checked,
              position,
            })),
          );
        }
      });
      return applied(await listView(id), version, baseVersion !== current);
    },

    async deleteShoppingList(userId: string, id: string): Promise<MutationResult<never>> {
      await db.delete(shoppingLists).where(and(eq(shoppingLists.id, id), eq(shoppingLists.userId, userId)));
      return applied(null);
    },

    async saveStores(userId: string, payload: StoresData): Promise<MutationResult<StoresData>> {
      const ids = payload.stores.map((s) => s.id);
      if (ids.length) {
        const taken = await db.select({ userId: stores.userId }).from(stores).where(inArray(stores.id, ids));
        if (taken.some((s) => s.userId !== userId)) return { status: 'INVALID', message: 'INVALID_PAYLOAD' };
      }
      await db.transaction(async (tx) => {
        await tx.delete(stores).where(eq(stores.userId, userId));
        for (const [position, store] of payload.stores.entries()) {
          await tx.insert(stores).values({ id: store.id, userId, name: store.name, position });
          if (store.categories.length) await tx.insert(storeCategories).values(store.categories.map((category, i) => ({ storeId: store.id, category, position: i })));
        }
      });
      return applied(payload);
    },

    async upsertShortcut(userId: string, id: string, payload: Shortcut): Promise<MutationResult<Shortcut & { id: string }>> {
      const [existing] = await db.select({ userId: shortcuts.userId }).from(shortcuts).where(eq(shortcuts.id, id)).limit(1);
      if (existing && existing.userId !== userId) return notFound;
      const recipeCookbook = await cookbookOfRecipe(payload.recipeId);
      if (!recipeCookbook || !(await auth.canRead(userId, recipeCookbook)) || !(await auth.canEdit(userId, payload.cookbookId))) return notFound;
      const [section] = payload.sectionId ? await db.select({ cookbookId: sections.cookbookId }).from(sections).where(eq(sections.id, payload.sectionId)).limit(1) : [];
      const data = { ...payload, sectionId: section?.cookbookId === payload.cookbookId ? payload.sectionId : null };
      await db
        .insert(shortcuts)
        .values({ id, userId, ...data })
        .onConflictDoUpdate({ target: shortcuts.id, set: data });
      return applied({ id, ...data });
    },

    async deleteShortcut(userId: string, id: string): Promise<MutationResult<never>> {
      await db.delete(shortcuts).where(and(eq(shortcuts.id, id), eq(shortcuts.userId, userId)));
      return applied(null);
    },

    /** GET /me/data: todo lo personal más las secciones de los recetarios visibles. */
    async snapshot(userId: string, cookbookIds: readonly string[]) {
      const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
      const lists = await db.select({ id: shoppingLists.id }).from(shoppingLists).where(eq(shoppingLists.userId, userId));
      const storeRows = await db.select().from(stores).where(eq(stores.userId, userId)).orderBy(asc(stores.position));
      const categories = storeRows.length
        ? await db.select().from(storeCategories).where(inArray(storeCategories.storeId, storeRows.map((s) => s.id))).orderBy(asc(storeCategories.position))
        : [];
      return {
        profile: profile
          ? { avoidedAllergens: profile.avoidedAllergens, allergensConsent: profile.allergensConsent, unitPreference: profile.unitPreference, fontScale: profile.fontScale }
          : null,
        sections: cookbookIds.length ? await db.select().from(sections).where(inArray(sections.cookbookId, [...cookbookIds])).orderBy(asc(sections.position)) : [],
        cookLog: await db
          .select({ id: cookLogEntries.id, recipeId: cookLogEntries.recipeId, cookedOn: cookLogEntries.cookedOn, rating: cookLogEntries.rating, note: cookLogEntries.note, nextTime: cookLogEntries.nextTime })
          .from(cookLogEntries)
          .where(eq(cookLogEntries.userId, userId)),
        shoppingLists: (await Promise.all(lists.map((l) => listView(l.id)))).filter((l) => l !== null),
        stores: storeRows.map((s) => ({ id: s.id, name: s.name, categories: categories.filter((c) => c.storeId === s.id).map((c) => c.category) })),
        shortcuts: await db
          .select({ id: shortcuts.id, recipeId: shortcuts.recipeId, cookbookId: shortcuts.cookbookId, sectionId: shortcuts.sectionId })
          .from(shortcuts)
          .where(eq(shortcuts.userId, userId)),
      };
    },
  };
}

export type PersonalService = ReturnType<typeof personalService>;
