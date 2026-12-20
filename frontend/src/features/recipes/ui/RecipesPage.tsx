import { activeFilterCount, EMPTY_FILTERS, filterRecipes, type RecipeFilters } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { db, type StoredRecipe } from '../../../shared/db/db.ts';
import forms from '../../../shared/ui/forms.module.css';
import { Icon, type IconName } from '../../../shared/ui/Icon.tsx';
import { cookbookRepository, type Cookbook, type Section } from '../../cookbooks/index.ts';
import { useProfile } from '../../profile/index.ts';
import { allergenIndex } from '../data/allergenIndex.ts';
import { totalTime } from '../domain/format.ts';
import { FiltersSheet } from './FiltersSheet.tsx';
import { CostLevel, NoPhoto } from './RecipeMeta.tsx';
import styles from './RecipesPage.module.css';

const copy = t.recipes;
const FILTERS_KEY = 'recetario.filters';

const ADD_OPTIONS: readonly { to: string; label: string; icon: IconName }[] = [
  { to: '/recetas/nueva', label: copy.addManual, icon: 'edit_note' },
  { to: '/recetas/pegar', label: copy.addPaste, icon: 'content_paste' },
  { to: '/recetas/dictar', label: copy.addDictate, icon: 'mic' },
  { to: '/recetas/importar-link', label: copy.addLink, icon: 'link' },
  { to: '/recetas/importar-word', label: copy.addWord, icon: 'description' },
  { to: '/coleccion', label: copy.addCollection, icon: 'menu_book' },
];

interface Entry {
  recipe: StoredRecipe;
  shortcut: boolean;
  sectionId: string | null;
}

function loadFilters(): RecipeFilters {
  try {
    return { ...EMPTY_FILTERS, ...(JSON.parse(sessionStorage.getItem(FILTERS_KEY) ?? '{}') as Partial<RecipeFilters>) };
  } catch {
    return EMPTY_FILTERS;
  }
}

/** Mi recetario (Stitch 1): selector de recetario, buscador, filtros y secciones plegables (CU09, CU10). */
export function RecipesPage() {
  const profile = useProfile();
  // Solo lectura: liveQuery no admite escrituras (el recetario por defecto lo crea el arranque).
  const data = useLiveQuery(async () => {
    const id = await cookbookRepository.currentId();
    const [cookbook, cookbooks, sections, recipes, ingredients, shortcuts, allRecipes] = await Promise.all([
      id ? cookbookRepository.get(id) : undefined,
      cookbookRepository.all(),
      id ? cookbookRepository.sections(id) : [],
      id ? db.recipes.where('cookbookId').equals(id).toArray() : [],
      db.ingredients.toArray(),
      id ? db.shortcuts.where('cookbookId').equals(id).toArray() : [],
      db.recipes.toArray(),
    ]);
    const byId = new Map(allRecipes.map((r) => [r.id, r]));
    const entries: Entry[] = [
      ...recipes.map((recipe) => ({ recipe, shortcut: false, sectionId: recipe.sectionId })),
      ...shortcuts.flatMap((s) => {
        const recipe = byId.get(s.recipeId);
        return recipe ? [{ recipe, shortcut: true, sectionId: s.sectionId }] : [];
      }),
    ].sort((a, b) => a.recipe.name.localeCompare(b.recipe.name, 'es'));
    return { cookbook, cookbooks, sections, entries, allergensOf: allergenIndex(allRecipes, ingredients) };
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFiltersState] = useState<RecipeFilters>(loadFilters);

  const setFilters = (next: RecipeFilters) => {
    setFiltersState(next);
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(next));
  };

  if (!data) return <main className={styles.page} />;
  const { cookbook, cookbooks, sections, entries, allergensOf } = data;
  const avoided = profile.avoidedAllergens;
  const visible = new Set(filterRecipes(entries.map((e) => e.recipe), filters, allergensOf, avoided));
  const shown = entries.filter((e) => visible.has(e.recipe));
  const editable = cookbookRepository.canEdit(cookbook);
  const filtering = activeFilterCount(filters) > 0 || filters.query.trim() !== '';

  const groups: { section: Section | null; entries: Entry[] }[] = [
    ...sections.map((section) => ({ section, entries: shown.filter((e) => e.sectionId === section.id) })),
    { section: null, entries: shown.filter((e) => !e.sectionId || !sections.some((s) => s.id === e.sectionId)) },
  ].filter((g) => g.entries.length > 0 || (g.section !== null && !filtering));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <button type="button" className={styles.switcher} aria-expanded={switcherOpen} aria-controls="cookbook-menu" onClick={() => setSwitcherOpen((o) => !o)}>
            <h1>{cookbook?.name ?? copy.title}</h1>
            <Icon name="expand_more" size="lg" />
            <span className={styles.visuallyHidden}>{t.cookbooks.switch}</span>
          </button>
          {editable && (
            <Link to="/recetas/secciones" className={styles.manage}>
              <Icon name="edit" size="md" />
              {t.cookbooks.manage}
            </Link>
          )}
        </div>
        {switcherOpen && (
          <CookbookMenu
            cookbooks={cookbooks}
            currentId={cookbook?.id}
            onPick={(id) => {
              setSwitcherOpen(false);
              void cookbookRepository.setCurrent(id);
            }}
          />
        )}
        {!editable && cookbook && (
          <p className={styles.readOnly}>
            <Icon name="lock" size="sm" /> {t.cookbooks.readOnly}
          </p>
        )}

        {entries.length > 0 && (
          <>
            <form role="search" className={styles.search} onSubmit={(e) => e.preventDefault()}>
              <Icon name="search" size="lg" />
              <input type="search" aria-label={copy.search} placeholder={copy.search} value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
            </form>
            <div className={styles.chipRow} role="group" aria-label={t.filters.open}>
              <button
                type="button"
                className={forms.chip}
                aria-pressed={filters.withoutMyAllergens}
                disabled={avoided.length === 0}
                title={avoided.length === 0 ? t.filters.noAllergensSet : undefined}
                onClick={() => setFilters({ ...filters, withoutMyAllergens: !filters.withoutMyAllergens })}
              >
                {filters.withoutMyAllergens && <Icon name="check" size="sm" />}
                {t.filters.withoutMyAllergens}
              </button>
              <button type="button" className={forms.chip} aria-pressed={activeFilterCount(filters) - (filters.withoutMyAllergens ? 1 : 0) > 0} onClick={() => setFiltersOpen(true)}>
                {t.filters.open}
                {activeFilterCount(filters) - (filters.withoutMyAllergens ? 1 : 0) > 0 && ` (${activeFilterCount(filters) - (filters.withoutMyAllergens ? 1 : 0)})`}
              </button>
            </div>
          </>
        )}
      </header>

      {entries.length === 0 && <p className={styles.empty}>{copy.empty}</p>}
      {entries.length > 0 && shown.length === 0 && <p className={styles.empty}>{filters.query.trim() ? copy.noResults(filters.query.trim()) : copy.noFilterResults}</p>}

      <div className={styles.sections}>
        {groups.map(({ section, entries: items }) =>
          sections.length === 0 ? (
            <RecipeList key="all" entries={items} allergensOf={allergensOf} avoided={avoided} />
          ) : (
            <details key={section?.id ?? 'none'} className={styles.section} open>
              <summary>
                <span className={styles.sectionName}>{section?.name ?? t.cookbooks.noSection}</span>
                <span className={styles.sectionCount}>({items.length})</span>
                <Icon name="expand_more" size="lg" className={styles.chevron} />
              </summary>
              <RecipeList entries={items} allergensOf={allergensOf} avoided={avoided} />
            </details>
          ),
        )}
      </div>

      {filtersOpen && <FiltersSheet filters={filters} onChange={setFilters} onClose={() => setFiltersOpen(false)} resultCount={shown.length} />}

      {editable && (
        <>
          {menuOpen && (
            <ul className={styles.fabMenu} id="add-menu">
              {ADD_OPTIONS.map((option) => (
                <li key={option.to}>
                  <Link to={option.to}>
                    <Icon name={option.icon} size="lg" />
                    {option.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className={styles.fab}
            aria-label={menuOpen ? copy.closeMenu : copy.add}
            aria-expanded={menuOpen}
            aria-controls="add-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? 'close' : 'add'} size="xl" />
          </button>
        </>
      )}
    </main>
  );
}

function CookbookMenu({ cookbooks, currentId, onPick }: { cookbooks: readonly Cookbook[]; currentId: string | undefined; onPick: (id: string) => void }) {
  const mine = cookbooks.filter((c) => c.role === 'OWNER' || c.role === null);
  const shared = cookbooks.filter((c) => !c.isOfficial && (c.role === 'EDITOR' || c.role === 'VIEWER'));
  const official = cookbooks.filter((c) => c.isOfficial);
  const item = (c: Cookbook) => (
    <li key={c.id}>
      <button type="button" aria-current={c.id === currentId} onClick={() => onPick(c.id)}>
        {c.name}
        {c.id === currentId && <Icon name="check" size="md" />}
      </button>
    </li>
  );
  return (
    <div className={styles.cookbookMenu} id="cookbook-menu">
      <p>{t.cookbooks.mine}</p>
      <ul>{mine.map(item)}</ul>
      {shared.length > 0 && (
        <>
          <p>{t.cookbooks.shared}</p>
          <ul>{shared.map(item)}</ul>
        </>
      )}
      {official.length > 0 && (
        <>
          <p>{t.collection.title}</p>
          <ul>{official.map(item)}</ul>
        </>
      )}
    </div>
  );
}

function RecipeList({ entries, allergensOf, avoided }: { entries: readonly Entry[]; allergensOf: (r: StoredRecipe) => ReadonlySet<string>; avoided: readonly string[] }) {
  return (
    <ul className={styles.list}>
      {entries.map(({ recipe, shortcut }) => {
        const time = totalTime(recipe);
        const mine = avoided.filter((a) => allergensOf(recipe).has(a));
        return (
          <li key={`${shortcut ? 's' : 'r'}-${recipe.id}`}>
            <Link to={`/recetas/${recipe.id}`} className={styles.card}>
              {recipe.photoUrl ? <img src={recipe.photoUrl} alt="" className={styles.photo} /> : <NoPhoto className={styles.photo} />}
              <span className={styles.info}>
                <span className={styles.nameRow}>
                  <span className={styles.name}>{recipe.name}</span>
                  {shortcut && (
                    <span className={styles.badge}>
                      <Icon name="lock" size="sm" />
                      {t.cookbooks.shortcut}
                    </span>
                  )}
                </span>
                {(time || recipe.difficulty) && (
                  <span className={styles.meta}>
                    {time && (
                      <span className={styles.time}>
                        <Icon name="schedule" size="md" />
                        {time}
                      </span>
                    )}
                    {recipe.difficulty && <span>{t.difficulty[recipe.difficulty]}</span>}
                  </span>
                )}
                <span className={styles.bottomRow}>
                  <CostLevel level={recipe.costLevel} />
                  {mine.map((a) => (
                    <span key={a} className={styles.allergen} title={t.filters.containsMine(t.allergens[a as keyof typeof t.allergens])}>
                      <Icon name="warning" size="sm" />
                      {t.allergens[a as keyof typeof t.allergens]}
                    </span>
                  ))}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
