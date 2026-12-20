import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './app/router.tsx';
import { startListeningForInstallPrompt } from './features/install/index.ts';
import './shared/styles/global.css';

// Antes de montar React, para no perder el evento `beforeinstallprompt`.
startListeningForInstallPrompt();

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
