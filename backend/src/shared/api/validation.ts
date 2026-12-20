import type { z } from 'zod';
import { AppError } from './errors.ts';

/** Valida la entrada con zod y responde 400 con el formato único de error. */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new AppError('VALIDATION_ERROR', issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : 'Datos inválidos', 400);
  }
  return result.data;
}
