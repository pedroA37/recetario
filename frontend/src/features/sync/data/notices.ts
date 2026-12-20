// Avisos de la sincronización para mostrar en pantalla (p. ej. conflictos).
export interface SyncNotice {
  readonly id: number;
  readonly kind: 'CONFLICT' | 'REJECTED';
  readonly name: string;
}

type Listener = () => void;
let notices: readonly SyncNotice[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

export const syncNotices = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  list: () => notices,
  push(kind: SyncNotice['kind'], name: string) {
    notices = [...notices, { id: nextId++, kind, name }];
    listeners.forEach((l) => l());
  },
  dismiss(id: number) {
    notices = notices.filter((n) => n.id !== id);
    listeners.forEach((l) => l());
  },
};
