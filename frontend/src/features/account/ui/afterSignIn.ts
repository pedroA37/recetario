import { api } from '../../../shared/api/httpClient.ts';
import { syncEngine } from '../../sync/index.ts';

/** Después de registrarse o ingresar: lo local pasa a la cuenta y se sincroniza (CU01). */
export async function afterSignIn(defaultCookbookId: string | undefined): Promise<void> {
  let target = defaultCookbookId;
  if (!target) {
    const { cookbooks } = await api<{ cookbooks: { id: string; role: string; isOfficial: boolean }[] }>('/cookbooks');
    target = cookbooks.find((c) => c.role === 'OWNER' && !c.isOfficial)?.id;
  }
  if (target) await syncEngine.adoptLocalCookbook(target);
  await syncEngine.run();
}
