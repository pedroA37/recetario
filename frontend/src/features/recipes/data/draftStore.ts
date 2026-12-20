import type { RecipeDraft } from '@recetario/domain';

// Borrador en curso entre "Pegar texto" / "Dictar" y la pantalla de revisión.
// sessionStorage: sobrevive a recargar la página pero no queda guardado para siempre.
const KEY = 'recetario.draft';

export const draftStore = {
  save(draft: RecipeDraft): void {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  },

  load(): RecipeDraft | null {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as RecipeDraft;
    } catch {
      return null;
    }
  },

  clear(): void {
    sessionStorage.removeItem(KEY);
  },
};
