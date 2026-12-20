export const TAG_CATEGORIES = ['DISH', 'OCCASION', 'CUISINE', 'DIET', 'SEASON'] as const;
export type TagCategory = (typeof TAG_CATEGORIES)[number];

export interface Tag {
  readonly id: string;
  readonly category: TagCategory;
  readonly name: string;
}

const RAW: Record<TagCategory, readonly string[]> = {
  DISH: ['Entrada', 'Principal', 'Guarnición', 'Postre', 'Torta', 'Pan', 'Salsa', 'Sopa', 'Ensalada', 'Bebida', 'Merienda'],
  OCCASION: ['Todos los días', 'Fiestas', 'Cumpleaños', 'Para llevar', 'Para compartir', 'Rápida'],
  CUISINE: ['Argentina', 'Italiana', 'Española', 'Mexicana', 'Asiática', 'Árabe', 'Peruana'],
  DIET: ['Vegetariana', 'Vegana', 'Sin TACC', 'Sin lactosa', 'Liviana'],
  SEASON: ['Verano', 'Otoño', 'Invierno', 'Primavera'],
};

function slug(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** Tags fijos. El id es estable ("dish-postre") para que coincida en frontend y backend. */
export const TAGS: readonly Tag[] = TAG_CATEGORIES.flatMap((category) =>
  RAW[category].map((name) => ({ id: `${category.toLowerCase()}-${slug(name)}`, category, name })),
);
