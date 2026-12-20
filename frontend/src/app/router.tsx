import { createBrowserRouter, type RouteObject } from 'react-router';
import { ForgotPasswordPage, LoginPage, ProfilePage, RegisterPage, ResetPasswordPage } from '../features/account/index.ts';
import { SectionsPage } from '../features/cookbooks/index.ts';
import { CookLogPage } from '../features/cooklog/index.ts';
import { CookingPage, CookTabPage } from '../features/cooking/index.ts';
import { ExportPage } from '../features/export/index.ts';
import { CollectionPage } from '../features/collection/index.ts';
import { ImportLinkPage, ImportWordPage } from '../features/importing/index.ts';
import { CollaboratorsPage, InvitationPage, SharedPage, SharePage } from '../features/sharing/index.ts';
import { AddToListPage, ShoppingPage, StoresPage } from '../features/shopping/index.ts';
import { InstallPage } from '../features/install/index.ts';
import {
  DictateRecipePage,
  EditRecipePage,
  NewRecipePage,
  PasteRecipePage,
  RecipeDetailPage,
  RecipesPage,
  ReviewRecipePage,
  ScaleRecipePage,
} from '../features/recipes/index.ts';
import { AppLayout } from './AppLayout.tsx';
import { ErrorPage } from './ErrorPage.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';

const pages: RouteObject[] = [
  { path: '/', element: <InstallPage /> },
  {
    element: <AppLayout />,
    children: [
      { path: '/recetas', element: <RecipesPage /> },
      { path: '/recetas/nueva', element: <NewRecipePage /> },
      { path: '/recetas/pegar', element: <PasteRecipePage /> },
      { path: '/recetas/dictar', element: <DictateRecipePage /> },
      { path: '/recetas/revisar', element: <ReviewRecipePage /> },
      { path: '/recetas/secciones', element: <SectionsPage /> },
      { path: '/recetas/colaboradores', element: <CollaboratorsPage /> },
      { path: '/recetas/importar-link', element: <ImportLinkPage /> },
      { path: '/recetas/importar-word', element: <ImportWordPage /> },
      { path: '/recetas/:id', element: <RecipeDetailPage /> },
      { path: '/recetas/:id/editar', element: <EditRecipePage /> },
      { path: '/recetas/:id/escalar', element: <ScaleRecipePage /> },
      { path: '/recetas/:id/bitacora', element: <CookLogPage /> },
      { path: '/exportar', element: <ExportPage /> },
      { path: '/coleccion', element: <CollectionPage /> },
      { path: '/compartir', element: <SharePage /> },
      { path: '/invitacion/:token', element: <InvitationPage /> },
      { path: '/cocinar', element: <CookTabPage /> },
      { path: '/compras', element: <ShoppingPage /> },
      { path: '/compras/nueva', element: <AddToListPage /> },
      { path: '/compras/comercios', element: <StoresPage /> },
      { path: '/perfil', element: <ProfilePage /> },
    ],
  },
  { path: '/cocinar/:id', element: <CookingPage /> },
  { path: '/s/:token', element: <SharedPage /> },
  { path: '/ingresar', element: <LoginPage /> },
  { path: '/registro', element: <RegisterPage /> },
  { path: '/recuperar', element: <ForgotPasswordPage /> },
  { path: '/restablecer', element: <ResetPasswordPage /> },
  { path: '*', element: <NotFoundPage /> },
];

export const routes: RouteObject[] = [{ errorElement: <ErrorPage />, children: pages }];

export const router = createBrowserRouter(routes, {
  basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
});
