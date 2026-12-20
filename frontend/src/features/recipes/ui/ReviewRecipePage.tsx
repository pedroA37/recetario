import { Navigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { newId } from '../../../shared/ids.ts';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { draftStore } from '../data/draftStore.ts';
import { draftToEditorState } from '../domain/editorModel.ts';
import { RecipeEditor } from './RecipeEditor.tsx';

/** Revisión del borrador que viene de "Pegar texto" o "Dictar" (y más adelante de los importadores). */
export function ReviewRecipePage() {
  const draft = draftStore.load();
  if (!draft) return <Navigate to="/recetas/nueva" replace />;
  return (
    <main className={page.page}>
      <PageHeader title={t.editor.reviewTitle} backTo="/recetas" />
      <p className={page.muted}>{t.editor.reviewHint}</p>
      <RecipeEditor initial={() => draftToEditorState(draft, newId)} onSaved={() => draftStore.clear()} />
    </main>
  );
}
