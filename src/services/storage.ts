import type { UltimateId } from '../data/fighters';

export interface DiscoveredWord {
  word: string;
  categoryTitle: string;
  power: number;
  tier: 'RARE' | 'EPIC' | 'MYTHIC';
}

export interface PlayerProfile {
  coins: number;
  wins: number;
  matchesPlayed: number;
  fighterId: string;
  ultId: UltimateId;
  ownedFighters: string[];
  ownedUlts: UltimateId[];
  adFree: boolean;
  dailyStreak: number;
  lastDailyDate: string | null;
  discoveredWords: DiscoveredWord[];
}

const STORAGE_KEY = 'brain_slap_profile_v1';

export const DEFAULT_PROFILE: PlayerProfile = {
  coins: 150,
  wins: 0,
  matchesPlayed: 0,
  fighterId: 'punk',
  ultId: 'giga',
  ownedFighters: ['punk', 'nerd'],
  ownedUlts: ['giga'],
  adFree: false,
  dailyStreak: 0,
  lastDailyDate: null,
  discoveredWords: []
};

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      ownedFighters: parsed.ownedFighters?.length ? parsed.ownedFighters : DEFAULT_PROFILE.ownedFighters,
      ownedUlts: parsed.ownedUlts?.length ? parsed.ownedUlts : DEFAULT_PROFILE.ownedUlts,
      discoveredWords: Array.isArray(parsed.discoveredWords) ? parsed.discoveredWords : []
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}
