import { useSyncExternalStore } from 'react';
import { getSnapshot, promptInstall, subscribe } from '../data/installPromptAdapter.ts';
import { detectInstallMethod } from '../domain/installMethod.ts';

export function useInstall() {
  const { canPrompt, standalone } = useSyncExternalStore(subscribe, getSnapshot);
  const method = detectInstallMethod({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone,
    canPrompt,
  });
  return { method, promptInstall };
}
