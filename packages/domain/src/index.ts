// Dominio compartido entre frontend y backend: lógica pura en TypeScript,
// sin React, sin Dexie, sin Fastify y sin acceso a red ni base de datos.
// Acá viven tiempos, parser, escalado y lista de compras (ver ESPECIFICACION.md §3.2).

export const UNITS = ['G', 'KG', 'ML', 'L', 'UNIT', 'TBSP', 'TSP', 'CUP', 'PINCH', 'TO_TASTE'] as const;
export type Unit = (typeof UNITS)[number];

export const ALLERGENS = ['GLUTEN', 'DAIRY', 'EGG', 'TREE_NUTS', 'PEANUT', 'SOY', 'FISH', 'SHELLFISH', 'SESAME'] as const;
export type Allergen = (typeof ALLERGENS)[number];
