import { eq, inArray, or } from 'drizzle-orm';
import type { Database } from '../../shared/infrastructure/database.ts';
import { collaborators, cookbooks } from '../../shared/infrastructure/schema.ts';
import type { AuthorizationService, Role } from './authorization.ts';

export const DEFAULT_COOKBOOK_NAME = 'Mi recetario';

export interface CookbookPayload {
  readonly name: string;
  readonly coverPhotoUrl: string | null;
}

export interface CookbookView {
  readonly id: string;
  readonly name: string;
  readonly coverPhotoUrl: string | null;
  readonly isOfficial: boolean;
  readonly role: Role;
  readonly version: number;
  readonly updatedAt: string;
}

export type MutationResult<T> =
  | { readonly status: 'APPLIED'; readonly conflict: boolean; readonly version: number; readonly data: T | null }
  | { readonly status: 'NOT_FOUND' | 'INVALID'; readonly message?: string };

export function cookbookService(db: Database, auth: AuthorizationService) {
  async function view(id: string, userId: string): Promise<CookbookView | null> {
    const [row] = await db.select().from(cookbooks).where(eq(cookbooks.id, id)).limit(1);
    const role = row ? await auth.roleOf(userId, id) : null;
    if (!row || !role) return null;
    return { id: row.id, name: row.name, coverPhotoUrl: row.coverPhotoUrl, isOfficial: row.isOfficial, role, version: row.version, updatedAt: row.updatedAt.toISOString() };
  }

  return {
    view,

    /**
     * Crea "Mi recetario" al registrarse. Si el usuario venía usando la app sin cuenta, se usa
     * el mismo ID que su recetario local, así lo cargado antes se sube a su cuenta (CU01).
     */
    async createDefault(ownerId: string, preferredId: string | undefined, newId: () => string): Promise<string> {
      let id = preferredId ?? newId();
      if (preferredId) {
        const [taken] = await db.select({ id: cookbooks.id }).from(cookbooks).where(eq(cookbooks.id, preferredId)).limit(1);
        if (taken) id = newId();
      }
      await db.insert(cookbooks).values({ id, ownerId, name: DEFAULT_COOKBOOK_NAME });
      return id;
    },

    /** Propios, compartidos conmigo y la colección base (GET /cookbooks). */
    async listFor(userId: string): Promise<CookbookView[]> {
      const shared = await db.select({ id: collaborators.cookbookId }).from(collaborators).where(eq(collaborators.userId, userId));
      const sharedIds = shared.map((s) => s.id);
      const rows = await db
        .select({ id: cookbooks.id })
        .from(cookbooks)
        .where(or(eq(cookbooks.ownerId, userId), eq(cookbooks.isOfficial, true), ...(sharedIds.length ? [inArray(cookbooks.id, sharedIds)] : [])));
      const views = await Promise.all(rows.map((r) => view(r.id, userId)));
      return views.filter((v): v is CookbookView => v !== null);
    },

    /** Upsert desde la sincronización: crea si no existe (dueño = usuario); si existe, solo el dueño lo cambia. */
    async upsert(userId: string, id: string, baseVersion: number, payload: CookbookPayload, now: Date): Promise<MutationResult<CookbookView>> {
      const [existing] = await db.select().from(cookbooks).where(eq(cookbooks.id, id)).limit(1);
      if (existing && (existing.ownerId !== userId || existing.isOfficial)) return { status: 'NOT_FOUND' };
      const current = existing?.version ?? 0;
      const version = current + 1;
      await db
        .insert(cookbooks)
        .values({ id, ownerId: userId, name: payload.name, coverPhotoUrl: payload.coverPhotoUrl, version, updatedAt: now })
        .onConflictDoUpdate({ target: cookbooks.id, set: { name: payload.name, coverPhotoUrl: payload.coverPhotoUrl, version, updatedAt: now } });
      return { status: 'APPLIED', conflict: baseVersion !== current, version, data: await view(id, userId) };
    },

    async delete(userId: string, id: string, baseVersion: number): Promise<MutationResult<CookbookView>> {
      const [existing] = await db.select().from(cookbooks).where(eq(cookbooks.id, id)).limit(1);
      if (!existing) return { status: 'APPLIED', conflict: false, version: 0, data: null };
      if (existing.ownerId !== userId || existing.isOfficial) return { status: 'NOT_FOUND' };
      await db.delete(cookbooks).where(eq(cookbooks.id, id));
      return { status: 'APPLIED', conflict: baseVersion !== existing.version, version: existing.version, data: null };
    },
  };
}

export type CookbookService = ReturnType<typeof cookbookService>;
