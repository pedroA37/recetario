import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { syncQueue } from '../data/syncQueue.ts';
import styles from './SyncIndicator.module.css';

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

/** Barra discreta: cambios pendientes de subir y estado de la conexión (CU21). Si no hay nada que decir, no ocupa lugar. */
export function SyncIndicator() {
  const pending = useLiveQuery(() => syncQueue.pending(), [], 0);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  if (pending === 0 && online) return null;
  return (
    <div className={styles.bar}>
      {pending > 0 && (
        <p className={styles.indicator} role="status">
          <Icon name="cloud_upload" size="md" /> {t.sync.pending(pending)}
        </p>
      )}
      {!online && (
        <p className={styles.offline}>
          <Icon name="cloud_off" size="sm" />
          {t.sync.offline}
        </p>
      )}
    </div>
  );
}
