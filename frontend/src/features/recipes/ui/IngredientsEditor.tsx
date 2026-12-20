import { UNITS, type Unit } from '@recetario/domain';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import type { EditorApi } from './useEditorState.ts';
import styles from './RecipeEditor.module.css';

const copy = t.editor;

interface Props {
  editor: EditorApi;
  catalogNames: readonly string[];
  baseRecipes: readonly { id: string; name: string }[];
}

export function IngredientsEditor({ editor, catalogNames, baseRecipes }: Props) {
  const { state, updateItem, removeItem, addIngredient } = editor;
  return (
    <>
      <datalist id="catalog-ingredients">
        {catalogNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {state.ingredients.map((item, index) => {
        const n = index + 1;
        return (
          <div key={item.key} className={item.uncertain ? `${styles.item} ${styles.uncertain}` : styles.item}>
            {item.uncertain && <p className={styles.uncertainLabel}>{copy.uncertain}</p>}
            <div className={forms.row}>
              <label className={`${forms.field} ${styles.amount}`}>
                <span className={forms.label}>{copy.amount}</span>
                <input
                  className={forms.input}
                  inputMode="decimal"
                  value={item.amount}
                  disabled={item.unit === 'TO_TASTE'}
                  onChange={(e) => updateItem('ingredients', item.key, { amount: e.target.value, uncertain: false })}
                  aria-label={`${copy.amount} ${n}`}
                />
              </label>
              <label className={`${forms.field} ${styles.unit}`}>
                <span className={forms.label}>{copy.unit}</span>
                <select
                  className={forms.select}
                  value={item.unit}
                  onChange={(e) => updateItem('ingredients', item.key, { unit: e.target.value as Unit, uncertain: false })}
                  aria-label={`${copy.unit} ${n}`}
                >
                  {UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {t.unitOptions[unit]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {item.kind === 'SUB_RECIPE' ? (
              <label className={forms.field}>
                <span className={forms.label}>{copy.chooseBaseRecipe}</span>
                <select
                  className={forms.select}
                  value={item.subRecipeId ?? ''}
                  onChange={(e) => {
                    const recipe = baseRecipes.find((r) => r.id === e.target.value);
                    updateItem('ingredients', item.key, { subRecipeId: recipe?.id ?? null, name: recipe?.name ?? '' });
                  }}
                  aria-label={`${copy.chooseBaseRecipe} ${n}`}
                >
                  <option value="">—</option>
                  {baseRecipes.map((recipe) => (
                    <option key={recipe.id} value={recipe.id}>
                      {recipe.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className={forms.field}>
                <span className={forms.label}>{copy.ingredientName}</span>
                <input
                  className={forms.input}
                  list="catalog-ingredients"
                  value={item.name}
                  onChange={(e) => updateItem('ingredients', item.key, { name: e.target.value, uncertain: false })}
                  aria-label={`${copy.ingredientName} ${n}`}
                />
              </label>
            )}

            <label className={forms.field}>
              <span className={forms.label}>{copy.note}</span>
              <input
                className={forms.input}
                value={item.note}
                placeholder={copy.notePlaceholder}
                maxLength={2000}
                onChange={(e) => updateItem('ingredients', item.key, { note: e.target.value })}
                aria-label={`${copy.note} ${n}`}
              />
            </label>

            <div className={styles.itemActions}>
              {item.kind === 'SIMPLE' ? (
                baseRecipes.length > 0 && (
                  <button type="button" className={styles.linkButton} onClick={() => updateItem('ingredients', item.key, { kind: 'SUB_RECIPE', name: '', subRecipeId: null })}>
                    {copy.useBaseRecipe}
                  </button>
                )
              ) : (
                <button type="button" className={styles.linkButton} onClick={() => updateItem('ingredients', item.key, { kind: 'SIMPLE', name: '', subRecipeId: null })}>
                  {copy.useCatalog}
                </button>
              )}
              <button type="button" className={styles.removeButton} onClick={() => removeItem('ingredients', item.key)}>
                {copy.remove}
              </button>
            </div>
          </div>
        );
      })}
      <div className={styles.addButton}>
        <Button variant="secondary" icon="add" block onClick={addIngredient}>
          {copy.addIngredient}
        </Button>
      </div>
    </>
  );
}
