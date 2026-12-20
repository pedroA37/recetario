import { formatMinutes, recipeTimes, type Quantity, type Recipe } from '@recetario/domain';
import { t } from '../../../i18n/es-AR.ts';
import { formatNumber } from './editorModel.ts';

const FRACTIONS: Readonly<Record<string, string>> = { '0,25': '¼', '0,5': '½', '0,75': '¾' };

/** "500 g", "½ taza", "2 tazas", "3", "a gusto". */
export function formatQuantity(quantity: Quantity): string {
  if (quantity.unit === 'TO_TASTE' || quantity.amount === null) return t.units.TO_TASTE[0];
  const [singular, plural] = t.units[quantity.unit];
  const label = quantity.amount > 1 ? plural : singular;
  const amount = FRACTIONS[formatNumber(quantity.amount)] ?? formatNumber(quantity.amount);
  return label ? `${amount} ${label}` : amount;
}

/** Tiempo total para mostrar en tarjetas, o null si la receta no tiene duraciones. */
export function totalTime(recipe: Pick<Recipe, 'steps'>): string | null {
  const times = recipeTimes(recipe.steps);
  return times.totalMinutes > 0 ? formatMinutes(times.totalMinutes) : null;
}
