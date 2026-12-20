import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { db } from '../../../shared/db/db.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { CookLogForm } from './CookLogForm.tsx';
import { CookLogHistory } from './CookLogHistory.tsx';

/** Bitácora de una receta (CU13): anotar cómo salió y ver las veces anteriores. */
export function CookLogPage() {
  const { id = '' } = useParams();
  const recipe = useLiveQuery(() => db.recipes.get(id), [id]);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <main className={page.page}>
      <PageHeader title={t.cookLog.title} backTo={`/recetas/${id}`} />
      {recipe && <p className={page.muted}>{recipe.name}</p>}
      {saved && <p role="status">{t.cookLog.saved}</p>}
      {adding ? (
        <CookLogForm
          recipeId={id}
          onSaved={() => {
            setAdding(false);
            setSaved(true);
          }}
          onSkip={() => setAdding(false)}
        />
      ) : (
        <Button icon="add" block onClick={() => setAdding(true)}>
          {t.cookLog.add}
        </Button>
      )}
      <CookLogHistory recipeId={id} />
    </main>
  );
}
