import 'fake-indexeddb/auto';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { bootstrap } from '../../../app/bootstrap.ts';
import { routes } from '../../../app/router.tsx';
import { db } from '../../../shared/db/db.ts';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { draftToEditorState } from '../../recipes/domain/editorModel.ts';
import { recipeRepository } from '../../recipes/index.ts';
import { RecipeDraftBuilder } from '@recetario/domain';
import { cookingSessionStore } from '../data/cookingSessionStore.ts';

let n = 0;
const key = () => `k${++n}`;

beforeEach(async () => {
  await db.delete();
  await db.open();
  await bootstrap();
});

async function createRecipe() {
  const cookbook = await cookbookRepository.ensureDefault();
  const draft = new RecipeDraftBuilder().text('Arroz\nIngredientes\n200 g de arroz\nSal a gusto\nPreparación\nLavar el arroz\nHervir de 15 a 18 minutos').build();
  return recipeRepository.create(draftToEditorState(draft, key), cookbook.id);
}

describe('Modo cocina (CU11)', () => {
  it('prepara todo, avanza por los pasos, inicia un timer y retoma la sesión', async () => {
    const recipe = await createRecipe();
    const user = userEvent.setup();
    const router = createMemoryRouter(routes, { initialEntries: [`/recetas/${recipe.id}`] });
    render(<RouterProvider router={router} />);

    await screen.findByRole('heading', { name: 'Arroz', level: 1 });
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Cocinar' }));
    expect(await screen.findByRole('heading', { name: 'Preparar todo' })).toBeInTheDocument();
    await user.click(screen.getByLabelText('200 g Arroz'));
    expect(screen.getByLabelText('200 g Arroz')).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Empezar' }));
    expect(screen.getByText('Paso 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Lavar el arroz')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Iniciar timer/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await user.click(screen.getByRole('button', { name: 'Iniciar timer (15–18 min)' }));
    const timers = within(screen.getByRole('list', { name: 'Timers' }));
    expect(timers.getByText('18:00')).toBeInTheDocument();

    const saved = await cookingSessionStore.load();
    expect(saved).toMatchObject({ recipeId: recipe.id, state: 'ON_STEP', currentStep: 1, timers: [expect.objectContaining({ minSeconds: 900, maxSeconds: 1080 })] });
    expect(saved?.checkedIngredients).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Terminar' }));
    expect(screen.getByRole('heading', { name: '¿Cómo te salió?' })).toBeInTheDocument();
  });

  it('la pestaña Cocinar lleva a la receta en curso', async () => {
    const recipe = await createRecipe();
    await cookingSessionStore.save({ recipeId: recipe.id, state: 'ON_STEP', currentStep: 1, checkedIngredients: [], timers: [] });
    const router = createMemoryRouter(routes, { initialEntries: ['/cocinar'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText('Paso 2 de 2')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/cocinar/${recipe.id}`);
  });
});
