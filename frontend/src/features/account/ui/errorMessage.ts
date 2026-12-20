import { ApiError, OfflineError } from '../../../shared/api/httpClient.ts';
import { t } from '../../../i18n/es-AR.ts';

const errors: Readonly<Record<string, string>> = t.account.errors;

export function errorMessage(error: unknown): string {
  if (error instanceof OfflineError) return t.account.offline;
  if (error instanceof ApiError) return errors[error.code] ?? errors.UNKNOWN ?? '';
  return errors.UNKNOWN ?? '';
}
