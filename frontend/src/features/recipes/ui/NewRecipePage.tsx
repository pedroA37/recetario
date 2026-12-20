import { t } from '../../../i18n/es-AR.ts';
import { newId } from '../../../shared/ids.ts';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { emptyEditorState } from '../domain/editorModel.ts';
import { RecipeEditor } from './RecipeEditor.tsx';

export function NewRecipePage() {
  return (
    <main className={page.page}>
      <PageHeader title={t.editor.newTitle} backTo="/recetas" />
      <RecipeEditor initial={() => emptyEditorState(newId)} />
    </main>
  );
}
