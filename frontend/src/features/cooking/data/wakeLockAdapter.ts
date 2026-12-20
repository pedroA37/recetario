// Adapter de la Wake Lock API: la pantalla no se apaga mientras se cocina (CU11).

export interface WakeLockHandle {
  readonly supported: boolean;
  release(): void;
}

export function keepScreenOn(): WakeLockHandle {
  if (!('wakeLock' in navigator)) return { supported: false, release: () => {} };

  let sentinel: WakeLockSentinel | null = null;
  let released = false;
  const request = async () => {
    if (released || document.visibilityState !== 'visible') return;
    try {
      sentinel = await navigator.wakeLock.request('screen');
    } catch {
      sentinel = null;
    }
  };
  // El sistema suelta el bloqueo al pasar a segundo plano: se vuelve a pedir al volver.
  const onVisibility = () => void request();
  document.addEventListener('visibilitychange', onVisibility);
  void request();

  return {
    supported: true,
    release() {
      released = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release();
    },
  };
}
