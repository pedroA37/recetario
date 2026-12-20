import {
  densityOf,
  LimitingIngredientScaling,
  RectangularMoldScaling,
  RoundMoldScaling,
  scaleRecipe,
  ServingsScaling,
  toCups,
  toGrams,
  UNITS,
  type Quantity,
  type ScalingStrategy,
  type Unit,
} from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import forms from '../../../shared/ui/forms.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { ingredientRepository } from '../data/ingredientRepository.ts';
import { recipeRepository } from '../data/recipeRepository.ts';
import { formatNumber, parseNumber } from '../domain/editorModel.ts';
import { formatQuantity } from '../domain/format.ts';
import styles from './ScaleRecipePage.module.css';

const copy = t.scale;
type Mode = 'SERVINGS' | 'ROUND' | 'RECT' | 'LIMIT';
type Display = 'ORIGINAL' | 'GRAMS' | 'CUPS';

/** Escalar receta (CU12): por porciones, molde o ingrediente limitante. Es solo una vista. */
export function ScaleRecipePage() {
  const { id = '' } = useParams();
  const data = useLiveQuery(async () => ({ recipe: await recipeRepository.get(id), ingredients: await ingredientRepository.all() }), [id]);
  const [mode, setMode] = useState<Mode>('SERVINGS');
  const [servings, setServings] = useState<string | null>(null);
  const [diameter, setDiameter] = useState('');
  const [width, setWidth] = useState('');
  const [length, setLength] = useState('');
  const [limitId, setLimitId] = useState('');
  const [available, setAvailable] = useState('');
  const [availableUnit, setAvailableUnit] = useState<Unit>('G');
  const [display, setDisplay] = useState<Display>('ORIGINAL');

  if (!data) return null;
  const { recipe } = data;
  if (!recipe) {
    return (
      <main className={page.page}>
        <PageHeader title={t.recipes.notFound} backTo="/recetas" />
      </main>
    );
  }

  const servingsValue = servings ?? (recipe.servings ? formatNumber(recipe.servings) : '');
  const num = (value: string) => parseNumber(value) ?? 0;
  const strategies: Record<Mode, () => ScalingStrategy> = {
    SERVINGS: () => new ServingsScaling(num(servingsValue)),
    ROUND: () => new RoundMoldScaling(num(diameter)),
    RECT: () => new RectangularMoldScaling(num(width), num(length)),
    LIMIT: () => new LimitingIngredientScaling(limitId, { amount: parseNumber(available), unit: availableUnit }),
  };
  const result = scaleRecipe(recipe, strategies[mode]());
  const ingredientById = new Map(data.ingredients.map((i) => [i.id, i]));
  const shown = (quantity: Quantity, density: number | null): Quantity =>
    display === 'GRAMS' ? toGrams(quantity, density) : display === 'CUPS' ? toCups(quantity, density) : quantity;

  const moldLabel = recipe.mold
    ? recipe.mold.shape === 'ROUND'
      ? t.recipes.moldRound(formatNumber(recipe.mold.diameterCm))
      : t.recipes.moldRect(formatNumber(recipe.mold.widthCm), formatNumber(recipe.mold.lengthCm))
    : null;
  const limitables = recipe.ingredients.filter((i) => i.quantity.amount !== null);

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo={`/recetas/${recipe.id}`} />
      <p className={styles.recipeName}>{recipe.name}</p>

      <div className={styles.tabs} role="tablist" aria-label={copy.title}>
        {(Object.keys(copy.tabs) as Mode[]).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className={styles.tab} onClick={() => setMode(m)}>
            {copy.tabs[m]}
          </button>
        ))}
      </div>

      <section className={styles.panel} role="tabpanel">
        {mode === 'SERVINGS' && (
          <>
            {recipe.servings && <p className={page.muted}>{copy.servingsFrom(formatNumber(recipe.servings))}</p>}
            <div className={styles.stepper}>
              <button type="button" aria-label={copy.fewer} onClick={() => setServings(formatNumber(Math.max(1, num(servingsValue) - 1)))}>
                −
              </button>
              <label className={forms.field}>
                <span className={forms.label}>{copy.servings}</span>
                <input className={forms.input} inputMode="decimal" value={servingsValue} onChange={(e) => setServings(e.target.value)} />
              </label>
              <button type="button" aria-label={copy.more} onClick={() => setServings(formatNumber(num(servingsValue) + 1))}>
                +
              </button>
            </div>
          </>
        )}
        {(mode === 'ROUND' || mode === 'RECT') && moldLabel && <p className={page.muted}>{copy.moldFrom(moldLabel)}</p>}
        {mode === 'ROUND' && (
          <label className={forms.field}>
            <span className={forms.label}>{copy.diameter}</span>
            <input className={forms.input} inputMode="decimal" value={diameter} onChange={(e) => setDiameter(e.target.value)} />
          </label>
        )}
        {mode === 'RECT' && (
          <div className={forms.row}>
            <label className={forms.field}>
              <span className={forms.label}>{copy.width}</span>
              <input className={forms.input} inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
            </label>
            <label className={forms.field}>
              <span className={forms.label}>{copy.length}</span>
              <input className={forms.input} inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} />
            </label>
          </div>
        )}
        {mode === 'LIMIT' && (
          <>
            <label className={forms.field}>
              <span className={forms.label}>{copy.ingredient}</span>
              <select
                className={forms.select}
                value={limitId}
                onChange={(e) => {
                  setLimitId(e.target.value);
                  const unit = limitables.find((i) => i.id === e.target.value)?.quantity.unit;
                  if (unit) setAvailableUnit(unit);
                }}
              >
                <option value="">—</option>
                {limitables.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({formatQuantity(item.quantity)})
                  </option>
                ))}
              </select>
            </label>
            <div className={forms.row}>
              <label className={forms.field}>
                <span className={forms.label}>{copy.available}</span>
                <input className={forms.input} inputMode="decimal" value={available} onChange={(e) => setAvailable(e.target.value)} />
              </label>
              <label className={forms.field}>
                <span className={forms.label}>{copy.unit}</span>
                <select className={forms.select} value={availableUnit} onChange={(e) => setAvailableUnit(e.target.value as Unit)}>
                  {UNITS.filter((u) => u !== 'TO_TASTE').map((u) => (
                    <option key={u} value={u}>
                      {t.unitOptions[u]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </section>

      {result.ok && result.scaled ? (
        <>
          <p className={styles.factor} aria-live="polite">
            {copy.factor(formatNumber(Math.round(result.factor * 100) / 100))}
          </p>
          <fieldset className={styles.display}>
            <legend>{copy.units}</legend>
            {(['ORIGINAL', 'GRAMS', 'CUPS'] as const).map((d) => (
              <label key={d}>
                <input type="radio" name="display" checked={display === d} onChange={() => setDisplay(d)} />
                {d === 'ORIGINAL' ? copy.unitsOriginal : d === 'GRAMS' ? copy.unitsGrams : copy.unitsCups}
              </label>
            ))}
          </fieldset>
          <ul className={styles.list}>
            {result.scaled.ingredients.map(({ item, scaled, original }) => {
              const density = densityOf(item, (iid) => ingredientById.get(iid));
              return (
                <li key={item.id}>
                  <strong>{formatQuantity(shown(scaled, density))}</strong>
                  <span>{item.name}</span>
                  <span className={styles.original}>{formatQuantity(original)}</span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        !result.ok && <p className={forms.error}>{copy.errors[result.error]}</p>
      )}
      <p className={page.muted}>{copy.note}</p>
    </main>
  );
}
