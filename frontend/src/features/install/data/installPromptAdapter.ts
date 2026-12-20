// Adapter sobre la API no estándar `beforeinstallprompt` de los navegadores Chromium.
// Guarda el evento apenas se dispara (antes de que React monte) y avisa a quien se suscriba.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallSnapshot {
  canPrompt: boolean;
  standalone: boolean;
}

type Listener = () => void;

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
let snapshot: InstallSnapshot = { canPrompt: false, standalone: false };
const listeners = new Set<Listener>();

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return installedNow || iosStandalone || window.matchMedia('(display-mode: standalone)').matches;
}

function update() {
  snapshot = { canPrompt: deferred !== null, standalone: isStandalone() };
  listeners.forEach((listener) => listener());
}

export function startListeningForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    update();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    update();
  });
  window.matchMedia('(display-mode: standalone)').addEventListener('change', update);
  update();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): InstallSnapshot {
  return snapshot;
}

/** Muestra el diálogo nativo. Devuelve true si el usuario aceptó instalar. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  update();
  return outcome === 'accepted';
}
