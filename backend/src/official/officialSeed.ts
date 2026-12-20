import { BASE_INGREDIENTS, type Recipe, type RecipeIngredient, type TipType, type Unit } from '@recetario/domain';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Database } from '../shared/infrastructure/database.ts';
import { cookbooks, recipes, sections, users } from '../shared/infrastructure/schema.ts';
import { drizzleRecipeRepository } from '../recipes/infrastructure/drizzleRecipeRepository.ts';

// Colección base (CU08): un recetario oficial de solo lectura, cargado al arrancar desde
// seed/official-recipes.json. Es idempotente: lo que ya está no se vuelve a crear.

export const SYSTEM_USER_ID = '0f1c1a5e-0000-4000-8000-000000005157';
const seedFile = fileURLToPath(new URL('../../seed/official-recipes.json', import.meta.url));

interface SeedIngredient { key: string; name: string; amount: number | null; unit: Unit; note?: string }
interface SeedStep { text: string; type: 'PREP' | 'WAIT'; min?: number; max?: number; ingredients?: string[] }
interface SeedRecipe {
  id: string;
  section: string;
  name: string;
  servings: number | null;
  yield?: { quantity: number; unit: string };
  mold?: Recipe['mold'];
  difficulty: Recipe['difficulty'];
  costLevel: number | null;
  tags: string[];
  story: string | null;
  ingredients: SeedIngredient[];
  steps: SeedStep[];
  tips: { type: TipType; text: string }[];
}
interface Seed {
  cookbook: { id: string; name: string };
  sections: { id: string; name: string; position: number }[];
  recipes: SeedRecipe[];
}

/** UUID estable a partir de un texto (formato v5), para que el seed dé siempre los mismos IDs. */
function stableId(text: string): string {
  const h = createHash('sha1').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

export function toRecipe(seed: SeedRecipe, cookbookId: string, sectionId: string | null, now: Date): Recipe {
  const lineIds = new Map(seed.ingredients.map((i) => [i.key, stableId(`${seed.id}:i:${i.key}`)]));
  const ingredients: RecipeIngredient[] = seed.ingredients.map((i) => {
    const base = BASE_INGREDIENTS.find((b) => b.name === i.name);
    if (!base) throw new Error(`Ingrediente "${i.name}" no está en el catálogo base`);
    return { id: lineIds.get(i.key)!, kind: 'SIMPLE', ingredientId: base.id, name: base.name, quantity: { amount: i.amount, unit: i.unit }, note: i.note ?? null };
  });
  return {
    id: seed.id,
    cookbookId,
    sectionId,
    forkedFromId: null,
    name: seed.name,
    photoUrl: null,
    servings: seed.servings,
    yieldQuantity: seed.yield?.quantity ?? null,
    yieldUnit: seed.yield?.unit ?? null,
    mold: seed.mold ?? null,
    difficulty: seed.difficulty,
    costLevel: seed.costLevel,
    story: seed.story,
    sourceUrl: null,
    sourceName: null,
    tagIds: seed.tags,
    tips: seed.tips.map((tip, n) => ({ id: stableId(`${seed.id}:t:${n}`), ...tip })),
    steps: seed.steps.map((s, n) => ({
      id: stableId(`${seed.id}:s:${n}`),
      text: s.text,
      type: s.type,
      durationMinMinutes: s.min ?? null,
      durationMaxMinutes: s.max ?? null,
      photoUrl: null,
      ingredientIds: (s.ingredients ?? []).map((k) => {
        const id = lineIds.get(k);
        if (!id) throw new Error(`Paso de "${seed.name}" usa "${k}", que no está en los ingredientes`);
        return id;
      }),
    })),
    ingredients,
    version: 1,
    updatedAt: now.toISOString(),
    updatedBy: SYSTEM_USER_ID,
  };
}

export async function seedOfficialCollection(db: Database, now = new Date()): Promise<void> {
  const seed = JSON.parse(await readFile(seedFile, 'utf8')) as Seed;
  // Usuario de sistema: no puede ingresar (el hash no es válido para argon2).
  await db.insert(users).values({ id: SYSTEM_USER_ID, email: 'sistema@recetario.invalid', passwordHash: '!', displayName: 'Recetario' }).onConflictDoNothing();
  await db.insert(cookbooks).values({ id: seed.cookbook.id, ownerId: SYSTEM_USER_ID, name: seed.cookbook.name, isOfficial: true }).onConflictDoNothing();
  await db
    .insert(sections)
    .values(seed.sections.map((s) => ({ ...s, cookbookId: seed.cookbook.id })))
    .onConflictDoNothing();
  const repo = drizzleRecipeRepository(db);
  for (const item of seed.recipes) {
    const [exists] = await db.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, item.id)).limit(1);
    if (exists) continue;
    const sectionId = seed.sections.find((s) => s.name === item.section)?.id ?? null;
    await repo.save(toRecipe(item, seed.cookbook.id, sectionId, now), 1, SYSTEM_USER_ID, now);
  }
}
