import { formatMinutes, recipeTimes, type Recipe } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { ingredientRepository } from '../data/ingredientRepository.ts';
import { recipeRepository, RecipeValidationFailed } from '../data/recipeRepository.ts';
import { parseNumber, type EditorState } from '../domain/editorModel.ts';
import { DetailsEditor, StoryEditor, TipsEditor } from './DetailsEditor.tsx';
import { IngredientsEditor } from './IngredientsEditor.tsx';
import { PhotoField } from './PhotoField.tsx';
import { StepsEditor } from './StepsEditor.tsx';
import styles from './RecipeEditor.module.css';
import { useEditorState } from './useEditorState.ts';

const copy = t.editor;
type ErrorCode = keyof typeof copy.errors;

interface Props {
  initial: () => EditorState;
  /** Guarda y devuelve la receta guardada. Por defecto crea una receta nueva en "Mi recetario". */
  save?: (state: EditorState) => Promise<Recipe>;
  /** Se llama después de guardar bien (p. ej. para borrar el borrador). */
  onSaved?: () => void;
}

/** Crea en el recetario que se está mirando si se puede editar; si no, en "Mi recetario". */
async function createInDefaultCookbook(state: EditorState): Promise<Recipe> {
  const fallback = await cookbookRepository.ensureDefault();
  const currentId = await cookbookRepository.currentId();
  const current = currentId ? await cookbookRepository.get(currentId) : undefined;
  return recipeRepository.create(state, current && cookbookRepository.canEdit(current) ? current.id : fallback.id);
}

/** Formulario de receta: carga manual y revisión de borradores (CU03). */
export function RecipeEditor({ initial, save = createInDefaultCookbook, onSaved }: Props) {
  const editor = useEditorState(initial);
  const { state, set } = editor;
  const navigate = useNavigate();
  const [errors, setErrors] = useState<readonly ErrorCode[]>([]);
  const [saving, setSaving] = useState(false);

  const catalogNames = useLiveQuery(async () => (await ingredientRepository.all()).map((i) => i.name).sort((a, b) => a.localeCompare(b, 'es')), [], []);
  const baseRecipes = useLiveQuery(async () => (await recipeRepository.all()).map((r) => ({ id: r.id, name: r.name })), [], []);

  const times = recipeTimes(
    state.steps.map((s) => ({ type: s.type, durationMinMinutes: parseNumber(s.min), durationMaxMinutes: parseNumber(s.max) })),
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors([]);
    try {
      const recipe = await save(state);
      onSaved?.();
      navigate(`/recetas/${recipe.id}`, { replace: true });
    } catch (error) {
      if (error instanceof RecipeValidationFailed) setErrors(error.errors);
      else throw error;
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label className={forms.field}>
        <span className={forms.label}>{copy.name}</span>
        <input className={forms.input} value={state.name} maxLength={120} placeholder={copy.namePlaceholder} onChange={(e) => set('name', e.target.value)} />
      </label>
      <PhotoField value={state.photoUrl} onChange={(url) => set('photoUrl', url)} />

      {times.totalMinutes > 0 && (
        <p className={styles.times} aria-label={copy.times}>
          <Icon name="schedule" size="md" />
          {times.showWait && (
            <>
              <span>
                {t.recipes.prep} {formatMinutes(times.prepMinutes)}
              </span>
              <span>
                {t.recipes.wait} {formatMinutes(times.waitMinutes)}
              </span>
            </>
          )}
          <span>
            {t.recipes.total} {formatMinutes(times.totalMinutes)}
          </span>
        </p>
      )}

      <details className={styles.block} open>
        <summary>{copy.ingredients}</summary>
        <div className={styles.blockBody}>
          <IngredientsEditor editor={editor} catalogNames={catalogNames} baseRecipes={baseRecipes} />
        </div>
      </details>

      <details className={styles.block} open>
        <summary>{copy.steps}</summary>
        <div className={styles.blockBody}>
          <StepsEditor editor={editor} />
        </div>
      </details>

      <details className={styles.block}>
        <summary>{copy.details}</summary>
        <div className={styles.blockBody}>
          <DetailsEditor editor={editor} />
        </div>
      </details>

      <details className={styles.block}>
        <summary>{copy.tips}</summary>
        <div className={styles.blockBody}>
          <TipsEditor editor={editor} />
        </div>
      </details>

      <details className={styles.block}>
        <summary>{copy.storyAndSource}</summary>
        <div className={styles.blockBody}>
          <StoryEditor editor={editor} />
        </div>
      </details>

      <div className={page.stickyBar}>
        {errors.length > 0 && (
          <div role="alert">
            {errors.map((code) => (
              <p key={code} className={forms.error}>
                {copy.errors[code]}
              </p>
            ))}
          </div>
        )}
        <Button type="submit" disabled={saving} icon="check" block>
          {saving ? copy.saving : copy.save}
        </Button>
      </div>
    </form>
  );
}
