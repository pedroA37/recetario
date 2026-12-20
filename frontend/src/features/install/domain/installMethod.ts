// Decide cómo puede instalar la PWA el usuario según su dispositivo y navegador.
// Lógica pura: no toca window ni navigator (se los pasan como datos).

export type InstallMethod =
  | 'installed' // ya corre como app instalada
  | 'prompt' // el navegador ofrece el diálogo nativo (Chrome, Edge, Samsung Internet…)
  | 'ios' // iPhone / iPad: Compartir → Agregar a inicio
  | 'macos-safari' // Safari en Mac: Archivo → Agregar al Dock
  | 'android' // Android sin diálogo disponible todavía: menú ⋮ → Instalar app
  | 'desktop-chromium' // Chrome/Edge de escritorio sin diálogo: ícono en la barra de direcciones
  | 'unsupported'; // p. ej. Firefox de escritorio

export interface InstallEnvironment {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  canPrompt: boolean;
}

export function detectInstallMethod(env: InstallEnvironment): InstallMethod {
  if (env.standalone) return 'installed';
  if (env.canPrompt) return 'prompt';

  const ua = env.userAgent;
  const isIPadOS = /Macintosh/.test(ua) && env.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || isIPadOS) return 'ios';
  if (/Android/.test(ua)) return 'android';

  const isChromium = /Chrome\/|Chromium\/|Edg\//.test(ua);
  const isFirefox = /Firefox\//.test(ua);
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !isChromium && !isFirefox) return 'macos-safari';
  if (isChromium) return 'desktop-chromium';
  return 'unsupported';
}
