import 'fake-indexeddb/auto';
import { RecipeDraftBuilder } from '@recetario/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { bootstrap } from '../../../app/bootstrap.ts';
import { routes } from '../../../app/router.tsx';
import { db } from '../../../shared/db/db.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { recipeRepository } from '../data/recipeRepository.ts';
import { draftToEditorState } from '../domain/editorModel.ts';

let n = 0;
const key = () => `k${++n}`;

beforeEach(async () => {
  await db.delete();
  await db.open();
  await bootstrap();
});

describe('Escalar receta (CU12)', () => {
  it('por porciones recalcula, redondea y no cambia la receta guardada', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const draft = new RecipeDraftBuilder().text('Budín\nPara 4 porciones\nIngredientes\n2 tazas de harina 0000\n3 huevos\nSal a gusto\nPasos\nMezclar').build();
    const recipe = await recipeRepository.create(draftToEditorState(draft, key), cookbook.id);

    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/recetas/${recipe.id}/escalar`] })} />);

    await user.click(await screen.findByRole('button', { name: 'Más porciones' }));
    await user.click(screen.getByRole('button', { name: 'Más porciones' }));
    expect(screen.getByText('× 1,5')).toBeInTheDocument();
    const list = within(screen.getByRole('list'));
    expect(list.getByText('3 tazas')).toBeInTheDocument();
    expect(list.getByText('4,5')).toBeInTheDocument();
    expect(list.getAllByText('a gusto')).toHaveLength(2);

    await user.click(screen.getByLabelText('Gramos'));
    expect(list.getByText('382 g')).toBeInTheDocument();

    expect((await recipeRepository.get(recipe.id))?.ingredients[0]?.quantity).toEqual({ amount: 2, unit: 'CUP' });
  });

  it('avisa si la receta no tiene molde', async () => {
    const cookbook = await cookbookRepository.ensureDefault();
    const draft = new RecipeDraftBuilder().text('Torta\nIngredientes\n2 huevos\nPasos\nHornear 30 min').build();
    const recipe = await recipeRepository.create(draftToEditorState(draft, key), cookbook.id);
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/recetas/${recipe.id}/escalar`] })} />);
    await user.click(await screen.findByRole('tab', { name: 'Molde redondo' }));
    expect(screen.getByText(/no tiene molde cargado/)).toBeInTheDocument();
  });
});
