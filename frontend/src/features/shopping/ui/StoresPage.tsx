import { STORE_CATEGORIES, type Store, type StoreCategory } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { newId } from '../../../shared/ids.ts';
import { Button, IconButton } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import page from '../../../shared/ui/Page.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import { storeRepository } from '../data/shoppingRepository.ts';
import styles from './StoresPage.module.css';

const copy = t.stores;

/** Mis comercios (Stitch 12, CU15): nombre y categorías en el orden en que se recorre el local. */
export function StoresPage() {
  const stored = useLiveQuery(() => storeRepository.all(), []);
  if (!stored) return null;
  return <StoresEditor key={stored.map((s) => s.id).join()} initial={stored} />;
}

function StoresEditor({ initial }: { initial: Store[] }) {
  const [stores, setStores] = useState<Store[]>(initial);
  const [saved, setSaved] = useState(false);

  const update = (next: Store[]) => {
    setStores(next);
    setSaved(false);
  };
  const patch = (id: string, changes: Partial<Store>) => update(stores.map((s) => (s.id === id ? { ...s, ...changes } : s)));
  const moveStore = (index: number, delta: number) => {
    const next = [...stores];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index + delta, 0, moved);
    update(next);
  };
  const toggleCategory = (store: Store, category: StoreCategory) =>
    patch(store.id, { categories: store.categories.includes(category) ? store.categories.filter((c) => c !== category) : [...store.categories, category] });
  const moveCategory = (store: Store, index: number, delta: number) => {
    const next = [...store.categories];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index + delta, 0, moved);
    patch(store.id, { categories: next });
  };

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/compras" />
      <p className={page.muted}>{copy.hint}</p>
      {stores.length === 0 && <p className={styles.empty}>{copy.empty}</p>}

      {stores.map((store, index) => (
        <section key={store.id} className={styles.store}>
          <div className={styles.storeHeader}>
            <input
              className={forms.input}
              aria-label={copy.name}
              placeholder={copy.namePlaceholder}
              value={store.name}
              maxLength={80}
              onChange={(e) => patch(store.id, { name: e.target.value })}
            />
            <IconButton icon="arrow_back" className={styles.rotate} label={copy.moveUp(store.name)} disabled={index === 0} onClick={() => moveStore(index, -1)} />
            <IconButton icon="arrow_forward" className={styles.rotate} label={copy.moveDown(store.name)} disabled={index === stores.length - 1} onClick={() => moveStore(index, 1)} />
            <IconButton icon="delete" label={copy.remove(store.name)} onClick={() => update(stores.filter((s) => s.id !== store.id))} />
          </div>
          <p className={styles.label}>{copy.categories}</p>
          <ol className={styles.order}>
            {store.categories.map((category, i) => (
              <li key={category}>
                <span>
                  {i + 1}. {t.storeCategories[category]}
                </span>
                <IconButton icon="arrow_back" className={styles.rotate} label={copy.moveUp(t.storeCategories[category])} disabled={i === 0} onClick={() => moveCategory(store, i, -1)} />
                <IconButton icon="arrow_forward" className={styles.rotate} label={copy.moveDown(t.storeCategories[category])} disabled={i === store.categories.length - 1} onClick={() => moveCategory(store, i, 1)} />
              </li>
            ))}
          </ol>
          <div className={styles.chips}>
            {STORE_CATEGORIES.map((category) => (
              <button key={category} type="button" className={forms.chip} aria-pressed={store.categories.includes(category)} onClick={() => toggleCategory(store, category)}>
                {t.storeCategories[category]}
              </button>
            ))}
          </div>
        </section>
      ))}

      <Button variant="secondary" icon="add" block onClick={() => update([...stores, { id: newId(), name: '', categories: [] }])}>
        {copy.add}
      </Button>

      <div className={page.stickyBar}>
        {saved && <p role="status">{copy.saved}</p>}
        <Button
          icon="check"
          block
          onClick={() => {
            const valid = stores.filter((s) => s.name.trim());
            void storeRepository.saveAll(valid).then(() => setSaved(true));
          }}
        >
          {copy.save}
        </Button>
      </div>
    </main>
  );
}
