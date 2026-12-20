import { describe, expect, it } from 'vitest';
import { parseStepLine } from './stepLineParser.ts';

const parse = (line: string) => {
  const r = parseStepLine(line);
  return { text: r.text, type: r.type, min: r.durationMinMinutes, max: r.durationMaxMinutes };
};

describe('parseStepLine (CU03)', () => {
  it.each([
    ['Hervir 30 minutos', 30, null],
    ['Cocinar 1 hora a fuego bajo', 60, null],
    ['Revolver de 3 a 5 min', 3, 5],
    ['Saltear 3-5 min', 3, 5],
    ['Cocinar media hora', 30, null],
    ['Cocinar 1 hora y media', 90, null],
    ['Batir 2 min y luego 3 min más', 5, null],
    ['Mezclar todo', null, null],
  ])('%s', (line, min, max) => {
    expect(parse(line)).toMatchObject({ min, max });
  });

  it.each([
    'Dejar reposar 20 minutos',
    'Llevar a la heladera 2 horas',
    'Hornear 40 minutos a 180°',
    'Dejar levar hasta que duplique',
    'Dejar enfriar',
    'Marinar toda la noche',
  ])('"%s" es de espera', (line) => {
    expect(parseStepLine(line).type).toBe('WAIT');
  });

  it('el resto es de preparación (levadura no es levar)', () => {
    expect(parseStepLine('Agregar la levadura y amasar 10 min').type).toBe('PREP');
  });

  it('quita la numeración', () => {
    expect(parse('1. Precalentar').text).toBe('Precalentar');
    expect(parse('Paso 2: Batir los huevos').text).toBe('Batir los huevos');
    expect(parse('3) Servir').text).toBe('Servir');
  });

  it('"2 huevos" no es una duración en horas', () => {
    expect(parse('Agregar 2 huevos').min).toBeNull();
  });
});
