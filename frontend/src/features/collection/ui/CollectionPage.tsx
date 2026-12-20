import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { db } from '../../../shared/db/db.ts';
import { ButtonLink } from '../../../shared/ui/Button.tsx';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession } from '../../account/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { syncEngine } from '../../sync/index.ts';

const copy = t.collection;

/**
 * Colección base (CU08): es un recetario oficial de solo lectura que llega con la sincronización.
 * Esta pantalla lo elige como recetario actual y muestra el listado de siempre.
 */
export function CollectionPage() {
  const user = useSession();
  const official = useLiveQuery(() => db.cookbooks.filter((c) => c.isOfficial).first(), []);
  const [ready, setReady] = useState(false);
  const offline = !navigator.onLine;

  useEffect(() => {
    if (user && official === undefined && navigator.onLine) void syncEngine.run();
  }, [user, official]);

  useEffect(() => {
    if (official) void cookbookRepository.setCurrent(official.id).then(() => setReady(true));
  }, [official]);

  if (official && ready) return <Navigate to="/recetas" replace />;

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/recetas" />
      <p>{copy.intro}</p>
      {!user ? (
        <>
          <p className={page.muted}>{copy.signIn}</p>
          <ButtonLink to="/ingresar" block>
            {t.account.loginTitle}
          </ButtonLink>
        </>
      ) : (
        <p role="status" className={page.muted}>
          {offline ? copy.offline : copy.loading}
        </p>
      )}
    </main>
  );
}
