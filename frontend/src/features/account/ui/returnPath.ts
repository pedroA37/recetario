/** `?volver=/s/abc`: a dónde ir después de ingresar. Solo rutas internas (evita redirecciones abiertas). */
export function returnPath(params: URLSearchParams, fallback = '/recetas'): string {
  const value = params.get('volver');
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : fallback;
}

export function withReturn(path: string, back: string): string {
  return `${path}?volver=${encodeURIComponent(back)}`;
}
