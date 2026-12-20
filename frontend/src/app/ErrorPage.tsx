import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { t } from '../i18n/es-AR.ts';
import { Button } from '../shared/ui/Button.tsx';
import page from '../shared/ui/Page.module.css';

/** Si una pantalla falla: mensaje claro y recargar. Los datos siguen guardados en el dispositivo. */
export function ErrorPage() {
  const error = useRouteError();
  useEffect(() => console.error('route', error), [error]);
  return (
    <main className={page.page}>
      <h1>{t.errorPage.title}</h1>
      <p>{t.errorPage.body}</p>
      <Button icon="refresh" onClick={() => window.location.reload()}>
        {t.errorPage.reload}
      </Button>
    </main>
  );
}
