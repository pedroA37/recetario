import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { db } from '../../../shared/db/db.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { downloadBlob } from '../../backup/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { createExporter, EXTENSIONS } from '../data/exporterFactory.ts';
import { EXPORT_STYLES, toExportRecipe, type ExportFormat, type ExportStyleId } from '../domain/exportModel.ts';
import styles from './ExportPage.module.css';

const copy = t.export;
type Scope = 'RECIPE' | 'SECTION' | 'COOKBOOK';

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'recetario';

/** Exportar a PDF o Word (CU18): receta, sección o recetario completo, en tres estilos. Funciona sin internet. */
export function ExportPage() {
  const [params] = useSearchParams();
  const recipeId = params.get('receta');
  const data = useLiveQuery(async () => {
    const recipe = recipeId ? await db.recipes.get(recipeId) : undefined;
    const cookbookId = recipe?.cookbookId ?? (await cookbookRepository.currentId());
    const cookbook = cookbookId ? await cookbookRepository.get(cookbookId) : undefined;
    const sections = cookbookId ? await cookbookRepository.sections(cookbookId) : [];
    const recipes = cookbookId ? await db.recipes.where('cookbookId').equals(cookbookId).toArray() : [];
    return { recipe, cookbook, sections, recipes: recipes.sort((a, b) => a.name.localeCompare(b.name, 'es')) };
  }, [recipeId]);
  const [scope, setScope] = useState<Scope>(recipeId ? 'RECIPE' : 'COOKBOOK');
  const [sectionId, setSectionId] = useState('');
  const [format, setFormat] = useState<ExportFormat>('PDF');
  const [style, setStyle] = useState<ExportStyleId>('RUSTIC');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (!data) return null;
  const { recipe, cookbook, sections, recipes } = data;
  const section = sections.find((s) => s.id === (sectionId || sections[0]?.id));

  async function download() {
    const chosen = scope === 'RECIPE' && recipe ? [recipe] : scope === 'SECTION' && section ? recipes.filter((r) => r.sectionId === section.id) : recipes;
    const title = scope === 'RECIPE' && recipe ? recipe.name : scope === 'SECTION' && section ? section.name : (cookbook?.name ?? t.recipes.title);
    setBusy(true);
    setError(false);
    try {
      const blob = await createExporter(format).export(
        { title, subtitle: scope === 'SECTION' ? (cookbook?.name ?? null) : null, withCoverAndIndex: scope === 'COOKBOOK', recipes: chosen.map(toExportRecipe) },
        EXPORT_STYLES[style],
      );
      downloadBlob(blob, `${slug(title)}.${EXTENSIONS[format]}`);
    } catch (e) {
      console.error('export', e);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const option = <T extends string>(name: string, value: T, current: T, set: (v: T) => void, label: string, disabled = false) => (
    <label className={styles.option}>
      <input type="radio" name={name} value={value} checked={current === value} disabled={disabled} onChange={() => set(value)} />
      {label}
    </label>
  );

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo={recipe ? `/recetas/${recipe.id}` : '/recetas'} />

      <fieldset className={styles.group}>
        <legend>{copy.what}</legend>
        {recipe && option('scope', 'RECIPE', scope, setScope, `${copy.recipe}: ${recipe.name}`)}
        {option('scope', 'SECTION', scope, setScope, copy.section, sections.length === 0)}
        {scope === 'SECTION' && sections.length > 0 && (
          <select className={forms.select} aria-label={t.cookbooks.sectionLabel} value={section?.id ?? ''} onChange={(e) => setSectionId(e.target.value)}>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {option('scope', 'COOKBOOK', scope, setScope, `${copy.cookbook} (${t.recipes.count(recipes.length)})`)}
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{copy.format}</legend>
        <div className={styles.row}>
          {option('format', 'PDF', format, setFormat, copy.pdf)}
          {option('format', 'WORD', format, setFormat, copy.word)}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{copy.style}</legend>
        <div className={styles.styles}>
          {(Object.keys(EXPORT_STYLES) as ExportStyleId[]).map((id) => (
            <label key={id} className={styles.styleCard} data-style={id}>
              <input type="radio" name="style" value={id} checked={style === id} onChange={() => setStyle(id)} />
              <span className={styles.preview} style={{ background: EXPORT_STYLES[id].page ?? '#fff', color: EXPORT_STYLES[id].accent }}>
                Aa
              </span>
              {copy.styles[id]}
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className={forms.error}>
          {copy.error}
        </p>
      )}
      <div className={page.stickyBar}>
        <Button icon="download" block disabled={busy || (scope === 'SECTION' && !section)} onClick={() => void download()}>
          {busy ? copy.working : copy.download}
        </Button>
      </div>
    </main>
  );
}
