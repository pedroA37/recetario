import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { ApiError, OfflineError } from '../../../shared/api/httpClient.ts';
import { appUrl } from '../../../shared/appUrl.ts';
import { db } from '../../../shared/db/db.ts';
import { shareLink, shareText } from '../../../shared/share/shareAdapter.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession, withReturn } from '../../account/index.ts';
import { sharingApi, type ShareLink, type ShareTarget } from '../data/sharingApi.ts';
import styles from './Sharing.module.css';

const copy = t.share;

/** Compartir (CU17): link de solo lectura de una receta, sección o recetario, que se puede desactivar. */
export function SharePage() {
  const [params] = useSearchParams();
  const type = (['RECIPE', 'SECTION', 'COOKBOOK'] as const).find((v) => v === params.get('tipo')) ?? 'RECIPE';
  const id = params.get('id') ?? '';
  const user = useSession();
  const target = useLiveQuery(async () => {
    if (type === 'RECIPE') {
      const recipe = await db.recipes.get(id);
      return recipe ? { title: recipe.name, cookbookId: recipe.cookbookId, back: `/recetas/${id}` } : null;
    }
    if (type === 'SECTION') {
      const section = await db.sections.get(id);
      return section ? { title: section.name, cookbookId: section.cookbookId, back: '/recetas/secciones' } : null;
    }
    const cookbook = await db.cookbooks.get(id);
    return cookbook ? { title: cookbook.name, cookbookId: cookbook.id, back: '/recetas' } : null;
  }, [type, id]);
  const isOwner = useLiveQuery(async () => (target ? (await db.cookbooks.get(target.cookbookId))?.role === 'OWNER' : false), [target]);
  const [link, setLink] = useState<ShareLink | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !id) return;
    let cancelled = false;
    sharingApi
      .links(id)
      .then((links) => !cancelled && setLink(links.find((l) => l.active) ?? links.at(-1) ?? null))
      .catch(() => !cancelled && setLink(null));
    return () => {
      cancelled = true;
    };
  }, [user, id]);

  async function run(action: () => Promise<ShareLink>) {
    setBusy(true);
    setMessage(null);
    try {
      setLink(await action());
    } catch (e) {
      setMessage(e instanceof OfflineError ? t.importing.offline : e instanceof ApiError ? e.message : t.importing.error);
    } finally {
      setBusy(false);
    }
  }

  if (target === undefined) return null;
  const url = link ? appUrl(`/s/${link.token}`) : '';

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo={target?.back ?? '/recetas'} />
      {target && (
        <p className={styles.target}>
          <span>{copy.targets[type]}</span>
          <strong>{target.title}</strong>
        </p>
      )}

      <section className={page.card}>
        <h2 className={page.sectionTitle}>{copy.linkTitle}</h2>
        <p className={page.muted}>{copy.linkHint}</p>
        {!user ? (
          <>
            <p>{copy.needsAccount}</p>
            <ButtonLink to={withReturn('/ingresar', `/compartir?tipo=${type}&id=${id}`)} block>
              {t.account.loginTitle}
            </ButtonLink>
          </>
        ) : link?.active ? (
          <>
            <input className={forms.input} readOnly value={url} aria-label={copy.linkTitle} onFocus={(e) => e.target.select()} />
            <p className={styles.status}>{copy.active}</p>
            <div className={styles.actions}>
              <Button
                icon="content_copy"
                onClick={() =>
                  void navigator.clipboard?.writeText(url).then(
                    () => setMessage(copy.copied),
                    () => setMessage(null),
                  )
                }
              >
                {copy.copy}
              </Button>
              <Button
                variant="secondary"
                icon="share"
                onClick={() => void (typeof navigator.share === 'function' ? shareLink(url, target?.title ?? '') : shareText(`${copy.shareText(target?.title ?? '')}: ${url}`))}
              >
                {copy.send}
              </Button>
              <Button variant="danger" icon="link_off" disabled={busy} onClick={() => void run(() => sharingApi.setActive(link.id, false))}>
                {copy.deactivate}
              </Button>
            </div>
          </>
        ) : (
          <>
            {link && !link.active && <p className={styles.status}>{copy.inactive}</p>}
            <Button
              icon="link"
              block
              disabled={busy || link === undefined || !target}
              onClick={() => void run(() => (link ? sharingApi.setActive(link.id, true) : sharingApi.createLink(type as ShareTarget, id)))}
            >
              {link ? copy.activate : copy.create}
            </Button>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </section>

      <div className={styles.more}>
        {isOwner && (
          <ButtonLink to={`/recetas/colaboradores?recetario=${target?.cookbookId ?? ''}`} variant="secondary" icon="person_add" block>
            {copy.collaborators}
          </ButtonLink>
        )}
        <ButtonLink to={type === 'RECIPE' ? `/exportar?receta=${id}` : '/exportar'} variant="secondary" icon="description" block>
          {copy.exportInstead}
        </ButtonLink>
      </div>
    </main>
  );
}
