import { formatMinutes, recipeTimes } from '@recetario/domain';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { ApiError } from '../../../shared/api/httpClient.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import page from '../../../shared/ui/Page.module.css';
import { useSession, withReturn } from '../../account/index.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { formatQuantity, recipeRepository } from '../../recipes/index.ts';
import { syncEngine } from '../../sync/index.ts';
import { copySharedContent } from '../data/copyShared.ts';
import { sharingApi, type SharedContent } from '../data/sharingApi.ts';
import styles from './Sharing.module.css';

const copy = t.shared;

/** Vista pública de un link (CU17): sin cuenta, solo lectura. */
export function SharedPage() {
  const { token = '' } = useParams();
  const user = useSession();
  const navigate = useNavigate();
  const [content, setContent] = useState<SharedContent | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    sharingApi
      .open(token)
      .then((c) => !cancelled && setContent(c))
      .catch((e: unknown) => {
        if (cancelled) return;
        setContent(null);
        setError(e instanceof ApiError ? e.message : t.importing.offline);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function save() {
    if (!content) return;
    setSaving(true);
    const cookbook = await cookbookRepository.ensureDefault();
    const { recipes, ingredients } = copySharedContent(content, cookbook.id, new Date());
    await recipeRepository.saveCopies(recipes, ingredients);
    await cookbookRepository.setCurrent(cookbook.id);
    void syncEngine.run();
    const main = recipes.at(-1);
    navigate(content.mainIds.length === 1 && main ? `/recetas/${main.id}` : '/recetas');
  }

  const main = content ? content.mainIds.map((id) => content.recipes.find((r) => r.id === id)).filter((r) => r !== undefined) : [];

  return (
    <main className={styles.publicPage}>
      <p className={styles.brand}>
        <Icon name="menu_book" size="md" />
        {copy.by}
      </p>
      {content === undefined && <p role="status">{copy.loading}</p>}
      {content === null && (
        <section className={page.card}>
          <h1 className={page.sectionTitle}>{error ?? copy.unavailable}</h1>
          <ButtonLink to="/recetas" variant="secondary" block>
            {copy.openApp}
          </ButtonLink>
        </section>
      )}
      {content && (
        <>
          {content.type !== 'RECIPE' && <h1>{content.title}</h1>}
          {main.map((recipe) => {
            const times = recipeTimes(recipe.steps);
            return (
              <article key={recipe.id} className={styles.recipe}>
                {recipe.photoUrl && <img src={recipe.photoUrl} alt="" />}
                {content.type === 'RECIPE' ? <h1>{recipe.name}</h1> : <h2>{recipe.name}</h2>}
                <p className={page.muted}>
                  {[times.totalMinutes ? `${t.recipes.total} ${formatMinutes(times.totalMinutes)}` : null, recipe.servings ? t.recipes.servingsShort(String(recipe.servings).replace('.', ',')) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <h3>{t.recipes.ingredients}</h3>
                <ul className={styles.ingredients}>
                  {recipe.ingredients.map((item) => (
                    <li key={item.id}>
                      <strong>{formatQuantity(item.quantity)}</strong>
                      <span>
                        {item.name}
                        {item.note ? ` (${item.note})` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
                <h3>{t.recipes.steps}</h3>
                <ol className={styles.steps}>
                  {recipe.steps.map((step) => (
                    <li key={step.id}>{step.text}</li>
                  ))}
                </ol>
                {recipe.tips.length > 0 && (
                  <>
                    <h3>{t.recipes.tips}</h3>
                    <ul>
                      {recipe.tips.map((tip) => (
                        <li key={tip.id}>
                          <strong>{t.tipTypes[tip.type]}:</strong> {tip.text}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {recipe.story && (
                  <>
                    <h3>{t.recipes.story}</h3>
                    <p>{recipe.story}</p>
                  </>
                )}
              </article>
            );
          })}
          <p>
            <Link to="/recetas">{copy.openApp}</Link>
          </p>
          <div className={page.stickyBarBottom}>
            {user ? (
              <Button icon="add" block disabled={saving || main.length === 0} onClick={() => void save()}>
                {copy.saveAll(main.length)}
              </Button>
            ) : (
              <ButtonLink to={withReturn('/ingresar', `/s/${token}`)} icon="login" block>
                {copy.signInToSave}
              </ButtonLink>
            )}
          </div>
        </>
      )}
    </main>
  );
}
