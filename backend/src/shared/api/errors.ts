import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

/** Error de aplicación con código estable, p. ej. RECIPE_NOT_FOUND. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export class NotFoundError extends AppError {
  constructor(code: string, message = 'No encontrado') {
    super(code, message, 404);
  }
}

/** Formato único de error: { code, message } (ESPECIFICACION.md §3.1). */
export function errorHandler(error: FastifyError | AppError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.status).send({ code: error.code, message: error.message });
  }
  if ('validation' in error && error.validation) {
    return reply.status(400).send({ code: 'VALIDATION_ERROR', message: error.message });
  }
  const status = error.statusCode ?? 500;
  if (status >= 500) request.log.error(error);
  return reply
    .status(status)
    .send({ code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message: status >= 500 ? 'Error interno' : error.message });
}

export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply) {
  return reply.status(404).send({ code: 'ROUTE_NOT_FOUND', message: 'No encontrado' });
}
