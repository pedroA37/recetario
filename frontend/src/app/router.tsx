import { createBrowserRouter } from 'react-router';
import { InstallPage } from '../features/install/index.ts';
import { HomePage } from './HomePage.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';

export const router = createBrowserRouter(
  [
    { path: '/', element: <InstallPage /> },
    { path: '/recetas', element: <HomePage /> },
    { path: '*', element: <NotFoundPage /> },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
);
