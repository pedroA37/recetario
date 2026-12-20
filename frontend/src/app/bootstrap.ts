import { liveQuery } from 'dexie';
import { session } from '../features/account/index.ts';
import { cookbookRepository } from '../features/cookbooks/index.ts';
import { applyFontScale, profileRepository } from '../features/profile/index.ts';
import { ingredientRepository } from '../features/recipes/index.ts';
import { syncEngine, syncQueue } from '../features/sync/index.ts';

/** Prepara la base local la primera vez: catálogo de ingredientes y "Mi recetario". */
export async function bootstrap(): Promise<void> {
  await ingredientRepository.seedBaseCatalog();
  await cookbookRepository.ensureDefault();
  applyFontScale((await profileRepository.get()).fontScale);
}

/** Sesión y sincronización: al abrir la app, al volver la señal, cada 5 minutos y tras cada cambio. */
export async function startSync(): Promise<void> {
  syncEngine.configure({ isSignedIn: () => session.user() !== null });
  await session.restore();
  syncEngine.start();
  let timer: number | undefined;
  let last = 0;
  liveQuery(() => syncQueue.pending()).subscribe((pending) => {
    if (pending > last) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncEngine.run(), 1500);
    }
    last = pending;
  });
}
