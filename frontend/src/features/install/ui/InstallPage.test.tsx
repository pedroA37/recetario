import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { startListeningForInstallPrompt } from '../data/installPromptAdapter.ts';
import { InstallPage } from './InstallPage.tsx';

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn() });
  startListeningForInstallPrompt();
});

function renderPage() {
  return render(
    <MemoryRouter>
      <InstallPage />
    </MemoryRouter>,
  );
}

describe('InstallPage', () => {
  it('siempre deja usar la app desde el navegador', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Usar en el navegador' })).toBeInTheDocument();
  });

  it('muestra el botón Instalar cuando el navegador ofrece el diálogo y lo abre al tocarlo', async () => {
    renderPage();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(event);
    });

    await userEvent.click(screen.getByRole('button', { name: 'Instalar Recetario' }));
    expect(prompt).toHaveBeenCalledOnce();
  });

  it('confirma cuando la app quedó instalada', () => {
    renderPage();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('ya está instalada');
    expect(screen.getByRole('link', { name: 'Abrir mi recetario' })).toBeInTheDocument();
  });
});
