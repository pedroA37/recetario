import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { db } from '../../../shared/db/db.ts';
import { Button, ButtonLink, IconButton, IconLink } from '../../../shared/ui/Button.tsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { cookbookRepository } from '../data/cookbookRepository.ts';
import type { Section } from '../domain/cookbook.ts';
import styles from './SectionsPage.module.css';

const copy = t.cookbooks;

/** Gestionar recetario y secciones (CU09). */
export function SectionsPage() {
  const data = useLiveQuery(async () => {
    const id = await cookbookRepository.currentId();
    const cookbook = id ? await cookbookRepository.get(id) : undefined;
    const sections = id ? await cookbookRepository.sections(id) : [];
    const counts = new Map<string, number>();
    if (id) {
      for (const recipe of await db.recipes.where('cookbookId').equals(id).toArray()) {
        if (recipe.sectionId) counts.set(recipe.sectionId, (counts.get(recipe.sectionId) ?? 0) + 1);
      }
    }
    return { cookbook, sections, counts };
  }, []);
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState<Section | null>(null);

  if (!data?.cookbook) return null;
  const { cookbook, sections, counts } = data;
  const isOwner = cookbook.role === 'OWNER' || cookbook.role === null;

  function move(index: number, delta: number) {
    const ids = sections.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(index + delta, 0, moved);
    void cookbookRepository.reorderSections(cookbook!.id, ids);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    await cookbookRepository.addSection(cookbook!.id, newName);
    setNewName('');
  }

  const deletingCount = deleting ? (counts.get(deleting.id) ?? 0) : 0;

  return (
    <main className={page.page}>
      <PageHeader title={copy.manageTitle} backTo="/recetas" />

      {isOwner && <CookbookName key={cookbook.name} id={cookbook.id} name={cookbook.name} />}

      <h2 className={page.sectionTitle}>{copy.sectionsTitle}</h2>
      <ul className={styles.list}>
        {sections.map((section, index) => (
          <li key={section.id} className={styles.item}>
            <input
              className={forms.input}
              aria-label={copy.renameSection(section.name)}
              defaultValue={section.name}
              maxLength={120}
              onBlur={(e) => {
                if (e.target.value.trim() && e.target.value.trim() !== section.name) void cookbookRepository.renameSection(section.id, e.target.value);
              }}
            />
            <span className={styles.count}>({counts.get(section.id) ?? 0})</span>
            <IconButton icon="arrow_back" label={copy.moveUp(section.name)} disabled={index === 0} onClick={() => move(index, -1)} className={styles.up} />
            <IconButton icon="arrow_forward" label={copy.moveDown(section.name)} disabled={index === sections.length - 1} onClick={() => move(index, 1)} className={styles.down} />
            <IconLink to={`/compartir?tipo=SECTION&id=${section.id}`} icon="share" label={copy.shareSection(section.name)} />
            <IconButton icon="delete" label={copy.deleteSection(section.name)} onClick={() => setDeleting(section)} />
          </li>
        ))}
      </ul>

      <form onSubmit={(e) => void add(e)} className={styles.add}>
        <input className={forms.input} aria-label={copy.newSection} placeholder={copy.newSection} value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />
        <Button type="submit" variant="secondary" icon="add">
          {copy.addSection}
        </Button>
      </form>

      <div className={styles.links}>
        <ButtonLink to={`/compartir?tipo=COOKBOOK&id=${cookbook.id}`} variant="secondary" icon="share" block>
          {copy.shareCookbook}
        </ButtonLink>
        <ButtonLink to={`/recetas/colaboradores?recetario=${cookbook.id}`} variant="secondary" icon="group" block>
          {t.collaborators.title}
        </ButtonLink>
      </div>

      {deleting && (
        <ConfirmDialog
          title={copy.deleteSectionTitle(deleting.name)}
          confirmLabel={deletingCount > 0 ? copy.keepRecipes : copy.confirmDelete}
          cancelLabel={copy.cancel}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            void cookbookRepository.removeSection(deleting.id, false);
            setDeleting(null);
          }}
        >
          <p>{deletingCount > 0 ? copy.deleteSectionBody(deletingCount) : copy.deleteSectionEmpty}</p>
          {deletingCount > 0 && (
            <Button
              variant="danger"
              block
              onClick={() => {
                void cookbookRepository.removeSection(deleting.id, true);
                setDeleting(null);
              }}
            >
              {copy.deleteRecipes}
            </Button>
          )}
        </ConfirmDialog>
      )}
    </main>
  );
}

function CookbookName({ id, name }: { id: string; name: string }) {
  const [value, setValue] = useState(name);
  return (
    <form
      className={styles.add}
      onSubmit={(e) => {
        e.preventDefault();
        void cookbookRepository.rename(id, value);
      }}
    >
      <label className={forms.field}>
        <span className={forms.label}>{copy.nameLabel}</span>
        <input className={forms.input} value={value} maxLength={120} onChange={(e) => setValue(e.target.value)} />
      </label>
      <Button type="submit" variant="secondary" disabled={!value.trim() || value.trim() === name}>
        {copy.rename}
      </Button>
    </form>
  );
}
