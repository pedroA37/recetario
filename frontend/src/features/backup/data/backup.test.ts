import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../shared/db/db.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { cookLogRepository } from '../../cooklog/index.ts';
import { ingredientRepository } from '../../recipes/data/ingredientRepository.ts';
import { recipeRepository } from '../../recipes/data/recipeRepository.ts';
import { emptyEditorState } from '../../recipes/domain/editorModel.ts';
import { exportBackup, importBackup, InvalidBackup } from './backup.ts';

let n = 0;
const key = () => `k-${++n}`;

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ingredientRepository.seedBaseCatalog();
});

describe('Respaldo (CU20)', () => {
  it('exporta y se importa como copias nuevas, sin pisar nada', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const section = await cookbookRepository.addSection(cookbook.id, 'Postres');
    const recipe = await recipeRepository.create(
      {
        ...emptyEditorState(key),
        name: 'Mate cocido',
        ingredients: [{ key: key(), kind: 'SIMPLE', subRecipeId: null, name: 'Yerba exótica', amount: '1', unit: 'TBSP', note: '', uncertain: false }],
        steps: [{ key: key(), text: 'Hervir', type: 'PREP', min: '5', max: '', ingredientKeys: [] }],
      },
      cookbook.id,
    );
    await recipeRepository.moveToSection(recipe.id, section.id);
    await cookLogRepository.add({ recipeId: recipe.id, cookedOn: '2026-12-20', rating: 4, note: '', nextTime: 'Más azúcar' });

    const backup = await exportBackup();
    expect(backup).toMatchObject({ schemaVersion: 1, recipes: [{ name: 'Mate cocido' }], sections: [{ name: 'Postres' }] });
    expect(backup.ingredients.map((i) => i.name)).toContain('Yerba exótica');

    const imported = await importBackup(JSON.stringify(backup));
    expect(imported).toBe(1);
    const all = await db.recipes.toArray();
    expect(all).toHaveLength(2);
    const copy = all.find((r) => r.id !== recipe.id)!;
    expect(copy.cookbookId).not.toBe(cookbook.id);
    expect(copy.sectionId).not.toBe(section.id);
    expect((await db.sections.get(copy.sectionId!))?.name).toBe('Postres');
    expect(await db.cookLog.where('recipeId').equals(copy.id).count()).toBe(1);
    const yerba = copy.ingredients[0]!;
    expect(yerba.kind === 'SIMPLE' && yerba.ingredientId).not.toBe(recipe.ingredients[0]!.kind === 'SIMPLE' && recipe.ingredients[0]!.ingredientId);
  });

  it('rechaza archivos que no son un respaldo', async () => {
    await expect(importBackup('no es json')).rejects.toBeInstanceOf(InvalidBackup);
    await expect(importBackup(JSON.stringify({ schemaVersion: 2 }))).rejects.toBeInstanceOf(InvalidBackup);
  });
});
