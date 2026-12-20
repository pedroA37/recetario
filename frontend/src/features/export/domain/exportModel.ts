import { formatMinutes, recipeTimes, TAGS, type Recipe } from '@recetario/domain';
import { t } from '../../../i18n/es-AR.ts';
import { formatQuantity } from '../../recipes/domain/format.ts';

export type ExportStyleId = 'RUSTIC' | 'MINIMAL' | 'HOMEY';
export type ExportFormat = 'PDF' | 'WORD';

/** Estilos de exportación (ESPECIFICACION.md §10). Las fuentes viajan con la app (offline). */
export interface ExportStyle {
  readonly id: ExportStyleId;
  readonly titleFont: 'Lora' | 'Lato' | 'Caveat';
  readonly bodyFont: 'Lora' | 'Lato';
  /** Nombre de fuente para Word (usa las del sistema). */
  readonly wordTitleFont: string;
  readonly wordBodyFont: string;
  readonly accent: string;
  readonly secondary: string;
  readonly text: string;
  /** Color de fondo de página ("textura" de papel en rústico; crema en hogareño). */
  readonly page: string | null;
}

export const EXPORT_STYLES: Readonly<Record<ExportStyleId, ExportStyle>> = {
  RUSTIC: { id: 'RUSTIC', titleFont: 'Lora', bodyFont: 'Lora', wordTitleFont: 'Georgia', wordBodyFont: 'Georgia', accent: '#B5532F', secondary: '#5D6B3A', text: '#2B2420', page: '#F2E9D8' },
  MINIMAL: { id: 'MINIMAL', titleFont: 'Lato', bodyFont: 'Lato', wordTitleFont: 'Arial', wordBodyFont: 'Arial', accent: '#B5532F', secondary: '#555555', text: '#111111', page: null },
  HOMEY: { id: 'HOMEY', titleFont: 'Caveat', bodyFont: 'Lato', wordTitleFont: 'Segoe Print', wordBodyFont: 'Calibri', accent: '#C9776B', secondary: '#7FA38A', text: '#3A2F2A', page: '#FBF3E4' },
};

/** Lo que se exporta, ya resuelto en textos: el exportador solo maqueta. */
export interface ExportRecipe {
  readonly name: string;
  readonly meta: string;
  readonly tags: string;
  readonly ingredients: readonly { readonly quantity: string; readonly name: string }[];
  readonly steps: readonly string[];
  readonly tips: readonly string[];
  readonly story: string | null;
  readonly source: string | null;
}

export interface ExportDocument {
  readonly title: string;
  readonly subtitle: string | null;
  /** Recetario completo: portada e índice. */
  readonly withCoverAndIndex: boolean;
  readonly recipes: readonly ExportRecipe[];
}

export function toExportRecipe(recipe: Recipe): ExportRecipe {
  const times = recipeTimes(recipe.steps);
  const meta = [
    times.totalMinutes ? `${t.recipes.total} ${formatMinutes(times.totalMinutes)}` : null,
    times.showWait ? `${t.recipes.prep} ${formatMinutes(times.prepMinutes)} · ${t.recipes.wait} ${formatMinutes(times.waitMinutes)}` : null,
    recipe.servings ? t.recipes.servingsShort(String(recipe.servings).replace('.', ',')) : null,
    recipe.difficulty ? t.difficulty[recipe.difficulty] : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    name: recipe.name,
    meta,
    tags: TAGS.filter((tag) => recipe.tagIds.includes(tag.id)).map((tag) => tag.name).join(', '),
    ingredients: recipe.ingredients.map((i) => ({ quantity: formatQuantity(i.quantity), name: i.note ? `${i.name} (${i.note})` : i.name })),
    steps: recipe.steps.map((s) => s.text),
    tips: recipe.tips.map((tip) => `${t.tipTypes[tip.type]}: ${tip.text}`),
    story: recipe.story,
    source: recipe.sourceName ?? recipe.sourceUrl,
  };
}
