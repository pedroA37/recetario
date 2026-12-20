import { useLiveQuery } from 'dexie-react-hooks';
import { t } from '../../../i18n/es-AR.ts';
import { IconButton } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { cookLogRepository } from '../data/cookLogRepository.ts';
import { formatDay } from '../domain/dates.ts';
import styles from './CookLog.module.css';

const copy = t.cookLog;

export function Hearts({ rating }: { rating: number }) {
  return (
    <span className={styles.smallHearts} role="img" aria-label={copy.ratingOf(rating)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name={n <= rating ? 'favorite_fill' : 'favorite'} size="md" className={n <= rating ? styles.on : styles.off} />
      ))}
    </span>
  );
}

/** Historial privado de veces que se cocinó (CU13). */
export function CookLogHistory({ recipeId, title = copy.history }: { recipeId: string; title?: string }) {
  const entries = useLiveQuery(() => cookLogRepository.forRecipe(recipeId), [recipeId], []);
  return (
    <section className={styles.history} aria-label={title}>
      <h2>{title}</h2>
      {entries.length === 0 && <p className={styles.empty}>{copy.empty}</p>}
      {entries.map((entry) => (
        <article key={entry.id} className={styles.entry}>
          <div className={styles.entryHeader}>
            <span className={styles.date}>{formatDay(entry.cookedOn)}</span>
            {entry.rating && <Hearts rating={entry.rating} />}
            <IconButton icon="delete" label={copy.remove} onClick={() => void cookLogRepository.remove(entry.id)} className={styles.remove} />
          </div>
          {entry.note && <p>{entry.note}</p>}
          {entry.nextTime && (
            <p className={styles.next}>
              <strong>{copy.nextTime}:</strong> {entry.nextTime}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
