import { groupByStore, parseIngredientLine, shoppingShareText, STORE_CATEGORIES, type ShoppingItem, type ShoppingList, type Store } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { db } from '../../../shared/db/db.ts';
import { shareText } from '../../../shared/share/shareAdapter.ts';
import { Button, IconButton } from '../../../shared/ui/Button.tsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { formatQuantity } from '../../recipes/index.ts';
import { shoppingRepository, storeRepository } from '../data/shoppingRepository.ts';
import { defaultListName } from '../domain/listName.ts';
import styles from './ShoppingPage.module.css';

const copy = t.shopping;

/** Lista de compras (Stitch 11; CU14, CU15, CU16). */
export function ShoppingPage() {
  const [params, setParams] = useSearchParams();
  const data = useLiveQuery(async () => {
    const wanted = params.get('lista');
    const list = (wanted ? await shoppingRepository.get(wanted) : undefined) ?? (await shoppingRepository.latest());
    const [lists, stores, recipes] = await Promise.all([shoppingRepository.all(), storeRepository.all(), db.recipes.toArray()]);
    return { list, lists, stores, recipes };
  }, [params]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!data) return <main className={styles.page} />;
  const { list, lists, recipes } = data;
  // Sin comercios cargados se agrupa por categoría, en el orden típico del súper.
  const stores: readonly Store[] = data.stores.length ? data.stores : STORE_CATEGORIES.map((c) => ({ id: c, name: t.storeCategories[c], categories: [c] }));

  async function newList() {
    setMenuOpen(false);
    const created = await shoppingRepository.generate(defaultListName(), []);
    setParams({ lista: created.id });
  }

  if (!list) {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1>{copy.title}</h1>
          <Link to="/compras/comercios" className={styles.storesLink}>
            {copy.stores} <Icon name="arrow_forward" size="sm" />
          </Link>
        </header>
        <p className={styles.empty}>{copy.empty}</p>
        <Button icon="add" block onClick={() => void newList()}>
          {copy.newList}
        </Button>
      </main>
    );
  }

  const pending = list.items.filter((i) => !i.checked);
  const done = list.items.filter((i) => i.checked);
  const recipeById = new Map(recipes.map((r) => [r.id, r]));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.titleText}>
            <h1>{list.name}</h1>
            <p>{copy.progress(done.length, list.items.length)}</p>
          </div>
          <Link to="/compras/comercios" className={styles.storesLink}>
            {copy.stores}
          </Link>
          <IconButton icon="more_vert" label={copy.options} aria-expanded={menuOpen} aria-controls="list-menu" onClick={() => setMenuOpen((o) => !o)} />
        </div>
        {menuOpen && (
          <div className={styles.menu} id="list-menu">
            <button type="button" onClick={() => { setEditing((e) => !e); setMenuOpen(false); }}>
              {editing ? copy.doneEditing : copy.editItems}
            </button>
            <button type="button" disabled={done.length === 0} onClick={() => { void shoppingRepository.clearChecked(list.id); setMenuOpen(false); }}>
              {copy.clearChecked}
            </button>
            <button type="button" onClick={() => void newList()}>
              {copy.newList}
            </button>
            <button type="button" className={styles.danger} onClick={() => { setDeleting(true); setMenuOpen(false); }}>
              {copy.deleteList}
            </button>
            {lists.length > 1 && (
              <>
                <p>{copy.myLists}</p>
                {lists.map((l) => (
                  <button key={l.id} type="button" aria-current={l.id === list.id} onClick={() => { setParams({ lista: l.id }); setMenuOpen(false); }}>
                    {l.name}
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {editing && <ListName key={list.name} list={list} />}

        <div className={styles.sources}>
          {list.sources.map((source) => (
            <SourceChip key={source.recipeId} list={list} source={source} servings={recipeById.get(source.recipeId)?.servings ?? null} />
          ))}
          <button type="button" className={styles.addRecipe} onClick={() => setPicking(true)}>
            <Icon name="add" size="md" />
            {copy.addRecipe}
          </button>
        </div>

        <ManualAdd listId={list.id} />
      </header>

      {list.items.length === 0 && <p className={styles.empty}>{copy.emptyList}</p>}

      {groupByStore(pending, stores).map((group) => (
        <section key={group.store?.id ?? 'other'} className={styles.group}>
          <h2>
            <Icon name={group.store ? 'shopping_basket' : 'restaurant'} size="lg" />
            {group.store?.name ?? copy.other}
          </h2>
          <ul>
            {group.items.map((item) => (
              <Item key={item.id} listId={list.id} item={item} editing={editing} />
            ))}
          </ul>
        </section>
      ))}

      {done.length > 0 && (
        <details className={styles.done}>
          <summary>
            {copy.inCart(done.length)}
            <Icon name="expand_more" size="lg" />
          </summary>
          <ul>
            {done.map((item) => (
              <Item key={item.id} listId={list.id} item={item} editing={editing} />
            ))}
          </ul>
        </details>
      )}

      <div className={styles.sticky}>
        <Button icon="share" block disabled={pending.length === 0} onClick={() => void shareText(shoppingShareText(list, stores, formatQuantity, copy.other), list.name)}>
          {copy.sendWhatsApp}
        </Button>
      </div>

      {picking && (
        <RecipePicker
          recipes={recipes.filter((r) => !list.sources.some((s) => s.recipeId === r.id)).sort((a, b) => a.name.localeCompare(b.name, 'es'))}
          onPick={(id) => {
            setPicking(false);
            void shoppingRepository.addRecipe(list.id, id);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={copy.deleteConfirm(list.name)}
          confirmLabel={copy.deleteList}
          cancelLabel={t.cookbooks.cancel}
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            setParams({});
            void shoppingRepository.remove(list.id);
          }}
        >
          <p>{copy.progress(done.length, list.items.length)}</p>
        </ConfirmDialog>
      )}
    </main>
  );
}

function ListName({ list }: { list: ShoppingList }) {
  const [name, setName] = useState(list.name);
  return (
    <input
      className={styles.nameInput}
      aria-label={copy.renameList}
      value={name}
      maxLength={120}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => name.trim() && name !== list.name && void shoppingRepository.rename(list.id, name)}
    />
  );
}

function SourceChip({ list, source, servings }: { list: ShoppingList; source: ShoppingList['sources'][number]; servings: number | null }) {
  const [open, setOpen] = useState(false);
  // Con porciones cargadas se muestra en porciones; si no, en tandas.
  const amount = servings ? Math.round(source.factor * servings * 10) / 10 : source.factor;
  const step = servings ? 1 / servings : 0.5;
  const label = servings ? `${String(amount).replace('.', ',')} porc.` : String(amount).replace('.', ',');
  return (
    <span className={styles.chipWrap}>
      <span className={styles.chip}>
        <button type="button" aria-label={copy.changeServings(source.name)} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {copy.recipeChip(source.name, label)}
        </button>
        <button type="button" aria-label={copy.removeRecipe(source.name)} onClick={() => void shoppingRepository.setFactor(list.id, source.recipeId, 0)}>
          <Icon name="close" size="sm" />
        </button>
      </span>
      {open && (
        <span className={styles.stepper}>
          <span>{servings ? copy.servingsOf(source.name) : copy.timesOf(source.name)}</span>
          <IconButton icon="remove" label={copy.less} disabled={source.factor - step <= 0} onClick={() => void shoppingRepository.setFactor(list.id, source.recipeId, Math.max(step, source.factor - step))} />
          <strong>{label}</strong>
          <IconButton icon="add" label={copy.more} onClick={() => void shoppingRepository.setFactor(list.id, source.recipeId, source.factor + step)} />
        </span>
      )}
    </span>
  );
}

function ManualAdd({ listId }: { listId: string }) {
  const [text, setText] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    void shoppingRepository.addLine(listId, text);
    setText('');
  }
  return (
    <form className={styles.manual} onSubmit={submit}>
      <Icon name="add" size="lg" />
      <input aria-label={copy.manual} placeholder={copy.manual} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
      {text.trim() && (
        <button type="submit" className={styles.manualSubmit}>
          {copy.addButton}
        </button>
      )}
    </form>
  );
}

function itemLine(item: ShoppingItem): string {
  const qty = formatQuantity(item.quantity);
  return item.quantity.amount === null ? item.name : `${qty} ${item.name}`;
}

function Item({ listId, item, editing }: { listId: string; item: ShoppingItem; editing: boolean }) {
  const [text, setText] = useState(itemLine(item));
  const qty = formatQuantity(item.quantity);
  if (editing) {
    return (
      <li className={styles.editRow}>
        <input
          aria-label={copy.edit(item.name)}
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const parsed = parseIngredientLine(text);
            if (!parsed || !parsed.name) return;
            void shoppingRepository.editItem(listId, item.id, {
              name: parsed.name,
              quantity: parsed.amount === null ? { amount: null, unit: 'TO_TASTE' } : { amount: parsed.amount, unit: parsed.unit },
            });
          }}
        />
        <IconButton icon="delete" label={copy.remove(item.name)} onClick={() => void shoppingRepository.removeItem(listId, item.id)} />
      </li>
    );
  }
  return (
    <li>
      <label className={item.checked ? `${styles.item} ${styles.checked}` : styles.item}>
        <input type="checkbox" checked={item.checked} onChange={() => void shoppingRepository.toggle(listId, item.id)} />
        <span>
          {item.quantity.amount !== null && <strong>{qty} </strong>}
          {item.name}
          {item.quantity.amount === null && <span className={styles.toTaste}> · {qty}</span>}
        </span>
      </label>
    </li>
  );
}

function RecipePicker({ recipes, onPick, onClose }: { recipes: readonly { id: string; name: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="pick-title" className={styles.picker}>
        <header>
          <h2 id="pick-title">{copy.pickRecipe}</h2>
          <IconButton icon="close" label={t.recipes.closeMenu} onClick={onClose} />
        </header>
        <ul>
          {recipes.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onPick(r.id)}>
                {r.name}
                <Icon name="add" size="md" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
