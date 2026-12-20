import { useSyncExternalStore } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { syncNotices } from '../data/notices.ts';
import styles from './SyncIndicator.module.css';

/** "Esta receta se actualizó desde otro dispositivo" (CU21). */
export function SyncNoticesBar() {
  const notices = useSyncExternalStore(syncNotices.subscribe, syncNotices.list);
  if (notices.length === 0) return null;
  return (
    <div className={styles.notices} role="status" aria-live="polite">
      {notices.map((notice) => (
        <div key={notice.id} className={styles.notice}>
          <p>{notice.kind === 'CONFLICT' ? t.sync.conflict(notice.name) : t.sync.rejected(notice.name)}</p>
          <button type="button" aria-label={t.sync.dismiss} onClick={() => syncNotices.dismiss(notice.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
