// Command: cada cambio hecho en el celular se guarda como comando y se sube en orden (ESPECIFICACION.md §8).

export type SyncEntity = 'COOKBOOK' | 'SECTION' | 'RECIPE' | 'INGREDIENT' | 'PROFILE' | 'COOK_LOG' | 'SHOPPING_LIST' | 'STORES' | 'SHORTCUT';
export type SyncOperation = 'UPSERT' | 'DELETE';

/** Forma serializada del comando, tal como vive en la cola de Dexie. */
export interface SyncCommandRecord {
  readonly seq?: number;
  readonly operationId: string;
  readonly entity: SyncEntity;
  readonly entityId: string;
  readonly operation: SyncOperation;
  /** Versión sobre la que se hizo el cambio (control de conflictos). */
  readonly baseVersion: number;
  readonly payload: unknown;
  readonly createdAt: string;
}

export function upsertCommand(entity: SyncEntity, entityId: string, baseVersion: number, payload: unknown, operationId: string, now: Date): SyncCommandRecord {
  return { operationId, entity, entityId, operation: 'UPSERT', baseVersion, payload, createdAt: now.toISOString() };
}

export function deleteCommand(entity: SyncEntity, entityId: string, baseVersion: number, operationId: string, now: Date): SyncCommandRecord {
  return { operationId, entity, entityId, operation: 'DELETE', baseVersion, payload: null, createdAt: now.toISOString() };
}
