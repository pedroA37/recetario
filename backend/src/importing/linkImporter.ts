import { RecipeDraftBuilder, type RecipeDraft } from '@recetario/domain';
import * as cheerio from 'cheerio';
import { NoRecipeFound, RecipeImporter } from './recipeImporter.ts';
import type { SafeResponse } from './safeFetch.ts';

/** Lo que interesa de un schema.org/Recipe, ya como texto plano. */
export interface ExtractedRecipe {
  readonly name: string;
  readonly yield: string | null;
  readonly ingredients: readonly string[];
  readonly steps: readonly string[];
  readonly prepMinutes: number | null;
  readonly cookMinutes: number | null;
  readonly imageUrl: string | null;
  readonly url: string;
  readonly siteName: string;
}

/** "PT1H30M" → 90. */
export function isoDurationToMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(value.trim());
  if (!match) return null;
  const [, d, h, m] = match;
  const total = Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(m ?? 0);
  return total > 0 ? total : null;
}

const plain = (value: unknown): string => (typeof value === 'string' ? cheerio.load(`<p>${value}</p>`)('p').text().replace(/\s+/g, ' ').trim() : '');

const isRecipe = (node: unknown): node is Record<string, unknown> => {
  if (!node || typeof node !== 'object') return false;
  const type = (node as Record<string, unknown>)['@type'];
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
};

/** Busca un Recipe en el JSON-LD: suelto, en una lista o dentro de `@graph`. */
export function findRecipeNode(data: unknown): Record<string, unknown> | null {
  const queue: unknown[] = [data];
  while (queue.length) {
    const node = queue.shift();
    if (Array.isArray(node)) queue.push(...node);
    else if (isRecipe(node)) return node;
    else if (node && typeof node === 'object' && '@graph' in node) queue.push((node as Record<string, unknown>)['@graph']);
  }
  return null;
}

function instructions(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/\n+/).map(plain).filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): string[] => {
    if (typeof item === 'string') return [plain(item)].filter(Boolean);
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      if (o['@type'] === 'HowToSection') return instructions(o.itemListElement);
      return [plain(o.text ?? o.name)].filter(Boolean);
    }
    return [];
  });
}

function imageOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return imageOf(value[0]);
  if (value && typeof value === 'object') return imageOf((value as Record<string, unknown>).url);
  return null;
}

function yieldOf(value: unknown): string | null {
  if (Array.isArray(value)) return yieldOf(value[0]);
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value : null;
}

/** Extrae la receta del HTML (JSON-LD y, si no hay, microdatos). Exportada para los tests. */
export function extractRecipe(html: string, url: string): ExtractedRecipe | null {
  const $ = cheerio.load(html);
  const siteName = $('meta[property="og:site_name"]').attr('content')?.trim() || new URL(url).hostname.replace(/^www\./, '');
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    let data: unknown;
    try {
      data = JSON.parse($(script).text());
    } catch {
      continue;
    }
    const node = findRecipeNode(data);
    if (!node) continue;
    return {
      name: plain(node.name),
      yield: yieldOf(node.recipeYield),
      ingredients: (Array.isArray(node.recipeIngredient) ? node.recipeIngredient : Array.isArray(node.ingredients) ? node.ingredients : []).map(plain).filter(Boolean),
      steps: instructions(node.recipeInstructions),
      prepMinutes: isoDurationToMinutes(node.prepTime),
      cookMinutes: isoDurationToMinutes(node.cookTime),
      imageUrl: imageOf(node.image),
      url,
      siteName,
    };
  }
  const scope = $('[itemtype*="schema.org/Recipe"]').first();
  if (scope.length) {
    const prop = (name: string) => scope.find(`[itemprop="${name}"]`);
    return {
      name: prop('name').first().text().trim(),
      yield: prop('recipeYield').first().text().trim() || null,
      ingredients: [...prop('recipeIngredient').toArray(), ...prop('ingredients').toArray()].map((el) => $(el).text().replace(/\s+/g, ' ').trim()).filter(Boolean),
      steps: prop('recipeInstructions').toArray().flatMap((el) => {
        const items = $(el).find('li');
        return (items.length ? items.toArray() : [el]).map((li) => $(li).text().replace(/\s+/g, ' ').trim());
      }).filter(Boolean),
      prepMinutes: isoDurationToMinutes(prop('prepTime').attr('content') ?? prop('prepTime').attr('datetime')),
      cookMinutes: isoDurationToMinutes(prop('cookTime').attr('content') ?? prop('cookTime').attr('datetime')),
      imageUrl: prop('image').attr('src') ?? prop('image').attr('content') ?? null,
      url,
      siteName,
    };
  }
  return null;
}

export function toDraft(recipe: ExtractedRecipe, photoUrl: string | null): RecipeDraft {
  const builder = new RecipeDraftBuilder().name(recipe.name).source(recipe.url, recipe.siteName);
  const servings = recipe.yield ? Number(/\d+(?:[.,]\d+)?/.exec(recipe.yield)?.[0].replace(',', '.')) : NaN;
  builder.servings(Number.isFinite(servings) && servings > 0 ? servings : null);
  recipe.ingredients.forEach((line) => builder.ingredientLine(line));
  recipe.steps.forEach((line) => builder.stepLine(line));
  const draft = builder.build();
  // Los tiempos de schema.org son de toda la receta: si los pasos no tienen, se asignan al primero (preparación) y al último (cocción).
  const steps = [...draft.steps];
  if (steps.length && steps.every((s) => s.durationMinMinutes === null)) {
    if (recipe.prepMinutes) steps[0] = { ...steps[0]!, durationMinMinutes: recipe.prepMinutes };
    if (recipe.cookMinutes) {
      const last = steps.length - 1;
      steps[last] = { ...steps[last]!, durationMinMinutes: (steps[last]!.durationMinMinutes ?? 0) + recipe.cookMinutes };
    }
  }
  return { ...draft, steps, photoUrl };
}

export interface LinkImporterDeps {
  readonly fetchPage: (url: string) => Promise<SafeResponse>;
  /** Descarga la foto y la guarda como foto propia; null si no se pudo. */
  readonly savePhoto: (imageUrl: string) => Promise<string | null>;
}

/** CU06: importar desde un link (JSON-LD o microdatos de schema.org/Recipe). */
export class LinkImporter extends RecipeImporter<string, SafeResponse, ExtractedRecipe> {
  private readonly deps: LinkImporterDeps;

  constructor(deps: LinkImporterDeps) {
    super();
    this.deps = deps;
  }

  protected read(url: string): Promise<SafeResponse> {
    return this.deps.fetchPage(url);
  }

  protected async extract(page: SafeResponse): Promise<ExtractedRecipe> {
    if (!/html|xml/i.test(page.contentType)) throw new NoRecipeFound();
    const recipe = extractRecipe(page.body.toString('utf8'), page.url);
    if (!recipe || !recipe.name || (!recipe.ingredients.length && !recipe.steps.length)) throw new NoRecipeFound();
    return recipe;
  }

  protected async toDrafts(recipe: ExtractedRecipe): Promise<RecipeDraft[]> {
    let photo: string | null = null;
    if (recipe.imageUrl) {
      try {
        photo = await this.deps.savePhoto(new URL(recipe.imageUrl, recipe.url).href);
      } catch {
        photo = null;
      }
    }
    return [toDraft(recipe, photo)];
  }
}
