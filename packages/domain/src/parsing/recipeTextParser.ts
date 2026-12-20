import { normalizeText } from '../shared/text.ts';
import { parseIngredientLine, type ParsedIngredient } from './ingredientLineParser.ts';
import { parseStepLine, type ParsedStep } from './stepLineParser.ts';

export interface ParsedRecipeText {
  readonly name: string | null;
  readonly servings: number | null;
  readonly ingredients: readonly ParsedIngredient[];
  readonly steps: readonly ParsedStep[];
}

type Section = 'INGREDIENTS' | 'STEPS';

/** Encabezados que cambian de sección, sin importar mayúsculas ni tildes. */
export function detectHeader(line: string): Section | null {
  const text = normalizeText(line).replace(/[:.\-–]+$/, '').trim();
  if (/^ingredientes\b.{0,40}$/.test(text)) return 'INGREDIENTS';
  if (/^(preparacion|pasos|procedimiento|modo de preparacion|instrucciones)\b.{0,40}$/.test(text)) return 'STEPS';
  return null;
}

const SERVINGS = /^(?:(?:para|rinde|porciones:?)\s+)?(\d+)\s*(?:porciones|personas|raciones)?$/;

function detectServings(line: string): number | null {
  const text = normalizeText(line).replace(/[.:]$/, '');
  if (!/porcion|persona|racion|rinde/.test(text)) return null;
  const match = SERVINGS.exec(text) ?? /(\d+)\s*(?:porciones|personas|raciones)/.exec(text);
  return match ? Number(match[1]) : null;
}

function looksLikeTitle(line: string): boolean {
  return line.length <= 80 && !/[.:]$/.test(line) && parseIngredientLine(line) === null;
}

/**
 * Separa un texto pegado o dictado en nombre, porciones, ingredientes y pasos (sin IA).
 * - Con encabezados ("Ingredientes", "Preparación"…): cada renglón va a su sección.
 * - Sin encabezados: los renglones con cantidad son ingredientes; los demás, pasos.
 */
export function parseRecipeText(text: string): ParsedRecipeText {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const hasHeaders = lines.some((l) => detectHeader(l) !== null);

  let name: string | null = null;
  let servings: number | null = null;
  const ingredients: ParsedIngredient[] = [];
  const steps: ParsedStep[] = [];
  let section: Section | null = null;

  lines.forEach((line, index) => {
    const header = detectHeader(line);
    if (header) {
      section = header;
      return;
    }
    const detectedServings = section === null ? detectServings(line) : null;
    if (detectedServings !== null) {
      servings = detectedServings;
      return;
    }
    if (index === 0 && looksLikeTitle(line) && (hasHeaders || lines.length > 2)) {
      name = line;
      return;
    }

    if (section === 'INGREDIENTS') {
      const parsed = parseIngredientLine(line, { inIngredientSection: true });
      if (parsed) ingredients.push(parsed);
    } else if (section === 'STEPS') {
      steps.push(parseStepLine(line));
    } else {
      const parsed = parseIngredientLine(line);
      if (parsed) ingredients.push(parsed);
      else steps.push(parseStepLine(line));
    }
  });

  return { name, servings, ingredients, steps };
}
