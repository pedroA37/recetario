/** URL absoluta de una ruta de la app (respeta la base de GitHub Pages, p. ej. /recetario/). */
export function appUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`, window.location.origin).href;
}
