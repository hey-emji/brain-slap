import {
  DEFAULT_AVATAR,
  sanitizeAvatarConfig,
  type AvatarConfig,
  type SlapMoveId,
  type TauntMoveId,
  type VoicePackId,
} from '../data/avatar';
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
  /** Legacy field kept for multiplayer peer compatibility */
  fighterId: string;
  /** Custom 3D Vinyl Brawler avatar created during onboarding & editable anytime */
  avatar: AvatarConfig;
  voiceId: VoicePackId;
  slapMoveId: SlapMoveId;
  tauntId: TauntMoveId;
  ultId: UltimateId;
  ownedVoices: VoicePackId[];
  ownedSlapMoves: SlapMoveId[];
  ownedTaunts: TauntMoveId[];
  ownedFighters: string[];
  ownedUlts: UltimateId[];
  adFree: boolean;
  dailyStreak: number;
  lastDailyDate: string | null;
  discoveredWords: DiscoveredWord[];
  hasSeenOnboarding?: boolean;
  hasCreatedAvatar?: boolean;
}

const STORAGE_KEY = 'brain_slap_profile_v1';
const VALID_FIGHTER_IDS = new Set(FIGHTERS.map((f) => f.id));

const LEGACY_FIGHTER_MAP: Record<string, string> = {
  punk: 'ryo',
  nerd: 'kira',
  rebel: 'akira',
  sensei: 'ryo_blaze',
  dj: 'kira_nova',
  ace: 'akira_crimson',
};

export const DEFAULT_PROFILE: PlayerProfile = {
  coins: 200,
  wins: 0,
  matchesPlayed: 0,
  fighterId: 'ryo',
  avatar: { ...DEFAULT_AVATAR },
  voiceId: 'ryo',
  slapMoveId: 'forehand',
  tauntId: 'clap',
  ultId: 'giga',
  ownedVoices: ['ryo', 'kira'],
  ownedSlapMoves: ['forehand'],
  ownedTaunts: ['clap'],
  ownedFighters: ['ryo', 'kira'],
  ownedUlts: ['giga'],
  adFree: false,
  dailyStreak: 0,
  lastDailyDate: null,
  discoveredWords: [],
  hasSeenOnboarding: false,
  hasCreatedAvatar: false,
};

function migrateFighterId(id: string): string {
  if (VALID_FIGHTER_IDS.has(id)) return id;
  return LEGACY_FIGHTER_MAP[id] ?? 'ryo';
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE, avatar: { ...DEFAULT_AVATAR } };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const migratedOwned = Array.from(
      new Set(
        (parsed.ownedFighters?.length ? parsed.ownedFighters : DEFAULT_PROFILE.ownedFighters).map(
          migrateFighterId
        )
      )
    );
    const validVoice = (parsed.voiceId ?? migrateFighterId(parsed.fighterId ?? 'ryo')) as VoicePackId;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      fighterId: migrateFighterId(parsed.fighterId ?? 'ryo'),
      avatar: sanitizeAvatarConfig(parsed.avatar),
      voiceId: validVoice,
      slapMoveId: parsed.slapMoveId ?? 'forehand',
      tauntId: parsed.tauntId ?? 'clap',
      ownedVoices: parsed.ownedVoices?.length ? parsed.ownedVoices : ['ryo', 'kira'],
      ownedSlapMoves: parsed.ownedSlapMoves?.length ? parsed.ownedSlapMoves : ['forehand'],
      ownedTaunts: parsed.ownedTaunts?.length ? parsed.ownedTaunts : ['clap'],
      ownedFighters: migratedOwned.length ? migratedOwned : DEFAULT_PROFILE.ownedFighters,
      ownedUlts: parsed.ownedUlts?.length ? parsed.ownedUlts : DEFAULT_PROFILE.ownedUlts,
      discoveredWords: Array.isArray(parsed.discoveredWords) ? parsed.discoveredWords : [],
    };
  } catch {
    return { ...DEFAULT_PROFILE, avatar: { ...DEFAULT_AVATAR } };
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}
