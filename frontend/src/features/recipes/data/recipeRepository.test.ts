import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../shared/db/db.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { emptyEditorState, type EditorState } from '../domain/editorModel.ts';
import { ingredientRepository } from './ingredientRepository.ts';
import { recipeRepository, RecipeValidationFailed } from './recipeRepository.ts';

let n = 0;
const key = () => `k-${++n}`;

function tea(overrides: Partial<EditorState> = {}): EditorState {
  return {
    ...emptyEditorState(key),
    name: 'Té de jengibre',
    ingredients: [
      { key: key(), kind: 'SIMPLE', subRecipeId: null, name: 'Agua', amount: '250', unit: 'ML', note: '', uncertain: false },
      { key: key(), kind: 'SIMPLE', subRecipeId: null, name: 'Jengibre', amount: '1', unit: 'UNIT', note: '', uncertain: false },
    ],
    steps: [{ key: key(), text: 'Hervir 5 minutos', type: 'PREP', min: '5', max: '', ingredientKeys: [] }],
    ...overrides,
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ingredientRepository.seedBaseCatalog();
});

describe('recipeRepository.create (CU03)', () => {
  it('crea "Mi recetario" una sola vez', async () => {
    const a = await cookbookRepository.ensureDefault();
    const b = await cookbookRepository.ensureDefault();
    expect(a.id).toBe(b.id);
    expect(a.name).toBe('Mi recetario');
    expect(await db.cookbooks.count()).toBe(1);
  });

  it('guarda la receta, crea los ingredientes nuevos y encola todo en orden', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const recipe = await recipeRepository.create(tea(), cookbook.id);

    const saved = await recipeRepository.get(recipe.id);
    expect(saved?.searchText).toBe('te de jengibre agua jengibre');
    expect(saved?.ingredients[0]).toMatchObject({ kind: 'SIMPLE', name: 'Agua' });
    expect(await db.ingredients.where('name').equals('Jengibre').count()).toBe(1);

    const queue = await db.syncQueue.orderBy('seq').toArray();
    expect(queue.map((c) => c.entity)).toEqual(['COOKBOOK', 'INGREDIENT', 'RECIPE']);
    expect(new Set(queue.map((c) => c.operationId)).size).toBe(3);
  });

  it('no guarda nada si falta lo mínimo', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const before = await db.syncQueue.count();
    await expect(recipeRepository.create(tea({ name: ' ', steps: [] }), cookbook.id)).rejects.toThrow(RecipeValidationFailed);
    expect(await db.recipes.count()).toBe(0);
    expect(await db.syncQueue.count()).toBe(before);
  });

  it('usa otra receta como base', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const base = await recipeRepository.create(tea({ name: 'Masa' }), cookbook.id);
    const tarta = await recipeRepository.create(
      tea({
        name: 'Tarta',
        ingredients: [{ key: key(), kind: 'SUB_RECIPE', subRecipeId: base.id, name: 'Masa', amount: '1', unit: 'UNIT', note: '', uncertain: false }],
      }),
      cookbook.id,
    );
    expect(tarta.ingredients[0]).toMatchObject({ kind: 'SUB_RECIPE', subRecipeId: base.id });
  });
});

describe('recipeRepository.update (CU04)', () => {
  it('edita la receta, conserva id y versión base, y encola el cambio', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const created = await recipeRepository.create(tea(), cookbook.id, new Date('2026-12-20T10:00:00Z'));
    const updated = await recipeRepository.update(created.id, tea({ name: 'Té de jengibre y limón' }), new Date('2026-12-20T11:00:00Z'));

    expect(updated.id).toBe(created.id);
    expect(updated.version).toBe(created.version);
    expect(updated.updatedAt).toBe('2026-12-20T11:00:00.000Z');
    expect((await recipeRepository.get(created.id))?.searchText).toContain('limon');
    const last = await db.syncQueue.orderBy('seq').last();
    expect(last).toMatchObject({ entity: 'RECIPE', entityId: created.id, operation: 'UPSERT', baseVersion: created.version });
  });

  it('rechaza usarse a sí misma como base', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const created = await recipeRepository.create(tea(), cookbook.id);
    const self = tea({ ingredients: [{ key: key(), kind: 'SUB_RECIPE', subRecipeId: created.id, name: 'x', amount: '1', unit: 'UNIT', note: '', uncertain: false }] });
    await expect(recipeRepository.update(created.id, self, new Date())).rejects.toMatchObject({ errors: ['CYCLE'] });
  });
});

describe('recipeRepository.remove (CU05)', () => {
  it('borra una receta que nadie usa y encola el borrado', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const recipe = await recipeRepository.create(tea(), cookbook.id);
    expect(await recipeRepository.remove(recipe.id, false)).toMatchObject({ deleted: true });
    expect(await recipeRepository.get(recipe.id)).toBeUndefined();
    expect(await db.syncQueue.orderBy('seq').last()).toMatchObject({ operation: 'DELETE', entityId: recipe.id });
  });

  it('si otra receta la usa como base, avisa cuáles y no borra sin confirmar', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const masa = await recipeRepository.create(tea({ name: 'Masa' }), cookbook.id);
    await recipeRepository.create(
      tea({ name: 'Tarta', ingredients: [{ key: key(), kind: 'SUB_RECIPE', subRecipeId: masa.id, name: 'Masa', amount: '1', unit: 'UNIT', note: '', uncertain: false }] }),
      cookbook.id,
    );
    const result = await recipeRepository.remove(masa.id, false);
    expect(result.deleted).toBe(false);
    expect(result.usedBy.map((r) => r.name)).toEqual(['Tarta']);
    expect(await recipeRepository.get(masa.id)).toBeDefined();
  });

  it('con confirmación, borra y deja el ingrediente como texto con el nombre de la receta', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const masa = await recipeRepository.create(tea({ name: 'Masa casera' }), cookbook.id);
    const tarta = await recipeRepository.create(
      tea({ name: 'Tarta', ingredients: [{ key: key(), kind: 'SUB_RECIPE', subRecipeId: masa.id, name: 'Masa casera', amount: '2', unit: 'UNIT', note: '', uncertain: false }] }),
      cookbook.id,
    );
    await recipeRepository.remove(masa.id, true);
    const after = await recipeRepository.get(tarta.id);
    expect(after?.ingredients[0]).toMatchObject({ kind: 'SIMPLE', name: 'Masa casera', quantity: { amount: 2, unit: 'UNIT' } });
    expect(await recipeRepository.get(masa.id)).toBeUndefined();
  });
});
