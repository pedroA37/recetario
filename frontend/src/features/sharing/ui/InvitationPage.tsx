import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { ApiError } from '../../../shared/api/httpClient.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession, withReturn } from '../../account/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { syncEngine } from '../../sync/index.ts';
import { sharingApi, type InvitationPreview } from '../data/sharingApi.ts';

const copy = t.invitation;

/** Aceptar una invitación (CU19). Sin cuenta: se registra o ingresa y vuelve acá. */
export function InvitationPage() {
  const { token = '' } = useParams();
  const user = useSession();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<InvitationPreview | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    sharingApi
      .previewInvitation(token)
      .then((p) => !cancelled && setPreview(p))
      .catch(() => !cancelled && setPreview(null));
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const { cookbookId } = await sharingApi.accept(token);
      await syncEngine.run();
      await cookbookRepository.setCurrent(cookbookId);
      navigate('/recetas', { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.importing.offline);
      setBusy(false);
    }
  }

  const back = `/invitacion/${token}`;
  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/recetas" />
      {preview === undefined && <p role="status">{t.shared.loading}</p>}
      {preview === null && <p>{copy.unavailable}</p>}
      {preview && (
        <section className={page.card}>
          <p>{copy.body(preview.ownerName, preview.cookbookName, copy.roles[preview.role] ?? '')}</p>
          {preview.expired ? (
            <p role="alert" className={forms.error}>
              {copy.expired}
            </p>
          ) : user ? (
            <Button icon="check" block disabled={busy} onClick={() => void accept()}>
              {copy.accept}
            </Button>
          ) : (
            <>
              <p className={page.muted}>{copy.signIn}</p>
              <div style={{ display: 'grid', gap: 'var(--space-sm)' }}>
                <ButtonLink to={withReturn('/registro', back)} block>
                  {t.account.registerTitle}
                </ButtonLink>
                <ButtonLink to={withReturn('/ingresar', back)} variant="secondary" block>
                  {t.account.loginTitle}
                </ButtonLink>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className={forms.error}>
              {error}
            </p>
          )}
        </section>
      )}
    </main>
  );
}
