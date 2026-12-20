import type { TimerListener } from '../domain/timer.ts';
import { t } from '../../../i18n/es-AR.ts';

// Observer de los timers: sonido, vibración y notificación del sistema (CU11).

let audio: AudioContext | null = null;

/** Hay que llamarlo desde un toque del usuario (p. ej. "Iniciar timer") para que el navegador deje sonar. */
export function unlockAudio(): void {
  if (typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
}

function beep(times: number, frequency: number): void {
  if (!audio) return;
  const start = audio.currentTime;
  for (let i = 0; i < times; i++) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = frequency;
    osc.connect(gain).connect(audio.destination);
    const at = start + i * 0.45;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    osc.start(at);
    osc.stop(at + 0.4);
  }
}

function vibrate(pattern: number[]): void {
  if ('vibrate' in navigator) navigator.vibrate(pattern);
}

export async function askNotificationPermission(): Promise<void> {
  if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
}

function notify(label: string): void {
  if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
  void navigator.serviceWorker?.ready
    .then((registration) => registration.showNotification(t.cooking.notificationTitle(label), { body: t.cooking.notificationBody, tag: 'recetario-timer' }))
    .catch(() => new Notification(t.cooking.notificationTitle(label), { body: t.cooking.notificationBody }));
}

export const soundAndVibration: TimerListener = {
  onMinReached() {
    beep(1, 660);
    vibrate([150]);
  },
  onDone(timer) {
    beep(4, 880);
    vibrate([400, 150, 400, 150, 400]);
    notify(timer.label);
  },
};
