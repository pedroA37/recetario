import type { Ingredient, Recipe } from '@recetario/domain';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { AuthorizationService } from '../../cookbooks/application/authorization.ts';
import type { RecipeService } from '../../recipes/application/recipeService.ts';
import type { Database } from '../../shared/infrastructure/database.ts';
import { cookbooks, ingredients, recipes, sections, shareLinks } from '../../shared/infrastructure/schema.ts';

export type ShareTarget = 'RECIPE' | 'SECTION' | 'COOKBOOK';

export interface ShareLinkView {
  readonly id: string;
  readonly targetType: ShareTarget;
  readonly targetId: string;
  readonly token: string;
  readonly active: boolean;
  readonly createdAt: string;
}

/** Receta tal como la ve cualquiera con el link: sin dueño, recetario, sección ni autor. */
export type PublicRecipe = Omit<Recipe, 'cookbookId' | 'sectionId' | 'forkedFromId' | 'updatedBy'>;

export interface SharedContent {
  readonly type: ShareTarget;
  readonly title: string;
  /** Las recetas compartidas, en orden; incluye las recetas base que usan. */
  readonly recipes: readonly PublicRecipe[];
  /** IDs de las recetas que se compartieron (el resto son recetas base). */
  readonly mainIds: readonly string[];
  /** Ingredientes propios del dueño que usan las recetas (sin dueño). */
  readonly ingredients: readonly Omit<Ingredient, 'ownerId'>[];
}

const view = (row: typeof shareLinks.$inferSelect): ShareLinkView => ({
  id: row.id,
  targetType: row.targetType as ShareTarget,
  targetId: row.targetId,
  token: row.token,
  active: row.active,
  createdAt: row.createdAt.toISOString(),
});

/** CU17: links de solo lectura. El token es aleatorio (32 bytes) y se puede desactivar. */
export function shareLinkService(db: Database, auth: AuthorizationService, recipeService: RecipeService, newId: () => string) {
  async function cookbookOf(type: ShareTarget, id: string): Promise<string | null> {
    if (type === 'COOKBOOK') {
      const [row] = await db.select({ id: cookbooks.id, isOfficial: cookbooks.isOfficial }).from(cookbooks).where(eq(cookbooks.id, id)).limit(1);
      return row && !row.isOfficial ? row.id : null;
    }
    if (type === 'SECTION') {
      const [row] = await db.select({ cookbookId: sections.cookbookId }).from(sections).where(eq(sections.id, id)).limit(1);
      return row?.cookbookId ?? null;
    }
    const [row] = await db.select({ cookbookId: recipes.cookbookId }).from(recipes).where(eq(recipes.id, id)).limit(1);
    return row?.cookbookId ?? null;
  }

  async function canShare(userId: string, type: ShareTarget, id: string): Promise<boolean> {
    const cookbookId = await cookbookOf(type, id);
    return !!cookbookId && (await auth.canEdit(userId, cookbookId));
  }

  return {
    /** Devuelve el link activo de ese objeto o crea uno nuevo. */
    async create(userId: string, type: ShareTarget, targetId: string): Promise<ShareLinkView | null> {
      if (!(await canShare(userId, type, targetId))) return null;
      const [existing] = await db
        .select()
        .from(shareLinks)
        .where(and(eq(shareLinks.ownerId, userId), eq(shareLinks.targetId, targetId), eq(shareLinks.targetType, type), eq(shareLinks.active, true)))
        .limit(1);
      if (existing) return view(existing);
      const [row] = await db.insert(shareLinks).values({ id: newId(), ownerId: userId, targetType: type, targetId, token: randomBytes(32).toString('base64url') }).returning();
      return row ? view(row) : null;
    },

    async listFor(userId: string, targetId: string): Promise<ShareLinkView[]> {
      const rows = await db.select().from(shareLinks).where(and(eq(shareLinks.ownerId, userId), eq(shareLinks.targetId, targetId))).orderBy(asc(shareLinks.createdAt));
      return rows.map(view);
    },

    async setActive(userId: string, id: string, active: boolean): Promise<ShareLinkView | null> {
      const [row] = await db.update(shareLinks).set({ active }).where(and(eq(shareLinks.id, id), eq(shareLinks.ownerId, userId))).returning();
      return row ? view(row) : null;
    },

    /** GET /shared/{token} (público). Link desactivado o inexistente: null (404). */
    async open(token: string): Promise<SharedContent | null> {
      const [link] = await db.select().from(shareLinks).where(eq(shareLinks.token, token)).limit(1);
      if (!link?.active) return null;
      // Quien creó el link tiene que seguir pudiendo editar: si lo sacaron del recetario, el link deja de andar.
      if (!(await canShare(link.ownerId, link.targetType as ShareTarget, link.targetId))) return null;
      const cookbookId = (await cookbookOf(link.targetType as ShareTarget, link.targetId))!;
      const [cookbook] = await db.select({ name: cookbooks.name }).from(cookbooks).where(eq(cookbooks.id, cookbookId)).limit(1);

      const all = (await recipeService.changesSince(link.ownerId, cookbookId, null))?.recipes ?? [];
      const byId = new Map(all.map((r) => [r.id, r]));
      let main: Recipe[];
      let title: string;
      if (link.targetType === 'RECIPE') {
        main = byId.has(link.targetId) ? [byId.get(link.targetId)!] : [];
        title = main[0]?.name ?? '';
      } else if (link.targetType === 'SECTION') {
        const [section] = await db.select({ name: sections.name }).from(sections).where(eq(sections.id, link.targetId)).limit(1);
        main = all.filter((r) => r.sectionId === link.targetId);
        title = section?.name ?? '';
      } else {
        main = all;
        title = cookbook?.name ?? '';
      }
      main.sort((a, b) => a.name.localeCompare(b.name, 'es'));

      // Las recetas base que usan (solo del mismo recetario).
      const included = new Map(main.map((r) => [r.id, r]));
      const queue = [...main];
      while (queue.length) {
        const recipe = queue.pop()!;
        for (const item of recipe.ingredients) {
          if (item.kind !== 'SUB_RECIPE' || included.has(item.subRecipeId)) continue;
          const sub = byId.get(item.subRecipeId);
          if (sub) {
            included.set(sub.id, sub);
            queue.push(sub);
          }
        }
      }
      const list = [...included.values()];
      const ingredientIds = [...new Set(list.flatMap((r) => r.ingredients.flatMap((i) => (i.kind === 'SIMPLE' ? [i.ingredientId] : []))))];
      const own = ingredientIds.length ? await db.select().from(ingredients).where(inArray(ingredients.id, ingredientIds)) : [];
      return {
        type: link.targetType as ShareTarget,
        title,
        mainIds: main.map((r) => r.id),
        recipes: list.map(({ cookbookId: _c, sectionId: _s, forkedFromId: _f, updatedBy: _u, ...rest }) => rest),
        ingredients: own
          .filter((i) => i.ownerId !== null)
          .map((i) => ({ id: i.id, name: i.name, allergens: i.allergens as Ingredient['allergens'], densityGPerMl: i.densityGPerMl, storeCategory: i.storeCategory as Ingredient['storeCategory'] })),
      };
    },
  };
}

export type ShareLinkService = ReturnType<typeof shareLinkService>;
