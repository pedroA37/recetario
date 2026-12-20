import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { ButtonLink } from '../../../shared/ui/Button.tsx';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { cookingSessionStore } from '../data/cookingSessionStore.ts';

/** Pestaña "Cocinar": lleva a la última receta en curso (ESPECIFICACION.md §10). */
export function CookTabPage() {
  const snapshot = useLiveQuery(() => cookingSessionStore.load(), [], undefined);
  if (snapshot === undefined) return null;
  if (snapshot) return <Navigate to={`/cocinar/${snapshot.recipeId}`} replace />;
  return (
    <main className={page.page}>
      <PageHeader title={t.nav.cook} />
      <p>{t.cooking.noSession}</p>
      <p className={page.muted}>{t.cooking.noSessionHint}</p>
      <ButtonLink to="/recetas">{t.cooking.goToRecipes}</ButtonLink>
    </main>
  );
}
