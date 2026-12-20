import { ALLERGENS, RECIPE_LIMITS, STORE_CATEGORIES, TIP_TYPES, UNITS } from '@recetario/domain';
import { z } from 'zod';

// Esquemas de entrada de la sincronización: largos máximos de §9 y valores válidos de §4.

const id = z.string().uuid();
const nullableText = (max: number) => z.string().max(max).nullable();
const positive = z.number().positive().max(1_000_000);
const minutes = z.number().int().min(0).max(100_000).nullable();
const quantity = z.object({ amount: z.number().min(0).max(1_000_000).nullable(), unit: z.enum(UNITS) });

const ingredientBase = { id, quantity, note: nullableText(RECIPE_LIMITS.note), name: z.string().max(200) };

export const recipePayload = z.object({
  id,
  cookbookId: id,
  sectionId: id.nullable(),
  forkedFromId: id.nullable(),
  name: z.string().trim().min(1).max(RECIPE_LIMITS.name),
  photoUrl: z.string().url().max(2000).nullable(),
  servings: positive.nullable(),
  yieldQuantity: positive.nullable(),
  yieldUnit: nullableText(40),
  mold: z
    .discriminatedUnion('shape', [
      z.object({ shape: z.literal('ROUND'), diameterCm: positive }),
      z.object({ shape: z.literal('RECTANGULAR'), widthCm: positive, lengthCm: positive }),
    ])
    .nullable(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).nullable(),
  costLevel: z.number().int().min(1).max(5).nullable(),
  story: nullableText(RECIPE_LIMITS.story),
  sourceUrl: z.string().url().max(2000).nullable(),
  sourceName: nullableText(200),
  tagIds: z.array(z.string().max(60)).max(50),
  tips: z.array(z.object({ id, type: z.enum(TIP_TYPES), text: z.string().min(1).max(RECIPE_LIMITS.tip) })).max(50),
  steps: z
    .array(
      z.object({
        id,
        text: z.string().min(1).max(RECIPE_LIMITS.step),
        type: z.enum(['PREP', 'WAIT']),
        durationMinMinutes: minutes,
        durationMaxMinutes: minutes,
        photoUrl: z.string().url().max(2000).nullable(),
        ingredientIds: z.array(id).max(200),
      }),
    )
    .min(1)
    .max(200),
  ingredients: z
    .array(
      z.discriminatedUnion('kind', [
        z.object({ ...ingredientBase, kind: z.literal('SIMPLE'), ingredientId: id }),
        z.object({ ...ingredientBase, kind: z.literal('SUB_RECIPE'), subRecipeId: id }),
      ]),
    )
    .min(1)
    .max(200),
});

export const cookbookPayload = z.object({ name: z.string().trim().min(1).max(120), coverPhotoUrl: z.string().url().max(2000).nullable().default(null) });

export const ingredientPayload = z.object({
  name: z.string().trim().min(1).max(120),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length),
  densityGPerMl: z.number().positive().max(10).nullable(),
  storeCategory: z.enum(STORE_CATEGORIES),
});

export const syncCommand = z.object({
  operationId: id,
  entity: z.enum(['COOKBOOK', 'RECIPE', 'INGREDIENT', 'SECTION', 'PROFILE', 'COOK_LOG', 'SHOPPING_LIST', 'STORES', 'SHORTCUT']),
  entityId: id,
  operation: z.enum(['UPSERT', 'DELETE']),
  baseVersion: z.number().int().min(0),
  payload: z.unknown(),
});

/** Lotes de hasta 50 comandos (§8). */
export const syncBody = z.object({ commands: z.array(syncCommand).min(1).max(50) });
export type SyncCommand = z.infer<typeof syncCommand>;

// --- Datos personales y secciones (CU02, CU09, CU13, CU14, CU15) ---

export const sectionPayload = z.object({ cookbookId: id, name: z.string().trim().min(1).max(120), position: z.number().int().min(0).max(10_000) });

export const profilePayload = z.object({
  avoidedAllergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length),
  allergensConsent: z.boolean(),
  unitPreference: z.enum(['METRIC', 'US']),
  fontScale: z.number().int().min(80).max(150),
});

export const cookLogPayload = z.object({
  recipeId: id,
  cookedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rating: z.number().int().min(1).max(5).nullable(),
  note: nullableText(2000),
  nextTime: nullableText(2000),
});

export const shoppingListPayload = z.object({
  name: z.string().trim().min(1).max(120),
  items: z
    .array(
      z.object({
        id,
        ingredientId: id.nullable(),
        name: z.string().trim().min(1).max(200),
        quantity,
        storeCategory: z.enum(STORE_CATEGORIES),
        checked: z.boolean(),
      }),
    )
    .max(500),
  sources: z.array(z.object({ recipeId: id, name: z.string().max(RECIPE_LIMITS.name), factor: z.number().positive().max(100) })).max(50),
});

export const storesPayload = z.object({
  stores: z.array(z.object({ id, name: z.string().trim().min(1).max(80), categories: z.array(z.enum(STORE_CATEGORIES)).max(STORE_CATEGORIES.length) })).max(30),
});

export const shortcutPayload = z.object({ recipeId: id, cookbookId: id, sectionId: id.nullable() });
