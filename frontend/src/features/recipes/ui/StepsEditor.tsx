import type { StepType } from '@recetario/domain';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import type { EditorApi } from './useEditorState.ts';
import styles from './RecipeEditor.module.css';

const copy = t.editor;

export function StepsEditor({ editor }: { editor: EditorApi }) {
  const { state, updateItem, removeItem, addStep } = editor;
  const namedIngredients = state.ingredients.filter((i) => i.name.trim());

  return (
    <>
      {state.steps.map((step, index) => {
        const n = index + 1;
        const toggleIngredient = (key: string, checked: boolean) =>
          updateItem('steps', step.key, {
            ingredientKeys: checked ? [...step.ingredientKeys, key] : step.ingredientKeys.filter((k) => k !== key),
          });
        return (
          <div key={step.key} className={styles.item}>
            <label className={forms.field}>
              <span className={forms.label}>{copy.stepText(n)}</span>
              <textarea
                className={forms.textarea}
                rows={3}
                maxLength={2000}
                value={step.text}
                onChange={(e) => updateItem('steps', step.key, { text: e.target.value })}
              />
            </label>
            <div className={styles.stepTypeRow} role="group" aria-label={`${copy.stepType} ${n}`}>
              {(['PREP', 'WAIT'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={styles.chip}
                  aria-pressed={step.type === type}
                  onClick={() => updateItem('steps', step.key, { type: type as StepType })}
                >
                  {t.stepTypes[type]}
                </button>
              ))}
            </div>
            <div className={forms.row}>
              <label className={forms.field}>
                <span className={forms.label}>{copy.min}</span>
                <input
                  className={forms.input}
                  inputMode="numeric"
                  value={step.min}
                  onChange={(e) => updateItem('steps', step.key, { min: e.target.value })}
                  aria-label={`${copy.min} ${n}`}
                />
              </label>
              <label className={forms.field}>
                <span className={forms.label}>{copy.max}</span>
                <input
                  className={forms.input}
                  inputMode="numeric"
                  value={step.max}
                  onChange={(e) => updateItem('steps', step.key, { max: e.target.value })}
                  aria-label={`${copy.max} ${n}`}
                />
              </label>
            </div>
            {namedIngredients.length > 0 && (
              <details className={styles.stepIngredients}>
                <summary>
                  {copy.stepIngredients} ({step.ingredientKeys.length})
                </summary>
                {namedIngredients.map((ingredient) => (
                  <label key={ingredient.key} className={forms.checkbox}>
                    <input
                      type="checkbox"
                      checked={step.ingredientKeys.includes(ingredient.key)}
                      onChange={(e) => toggleIngredient(ingredient.key, e.target.checked)}
                    />
                    {ingredient.name}
                  </label>
                ))}
              </details>
            )}
            <div className={styles.itemActions}>
              <span />
              <button type="button" className={styles.removeButton} onClick={() => removeItem('steps', step.key)}>
                {copy.remove}
              </button>
            </div>
          </div>
        );
      })}
      <div className={styles.addButton}>
        <Button variant="secondary" icon="add" block onClick={addStep}>
          {copy.addStep}
        </Button>
      </div>
    </>
  );
}
