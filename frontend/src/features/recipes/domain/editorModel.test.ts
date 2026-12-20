import { BASE_INGREDIENTS, RecipeDraftBuilder } from '@recetario/domain';
import { describe, expect, it } from 'vitest';
import { draftToEditorState, editorStateToRecipe, emptyEditorState, parseNumber, recipeSearchText, recipeToEditorState, type EditorState } from './editorModel.ts';

function counter() {
  let n = 0;
  return () => `id-${++n}`;
}

const ctx = (newId = counter()) => ({
  id: 'recipe-1', cookbookId: 'cb-1', sectionId: null, forkedFromId: null, photoUrl: null,
  version: 0, updatedBy: null, now: new Date('2026-12-20T12:00:00Z'), catalog: BASE_INGREDIENTS, newId,
});

describe('editorModel (CU03)', () => {
  it('convierte un texto pegado en receta y vincula el catálogo', () => {
    const draft = new RecipeDraftBuilder()
      .text('Torta\nPara 8 porciones\nIngredientes\n3 huevos\n200 g de dulce de membrillo\nSal a gusto\nPreparación\nBatir 5 min\nHornear 40 minutos')
      .build();
    const state = draftToEditorState(draft, counter());
    const { recipe, newIngredients } = editorStateToRecipe(state, ctx());

    expect(recipe.name).toBe('Torta');
    expect(recipe.servings).toBe(8);
    expect(recipe.ingredients.map((i) => i.name)).toEqual(['Huevo', 'dulce de membrillo', 'Sal']);
    expect(recipe.ingredients[0]).toMatchObject({ kind: 'SIMPLE', quantity: { amount: 3, unit: 'UNIT' } });
    expect(recipe.ingredients[2]?.quantity).toEqual({ amount: null, unit: 'TO_TASTE' });
    expect(newIngredients.map((i) => i.name)).toEqual(['dulce de membrillo']);
    expect(recipe.steps.map((s) => [s.type, s.durationMinMinutes])).toEqual([['PREP', 5], ['WAIT', 40]]);
  });

  it('no duplica un ingrediente nuevo repetido en la misma receta', () => {
    const base = emptyEditorState(counter());
    const state: EditorState = {
      ...base,
      name: 'X',
      ingredients: [
        { key: 'a', kind: 'SIMPLE', subRecipeId: null, name: 'Membrillo', amount: '1', unit: 'UNIT', note: '', uncertain: false },
        { key: 'b', kind: 'SIMPLE', subRecipeId: null, name: 'membrillos', amount: '2', unit: 'UNIT', note: '', uncertain: false },
      ],
    };
    expect(editorStateToRecipe(state, ctx()).newIngredients).toHaveLength(1);
  });

  it('ignora renglones vacíos y conserva la asociación ingrediente-paso', () => {
    const base = emptyEditorState(counter());
    const state: EditorState = {
      ...base,
      name: 'Té',
      ingredients: [
        { key: 'agua', kind: 'SIMPLE', subRecipeId: null, name: 'agua', amount: '250', unit: 'ML', note: '', uncertain: false },
        { key: 'vacio', kind: 'SIMPLE', subRecipeId: null, name: '  ', amount: '', unit: 'UNIT', note: '', uncertain: false },
      ],
      steps: [
        { key: 's1', text: 'Hervir el agua', type: 'PREP', min: '3', max: '5', ingredientKeys: ['agua', 'vacio'] },
        { key: 's2', text: ' ', type: 'PREP', min: '', max: '', ingredientKeys: [] },
      ],
    };
    const { recipe } = editorStateToRecipe(state, ctx());
    expect(recipe.ingredients).toHaveLength(1);
    expect(recipe.steps).toEqual([expect.objectContaining({ id: 's1', durationMinMinutes: 3, durationMaxMinutes: 5, ingredientIds: ['agua'] })]);
  });

  it('arma el molde, la ficha y los consejos', () => {
    const base = emptyEditorState(counter());
    const { recipe } = editorStateToRecipe(
      {
        ...base, name: 'Budín', moldShape: 'RECTANGULAR', moldWidth: '10', moldLength: '25,5', difficulty: 'EASY', costLevel: '2',
        tagIds: ['dish-postre'], tips: [{ key: 't1', type: 'FREEZING', text: 'Se congela bien' }, { key: 't2', type: 'AUTHOR', text: ' ' }],
        story: 'De la abuela', sourceUrl: '', sourceName: 'Cuaderno',
      },
      ctx(),
    );
    expect(recipe.mold).toEqual({ shape: 'RECTANGULAR', widthCm: 10, lengthCm: 25.5 });
    expect(recipe).toMatchObject({ difficulty: 'EASY', costLevel: 2, tagIds: ['dish-postre'], story: 'De la abuela', sourceUrl: null, sourceName: 'Cuaderno' });
    expect(recipe.tips).toEqual([{ id: 't1', type: 'FREEZING', text: 'Se congela bien' }]);
  });

  it('ida y vuelta: receta → formulario → receta', () => {
    const draft = new RecipeDraftBuilder().text('Flan\nIngredientes\n1 litro de leche\n6 huevos\nPasos\nHornear 1 hora').build();
    const first = editorStateToRecipe(draftToEditorState(draft, counter()), ctx()).recipe;
    const again = editorStateToRecipe(recipeToEditorState(first), ctx()).recipe;
    expect(again).toEqual(first);
  });

  it('parseNumber acepta coma o punto', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('1.5')).toBe(1.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });

  it('el texto de búsqueda no tiene tildes ni mayúsculas', () => {
    expect(recipeSearchText({ name: 'Budín de Limón', ingredients: [] })).toBe('budin de limon');
  });
});
