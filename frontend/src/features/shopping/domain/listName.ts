import { t } from '../../../i18n/es-AR.ts';

export function defaultListName(now = new Date()): string {
  return t.shopping.defaultName(now.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }));
}
