import { z } from 'zod';

// Secretos y configuración solo por variables de entorno (ESPECIFICACION.md §9).
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(8080),
    HOST: z.string().default('0.0.0.0'),
    CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
    /** URL pública del frontend, para los links de los emails. */
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    DATABASE_URL: z.string().optional(),
    /** Carpeta de PGlite cuando no hay DATABASE_URL (vacío = en memoria). */
    PGLITE_DIR: z.string().optional(),
    JWT_SECRET: z.string().min(32).optional(),
    COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  })
  .transform((env) => ({
    ...env,
    PGLITE_DIR: env.PGLITE_DIR ?? (env.NODE_ENV === 'development' ? '.data/pglite' : undefined),
    COOKIE_SECURE: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
  }))
  .refine((env) => env.NODE_ENV !== 'production' || (env.JWT_SECRET && env.DATABASE_URL), {
    message: 'En producción JWT_SECRET y DATABASE_URL son obligatorios',
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}
