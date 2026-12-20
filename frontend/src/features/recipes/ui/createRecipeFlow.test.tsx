import 'fake-indexeddb/auto';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { bootstrap } from '../../../app/bootstrap.ts';
import { routes } from '../../../app/router.tsx';
import { db } from '../../../shared/db/db.ts';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(async () => {
  sessionStorage.clear();
  await db.delete();
  await db.open();
  await bootstrap();
});

describe('Crear receta pegando texto (CU03)', () => {
  it('pega, revisa, guarda y muestra la ficha con tiempos y alérgenos', async () => {
    const user = userEvent.setup();
    const router = renderAt('/recetas/pegar');

    await user.type(
      screen.getByLabelText('Texto de la receta'),
      'Torta de ricota{enter}Ingredientes{enter}500 g de ricota{enter}3 huevos{enter}Preparación{enter}Batir 10 minutos{enter}Hornear 40 minutos',
    );
    await user.click(screen.getByRole('button', { name: 'Revisar' }));

    expect(await screen.findByRole('heading', { name: 'Revisá tu receta' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Torta de ricota')).toBeInTheDocument();
    expect(screen.getByText('Preparación 10 min')).toBeInTheDocument();
    expect(screen.getByText('Espera 40 min')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar receta' }));

    expect(await screen.findByRole('heading', { name: 'Torta de ricota', level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/recetas\/[\w-]+$/);
    expect(screen.getByText('Total 50 min')).toBeInTheDocument();
    const allergens = within(screen.getByRole('complementary'));
    expect(allergens.getByText(/Revisá siempre las etiquetas/)).toBeInTheDocument();
    expect(allergens.getByText('Lácteos')).toBeInTheDocument();
    expect(allergens.getByText('Huevo')).toBeInTheDocument();
    // "Mi recetario" + la receta: 2 comandos en la cola, a la espera de CU01/CU21.
    expect(await screen.findByText('2 cambios sin subir', { exact: false })).toBeInTheDocument();
  });

  it('no deja guardar sin lo mínimo y explica qué falta', async () => {
    const user = userEvent.setup();
    renderAt('/recetas/nueva');
    await user.click(await screen.findByRole('button', { name: 'Guardar receta' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Poné un nombre.');
    expect(alert).toHaveTextContent('Agregá al menos un ingrediente.');
    expect(alert).toHaveTextContent('Agregá al menos un paso.');
    expect(await db.recipes.count()).toBe(0);
  });
});
