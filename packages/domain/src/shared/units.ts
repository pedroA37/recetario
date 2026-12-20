export const UNITS = ['G', 'KG', 'ML', 'L', 'UNIT', 'TBSP', 'TSP', 'CUP', 'PINCH', 'TO_TASTE'] as const;
export type Unit = (typeof UNITS)[number];

/** Sinónimos que acepta el parser (ya normalizados: minúsculas y sin tildes). */
export const UNIT_SYNONYMS: Readonly<Record<string, Unit>> = {
  g: 'G', gr: 'G', grs: 'G', gramo: 'G', gramos: 'G',
  kg: 'KG', kgs: 'KG', kilo: 'KG', kilos: 'KG', kilogramo: 'KG', kilogramos: 'KG',
  ml: 'ML', cc: 'ML', mililitro: 'ML', mililitros: 'ML',
  l: 'L', lt: 'L', lts: 'L', litro: 'L', litros: 'L',
  cda: 'TBSP', cdas: 'TBSP', cucharada: 'TBSP', cucharadas: 'TBSP',
  cdita: 'TSP', cditas: 'TSP', cucharadita: 'TSP', cucharaditas: 'TSP',
  taza: 'CUP', tazas: 'CUP',
  pizca: 'PINCH', pizcas: 'PINCH',
  u: 'UNIT', unidad: 'UNIT', unidades: 'UNIT',
};

export interface Quantity {
  /** null = "a gusto" (unidad TO_TASTE). */
  readonly amount: number | null;
  readonly unit: Unit;
}

export function isToTaste(quantity: Quantity): boolean {
  return quantity.unit === 'TO_TASTE' || quantity.amount === null;
}

const UNICODE_FRACTIONS: Readonly<Record<string, number>> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

/**
 * Patrón de cantidad al principio de un texto: entero, decimal con coma o punto,
 * fracción (1/2), mixto (1 1/2) o fracción unicode (½, 1½).
 */
export const QUANTITY_PATTERN = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+\s*[½¼¾⅓⅔]|[½¼¾⅓⅔]|\d+(?:[.,]\d+)?)`;

export function parseAmount(raw: string): number | null {
  const text = raw.trim();
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(text);
  if (mixed) return fraction(Number(mixed[2]), Number(mixed[3]), Number(mixed[1]));
  const simple = /^(\d+)\/(\d+)$/.exec(text);
  if (simple) return fraction(Number(simple[1]), Number(simple[2]), 0);
  const unicode = /^(\d*)\s*([½¼¾⅓⅔])$/.exec(text);
  if (unicode) return Number(unicode[1] || 0) + (UNICODE_FRACTIONS[unicode[2] ?? ''] ?? 0);
  const decimal = Number(text.replace(',', '.'));
  return Number.isFinite(decimal) ? decimal : null;
}

function fraction(numerator: number, denominator: number, whole: number): number | null {
  return denominator === 0 ? null : whole + numerator / denominator;
}
