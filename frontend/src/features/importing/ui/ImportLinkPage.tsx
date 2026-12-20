import type { RecipeDraft } from '@recetario/domain';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { api, ApiError, OfflineError } from '../../../shared/api/httpClient.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession, withReturn } from '../../account/index.ts';
import { draftStore } from '../../recipes/index.ts';

const copy = t.importing;

/** CU06: el servidor lee el link (schema.org/Recipe) y devuelve un borrador para revisar. */
export function ImportLinkPage() {
  const user = useSession();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; paste: boolean } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { drafts } = await api<{ drafts: RecipeDraft[] }>('/import/link', { method: 'POST', body: { url: url.trim() } });
      if (drafts[0]) {
        draftStore.save(drafts[0]);
        navigate('/recetas/revisar');
      }
    } catch (e) {
      if (e instanceof OfflineError) setError({ message: copy.offline, paste: false });
      else if (e instanceof ApiError) setError({ message: e.message, paste: e.code === 'IMPORT_NO_RECIPE' || e.code === 'IMPORT_FETCH_FAILED' });
      else setError({ message: copy.error, paste: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={page.page}>
      <PageHeader title={copy.linkTitle} backTo="/recetas" />
      <p className={page.muted}>{copy.linkHint}</p>
      {!user ? (
        <>
          <p>{copy.needsAccount}</p>
          <ButtonLink to={withReturn('/ingresar', '/recetas/importar-link')} block>
            {t.account.loginTitle}
          </ButtonLink>
        </>
      ) : (
        <form onSubmit={(e) => void submit(e)}>
          <label className={forms.field}>
            <span className={forms.label}>{copy.linkLabel}</span>
            <input className={forms.input} type="url" inputMode="url" required maxLength={2000} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          {error && (
            <div role="alert" className={forms.error}>
              <p>{error.message}</p>
              {error.paste && (
                <ButtonLink to="/recetas/pegar" variant="secondary" icon="content_paste">
                  {copy.pasteInstead}
                </ButtonLink>
              )}
            </div>
          )}
          <div className={page.stickyBar}>
            <Button type="submit" icon="link" block disabled={busy || !url.trim()}>
              {busy ? copy.working : copy.linkSubmit}
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}
