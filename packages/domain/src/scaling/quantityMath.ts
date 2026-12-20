import type { Quantity, Unit } from '../shared/units.ts';

// Experto en información: escalar, convertir y sumar cantidades (CU12, CU14).

export type Dimension = 'MASS' | 'VOLUME' | 'COUNT' | 'PINCH' | 'TO_TASTE';

/** Factor a la unidad base de su dimensión: gramos para masa, mililitros para volumen. */
const TO_BASE: Partial<Record<Unit, number>> = { G: 1, KG: 1000, ML: 1, L: 1000, CUP: 240, TBSP: 15, TSP: 5 };

export function dimensionOf(unit: Unit): Dimension {
  switch (unit) {
    case 'G':
    case 'KG':
      return 'MASS';
    case 'ML':
    case 'L':
    case 'CUP':
    case 'TBSP':
    case 'TSP':
      return 'VOLUME';
    case 'UNIT':
      return 'COUNT';
    case 'PINCH':
      return 'PINCH';
    case 'TO_TASTE':
      return 'TO_TASTE';
  }
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * Redondeo por unidad (CU12): unidades enteras a la media unidad más cercana (mínimo 0,5);
 * gramos y mililitros a enteros; tazas y cucharas a cuartos.
 * Decisiones propias (la especificación no las fija): kg y l a centésimos; pizcas como unidades.
 */
export function roundForUnit(amount: number, unit: Unit): number {
  switch (unit) {
    case 'UNIT':
    case 'PINCH':
      return Math.max(0.5, roundTo(amount, 0.5));
    case 'G':
    case 'ML':
      return Math.max(1, Math.round(amount));
    case 'CUP':
    case 'TBSP':
    case 'TSP':
      return Math.max(0.25, roundTo(amount, 0.25));
    case 'KG':
    case 'L':
      return Math.max(0.01, Math.round(amount * 100) / 100);
    case 'TO_TASTE':
      return amount;
  }
}

/** Escala sin redondear. "A gusto" no se escala. */
export function scaleQuantity(quantity: Quantity, factor: number): Quantity {
  if (quantity.amount === null || quantity.unit === 'TO_TASTE') return quantity;
  return { amount: quantity.amount * factor, unit: quantity.unit };
}

export function roundQuantity(quantity: Quantity): Quantity {
  if (quantity.amount === null) return quantity;
  return { amount: roundForUnit(quantity.amount, quantity.unit), unit: quantity.unit };
}

/**
 * Convierte entre unidades. Dentro de la misma dimensión siempre; entre volumen y masa solo
 * con densidad (g/ml): 1 taza = 240 ml, 1 cda = 15 ml, 1 cdita = 5 ml. Si no se puede, null.
 */
export function convertQuantity(quantity: Quantity, target: Unit, densityGPerMl: number | null): Quantity | null {
  if (quantity.amount === null) return null;
  if (quantity.unit === target) return quantity;
  const from = dimensionOf(quantity.unit);
  const to = dimensionOf(target);
  const fromBase = TO_BASE[quantity.unit];
  const toBase = TO_BASE[target];
  if (fromBase === undefined || toBase === undefined) return null;
  let base = quantity.amount * fromBase;
  if (from !== to) {
    if (!densityGPerMl) return null;
    base = from === 'VOLUME' ? base * densityGPerMl : base / densityGPerMl;
  }
  return { amount: base / toBase, unit: target };
}

/** Suma dos cantidades si son compatibles (misma dimensión), en la unidad de la primera. */
export function addQuantities(a: Quantity, b: Quantity): Quantity | null {
  if (a.amount === null || b.amount === null) return null;
  const converted = convertQuantity(b, a.unit, null);
  return converted && converted.amount !== null ? { amount: a.amount + converted.amount, unit: a.unit } : null;
}

/** Tazas y cucharas → gramos (con densidad). Sin densidad devuelve la cantidad original. */
export function toGrams(quantity: Quantity, densityGPerMl: number | null): Quantity {
  if (dimensionOf(quantity.unit) !== 'VOLUME' || quantity.unit === 'ML' || quantity.unit === 'L') return quantity;
  const grams = convertQuantity(quantity, 'G', densityGPerMl);
  return grams ? roundQuantity(grams) : quantity;
}

/** Gramos → tazas o cucharas (con densidad), eligiendo la medida más cómoda. */
export function toCups(quantity: Quantity, densityGPerMl: number | null): Quantity {
  if (dimensionOf(quantity.unit) !== 'MASS') return quantity;
  const cups = convertQuantity(quantity, 'CUP', densityGPerMl);
  if (!cups || cups.amount === null) return quantity;
  if (cups.amount >= 0.25) return roundQuantity(cups);
  const tbsp = convertQuantity(quantity, 'TBSP', densityGPerMl);
  if (tbsp && tbsp.amount !== null && tbsp.amount >= 1) return roundQuantity(tbsp);
  const tsp = convertQuantity(quantity, 'TSP', densityGPerMl);
  return tsp ? roundQuantity(tsp) : quantity;
}
