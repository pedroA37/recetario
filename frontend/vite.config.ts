import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH permite publicar en una subcarpeta, p. ej. /recetario/ en GitHub Pages.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  // En desarrollo el backend queda en el mismo origen: la cookie del refresh token es SameSite=Strict.
  server: { proxy: { '/api': 'http://localhost:8080' } },
  // pdfmake (~850 kB) y docx se cargan aparte, solo al exportar (import dinámico).
  build: { chunkSizeWarningLimit: 900 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        id: './',
        name: 'Recetario',
        short_name: 'Recetario',
        description: 'Tu recetario privado: recetas, modo cocina con timers y lista de compras. Funciona sin internet.',
        lang: 'es-AR',
        start_url: './recetas/',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#faf5ec',
        theme_color: '#b5532f',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,woff}'],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
