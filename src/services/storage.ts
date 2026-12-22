import { FIGHTERS, type UltimateId } from '../data/fighters';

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
  hasSeenOnboarding?: boolean;
}

const STORAGE_KEY = 'brain_slap_profile_v1';
const VALID_FIGHTER_IDS = new Set(FIGHTERS.map((f) => f.id));

const LEGACY_FIGHTER_MAP: Record<string, string> = {
  punk: 'ryo',
  nerd: 'kira',
  rebel: 'akira',
  sensei: 'ryo_blaze',
  dj: 'kira_nova',
  ace: 'akira_crimson'
};

export const DEFAULT_PROFILE: PlayerProfile = {
  coins: 150,
  wins: 0,
  matchesPlayed: 0,
  fighterId: 'ryo',
  ultId: 'giga',
  ownedFighters: ['ryo', 'kira'],
  ownedUlts: ['giga'],
  adFree: false,
  dailyStreak: 0,
  lastDailyDate: null,
  discoveredWords: [],
  hasSeenOnboarding: false
};

function migrateFighterId(id: string): string {
  if (VALID_FIGHTER_IDS.has(id)) return id;
  return LEGACY_FIGHTER_MAP[id] ?? 'ryo';
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const migratedOwned = Array.from(
      new Set(
        (parsed.ownedFighters?.length ? parsed.ownedFighters : DEFAULT_PROFILE.ownedFighters).map(
          migrateFighterId
        )
      )
    );
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      fighterId: migrateFighterId(parsed.fighterId ?? 'ryo'),
      ownedFighters: migratedOwned.length ? migratedOwned : DEFAULT_PROFILE.ownedFighters,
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
    // Ignore storage quota errors
  }
}
