export interface Cookbook {
  readonly id: string;
  /** null mientras el usuario usa la app sin cuenta ("modo local"). */
  readonly ownerId: string | null;
  readonly name: string;
  readonly coverPhotoUrl: string | null;
  readonly isOfficial: boolean;
  /** Rol del usuario según el servidor; null mientras no se sincronizó. */
  readonly role: 'OWNER' | 'EDITOR' | 'VIEWER' | null;
  readonly version: number;
  readonly updatedAt: string;
}

export interface Section {
  readonly id: string;
  readonly cookbookId: string;
  readonly name: string;
  readonly position: number;
}

export const DEFAULT_COOKBOOK_NAME = 'Mi recetario';
