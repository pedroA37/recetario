import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { bootstrap, startSync } from './app/bootstrap.ts';
import { router } from './app/router.tsx';
import { startListeningForInstallPrompt } from './features/install/index.ts';
import './shared/styles/global.css';

// Antes de montar React, para no perder el evento `beforeinstallprompt`.
startListeningForInstallPrompt();
const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');

// Primero la base local (rápido, sin red): así "Mi recetario" ya existe al pintar. La sesión y la
// sincronización arrancan después, sin bloquear la pantalla.
void bootstrap()
  .catch((error: unknown) => console.error('bootstrap', error))
  .finally(() => {
    createRoot(root).render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );
    void startSync();
  });
