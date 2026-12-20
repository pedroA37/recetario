import type { StepType } from '../recipes/recipe.ts';
import { normalizeText } from '../shared/text.ts';

export interface ParsedStep {
  readonly line: string;
  readonly text: string;
  readonly type: StepType;
  readonly durationMinMinutes: number | null;
  readonly durationMaxMinutes: number | null;
}

const WAIT_WORDS = /\b(repos\w*|heladera|horn\w*|lev(?:a|ar|e|en|ado|ada|ando)|enfri\w*|marin\w*)\b/;
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(minutos?|mins?|hs?|horas?)`;
const RANGE = new RegExp(String.raw`(?:de\s+)?(${NUM})\s*(?:-|–|a)\s*(${NUM})\s*${UNIT}\b`, 'g');
const SINGLE = new RegExp(String.raw`(${NUM}|media|una|un)\s*${UNIT}(\s+y\s+media)?\b`, 'g');

function toMinutes(value: string, unit: string): number {
  const amount = value === 'media' ? 0.5 : value === 'una' || value === 'un' ? 1 : Number(value.replace(',', '.'));
  return unit.startsWith('h') ? Math.round(amount * 60) : Math.round(amount);
}

/** Quita numeración de pasos: "1. ", "1) ", "Paso 1:", "- ". */
export function stripStepMarker(line: string): string {
  return line
    .trim()
    .replace(/^paso\s*\d+\s*[:.)-]?\s*/i, '')
    .replace(/^(?:[-•*·]\s+|\d+\s*[.)]\s+)/, '')
    .trim();
}

/**
 * Interpreta un renglón de paso: duraciones ("30 minutos", "1 hora", "de 3 a 5 min", "3-5 min")
 * y tipo (WAIT si menciona reposar, heladera, horno, levar, enfriar o marinar; si no, PREP).
 * Si un paso menciona varias duraciones, se suman.
 */
export function parseStepLine(rawLine: string): ParsedStep {
  const line = rawLine.trim();
  const text = stripStepMarker(line);
  let normalized = normalizeText(text);
  const type: StepType = WAIT_WORDS.test(normalized) ? 'WAIT' : 'PREP';

  let min = 0;
  let max = 0;
  let found = false;
  let hasRange = false;

  for (const match of normalized.matchAll(RANGE)) {
    const unit = match[3] ?? 'min';
    min += toMinutes(match[1] ?? '0', unit);
    max += toMinutes(match[2] ?? '0', unit);
    found = true;
    hasRange = true;
  }
  normalized = normalized.replace(RANGE, ' ');

  for (const match of normalized.matchAll(SINGLE)) {
    const minutes = toMinutes(match[1] ?? '0', match[2] ?? 'min') + (match[3] ? 30 : 0);
    min += minutes;
    max += minutes;
    found = true;
  }

  return {
    line,
    text,
    type,
    durationMinMinutes: found ? min : null,
    durationMaxMinutes: found && hasRange ? max : null,
  };
}
