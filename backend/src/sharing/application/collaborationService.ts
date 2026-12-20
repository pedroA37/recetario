import { and, asc, eq, gt } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { EmailSender } from '../../account/domain/account.ts';
import type { AuthorizationService } from '../../cookbooks/application/authorization.ts';
import type { Database } from '../../shared/infrastructure/database.ts';
import { collaborators, cookbooks, invitations, users } from '../../shared/infrastructure/schema.ts';

export type CollaboratorRole = 'EDITOR' | 'VIEWER';
const INVITATION_DAYS = 7;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export type AcceptResult = { status: 'ACCEPTED'; cookbookId: string } | { status: 'NOT_FOUND' | 'EXPIRED' | 'WRONG_EMAIL' };

/** CU19: invitaciones por email (vencen en 7 días) y gestión de colaboradores. Solo el dueño gestiona. */
export function collaborationService(deps: { db: Database; auth: AuthorizationService; email: EmailSender; frontendUrl: string; newId: () => string; now: () => Date }) {
  const { db, auth } = deps;

  return {
    async invite(ownerId: string, cookbookId: string, email: string, role: CollaboratorRole) {
      if (!(await auth.isOwner(ownerId, cookbookId))) return null;
      const [cookbook] = await db.select({ name: cookbooks.name, isOfficial: cookbooks.isOfficial }).from(cookbooks).where(eq(cookbooks.id, cookbookId)).limit(1);
      const [owner] = await db.select({ displayName: users.displayName }).from(users).where(eq(users.id, ownerId)).limit(1);
      if (!cookbook || cookbook.isOfficial) return null;
      const token = randomBytes(32).toString('base64url');
      const id = deps.newId();
      const expiresAt = new Date(deps.now().getTime() + INVITATION_DAYS * 24 * 60 * 60 * 1000);
      await db.insert(invitations).values({ id, cookbookId, email: email.toLowerCase(), role, tokenHash: hash(token), expiresAt });
      const link = `${deps.frontendUrl}/invitacion/${token}`;
      const roleText = role === 'EDITOR' ? 'editar' : 'ver';
      await deps.email.send(
        email,
        `${owner?.displayName ?? 'Alguien'} te invitó a su recetario`,
        `${owner?.displayName ?? 'Alguien'} te invitó a ${roleText} el recetario "${cookbook.name}".\nPara aceptar entrá a: ${link}\nLa invitación vence en ${INVITATION_DAYS} días.`,
      );
      // El link se devuelve al dueño para que también pueda mandarlo por WhatsApp: solo sirve con la cuenta de ese email.
      return { id, email: email.toLowerCase(), role, expiresAt: expiresAt.toISOString(), link };
    },

    /** Vista previa pública de la invitación (sin emails). */
    async preview(token: string) {
      const [inv] = await db.select().from(invitations).where(eq(invitations.tokenHash, hash(token))).limit(1);
      if (!inv || inv.status !== 'PENDING') return null;
      const [cookbook] = await db.select({ name: cookbooks.name, ownerId: cookbooks.ownerId }).from(cookbooks).where(eq(cookbooks.id, inv.cookbookId)).limit(1);
      const [owner] = cookbook ? await db.select({ displayName: users.displayName }).from(users).where(eq(users.id, cookbook.ownerId)).limit(1) : [];
      return { cookbookName: cookbook?.name ?? '', ownerName: owner?.displayName ?? '', role: inv.role as CollaboratorRole, expired: inv.expiresAt <= deps.now() };
    },

    /** Acepta con la cuenta cuyo email recibió la invitación. */
    async accept(userId: string, token: string): Promise<AcceptResult> {
      const [inv] = await db.select().from(invitations).where(eq(invitations.tokenHash, hash(token))).limit(1);
      if (!inv || inv.status !== 'PENDING') return { status: 'NOT_FOUND' };
      if (inv.expiresAt <= deps.now()) return { status: 'EXPIRED' };
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
      if (!user || user.email.toLowerCase() !== inv.email) return { status: 'WRONG_EMAIL' };
      const [cookbook] = await db.select({ ownerId: cookbooks.ownerId }).from(cookbooks).where(eq(cookbooks.id, inv.cookbookId)).limit(1);
      if (!cookbook) return { status: 'NOT_FOUND' };
      await db.transaction(async (tx) => {
        if (cookbook.ownerId !== userId) {
          await tx
            .insert(collaborators)
            .values({ cookbookId: inv.cookbookId, userId, role: inv.role })
            .onConflictDoUpdate({ target: [collaborators.cookbookId, collaborators.userId], set: { role: inv.role } });
        }
        await tx.update(invitations).set({ status: 'ACCEPTED' }).where(eq(invitations.id, inv.id));
      });
      return { status: 'ACCEPTED', cookbookId: inv.cookbookId };
    },

    /** Lista para la pantalla Colaboradores. Los emails y las invitaciones solo los ve el dueño. */
    async list(userId: string, cookbookId: string) {
      const role = await auth.roleOf(userId, cookbookId);
      if (!role) return null;
      const [cookbook] = await db.select({ ownerId: cookbooks.ownerId, isOfficial: cookbooks.isOfficial }).from(cookbooks).where(eq(cookbooks.id, cookbookId)).limit(1);
      if (!cookbook || cookbook.isOfficial) return null;
      const isOwner = role === 'OWNER';
      const [owner] = await db.select({ id: users.id, displayName: users.displayName, email: users.email }).from(users).where(eq(users.id, cookbook.ownerId)).limit(1);
      const rows = await db
        .select({ userId: collaborators.userId, role: collaborators.role, displayName: users.displayName, email: users.email })
        .from(collaborators)
        .innerJoin(users, eq(users.id, collaborators.userId))
        .where(eq(collaborators.cookbookId, cookbookId))
        .orderBy(asc(users.displayName));
      const pending = isOwner
        ? await db
            .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
            .from(invitations)
            .where(and(eq(invitations.cookbookId, cookbookId), eq(invitations.status, 'PENDING'), gt(invitations.expiresAt, deps.now())))
        : [];
      return {
        myRole: role,
        owner: { userId: owner?.id ?? '', displayName: owner?.displayName ?? '', ...(isOwner ? { email: owner?.email ?? '' } : {}) },
        collaborators: rows.map((r) => ({ userId: r.userId, displayName: r.displayName, role: r.role as CollaboratorRole, ...(isOwner ? { email: r.email } : {}) })),
        invitations: pending.map((i) => ({ id: i.id, email: i.email, role: i.role as CollaboratorRole, expiresAt: i.expiresAt.toISOString() })),
      };
    },

    async changeRole(ownerId: string, cookbookId: string, userId: string, role: CollaboratorRole): Promise<boolean> {
      if (!(await auth.isOwner(ownerId, cookbookId))) return false;
      const updated = await db.update(collaborators).set({ role }).where(and(eq(collaborators.cookbookId, cookbookId), eq(collaborators.userId, userId))).returning();
      return updated.length > 0;
    },

    /** El dueño quita a alguien, o un colaborador sale del recetario. */
    async remove(actorId: string, cookbookId: string, userId: string): Promise<boolean> {
      if (actorId !== userId && !(await auth.isOwner(actorId, cookbookId))) return false;
      const removed = await db.delete(collaborators).where(and(eq(collaborators.cookbookId, cookbookId), eq(collaborators.userId, userId))).returning();
      return removed.length > 0;
    },

    async cancelInvitation(ownerId: string, cookbookId: string, invitationId: string): Promise<boolean> {
      if (!(await auth.isOwner(ownerId, cookbookId))) return false;
      const updated = await db
        .update(invitations)
        .set({ status: 'CANCELLED' })
        .where(and(eq(invitations.id, invitationId), eq(invitations.cookbookId, cookbookId), eq(invitations.status, 'PENDING')))
        .returning();
      return updated.length > 0;
    },
  };
}

export type CollaborationService = ReturnType<typeof collaborationService>;
