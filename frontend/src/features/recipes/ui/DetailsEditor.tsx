import { TAG_CATEGORIES, TAGS, TIP_TYPES, type Difficulty, type TipType } from '@recetario/domain';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import type { EditorApi } from './useEditorState.ts';
import styles from './RecipeEditor.module.css';

const copy = t.editor;

/** Ficha: rinde, molde, dificultad, costo y etiquetas. */
export function DetailsEditor({ editor }: { editor: EditorApi }) {
  const { state, set } = editor;
  const toggleTag = (id: string) => set('tagIds', state.tagIds.includes(id) ? state.tagIds.filter((tag) => tag !== id) : [...state.tagIds, id]);

  return (
    <>
      <div className={forms.row}>
        <label className={forms.field}>
          <span className={forms.label}>{copy.servings}</span>
          <input className={forms.input} inputMode="decimal" value={state.servings} onChange={(e) => set('servings', e.target.value)} />
        </label>
        <label className={forms.field}>
          <span className={forms.label}>{copy.yieldQuantity}</span>
          <input className={forms.input} inputMode="decimal" value={state.yieldQuantity} onChange={(e) => set('yieldQuantity', e.target.value)} />
        </label>
      </div>
      <label className={forms.field}>
        <span className={forms.label}>{copy.yieldUnit}</span>
        <input className={forms.input} value={state.yieldUnit} placeholder={copy.yieldUnitPlaceholder} onChange={(e) => set('yieldUnit', e.target.value)} />
      </label>

      <label className={forms.field}>
        <span className={forms.label}>{copy.mold}</span>
        <select className={forms.select} value={state.moldShape} onChange={(e) => set('moldShape', e.target.value as typeof state.moldShape)}>
          <option value="">{copy.moldNone}</option>
          <option value="ROUND">{copy.moldRound}</option>
          <option value="RECTANGULAR">{copy.moldRect}</option>
        </select>
      </label>
      {state.moldShape === 'ROUND' && (
        <label className={forms.field}>
          <span className={forms.label}>{copy.diameter}</span>
          <input className={forms.input} inputMode="decimal" value={state.moldDiameter} onChange={(e) => set('moldDiameter', e.target.value)} />
        </label>
      )}
      {state.moldShape === 'RECTANGULAR' && (
        <div className={forms.row}>
          <label className={forms.field}>
            <span className={forms.label}>{copy.width}</span>
            <input className={forms.input} inputMode="decimal" value={state.moldWidth} onChange={(e) => set('moldWidth', e.target.value)} />
          </label>
          <label className={forms.field}>
            <span className={forms.label}>{copy.length}</span>
            <input className={forms.input} inputMode="decimal" value={state.moldLength} onChange={(e) => set('moldLength', e.target.value)} />
          </label>
        </div>
      )}

      <div className={forms.row}>
        <label className={forms.field}>
          <span className={forms.label}>{copy.difficulty}</span>
          <select className={forms.select} value={state.difficulty} onChange={(e) => set('difficulty', e.target.value as '' | Difficulty)}>
            <option value="">{copy.noDifficulty}</option>
            {(['EASY', 'MEDIUM', 'HARD'] as const).map((d) => (
              <option key={d} value={d}>
                {t.difficulty[d]}
              </option>
            ))}
          </select>
        </label>
        <label className={forms.field}>
          <span className={forms.label}>{copy.cost}</span>
          <select className={forms.select} value={state.costLevel} onChange={(e) => set('costLevel', e.target.value)}>
            <option value="">{copy.noCost}</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={String(n)}>
                {'$'.repeat(n)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className={forms.label}>{copy.tags}</p>
      {TAG_CATEGORIES.map((category) => (
        <div key={category}>
          <p className={styles.tagGroup}>{t.tagCategories[category]}</p>
          <div className={styles.chips}>
            {TAGS.filter((tag) => tag.category === category).map((tag) => (
              <button key={tag.id} type="button" className={styles.chip} aria-pressed={state.tagIds.includes(tag.id)} onClick={() => toggleTag(tag.id)}>
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function TipsEditor({ editor }: { editor: EditorApi }) {
  const { state, updateItem, removeItem, addTip } = editor;
  return (
    <>
      {state.tips.map((tip, index) => (
        <div key={tip.key} className={styles.item}>
          <label className={forms.field}>
            <span className={forms.label}>{copy.tips}</span>
            <select className={forms.select} value={tip.type} onChange={(e) => updateItem('tips', tip.key, { type: e.target.value as TipType })} aria-label={`${copy.tips} ${index + 1}`}>
              {TIP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.tipTypes[type]}
                </option>
              ))}
            </select>
          </label>
          <textarea className={forms.textarea} rows={2} maxLength={2000} value={tip.text} onChange={(e) => updateItem('tips', tip.key, { text: e.target.value })} aria-label={`${t.tipTypes[tip.type]} ${index + 1}`} />
          <div className={styles.itemActions}>
            <span />
            <button type="button" className={styles.removeButton} onClick={() => removeItem('tips', tip.key)}>
              {copy.remove}
            </button>
          </div>
        </div>
      ))}
      <div className={styles.addButton}>
        <Button variant="secondary" icon="add" block onClick={addTip}>
          {copy.addTip}
        </Button>
      </div>
    </>
  );
}

export function StoryEditor({ editor }: { editor: EditorApi }) {
  const { state, set } = editor;
  return (
    <>
      <label className={forms.field}>
        <span className={forms.label}>{copy.story}</span>
        <textarea className={forms.textarea} maxLength={5000} value={state.story} onChange={(e) => set('story', e.target.value)} />
      </label>
      <label className={forms.field}>
        <span className={forms.label}>{copy.sourceName}</span>
        <input className={forms.input} value={state.sourceName} placeholder={copy.sourceNamePlaceholder} onChange={(e) => set('sourceName', e.target.value)} />
      </label>
      <label className={forms.field}>
        <span className={forms.label}>{copy.sourceUrl}</span>
        <input className={forms.input} type="url" inputMode="url" value={state.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} />
      </label>
    </>
  );
}
