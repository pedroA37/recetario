import { parseIngredientLine, type ParsedIngredient } from './ingredientLineParser.ts';
import { parseRecipeText } from './recipeTextParser.ts';
import { parseStepLine, type ParsedStep } from './stepLineParser.ts';

/** Borrador: lo que se muestra en la pantalla de revisión antes de guardar. */
export interface RecipeDraft {
  readonly name: string;
  readonly servings: number | null;
  readonly sourceUrl: string | null;
  readonly sourceName: string | null;
  /** Foto ya subida a la app (importar desde link). */
  readonly photoUrl?: string | null;
  readonly ingredients: readonly ParsedIngredient[];
  readonly steps: readonly ParsedStep[];
}

/** Builder: arma una receta por partes (dictado, texto pegado, importadores). */
export class RecipeDraftBuilder {
  private draftName = '';
  private draftServings: number | null = null;
  private sourceUrl: string | null = null;
  private sourceName: string | null = null;
  private readonly ingredients: ParsedIngredient[] = [];
  private readonly steps: ParsedStep[] = [];

  name(value: string): this {
    this.draftName = value.trim();
    return this;
  }

  servings(value: number | null): this {
    this.draftServings = value;
    return this;
  }

  source(url: string | null, name: string | null): this {
    this.sourceUrl = url;
    this.sourceName = name;
    return this;
  }

  /** Un renglón que el usuario dijo que es ingrediente (dictado, importadores). */
  ingredientLine(line: string): this {
    const parsed = parseIngredientLine(line, { inIngredientSection: true });
    if (parsed) this.ingredients.push(parsed);
    return this;
  }

  stepLine(line: string): this {
    if (line.trim()) this.steps.push(parseStepLine(line));
    return this;
  }

  /** Texto completo sin estructura: el parser decide qué es cada renglón. */
  text(value: string): this {
    const parsed = parseRecipeText(value);
    if (!this.draftName && parsed.name) this.draftName = parsed.name;
    if (this.draftServings === null) this.draftServings = parsed.servings;
    this.ingredients.push(...parsed.ingredients);
    this.steps.push(...parsed.steps);
    return this;
  }

  build(): RecipeDraft {
    return {
      name: this.draftName,
      servings: this.draftServings,
      sourceUrl: this.sourceUrl,
      sourceName: this.sourceName,
      ingredients: [...this.ingredients],
      steps: [...this.steps],
    };
  }
}
