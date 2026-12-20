import { RecipeDraftBuilder } from '@recetario/domain';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { draftStore } from '../data/draftStore.ts';
import styles from './DictateRecipePage.module.css';

const copy = t.dictate;
type Stage = 0 | 1 | 2;

/**
 * Dictado guiado (CU03): Nombre → Ingredientes → Pasos. Usa el micrófono del teclado del
 * celular; la app no usa ninguna API de voz propia. Cada renglón pasa por el parser.
 */
export function DictateRecipePage() {
  const [stage, setStage] = useState<Stage>(0);
  const [name, setName] = useState('');
  const [current, setCurrent] = useState('');
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [steps, setSteps] = useState<string[]>([]);
  const navigate = useNavigate();

  const lines = stage === 1 ? ingredients : steps;
  const setLines = stage === 1 ? setIngredients : setSteps;

  function addLine(event: FormEvent) {
    event.preventDefault();
    const value = current.trim();
    if (!value) return;
    setLines((prev) => [...prev, value]);
    setCurrent('');
  }

  function go(next: Stage) {
    if (current.trim() && stage > 0) setLines((prev) => [...prev, current.trim()]);
    setCurrent('');
    setStage(next);
  }

  function finish() {
    const pendingStep = current.trim();
    const builder = new RecipeDraftBuilder().name(name);
    ingredients.forEach((line) => builder.ingredientLine(line));
    [...steps, ...(pendingStep ? [pendingStep] : [])].forEach((line) => builder.stepLine(line));
    draftStore.save(builder.build());
    navigate('/recetas/revisar');
  }

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/recetas" />
      <ol className={styles.progress} aria-label={copy.progress(stage + 1)}>
        {copy.stages.map((label, index) => (
          <li key={label} aria-current={index === stage ? 'step' : undefined} className={index <= stage ? styles.done : undefined}>
            {label}
          </li>
        ))}
      </ol>
      <p className={styles.hint}>
        <span aria-hidden="true">🎙️</span> {copy.micHint}
      </p>

      {stage === 0 ? (
        <form onSubmit={(e) => { e.preventDefault(); go(1); }}>
          <label className={forms.field}>
            <span className={forms.label}>{copy.nameLabel}</span>
            <input className={`${forms.input} ${styles.big}`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>
        </form>
      ) : (
        <>
          <form onSubmit={addLine} className={styles.addForm}>
            <label className={forms.field}>
              <span className={forms.label}>{stage === 1 ? copy.ingredientLabel : copy.stepLabel}</span>
              <textarea
                className={`${forms.textarea} ${styles.big}`}
                rows={2}
                value={current}
                placeholder={stage === 1 ? copy.ingredientPlaceholder : copy.stepPlaceholder}
                onChange={(e) => setCurrent(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) addLine(e);
                }}
                autoFocus
              />
            </label>
            <Button type="submit" variant="ghost">
              {copy.add}
            </Button>
          </form>
          <ul className={styles.lines}>
            {lines.map((line, index) => (
              <li key={`${index}-${line}`}>
                <span>{line}</span>
                <button type="button" aria-label={copy.remove(line)} onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={`${page.stickyBar} ${styles.nav}`}>
        <Button variant="ghost" disabled={stage === 0} onClick={() => go((stage - 1) as Stage)}>
          {copy.previous}
        </Button>
        {stage < 2 ? <Button onClick={() => go((stage + 1) as Stage)}>{copy.next}</Button> : <Button onClick={finish}>{copy.finish}</Button>}
      </div>
    </main>
  );
}
