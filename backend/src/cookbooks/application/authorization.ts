import { and, eq } from 'drizzle-orm';
import type { Database } from '../../shared/infrastructure/database.ts';
import { collaborators, cookbooks } from '../../shared/infrastructure/schema.ts';

export type Role = 'OWNER' | 'EDITOR' | 'VIEWER';

/**
 * Proxy de protección (ESPECIFICACION.md §3.3 y §9): resuelve el rol del usuario en un recetario.
 * El recetario oficial es de solo lectura para todos. Sin rol, las operaciones responden 404.
 */
export function authorizationService(db: Database) {
  async function roleOf(userId: string, cookbookId: string): Promise<Role | null> {
    const [cookbook] = await db.select({ ownerId: cookbooks.ownerId, isOfficial: cookbooks.isOfficial }).from(cookbooks).where(eq(cookbooks.id, cookbookId)).limit(1);
    if (!cookbook) return null;
    if (cookbook.isOfficial) return 'VIEWER';
    if (cookbook.ownerId === userId) return 'OWNER';
    const [collab] = await db
      .select({ role: collaborators.role })
      .from(collaborators)
      .where(and(eq(collaborators.cookbookId, cookbookId), eq(collaborators.userId, userId)))
      .limit(1);
    return collab ? (collab.role as Role) : null;
  }

  return {
    roleOf,
    async canRead(userId: string, cookbookId: string): Promise<boolean> {
      return (await roleOf(userId, cookbookId)) !== null;
    },
    async canEdit(userId: string, cookbookId: string): Promise<boolean> {
      const role = await roleOf(userId, cookbookId);
      return role === 'OWNER' || role === 'EDITOR';
    },
    async isOwner(userId: string, cookbookId: string): Promise<boolean> {
      return (await roleOf(userId, cookbookId)) === 'OWNER';
    },
  };
}

export type AuthorizationService = ReturnType<typeof authorizationService>;
