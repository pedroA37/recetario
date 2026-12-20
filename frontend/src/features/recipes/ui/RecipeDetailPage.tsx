import { copyRecipe, densityOf, formatMinutes, toCups, toGrams, recipeAllergens, recipeTimes, TAGS, type Ingredient, type Recipe } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button, ButtonLink, IconLink } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.tsx';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { newId } from '../../../shared/ids.ts';
import forms from '../../../shared/ui/forms.module.css';
import { cookbookRepository, shortcutRepository } from '../../cookbooks/index.ts';
import { cookLogRepository } from '../../cooklog/index.ts';
import { useProfile } from '../../profile/index.ts';
import { ingredientRepository } from '../data/ingredientRepository.ts';
import { recipeRepository } from '../data/recipeRepository.ts';
import { formatNumber } from '../domain/editorModel.ts';
import { formatQuantity } from '../domain/format.ts';
import styles from './RecipeDetailPage.module.css';

const copy = t.recipes;

export function RecipeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const data = useLiveQuery(async () => {
    const [recipe, recipes, ingredients, nextTime] = await Promise.all([recipeRepository.get(id), recipeRepository.all(), ingredientRepository.all(), cookLogRepository.lastNextTime(id)]);
    const cookbook = recipe ? await cookbookRepository.get(recipe.cookbookId) : undefined;
    const sections = recipe ? await cookbookRepository.sections(recipe.cookbookId) : [];
    const basedOn = recipe?.forkedFromId ? recipes.find((r) => r.id === recipe.forkedFromId) : undefined;
    const shortcuts = await shortcutRepository.forRecipe(id);
    return { recipe, recipes, ingredients, nextTime, cookbook, sections, basedOn, shortcuts };
  }, [id]);
  const [confirm, setConfirm] = useState<null | { usedBy: string[] }>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const profile = useProfile();

  if (!data) return null;
  const { recipe } = data;
  if (!recipe) {
    return (
      <main className={page.page}>
        <PageHeader title={copy.notFound} backTo="/recetas" />
      </main>
    );
  }

  const editable = cookbookRepository.canEdit(data.cookbook);
  const times = recipeTimes(recipe.steps);
  const allergens = allergensOf(recipe, data.recipes, data.ingredients);
  const tags = TAGS.filter((tag) => recipe.tagIds.includes(tag.id));

  // Unidades preferidas (CU02): con densidad, tazas ↔ gramos. Es solo una vista.
  function preferredQuantity(item: Recipe['ingredients'][number], preference: 'METRIC' | 'US') {
    const density = densityOf(item, (iid) => data!.ingredients.find((i) => i.id === iid));
    return preference === 'US' ? toCups(item.quantity, density) : toGrams(item.quantity, density);
  }

  async function saveCopy() {
    const target = await cookbookRepository.ensureDefault();
    const copyOf = copyRecipe(recipe!, { cookbookId: target.id, sectionId: null, userId: null, now: new Date() }, newId);
    await recipeRepository.saveCopies([copyOf]);
    navigate(`/recetas/${copyOf.id}`);
  }

  async function addShortcut() {
    const target = await cookbookRepository.ensureDefault();
    await shortcutRepository.add(recipe!.id, target.id, null);
    setNotice(copy.shortcutAdded);
  }

  async function remove(force: boolean) {
    const result = await recipeRepository.remove(recipe!.id, force);
    if (result.deleted) {
      navigate('/recetas', { replace: true });
    } else {
      setConfirm({ usedBy: result.usedBy.map((r) => r.name) });
    }
  }

  const stepDuration = (min: number | null, max: number | null) =>
    min === null ? null : max !== null ? `${min}–${max} min` : formatMinutes(min);
  const hasExtras = recipe.tips.length > 0 || recipe.story || recipe.sourceName || recipe.sourceUrl || recipe.mold || recipe.yieldQuantity;

  return (
    <main className={page.page}>
      <div className={styles.topActions}>
        <IconLink to="/recetas" icon="arrow_back" label={copy.back} />
        <span className={styles.spacer} />
        {editable ? (
          <>
            <ButtonLink to={`/recetas/${recipe.id}/editar`} variant="secondary" icon="edit">
              {copy.edit}
            </ButtonLink>
            <Button variant="danger" icon="delete" onClick={() => setConfirm({ usedBy: [] })}>
              {copy.delete}
            </Button>
          </>
        ) : (
          <span className={styles.readOnly}>
            <Icon name="lock" size="sm" /> {t.cookbooks.readOnly}
          </span>
        )}
      </div>

      {recipe.photoUrl && <img src={recipe.photoUrl} alt="" className={styles.photo} />}

      <section className={styles.summary}>
        <h1 className={styles.title}>{recipe.name}</h1>
        {data.basedOn && (
          <p className={styles.basedOn}>
            {copy.basedOn} <Link to={`/recetas/${data.basedOn.id}`}>{data.basedOn.name}</Link>
          </p>
        )}
        {times.totalMinutes > 0 && (
          <p className={styles.times}>
            {times.showWait && (
              <>
                <span>
                  {copy.prep} {formatMinutes(times.prepMinutes)}
                </span>
                {' · '}
                <span>
                  {copy.wait} {formatMinutes(times.waitMinutes)}
                </span>
                {' · '}
              </>
            )}
            <strong>
              {copy.total} {formatMinutes(times.totalMinutes)}
            </strong>
          </p>
        )}

        {(recipe.difficulty || recipe.costLevel || recipe.servings) && (
          <dl className={styles.facts}>
            {recipe.difficulty && (
              <div>
                <dt>{copy.difficultyLabel}</dt>
                <dd>{t.difficulty[recipe.difficulty]}</dd>
              </div>
            )}
            {recipe.costLevel && (
              <div>
                <dt>{copy.costLabel}</dt>
                <dd>{recipe.costLevel}/5</dd>
              </div>
            )}
            {recipe.servings && (
              <div>
                <dt>{copy.yieldLabel}</dt>
                <dd>{copy.servingsShort(formatNumber(recipe.servings))}</dd>
              </div>
            )}
          </dl>
        )}

        {tags.length > 0 && (
          <ul className={styles.tags}>
            {tags.map((tag) => (
              <li key={tag.id}>{tag.name}</li>
            ))}
          </ul>
        )}
      </section>

      <aside className={styles.allergens}>
        <p className={styles.allergenNotice}>
          <Icon name="warning" size="lg" />
          {copy.allergenNotice}
        </p>
        {allergens.length > 0 && (
          <ul className={styles.allergenList} aria-label={copy.allergensTitle}>
            {allergens.map((a) => (
              <li key={a} className={styles.allergen}>
                <Icon name="warning" size="sm" />
                {t.allergens[a]}
              </li>
            ))}
          </ul>
        )}
      </aside>

      {data.nextTime && (
        <article className={styles.nextTime}>
          <h2>
            <Icon name="sticky_note_2" size="lg" />
            {t.cookLog.nextTime}
          </h2>
          <p>{data.nextTime}</p>
        </article>
      )}

      {!editable && (
        <section className={styles.copyActions}>
          <Button variant="primary" icon="add" block onClick={() => void saveCopy()}>
            {copy.saveCopy}
          </Button>
          {data.cookbook?.isOfficial && data.shortcuts.length === 0 && (
            <Button variant="secondary" icon="link" block onClick={() => void addShortcut()}>
              {copy.addShortcut}
            </Button>
          )}
          {data.shortcuts.map((shortcut) => (
            <Button key={shortcut.id} variant="danger" icon="delete" block onClick={() => void shortcutRepository.remove(shortcut.id)}>
              {copy.removeShortcut}
            </Button>
          ))}
          {notice && <p role="status">{notice}</p>}
        </section>
      )}

      <section aria-label={copy.actions} className={styles.actions}>
        <ButtonLink to={`/recetas/${recipe.id}/escalar`} variant="secondary" icon="straighten">
          {t.scale.open}
        </ButtonLink>
        <ButtonLink to={`/compras/nueva?receta=${recipe.id}`} variant="secondary" icon="add_shopping_cart">
          {t.shopping.addToList}
        </ButtonLink>
        <ButtonLink to={`/compartir?tipo=RECIPE&id=${recipe.id}`} variant="secondary" icon="share">
          {t.cookbooks.share}
        </ButtonLink>
        <ButtonLink to={`/exportar?receta=${recipe.id}`} variant="secondary" icon="download">
          {t.cookbooks.export}
        </ButtonLink>
        <ButtonLink to={`/recetas/${recipe.id}/bitacora`} variant="secondary" icon="history_edu">
          {t.cookLog.title}
        </ButtonLink>
      </section>

      {editable && data.sections.length > 0 && (
        <label className={`${forms.field} ${styles.sectionPicker}`}>
          <span className={forms.label}>{t.cookbooks.sectionLabel}</span>
          <select className={forms.select} value={recipe.sectionId ?? ''} onChange={(e) => void recipeRepository.moveToSection(recipe.id, e.target.value || null)}>
            <option value="">{t.cookbooks.noSection}</option>
            {data.sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <section>
        <h2 className={page.sectionTitle}>{copy.ingredients}</h2>
        <ul className={styles.ingredients}>
          {recipe.ingredients.map((item) => (
            <li key={item.id}>
              <span className={styles.ingredientName}>
                {item.kind === 'SUB_RECIPE' ? <Link to={`/recetas/${item.subRecipeId}`}>{item.name}</Link> : item.name}
                {item.kind === 'SUB_RECIPE' && <span className={styles.badge}>{copy.baseRecipe}</span>}
                {item.note && <span className={styles.note}>{item.note}</span>}
              </span>
              <span className={item.quantity.amount === null ? styles.qtyToTaste : styles.qty}>{formatQuantity(preferredQuantity(item, profile.unitPreference))}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className={page.sectionTitle}>{copy.steps}</h2>
        <ol className={styles.steps}>
          {recipe.steps.map((step, index) => (
            <li key={step.id}>
              <span className={step.type === 'WAIT' ? styles.waitChip : styles.prepChip}>
                {copy.stepLabel(index + 1, t.stepTypes[step.type], stepDuration(step.durationMinMinutes, step.durationMaxMinutes))}
              </span>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {hasExtras && (
        <section className={styles.extras}>
          <h2>{copy.tipsStorySource}</h2>
          {recipe.tips.length > 0 && (
            <div>
              <h3>{copy.tips}</h3>
              {recipe.tips.map((tip) => (
                <p key={tip.id}>
                  <strong>{t.tipTypes[tip.type]}:</strong> {tip.text}
                </p>
              ))}
            </div>
          )}
          {(recipe.mold || recipe.yieldQuantity) && (
            <div>
              <h3>{recipe.mold ? copy.mold : copy.yield}</h3>
              {recipe.mold && (
                <p>
                  {recipe.mold.shape === 'ROUND'
                    ? copy.moldRound(formatNumber(recipe.mold.diameterCm))
                    : copy.moldRect(formatNumber(recipe.mold.widthCm), formatNumber(recipe.mold.lengthCm))}
                </p>
              )}
              {recipe.yieldQuantity && (
                <p>
                  {copy.yield}: {formatNumber(recipe.yieldQuantity)} {recipe.yieldUnit}
                </p>
              )}
            </div>
          )}
          {recipe.story && (
            <div>
              <h3>{copy.story}</h3>
              <p className={styles.muted}>{recipe.story}</p>
            </div>
          )}
          {(recipe.sourceName || recipe.sourceUrl) && (
            <div>
              <h3>{copy.source}</h3>
              <p className={styles.muted}>
                {recipe.sourceUrl ? (
                  <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {recipe.sourceName ?? recipe.sourceUrl}
                  </a>
                ) : (
                  recipe.sourceName
                )}
              </p>
            </div>
          )}
        </section>
      )}

      <div className={page.stickyBar}>
        <ButtonLink to={`/cocinar/${recipe.id}`} icon="skillet" block>
          {copy.cook}
        </ButtonLink>
      </div>

      {confirm && (
        <ConfirmDialog
          title={confirm.usedBy.length > 0 ? copy.deleteConfirm.usedByTitle : copy.deleteConfirm.title}
          confirmLabel={confirm.usedBy.length > 0 ? copy.deleteConfirm.confirmAnyway : copy.deleteConfirm.confirm}
          cancelLabel={copy.deleteConfirm.cancel}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void remove(confirm.usedBy.length > 0)}
        >
          {confirm.usedBy.length > 0 ? (
            <>
              <p>{copy.deleteConfirm.usedByBody}</p>
              <ul>
                {confirm.usedBy.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>{copy.deleteConfirm.body(recipe.name)}</p>
          )}
        </ConfirmDialog>
      )}
    </main>
  );
}

function allergensOf(recipe: Recipe, recipes: readonly Recipe[], ingredients: readonly Ingredient[]) {
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const ingredientById = new Map(ingredients.map((i) => [i.id, i]));
  return [...recipeAllergens(recipe, (rid) => recipeById.get(rid), (iid) => ingredientById.get(iid))];
}
