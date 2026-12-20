// Cliente HTTP: agrega el access token, renueva la sesión una vez ante un 401
// (con la cookie HttpOnly del refresh token) y traduce errores al formato { code, message }.

/** En desarrollo, '/api/v1' pasa por el proxy de Vite. En producción, VITE_API_URL apunta al backend. */
const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Sin red o servidor caído: la app sigue funcionando con los datos locales. */
export class OfflineError extends Error {}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionExpired: () => void = () => {};

export const tokenStore = {
  set(token: string | null) {
    accessToken = token;
  },
  has: () => accessToken !== null,
  onExpired(callback: () => void) {
    onSessionExpired = callback;
  },
};

interface AuthResponse {
  accessToken: string;
}

async function rawFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new OfflineError('Sin conexión');
  }
}

/** Renueva el access token con el refresh token (cookie). Comparte el pedido si hay varios a la vez. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await rawFetch('/auth/refresh', { method: 'POST' });
      if (!res.ok) return false;
      tokenStore.set(((await res.json()) as AuthResponse).accessToken);
      return true;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  // FormData (archivos) viaja tal cual: el navegador arma el Content-Type multipart.
  const isForm = options.body instanceof FormData;
  const send = () =>
    rawFetch(path, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(options.auth !== false && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(options.body !== undefined ? { body: isForm ? (options.body as FormData) : JSON.stringify(options.body) } : {}),
    });

  // Al recargar, el access token (solo en memoria) se está renovando: se espera en vez de recibir un 401.
  if (options.auth !== false && !accessToken && refreshing) await refreshing;
  let res = await send();
  if (res.status === 401 && options.auth !== false) {
    if (await refreshSession()) res = await send();
    else onSessionExpired();
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = data as { code?: string; message?: string };
    throw new ApiError(res.status, error.code ?? 'UNKNOWN', error.message ?? 'Error');
  }
  return data as T;
}
