import { activeFilterCount, EMPTY_FILTERS, TAG_CATEGORIES, TAGS, type Difficulty, type RecipeFilters } from '@recetario/domain';
import { useEffect } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { Button, IconButton } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import styles from './FiltersSheet.module.css';

const copy = t.filters;
const DIFFICULTIES: readonly Difficulty[] = ['EASY', 'MEDIUM', 'HARD'];
const TIMES = [15, 30, 60, 120] as const;

/** Hoja de filtros (CU10): tags, dificultad, costo y tiempo. */
export function FiltersSheet({ filters, onChange, onClose, resultCount }: { filters: RecipeFilters; onChange: (f: RecipeFilters) => void; onClose: () => void; resultCount: number }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = <T,>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  return (
    <div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div role="dialog" aria-modal="true" className={styles.sheet} aria-labelledby="filters-title">
      <header className={styles.header}>
        <h2 id="filters-title">{copy.title}</h2>
        <IconButton icon="close" label={t.recipes.closeMenu} onClick={onClose} />
      </header>
      <div className={styles.body}>
        <fieldset className={styles.group}>
          <legend>{copy.difficulty}</legend>
          <div className={styles.chips}>
            {DIFFICULTIES.map((d) => (
              <button key={d} type="button" className={forms.chip} aria-pressed={filters.difficulties.includes(d)} onClick={() => onChange({ ...filters, difficulties: toggle(filters.difficulties, d) })}>
                {t.difficulty[d]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.group}>
          <legend>{copy.cost}</legend>
          <div className={styles.chips}>
            <button type="button" className={forms.chip} aria-pressed={filters.maxCost === null} onClick={() => onChange({ ...filters, maxCost: null })}>
              {copy.anyCost}
            </button>
            {[1, 2, 3, 4].map((c) => (
              <button key={c} type="button" className={forms.chip} aria-pressed={filters.maxCost === c} onClick={() => onChange({ ...filters, maxCost: c })}>
                {'$'.repeat(c)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.group}>
          <legend>{copy.time}</legend>
          <div className={styles.chips}>
            <button type="button" className={forms.chip} aria-pressed={filters.maxMinutes === null} onClick={() => onChange({ ...filters, maxMinutes: null })}>
              {copy.anyTime}
            </button>
            {TIMES.map((m) => (
              <button key={m} type="button" className={forms.chip} aria-pressed={filters.maxMinutes === m} onClick={() => onChange({ ...filters, maxMinutes: m })}>
                {copy.times[m]}
              </button>
            ))}
          </div>
        </fieldset>
        {TAG_CATEGORIES.map((category) => (
          <fieldset key={category} className={styles.group}>
            <legend>{t.tagCategories[category]}</legend>
            <div className={styles.chips}>
              {TAGS.filter((tag) => tag.category === category).map((tag) => (
                <button key={tag.id} type="button" className={forms.chip} aria-pressed={filters.tagIds.includes(tag.id)} onClick={() => onChange({ ...filters, tagIds: toggle(filters.tagIds, tag.id) })}>
                  {tag.name}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <footer className={styles.footer}>
        <Button variant="secondary" disabled={activeFilterCount(filters) === 0} onClick={() => onChange({ ...EMPTY_FILTERS, query: filters.query })}>
          {copy.clear}
        </Button>
        <Button onClick={onClose}>{copy.apply(resultCount)}</Button>
      </footer>
    </div>
    </div>
  );
}
