import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { ApiError, OfflineError } from '../../../shared/api/httpClient.ts';
import { db } from '../../../shared/db/db.ts';
import { Button, IconButton } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession } from '../../account/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { formatDay } from '../../cooklog/index.ts';
import { syncEngine } from '../../sync/index.ts';
import { sharingApi, type CollaboratorRole, type CollaboratorsView } from '../data/sharingApi.ts';
import styles from './Sharing.module.css';

const copy = t.collaborators;

/** Colaboradores (CU19): el dueño invita, cambia roles y quita; un colaborador puede salir. */
export function CollaboratorsPage() {
  const [params] = useSearchParams();
  const user = useSession();
  const navigate = useNavigate();
  const cookbook = useLiveQuery(async () => {
    const wanted = await db.cookbooks.get(params.get('recetario') ?? (await cookbookRepository.currentId()) ?? '');
    // La colección base no tiene colaboradores: se usa el recetario propio.
    if (wanted && !wanted.isOfficial) return wanted;
    return (await db.cookbooks.get((await cookbookRepository.defaultId()) ?? '')) ?? null;
  }, [params]);
  const [view, setView] = useState<CollaboratorsView | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CollaboratorRole>('EDITOR');
  const [sent, setSent] = useState<{ email: string; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cookbookId = cookbook?.id;
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!user || !cookbookId) return;
    let cancelled = false;
    sharingApi
      .collaborators(cookbookId)
      .then((v) => !cancelled && setView(v))
      .catch((e: unknown) => !cancelled && setError(e instanceof OfflineError ? t.importing.offline : e instanceof ApiError ? e.message : t.importing.error));
    return () => {
      cancelled = true;
    };
  }, [user, cookbookId, revision]);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setRevision((r) => r + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.importing.offline);
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    if (!cookbookId) return;
    await act(async () => {
      const result = await sharingApi.invite(cookbookId, email.trim(), role);
      setSent({ email: result.email, link: result.link });
      setEmail('');
    });
  }

  async function leave() {
    if (!cookbookId || !user || !window.confirm(copy.leaveConfirm)) return;
    await act(() => sharingApi.remove(cookbookId, user.id));
    await syncEngine.run();
    await cookbookRepository.setCurrent((await cookbookRepository.ensureDefault()).id);
    navigate('/recetas', { replace: true });
  }

  if (cookbook === undefined) return null;
  const isOwner = view?.myRole === 'OWNER';

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/recetas/secciones" />
      {cookbook && <p className={styles.target}><strong>{cookbook.name}</strong></p>}
      {!user || !cookbook ? (
        <p>{copy.needsAccount}</p>
      ) : (
        <>
          {view && (
            <ul className={styles.list}>
              <li className={styles.row}>
                <div>
                  <strong>{view.owner.displayName}</strong>
                  {view.owner.email && <small>{view.owner.email}</small>}
                </div>
                <span>{copy.owner}</span>
              </li>
              {view.collaborators.map((c) => (
                <li key={c.userId} className={styles.row}>
                  <div>
                    <strong>{c.displayName}</strong>
                    {c.email && <small>{c.email}</small>}
                  </div>
                  {isOwner ? (
                    <>
                      <select
                        className={forms.select}
                        aria-label={copy.changeRole(c.displayName)}
                        value={c.role}
                        disabled={busy}
                        onChange={(e) => void act(() => sharingApi.changeRole(cookbook.id, c.userId, e.target.value as CollaboratorRole))}
                      >
                        <option value="EDITOR">{copy.roles.EDITOR}</option>
                        <option value="VIEWER">{copy.roles.VIEWER}</option>
                      </select>
                      <IconButton icon="delete" label={copy.remove(c.displayName)} disabled={busy} onClick={() => void act(() => sharingApi.remove(cookbook.id, c.userId))} />
                    </>
                  ) : (
                    <span>{copy.roles[c.role]}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {view && view.collaborators.length === 0 && <p className={page.muted}>{copy.none}</p>}

          {isOwner && (
            <>
              {view.invitations.length > 0 && (
                <>
                  <h2 className={page.sectionTitle}>{copy.pending}</h2>
                  <ul className={styles.list}>
                    {view.invitations.map((inv) => (
                      <li key={inv.id} className={styles.row}>
                        <div>
                          <strong>{inv.email}</strong>
                          <small>
                            {copy.roles[inv.role]} · {copy.expires(formatDay(inv.expiresAt.slice(0, 10)))}
                          </small>
                        </div>
                        <IconButton icon="close" label={copy.cancel(inv.email)} disabled={busy} onClick={() => void act(() => sharingApi.cancelInvitation(cookbook.id, inv.id))} />
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <h2 className={page.sectionTitle}>{copy.invite}</h2>
              <form className={styles.inviteForm} onSubmit={(e) => void invite(e)}>
                <label className={forms.field}>
                  <span className={forms.label}>{copy.email}</span>
                  <input className={forms.input} type="email" autoComplete="off" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <fieldset className={forms.field} style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend className={forms.label}>{copy.role}</legend>
                  {(['EDITOR', 'VIEWER'] as const).map((r) => (
                    <label key={r} className={forms.checkbox}>
                      <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />
                      <span>
                        <strong>{copy.roles[r]}</strong> — {copy.roleHints[r]}
                      </span>
                    </label>
                  ))}
                </fieldset>
                <Button type="submit" icon="person_add" block disabled={busy || !email.trim()}>
                  {copy.send}
                </Button>
              </form>
              {sent && (
                <div role="status" className={page.card}>
                  <p>{copy.sent(sent.email)}</p>
                  <input className={forms.input} readOnly value={sent.link} aria-label={copy.copyLink} onFocus={(e) => e.target.select()} />
                  <Button variant="secondary" icon="content_copy" onClick={() => void navigator.clipboard?.writeText(sent.link)}>
                    {copy.copyLink}
                  </Button>
                </div>
              )}
            </>
          )}

          {view && !isOwner && (
            <Button variant="danger" icon="logout" block disabled={busy} onClick={() => void leave()}>
              {copy.leave}
            </Button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className={forms.error}>
          {error}
        </p>
      )}
    </main>
  );
}
