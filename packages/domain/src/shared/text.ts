/** Minúsculas, sin tildes ni diéresis y con espacios colapsados. Se usa para buscar y comparar. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Singular simple en español: "huevos" → "huevo", "limones" → "limon", "nueces" → "nuez". */
export function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ces')) return `${word.slice(0, -3)}z`;
  if (/[lnrdj]es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** Clave de comparación: normalizada y con cada palabra en singular. */
export function matchKey(value: string): string {
  return normalizeText(value).split(' ').map(singularizeWord).join(' ');
}
