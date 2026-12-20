import { describe, expect, it } from 'vitest';
import { RecipeDraftBuilder } from './recipeDraftBuilder.ts';
import { detectHeader, parseRecipeText } from './recipeTextParser.ts';

interface Example {
  title: string;
  text: string;
  name: string | null;
  servings?: number;
  ingredients: number;
  steps: number;
  check?: (r: ReturnType<typeof parseRecipeText>) => void;
}

// 15 recetas de ejemplo con formatos distintos (ESPECIFICACION.md §11).
const EXAMPLES: Example[] = [
  {
    title: '1. Con encabezados clásicos',
    text: `Torta de ricota
Ingredientes
500 g de ricota
3 huevos
1 taza de azúcar
Preparación
Batir los huevos con el azúcar.
Agregar la ricota y mezclar.
Hornear 40 minutos a 180°.`,
    name: 'Torta de ricota', ingredients: 3, steps: 3,
    check: (r) => expect(r.steps[2]).toMatchObject({ type: 'WAIT', durationMinMinutes: 40 }),
  },
  {
    title: '2. Sin encabezados',
    text: `500 g de harina
10 g de sal
300 ml de agua
Mezclar todo y amasar 10 minutos
Dejar levar 1 hora`,
    name: null, ingredients: 3, steps: 2,
  },
  {
    title: '3. Encabezados en mayúsculas, con dos puntos y sin tildes',
    text: `Flan casero
INGREDIENTES:
1 litro de leche
6 huevos
200 g de azucar
PREPARACION:
Hacer un caramelo.
Llevar a la heladera 4 horas.`,
    name: 'Flan casero', ingredients: 3, steps: 2,
    check: (r) => expect(r.steps[1]).toMatchObject({ type: 'WAIT', durationMinMinutes: 240 }),
  },
  {
    title: '4. Fracciones',
    text: `Ingredientes
1/2 taza de leche
1 1/2 tazas de harina
¾ taza de azúcar
Pasos
Mezclar.`,
    name: null, ingredients: 3, steps: 1,
    check: (r) => expect(r.ingredients.map((i) => i.amount)).toEqual([0.5, 1.5, 0.75]),
  },
  {
    title: '5. "A gusto" y "c/n"',
    text: `Ingredientes
2 papas
Sal a gusto
Pimienta c/n
Aceite c/n
Preparación
Freír las papas.`,
    name: null, ingredients: 4, steps: 1,
    check: (r) => expect(r.ingredients.filter((i) => i.unit === 'TO_TASTE')).toHaveLength(3),
  },
  {
    title: '6. Coma decimal',
    text: `Ingredientes
1,5 kg de harina
0,5 l de leche
Procedimiento
Unir.`,
    name: null, ingredients: 2, steps: 1,
    check: (r) => expect(r.ingredients.map((i) => [i.amount, i.unit])).toEqual([[1.5, 'KG'], [0.5, 'L']]),
  },
  {
    title: '7. Rangos de tiempo',
    text: `Ingredientes
200 g de arroz
Preparación
Hervir de 15 a 18 minutos.
Dejar reposar 3-5 min.`,
    name: null, ingredients: 1, steps: 2,
    check: (r) => {
      expect(r.steps[0]).toMatchObject({ durationMinMinutes: 15, durationMaxMinutes: 18, type: 'PREP' });
      expect(r.steps[1]).toMatchObject({ durationMinMinutes: 3, durationMaxMinutes: 5, type: 'WAIT' });
    },
  },
  {
    title: '8. Con viñetas y pasos numerados',
    text: `Ingredientes:
- 2 huevos
• 100 g de queso rallado
* 1 cda de manteca
Preparación:
1. Batir los huevos.
2. Agregar el queso.
3) Cocinar en la manteca 5 minutos.`,
    name: null, ingredients: 3, steps: 3,
    check: (r) => expect(r.steps.map((s) => s.text)).toEqual(['Batir los huevos.', 'Agregar el queso.', 'Cocinar en la manteca 5 minutos.']),
  },
  {
    title: '9. Porciones',
    text: `Tarta de jamón y queso
Para 6 porciones
Ingredientes
2 tapas de tarta
200 g de jamón cocido
Preparación
Armar y hornear 30 min.`,
    name: 'Tarta de jamón y queso', servings: 6, ingredients: 2, steps: 1,
  },
  {
    title: '10. "Modo de preparación" y unidades sin número',
    text: `Ingredientes
pizca de sal
taza de leche
Modo de preparación
Mezclar.`,
    name: null, ingredients: 2, steps: 1,
    check: (r) => expect(r.ingredients.map((i) => [i.amount, i.unit])).toEqual([[1, 'PINCH'], [1, 'CUP']]),
  },
  {
    title: '11. Ingredientes sin cantidad dentro de la sección',
    text: `Ingredientes
Ralladura de 1 limón
un huevo
Pasos
Mezclar.`,
    name: null, ingredients: 2, steps: 1,
    check: (r) => expect(r.ingredients[0]?.uncertain).toBe(true),
  },
  {
    title: '12. Pasos largos de espera',
    text: `Pollo marinado
Ingredientes
1 kg de pollo
1/2 taza de salsa de soja
Preparación
Marinar el pollo en la soja 2 horas.
Llevar al horno 45 minutos.`,
    name: 'Pollo marinado', ingredients: 2, steps: 2,
    check: (r) => expect(r.steps.map((s) => s.type)).toEqual(['WAIT', 'WAIT']),
  },
  {
    title: '13. Abreviaturas de unidades',
    text: `200 grs de manteca
2 cdas de cacao
1 cdita de esencia de vainilla
250 cc de crema
Batir todo 5 min`,
    name: null, ingredients: 4, steps: 1,
    check: (r) => expect(r.ingredients.map((i) => i.unit)).toEqual(['G', 'TBSP', 'TSP', 'ML']),
  },
  {
    title: '14. Con título y sin encabezados',
    text: `Panqueques
2 huevos
1 taza de harina
1 taza de leche
Mezclar y dejar reposar 30 minutos.
Cocinar en sartén caliente 1 min por lado.`,
    name: 'Panqueques', ingredients: 3, steps: 2,
  },
  {
    title: '15. Renglones vacíos y espacios de más',
    text: `

  Ingredientes

   300 g de fideos

  Preparación

   Hervir 10 minutos.

`,
    name: null, ingredients: 1, steps: 1,
  },
];

describe('parseRecipeText: 15 recetas de ejemplo', () => {
  it.each(EXAMPLES)('$title', ({ text, name, servings, ingredients, steps, check }) => {
    const result = parseRecipeText(text);
    expect(result.name).toBe(name);
    if (servings !== undefined) expect(result.servings).toBe(servings);
    expect(result.ingredients).toHaveLength(ingredients);
    expect(result.steps).toHaveLength(steps);
    check?.(result);
  });
});

describe('detectHeader', () => {
  it.each([
    ['Ingredientes', 'INGREDIENTS'],
    ['INGREDIENTES:', 'INGREDIENTS'],
    ['Preparación', 'STEPS'],
    ['preparacion:', 'STEPS'],
    ['Pasos', 'STEPS'],
    ['Procedimiento', 'STEPS'],
    ['Mezclar los ingredientes', null],
  ])('%s', (line, expected) => {
    expect(detectHeader(line)).toBe(expected);
  });
});

describe('RecipeDraftBuilder', () => {
  it('arma un borrador por partes (dictado guiado)', () => {
    const draft = new RecipeDraftBuilder()
      .name('  Tostadas  ')
      .ingredientLine('2 rebanadas de pan')
      .ingredientLine('manteca')
      .stepLine('Tostar 3 minutos')
      .stepLine('   ')
      .source('https://ejemplo.com', 'Ejemplo')
      .build();
    expect(draft.name).toBe('Tostadas');
    expect(draft.ingredients).toHaveLength(2);
    expect(draft.ingredients[1]).toMatchObject({ unit: 'TO_TASTE', name: 'manteca' });
    expect(draft.steps).toHaveLength(1);
    expect(draft.sourceUrl).toBe('https://ejemplo.com');
  });

  it('el nombre escrito por el usuario tiene prioridad sobre el detectado en el texto', () => {
    const draft = new RecipeDraftBuilder().name('Mi flan').text('Flan\nIngredientes\n2 huevos\nPasos\nBatir').build();
    expect(draft.name).toBe('Mi flan');
  });
});
