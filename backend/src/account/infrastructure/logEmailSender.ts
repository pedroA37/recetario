import type { FastifyBaseLogger } from 'fastify';
import type { EmailSender } from '../domain/account.ts';

/** En desarrollo el email se escribe en el log (ESPECIFICACION.md CU01). */
export function logEmailSender(log: FastifyBaseLogger): EmailSender {
  return {
    async send(to, subject, body) {
      log.info({ to, subject, body }, 'email (desarrollo)');
    },
  };
}
