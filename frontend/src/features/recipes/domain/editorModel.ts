import {
  findIngredient,
  matchKey,
  type Difficulty,
  type Ingredient,
  type Mold,
  type Recipe,
  type RecipeDraft,
  type RecipeIngredient,
  type Step,
  type StepType,
  type Tip,
  type TipType,
  type Unit,
} from '@recetario/domain';

// Estado del formulario de receta. Lo usan la carga manual y la revisión de borradores
// (texto pegado y dictado): las tres terminan en la misma pantalla (CU03).
// Los números se editan como texto y se convierten al guardar.

export interface EditorIngredient {
  readonly key: string;
  readonly kind: 'SIMPLE' | 'SUB_RECIPE';
  readonly subRecipeId: string | null;
  readonly name: string;
  readonly amount: string;
  readonly unit: Unit;
  readonly note: string;
  readonly uncertain: boolean;
}

export interface EditorStep {
  readonly key: string;
  readonly text: string;
  readonly type: StepType;
  readonly min: string;
  readonly max: string;
  readonly ingredientKeys: readonly string[];
}

export interface EditorTip {
  readonly key: string;
  readonly type: TipType;
  readonly text: string;
}

export interface EditorState {
  readonly name: string;
  readonly servings: string;
  readonly yieldQuantity: string;
  readonly yieldUnit: string;
  readonly moldShape: '' | 'ROUND' | 'RECTANGULAR';
  readonly moldDiameter: string;
  readonly moldWidth: string;
  readonly moldLength: string;
  readonly difficulty: '' | Difficulty;
  readonly costLevel: string;
  readonly tagIds: readonly string[];
  readonly tips: readonly EditorTip[];
  readonly story: string;
  readonly sourceUrl: string;
  readonly sourceName: string;
  readonly photoUrl: string | null;
  readonly ingredients: readonly EditorIngredient[];
  readonly steps: readonly EditorStep[];
}

const text = (value: number | null | undefined) => (value === null || value === undefined ? '' : formatNumber(value));

/** 0.5 → "0,5" (coma decimal, como se escribe en Argentina). */
export function formatNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000).replace('.', ',');
}

/** "1,5" o "1.5" → 1.5; vacío o inválido → null. */
export function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

export function emptyIngredient(key: string): EditorIngredient {
  return { key, kind: 'SIMPLE', subRecipeId: null, name: '', amount: '', unit: 'UNIT', note: '', uncertain: false };
}

export function emptyStep(key: string): EditorStep {
  return { key, text: '', type: 'PREP', min: '', max: '', ingredientKeys: [] };
}

export function emptyEditorState(newKey: () => string): EditorState {
  return {
    name: '', servings: '', yieldQuantity: '', yieldUnit: '',
    moldShape: '', moldDiameter: '', moldWidth: '', moldLength: '',
    difficulty: '', costLevel: '', tagIds: [], tips: [], story: '', sourceUrl: '', sourceName: '', photoUrl: null,
    ingredients: [emptyIngredient(newKey())],
    steps: [emptyStep(newKey())],
  };
}

export function draftToEditorState(draft: RecipeDraft, newKey: () => string): EditorState {
  const base = emptyEditorState(newKey);
  const ingredients = draft.ingredients.map<EditorIngredient>((i) => ({
    key: newKey(), kind: 'SIMPLE', subRecipeId: null, name: i.name,
    amount: text(i.amount), unit: i.unit, note: i.note ?? '', uncertain: i.uncertain,
  }));
  const steps = draft.steps.map<EditorStep>((s) => ({
    key: newKey(), text: s.text, type: s.type, min: text(s.durationMinMinutes), max: text(s.durationMaxMinutes), ingredientKeys: [],
  }));
  return {
    ...base,
    name: draft.name,
    servings: text(draft.servings),
    sourceUrl: draft.sourceUrl ?? '',
    sourceName: draft.sourceName ?? '',
    photoUrl: draft.photoUrl ?? null,
    ingredients: ingredients.length ? ingredients : base.ingredients,
    steps: steps.length ? steps : base.steps,
  };
}

export function recipeToEditorState(recipe: Recipe): EditorState {
  const keyById = new Map(recipe.ingredients.map((i) => [i.id, i.id]));
  return {
    name: recipe.name,
    photoUrl: recipe.photoUrl,
    servings: text(recipe.servings),
    yieldQuantity: text(recipe.yieldQuantity),
    yieldUnit: recipe.yieldUnit ?? '',
    moldShape: recipe.mold?.shape ?? '',
    moldDiameter: recipe.mold?.shape === 'ROUND' ? text(recipe.mold.diameterCm) : '',
    moldWidth: recipe.mold?.shape === 'RECTANGULAR' ? text(recipe.mold.widthCm) : '',
    moldLength: recipe.mold?.shape === 'RECTANGULAR' ? text(recipe.mold.lengthCm) : '',
    difficulty: recipe.difficulty ?? '',
    costLevel: text(recipe.costLevel),
    tagIds: recipe.tagIds,
    tips: recipe.tips.map((tip) => ({ key: tip.id, type: tip.type, text: tip.text })),
    story: recipe.story ?? '',
    sourceUrl: recipe.sourceUrl ?? '',
    sourceName: recipe.sourceName ?? '',
    ingredients: recipe.ingredients.map((i) => ({
      key: i.id, kind: i.kind, subRecipeId: i.kind === 'SUB_RECIPE' ? i.subRecipeId : null, name: i.name,
      amount: text(i.quantity.amount), unit: i.quantity.unit, note: i.note ?? '', uncertain: false,
    })),
    steps: recipe.steps.map((s) => ({
      key: s.id, text: s.text, type: s.type, min: text(s.durationMinMinutes), max: text(s.durationMaxMinutes),
      ingredientKeys: s.ingredientIds.filter((id) => keyById.has(id)),
    })),
  };
}

export interface ToRecipeContext {
  readonly id: string;
  readonly cookbookId: string;
  readonly sectionId: string | null;
  readonly forkedFromId: string | null;
  readonly version: number;
  readonly updatedBy: string | null;
  readonly now: Date;
  readonly catalog: readonly Ingredient[];
  readonly newId: () => string;
}

export interface ToRecipeResult {
  readonly recipe: Recipe;
  /** Ingredientes que no estaban en el catálogo: se crean como ingredientes del usuario. */
  readonly newIngredients: readonly Ingredient[];
}

function toMold(state: EditorState): Mold | null {
  if (state.moldShape === 'ROUND') {
    const diameterCm = parseNumber(state.moldDiameter);
    return diameterCm ? { shape: 'ROUND', diameterCm } : null;
  }
  if (state.moldShape === 'RECTANGULAR') {
    const widthCm = parseNumber(state.moldWidth);
    const lengthCm = parseNumber(state.moldLength);
    return widthCm && lengthCm ? { shape: 'RECTANGULAR', widthCm, lengthCm } : null;
  }
  return null;
}

const orNull = (value: string) => value.trim() || null;

/** Convierte el formulario en el agregado Recipe. Ignora renglones vacíos. */
export function editorStateToRecipe(state: EditorState, ctx: ToRecipeContext): ToRecipeResult {
  const catalog = [...ctx.catalog];
  const newIngredients: Ingredient[] = [];
  const idByKey = new Map<string, string>();

  const ingredients: RecipeIngredient[] = [];
  for (const item of state.ingredients) {
    const name = item.name.trim();
    if (!name) continue;
    const id = item.key;
    idByKey.set(item.key, id);
    const amount = item.unit === 'TO_TASTE' ? null : parseNumber(item.amount);
    const quantity = { amount, unit: amount === null ? ('TO_TASTE' as const) : item.unit };
    const note = orNull(item.note);
    if (item.kind === 'SUB_RECIPE' && item.subRecipeId) {
      ingredients.push({ id, kind: 'SUB_RECIPE', subRecipeId: item.subRecipeId, name, quantity, note });
      continue;
    }
    let ingredient = findIngredient(name, catalog);
    if (!ingredient) {
      ingredient = { id: ctx.newId(), ownerId: ctx.updatedBy, name, allergens: [], densityGPerMl: null, storeCategory: 'OTROS' };
      catalog.push(ingredient);
      newIngredients.push(ingredient);
    }
    ingredients.push({ id, kind: 'SIMPLE', ingredientId: ingredient.id, name: ingredient.name, quantity, note });
  }

  const steps: Step[] = state.steps
    .filter((s) => s.text.trim())
    .map((s) => ({
      id: s.key,
      text: s.text.trim(),
      type: s.type,
      durationMinMinutes: parseNumber(s.min),
      durationMaxMinutes: parseNumber(s.max),
      photoUrl: null,
      ingredientIds: s.ingredientKeys.map((key) => idByKey.get(key)).filter((id): id is string => id !== undefined),
    }));

  const tips: Tip[] = state.tips.filter((tip) => tip.text.trim()).map((tip) => ({ id: tip.key, type: tip.type, text: tip.text.trim() }));
  const cost = parseNumber(state.costLevel);

  const recipe: Recipe = {
    id: ctx.id,
    cookbookId: ctx.cookbookId,
    sectionId: ctx.sectionId,
    forkedFromId: ctx.forkedFromId,
    name: state.name.trim(),
    photoUrl: state.photoUrl,
    servings: parseNumber(state.servings),
    yieldQuantity: parseNumber(state.yieldQuantity),
    yieldUnit: orNull(state.yieldUnit),
    mold: toMold(state),
    difficulty: state.difficulty || null,
    costLevel: cost,
    story: orNull(state.story),
    sourceUrl: orNull(state.sourceUrl),
    sourceName: orNull(state.sourceName),
    tagIds: [...state.tagIds],
    tips,
    steps,
    ingredients,
    version: ctx.version,
    updatedAt: ctx.now.toISOString(),
    updatedBy: ctx.updatedBy,
  };
  return { recipe, newIngredients };
}

export { recipeSearchText } from '@recetario/domain';

/** Clave para comparar nombres de ingredientes del usuario sin duplicarlos. */
export const ingredientKey = matchKey;
