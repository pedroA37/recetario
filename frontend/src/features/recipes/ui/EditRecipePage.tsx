import { useLiveQuery } from 'dexie-react-hooks';
import { useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { recipeRepository } from '../data/recipeRepository.ts';
import { recipeToEditorState } from '../domain/editorModel.ts';
import { RecipeEditor } from './RecipeEditor.tsx';

/** Editar receta (CU04): funciona sin internet; queda guardado cuándo se editó. */
export function EditRecipePage() {
  const { id = '' } = useParams();
  const recipe = useLiveQuery(() => recipeRepository.get(id), [id], null);

  if (recipe === null) return null;
  return (
    <main className={page.page}>
      <PageHeader title={recipe ? t.recipes.editTitle : t.recipes.notFound} backTo={recipe ? `/recetas/${id}` : '/recetas'} />
      {recipe && <RecipeEditor key={recipe.id} initial={() => recipeToEditorState(recipe)} save={(state) => recipeRepository.update(id, state)} />}
    </main>
  );
}
