import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// Tablas según el diagrama entidad-relación (ESPECIFICACION.md §4).
// Las migraciones SQL se generan con `npm run db:generate -w backend` y nunca se editan una vez aplicadas.

const decimal = (name: string) => numeric(name, { precision: 12, scale: 3, mode: 'number' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  avoidedAllergens: text('avoided_allergens').array().notNull().default(sql`'{}'::text[]`),
  allergensConsent: boolean('allergens_consent').notNull().default(false),
  unitPreference: varchar('unit_preference', { length: 10 }).notNull().default('METRIC'),
  fontScale: integer('font_scale').notNull().default(100),
});

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revoked: boolean('revoked').notNull().default(false),
  },
  (t) => [index('refresh_tokens_hash_idx').on(t.tokenHash)],
);

export const cookbooks = pgTable(
  'cookbooks',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    coverPhotoUrl: text('cover_photo_url'),
    isOfficial: boolean('is_official').notNull().default(false),
    version: integer('version').notNull().default(1),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('cookbooks_owner_idx').on(t.ownerId)],
);

export const sections = pgTable(
  'sections',
  {
    id: uuid('id').primaryKey(),
    cookbookId: uuid('cookbook_id').notNull().references(() => cookbooks.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    position: integer('position').notNull(),
  },
  (t) => [index('sections_cookbook_idx').on(t.cookbookId, t.position)],
);

export const collaborators = pgTable(
  'collaborators',
  {
    cookbookId: uuid('cookbook_id').notNull().references(() => cookbooks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 10 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.cookbookId, t.userId] }), index('collaborators_user_idx').on(t.userId)],
);

export const ingredients = pgTable(
  'ingredients',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
    densityGPerMl: decimal('density_g_per_ml'),
    storeCategory: varchar('store_category', { length: 20 }).notNull().default('OTROS'),
  },
  (t) => [index('ingredients_lower_name_idx').on(sql`lower(${t.name})`)],
);

export const recipes = pgTable(
  'recipes',
  {
    id: uuid('id').primaryKey(),
    cookbookId: uuid('cookbook_id').notNull().references(() => cookbooks.id, { onDelete: 'cascade' }),
    sectionId: uuid('section_id').references(() => sections.id, { onDelete: 'set null' }),
    forkedFromId: uuid('forked_from_id').references((): AnyPgColumn => recipes.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 120 }).notNull(),
    photoUrl: text('photo_url'),
    servings: decimal('servings'),
    yieldQuantity: decimal('yield_quantity'),
    yieldUnit: varchar('yield_unit', { length: 40 }),
    moldShape: varchar('mold_shape', { length: 12 }),
    moldDiameterCm: decimal('mold_diameter_cm'),
    moldWidthCm: decimal('mold_width_cm'),
    moldLengthCm: decimal('mold_length_cm'),
    difficulty: varchar('difficulty', { length: 10 }),
    costLevel: integer('cost_level'),
    story: text('story'),
    sourceUrl: text('source_url'),
    sourceName: varchar('source_name', { length: 200 }),
    version: integer('version').notNull().default(1),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('recipes_cookbook_updated_idx').on(t.cookbookId, t.updatedAt),
    index('recipes_section_idx').on(t.sectionId),
    check('recipes_cost_level_check', sql`${t.costLevel} IS NULL OR ${t.costLevel} BETWEEN 1 AND 5`),
  ],
);

export const steps = pgTable(
  'steps',
  {
    id: uuid('id').primaryKey(),
    recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    text: varchar('text', { length: 2000 }).notNull(),
    type: varchar('type', { length: 4 }).notNull(),
    durationMinMinutes: integer('duration_min_minutes'),
    durationMaxMinutes: integer('duration_max_minutes'),
    photoUrl: text('photo_url'),
  },
  (t) => [index('steps_recipe_position_idx').on(t.recipeId, t.position)],
);

export const recipeIngredients = pgTable(
  'recipe_ingredients',
  {
    id: uuid('id').primaryKey(),
    recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id').references(() => ingredients.id),
    subRecipeId: uuid('sub_recipe_id').references(() => recipes.id),
    quantity: decimal('quantity'),
    unit: varchar('unit', { length: 10 }).notNull(),
    note: varchar('note', { length: 2000 }),
    position: integer('position').notNull(),
  },
  (t) => [
    index('recipe_ingredients_recipe_idx').on(t.recipeId),
    index('recipe_ingredients_sub_recipe_idx').on(t.subRecipeId),
    check('recipe_ingredients_xor_check', sql`(${t.ingredientId} IS NULL) <> (${t.subRecipeId} IS NULL)`),
  ],
);

export const recipeIngredientSteps = pgTable(
  'recipe_ingredient_steps',
  {
    recipeIngredientId: uuid('recipe_ingredient_id').notNull().references(() => recipeIngredients.id, { onDelete: 'cascade' }),
    stepId: uuid('step_id').notNull().references(() => steps.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.recipeIngredientId, t.stepId] })],
);

/** Tags fijos con id estable ("dish-postre"), los mismos que `TAGS` en @recetario/domain. */
export const tags = pgTable('tags', {
  id: varchar('id', { length: 60 }).primaryKey(),
  category: varchar('category', { length: 10 }).notNull(),
  name: varchar('name', { length: 60 }).notNull(),
});

export const recipeTags = pgTable(
  'recipe_tags',
  {
    recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
    tagId: varchar('tag_id', { length: 60 }).notNull().references(() => tags.id),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.tagId] })],
);

export const tips = pgTable('tips', {
  id: uuid('id').primaryKey(),
  recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 14 }).notNull(),
  text: varchar('text', { length: 2000 }).notNull(),
});

export const cookLogEntries = pgTable(
  'cook_log_entries',
  {
    id: uuid('id').primaryKey(),
    recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    cookedOn: date('cooked_on').notNull(),
    rating: integer('rating'),
    note: varchar('note', { length: 2000 }),
    nextTime: varchar('next_time', { length: 2000 }),
  },
  (t) => [index('cook_log_recipe_user_idx').on(t.recipeId, t.userId, t.cookedOn.desc())],
);

export const syncOperations = pgTable('sync_operations', {
  operationId: uuid('operation_id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  appliedAt: ts('applied_at').notNull().defaultNow(),
});

// --- Compras (CU14, CU15) ---

export const shoppingLists = pgTable(
  'shopping_lists',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    /** Recetas y factores con los que se armó: [{ recipeId, name, factor }]. */
    sources: jsonb('sources').notNull().default(sql`'[]'::jsonb`),
    version: integer('version').notNull().default(1),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('shopping_lists_user_idx').on(t.userId)],
);

export const shoppingListItems = pgTable(
  'shopping_list_items',
  {
    id: uuid('id').primaryKey(),
    listId: uuid('list_id').notNull().references(() => shoppingLists.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id').references(() => ingredients.id, { onDelete: 'set null' }),
    freeText: varchar('free_text', { length: 200 }).notNull(),
    quantity: decimal('quantity'),
    unit: varchar('unit', { length: 10 }).notNull(),
    storeCategory: varchar('store_category', { length: 12 }).notNull(),
    checked: boolean('checked').notNull().default(false),
    position: integer('position').notNull(),
  },
  (t) => [index('shopping_list_items_list_idx').on(t.listId, t.position)],
);

export const stores = pgTable(
  'stores',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    position: integer('position').notNull(),
  },
  (t) => [index('stores_user_idx').on(t.userId, t.position)],
);

export const storeCategories = pgTable(
  'store_categories',
  {
    storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
    category: varchar('category', { length: 12 }).notNull(),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.storeId, t.category] })],
);

// --- Colección base, compartir y colaborar (CU08, CU17, CU19) ---

export const shortcuts = pgTable(
  'shortcuts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
    cookbookId: uuid('cookbook_id').notNull().references(() => cookbooks.id, { onDelete: 'cascade' }),
    sectionId: uuid('section_id').references(() => sections.id, { onDelete: 'set null' }),
  },
  (t) => [index('shortcuts_user_idx').on(t.userId)],
);

export const shareLinks = pgTable(
  'share_links',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    targetType: varchar('target_type', { length: 10 }).notNull(),
    targetId: uuid('target_id').notNull(),
    token: varchar('token', { length: 64 }).notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('share_links_token_idx').on(t.token), index('share_links_owner_idx').on(t.ownerId, t.targetId)],
);

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey(),
    cookbookId: uuid('cookbook_id').notNull().references(() => cookbooks.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 254 }).notNull(),
    role: varchar('role', { length: 10 }).notNull(),
    /** Hash SHA-256 del token: el token en claro solo viaja en el email. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 10 }).notNull().default('PENDING'),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('invitations_token_idx').on(t.tokenHash), index('invitations_cookbook_idx').on(t.cookbookId)],
);

// --- Fotos (CU03) ---

export const photos = pgTable('photos', {
  id: uuid('id').primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mimeType: varchar('mime_type', { length: 20 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  /** Imagen ya validada (tipo real por bytes iniciales). Se guarda en la base para no depender de un disco. */
  data: bytea('data').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});
