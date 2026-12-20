import { useLiveQuery } from 'dexie-react-hooks';
import { profileRepository } from '../data/profileRepository.ts';
import { DEFAULT_PROFILE, type Profile } from '../domain/profile.ts';

export function useProfile(): Profile {
  return useLiveQuery(() => profileRepository.get(), [], DEFAULT_PROFILE);
}
