import { PGlite } from '@electric-sql/pglite';
import { BASE_INGREDIENTS, TAGS } from '@recetario/domain';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { seedOfficialCollection } from '../../official/officialSeed.ts';
import * as schema from './schema.ts';

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  readonly db: Database;
  close(): Promise<void>;
}

const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));

/**
 * Con DATABASE_URL usa PostgreSQL real. Si no, PGlite (PostgreSQL compilado a WASM):
 * en disco para desarrollo sin Docker, o en memoria para los tests.
 * Aplica las migraciones y carga los datos base (ingredientes, tags y la colección base).
 */
export async function openDatabase(options: { url?: string | undefined; pgliteDir?: string | undefined }): Promise<DatabaseHandle> {
  let handle: DatabaseHandle;
  if (options.url) {
    const client = postgres(options.url, { max: 10 });
    const db = drizzlePostgres(client, { schema });
    await migratePostgres(db, { migrationsFolder });
    handle = { db, close: () => client.end() };
  } else {
    const client = new PGlite(options.pgliteDir);
    const db = drizzlePglite(client, { schema });
    await migratePglite(db, { migrationsFolder });
    handle = { db, close: () => client.close() };
  }
  await seedReferenceData(handle.db);
  await seedOfficialCollection(handle.db);
  return handle;
}

async function seedReferenceData(db: Database): Promise<void> {
  await db.insert(schema.tags).values([...TAGS]).onConflictDoNothing();
  await db
    .insert(schema.ingredients)
    .values(BASE_INGREDIENTS.map((i) => ({ ...i, allergens: [...i.allergens] })))
    .onConflictDoNothing();
}
