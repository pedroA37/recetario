import { useSyncExternalStore } from 'react';
import { session } from '../data/session.ts';

export function useSession() {
  return useSyncExternalStore(session.subscribe, session.user);
}
