import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from './errors.ts';
import type { TokenService } from '../../account/infrastructure/tokens.ts';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string | null;
  }
}

/** preHandler: exige `Authorization: Bearer <access>` válido y deja el usuario en request.userId. */
export function authenticate(tokens: TokenService) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    const userId = token ? await tokens.verifyAccessToken(token) : null;
    if (!userId) throw new AppError('UNAUTHENTICATED', 'Tenés que ingresar', 401);
    request.userId = userId;
  };
}

export function requireUser(request: FastifyRequest): string {
  if (!request.userId) throw new AppError('UNAUTHENTICATED', 'Tenés que ingresar', 401);
  return request.userId;
}
