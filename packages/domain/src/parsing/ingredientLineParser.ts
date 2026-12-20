import { normalizeText } from '../shared/text.ts';
import { parseAmount, QUANTITY_PATTERN, UNIT_SYNONYMS, type Unit } from '../shared/units.ts';

export interface ParsedIngredient {
  /** Renglón original, para mostrar en la revisión. */
  readonly line: string;
  readonly amount: number | null;
  readonly unit: Unit;
  readonly name: string;
  readonly note: string | null;
  /** true si el parser tuvo que adivinar: se resalta en la revisión. */
  readonly uncertain: boolean;
}

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  un: 1, una: 1, uno: 1, medio: 0.5, media: 0.5, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
  siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12,
};

const TO_TASTE = /\b(a gusto|c\/n|cantidad necesaria)\b/gi;
const LEADING_QUANTITY = new RegExp(`^(${QUANTITY_PATTERN})\\s*(.*)$`);

/** Quita viñetas y numeración: "- ", "• ", "* ", "1. ", "1) ". */
export function stripListMarker(line: string): string {
  return line.replace(/^\s*(?:[-•*·]\s+|\d+\s*[.)]\s+(?=\D))/, '').trim();
}

function cleanName(raw: string): { name: string; note: string | null } {
  let text = raw.trim().replace(/^de\s+/i, '').replace(/[.;]+$/, '').trim();
  let note: string | null = null;
  const paren = /\(([^)]*)\)/.exec(text);
  if (paren) {
    note = paren[1]?.trim() || null;
    text = text.replace(paren[0], '').replace(/\s+/g, ' ').trim();
  }
  const comma = text.indexOf(',');
  if (comma > 0) {
    const after = text.slice(comma + 1).trim();
    note = note ? `${after}, ${note}` : after || null;
    text = text.slice(0, comma).trim();
  }
  return { name: text, note };
}

/** Separa "taza de leche" en unidad + resto, si la primera palabra es una unidad conocida. */
function splitUnit(rest: string): { unit: Unit | null; remainder: string } {
  const match = /^([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\.?(?=\s|$)\s*(.*)$/.exec(rest);
  if (!match) return { unit: null, remainder: rest };
  const unit = UNIT_SYNONYMS[normalizeText(match[1] ?? '')];
  return unit ? { unit, remainder: match[2] ?? '' } : { unit: null, remainder: rest };
}

export interface IngredientParseOptions {
  /** Dentro de la sección "Ingredientes": todo renglón es ingrediente aunque no tenga cantidad. */
  readonly inIngredientSection?: boolean;
}

/**
 * Interpreta un renglón de ingrediente (ESPECIFICACION.md CU03).
 * Devuelve null si el renglón no parece un ingrediente (fuera de la sección de ingredientes).
 */
export function parseIngredientLine(rawLine: string, options: IngredientParseOptions = {}): ParsedIngredient | null {
  const line = rawLine.trim();
  const text = stripListMarker(line);
  if (!text) return null;

  if (TO_TASTE.test(text)) {
    TO_TASTE.lastIndex = 0;
    const { name, note } = cleanName(text.replace(TO_TASTE, ' ').replace(/\s+/g, ' '));
    return { line, amount: null, unit: 'TO_TASTE', name, note, uncertain: false };
  }

  const numeric = LEADING_QUANTITY.exec(text);
  if (numeric) {
    const amount = parseAmount(numeric[1] ?? '');
    const { unit, remainder } = splitUnit(numeric[2] ?? '');
    const { name, note } = cleanName(remainder);
    if (amount !== null && name) {
      return { line, amount, unit: unit ?? 'UNIT', name, note, uncertain: false };
    }
  }

  // "una pizca de sal", "media taza de leche", "un huevo"
  const wordMatch = /^([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s+(.*)$/.exec(text);
  const wordAmount = wordMatch ? WORD_NUMBERS[normalizeText(wordMatch[1] ?? '')] : undefined;
  if (wordMatch && wordAmount !== undefined) {
    const { unit, remainder } = splitUnit(wordMatch[2] ?? '');
    if (unit || options.inIngredientSection) {
      const { name, note } = cleanName(remainder);
      if (name) return { line, amount: wordAmount, unit: unit ?? 'UNIT', name, note, uncertain: false };
    }
  }

  // "pizca de sal", "taza de leche": unidad sin número → 1
  const { unit, remainder } = splitUnit(text);
  if (unit && remainder) {
    const { name, note } = cleanName(remainder);
    return { line, amount: 1, unit, name, note, uncertain: true };
  }

  if (!options.inIngredientSection) return null;
  const { name, note } = cleanName(text);
  return { line, amount: null, unit: 'TO_TASTE', name, note, uncertain: true };
}

/** ¿El renglón empieza con una cantidad? (para separar ingredientes de pasos sin encabezados) */
export function startsWithQuantity(rawLine: string): boolean {
  return parseIngredientLine(rawLine) !== null;
}
