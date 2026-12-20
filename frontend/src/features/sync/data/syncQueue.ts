import { db } from '../../../shared/db/db.ts';
import type { SyncCommandRecord } from '../domain/syncCommand.ts';

/** Comandos que se están enviando ahora: no se compactan para no perder su respuesta. */
export const inFlight = new Set<number>();

/**
 * Cola de sincronización. Debe llamarse dentro de la misma transacción de Dexie que escribe
 * la entidad, así el cambio local y su comando quedan juntos o no queda ninguno.
 *
 * Compacta: si ya hay un comando pendiente (no enviado) para la misma entidad, lo reemplaza
 * conservando su lugar en la cola y su versión base. Así cada entidad tiene a lo sumo un
 * cambio pendiente y editar dos veces sin conexión no genera conflictos falsos.
 */
export const syncQueue = {
  async enqueue(command: SyncCommandRecord): Promise<void> {
    const pending = await db.syncQueue
      .where('entity')
      .equals(command.entity)
      .filter((c) => c.entityId === command.entityId && c.seq !== undefined && !inFlight.has(c.seq))
      .first();
    if (pending?.seq !== undefined) {
      await db.syncQueue.update(pending.seq, {
        operationId: command.operationId,
        operation: command.operation,
        payload: command.payload,
        createdAt: command.createdAt,
      });
      return;
    }
    await db.syncQueue.add(command);
  },

  pending(): Promise<number> {
    return db.syncQueue.count();
  },
};
