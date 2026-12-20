import { useState, type FormEvent } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { cookLogRepository } from '../data/cookLogRepository.ts';
import { todayIso } from '../domain/dates.ts';
import styles from './CookLog.module.css';

const copy = t.cookLog;

/** "¿Cómo te salió?" (Stitch 9, CU13): fecha, corazones, nota y "para la próxima". */
export function CookLogForm({ recipeId, onSaved, onSkip, showTitle = true }: { recipeId: string; onSaved: () => void; onSkip: () => void; showTitle?: boolean }) {
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [cookedOn, setCookedOn] = useState(todayIso());
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    await cookLogRepository.add({ recipeId, cookedOn, rating, note, nextTime });
    onSaved();
  }

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)}>
      {showTitle && <h1 className={styles.question}>{copy.question}</h1>}
      <label className={forms.field}>
        <span className={forms.label}>{copy.cookedOn}</span>
        <input className={forms.input} type="date" value={cookedOn} max={todayIso()} onChange={(e) => setCookedOn(e.target.value || todayIso())} />
      </label>
      <div className={forms.field}>
        <span className={forms.label} id="rating-label">
          {copy.rating}
        </span>
        <div className={styles.hearts} role="radiogroup" aria-labelledby="rating-label">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={copy.ratingLabel(n)}
              className={rating !== null && n <= rating ? `${styles.heart} ${styles.heartOn}` : styles.heart}
              onClick={() => setRating(rating === n ? null : n)}
            >
              <Icon name={rating !== null && n <= rating ? 'favorite_fill' : 'favorite'} size="xl" />
            </button>
          ))}
        </div>
      </div>
      <label className={forms.field}>
        <span className={forms.label}>{copy.note}</span>
        <textarea className={forms.textarea} rows={3} maxLength={2000} placeholder={copy.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label className={forms.field}>
        <span className={forms.label}>{copy.nextTime}</span>
        <input className={forms.input} maxLength={2000} placeholder={copy.nextTimePlaceholder} value={nextTime} onChange={(e) => setNextTime(e.target.value)} />
      </label>
      <p className={styles.private}>
        <Icon name="lock" size="sm" /> {copy.private}
      </p>
      <div className={styles.actions}>
        <Button type="submit" block disabled={saving}>
          {copy.save}
        </Button>
        <Button variant="secondary" block onClick={onSkip}>
          {copy.skip}
        </Button>
      </div>
    </form>
  );
}
