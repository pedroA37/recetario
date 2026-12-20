import type { RecipeDraft } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { api, ApiError, OfflineError } from '../../../shared/api/httpClient.ts';
import { newId } from '../../../shared/ids.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { useSession, withReturn } from '../../account/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { draftToEditorState, recipeRepository } from '../../recipes/index.ts';
import styles from './ImportWordPage.module.css';

const copy = t.importing;

/** CU07: el servidor separa el .docx en recetas; acá se eligen cuáles guardar y en qué sección. */
export function ImportWordPage() {
  const user = useSession();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<RecipeDraft[] | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [sectionId, setSectionId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = useLiveQuery(async () => {
    const current = await cookbookRepository.get((await cookbookRepository.currentId()) ?? '');
    const cookbook = cookbookRepository.canEdit(current) ? current : await cookbookRepository.get((await cookbookRepository.defaultId()) ?? '');
    return cookbook ? { cookbook, sections: await cookbookRepository.sections(cookbook.id) } : null;
  }, []);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await api<{ drafts: RecipeDraft[] }>('/import/word', { method: 'POST', body: form });
      setDrafts(result.drafts);
      setChosen(new Set(result.drafts.map((_, i) => i)));
    } catch (e) {
      setError(e instanceof OfflineError ? copy.offline : e instanceof ApiError ? e.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!drafts || !target) return;
    setBusy(true);
    const skipped: string[] = [];
    for (const index of [...chosen].sort((a, b) => a - b)) {
      const draft = drafts[index]!;
      try {
        const recipe = await recipeRepository.create(draftToEditorState({ ...draft, name: draft.name || copy.untitled }, newId), target.cookbook.id);
        if (sectionId) await recipeRepository.moveToSection(recipe.id, sectionId);
      } catch {
        skipped.push(draft.name || copy.untitled);
      }
    }
    setBusy(false);
    if (skipped.length) setError(copy.wordSkipped(skipped.join(', ')));
    else navigate('/recetas', { replace: true });
  }

  if (!user) {
    return (
      <main className={page.page}>
        <PageHeader title={copy.wordTitle} backTo="/recetas" />
        <p>{copy.needsAccount}</p>
        <ButtonLink to={withReturn('/ingresar', '/recetas/importar-word')} block>
          {t.account.loginTitle}
        </ButtonLink>
      </main>
    );
  }

  return (
    <main className={page.page}>
      <PageHeader title={copy.wordTitle} backTo="/recetas" />
      <p className={page.muted}>{copy.wordHint}</p>
      <input
        ref={fileRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = '';
        }}
      />
      <Button variant="secondary" icon="upload_file" block disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy && !drafts ? copy.working : copy.wordPick}
      </Button>
      {error && (
        <p role="alert" className={forms.error}>
          {error}
        </p>
      )}

      {drafts && (
        <>
          <h2 className={page.sectionTitle}>{copy.wordFound(drafts.length)}</h2>
          <ul className={styles.list}>
            {drafts.map((draft, i) => (
              <li key={i}>
                <label className={styles.item}>
                  <input
                    type="checkbox"
                    checked={chosen.has(i)}
                    onChange={() =>
                      setChosen((prev) => {
                        const next = new Set(prev);
                        if (next.has(i)) next.delete(i);
                        else next.add(i);
                        return next;
                      })
                    }
                  />
                  <span>
                    <strong>{draft.name || copy.untitled}</strong>
                    <small>{copy.ingredientsSteps(draft.ingredients.length, draft.steps.length)}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {target && target.sections.length > 0 && (
            <label className={forms.field}>
              <span className={forms.label}>{copy.sectionLabel}</span>
              <select className={forms.select} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                <option value="">{t.cookbooks.noSection}</option>
                {target.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className={page.stickyBar}>
            <Button icon="check" block disabled={busy || chosen.size === 0} onClick={() => void save()}>
              {copy.wordSave(chosen.size)}
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
