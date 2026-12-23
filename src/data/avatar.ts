import type { UltimateId } from './fighters';

export type GenderBody = 'masculine' | 'feminine' | 'neutral';

export type HairStyleId =
  | 'short02'
  | 'short04'
  | 'bob02'
  | 'bob01'
  | 'long01'
  | 'ponytail01'
  | 'braid01'
  | 'afro01'
  | 'bald';

export type TopStyleId = 'hoodie' | 'tshirt' | 'shirt' | 'jacket' | 'dress';
export type BottomStyleId = 'jeans' | 'shorts' | 'skirt';
export type ShoeStyleId = 'shoes' | 'boots';

export type VoicePackId =
  | 'ryo'
  | 'kira'
  | 'akira'
  | 'ryo_blaze'
  | 'kira_nova'
  | 'akira_crimson';

export type SlapMoveId = 'forehand' | 'backhand' | 'power' | 'cross';
export type TauntMoveId = 'clap' | 'power' | 'backflip' | 'dance';

export interface AvatarConfig {
  name: string;
  gender: GenderBody;
  /** 0 (very skinny) -> 50 (average) -> 100 (heavy/full-figured) */
  weight: number;
  /** 0 (0 muscle) -> 50 (athletic) -> 100 (jacked) */
  muscle: number;
  /** 0 (short/compact) -> 50 (average) -> 100 (tall) */
  height: number;
  /** 0 (young adult) -> 100 (mature/older) */
  age: number;
  /** 0 (natural proportions) -> 100 (slightly bigger slapping hands) */
  handSize: number;

  // Real sculpted facial likeness morphs (0..100, 50 = neutral)
  jawWidth: number;
  chinShape: number;
  cheekbones: number;
  eyeSize: number;
  eyeTilt: number;
  noseWidth: number;
  noseLength: number;
  lipFullness: number;
  mouthWidth: number;

  skinTone: string;
  hairStyle: HairStyleId;
  hairColor: string;
  eyeColor: string;

  topStyle: TopStyleId;
  topColor: string;
  bottomStyle: BottomStyleId;
  bottomColor: string;
  shoeStyle: ShoeStyleId;
  shoeColor: string;
}

export interface VoicePackItem {
  id: VoicePackId;
  name: string;
  tone: string;
  gender: 'male' | 'female';
  pitch: number;
  price: number;
  accent: string;
}

export interface SlapMoveItem {
  id: SlapMoveId;
  name: string;
  desc: string;
  price: number;
  accent: string;
}

export interface TauntMoveItem {
  id: TauntMoveId;
  name: string;
  desc: string;
  price: number;
  accent: string;
}

export const SKIN_TONES = [
  '#f5d5be',
  '#ecc0a0',
  '#dca884',
  '#cb926b',
  '#b47852',
  '#965f3d',
  '#78492e',
  '#593420',
  '#422517',
  '#f8dfd0',
] as const;

export const HAIR_COLORS = [
  '#191614', // Natural jet black
  '#352419', // Dark espresso brown
  '#5c3b24', // Chestnut brown
  '#8c5c34', // Warm light brown
  '#c99b52', // Golden blonde
  '#9a3b22', // Auburn / ginger
  '#c8ccd4', // Silver / platinum
  '#19a8a2', // Fighter teal dye
  '#d83358', // Crimson dye
  '#3b6ef5', // Cobalt blue dye
] as const;

export const EYE_COLORS = [
  '#3a2417', // Dark brown
  '#634128', // Warm hazel-brown
  '#7c6334', // Amber hazel
  '#3b6b4a', // Forest green
  '#2d5d8c', // Deep blue
  '#5c8eb8', // Steel sky blue
  '#475569', // Slate grey
  '#1e1b18', // Obsidian dark
] as const;

export const OUTFIT_COLORS = [
  '#2c4d7a', // Classic denim/navy
  '#232730', // Charcoal stealth
  '#b8283a', // Ring crimson
  '#1d6fa5', // Electric blue
  '#d48a1c', // Champion gold
  '#236b4e', // Emerald green
  '#5c3d8c', // Royal violet
  '#c85a24', // Burnt orange
  '#dfe4ec', // Crisp light grey/white
  '#4d4035', // Earth brown
] as const;

export const HAIR_STYLES: Array<{ id: HairStyleId; label: string }> = [
  { id: 'short02', label: 'Short' },
  { id: 'short04', label: 'Sleek' },
  { id: 'afro01', label: 'Afro' },
  { id: 'bob02', label: 'Bob' },
  { id: 'bob01', label: 'Long Bob' },
  { id: 'long01', label: 'Long' },
  { id: 'ponytail01', label: 'Ponytail' },
  { id: 'braid01', label: 'Braid' },
  { id: 'bald', label: 'Bald' },
];

export const TOP_STYLES: Array<{ id: TopStyleId; label: string }> = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'shirt', label: 'Shirt' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'dress', label: 'Dress' },
];

export const BOTTOM_STYLES: Array<{ id: BottomStyleId; label: string }> = [
  { id: 'jeans', label: 'Jeans' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'skirt', label: 'Skirt' },
];

export const SHOE_STYLES: Array<{ id: ShoeStyleId; label: string }> = [
  { id: 'shoes', label: 'Sneakers' },
  { id: 'boots', label: 'Boots' },
];

export const VOICE_PACKS: VoicePackItem[] = [
  { id: 'ryo', name: 'Calm Pro', tone: 'Composed Baritone', gender: 'male', pitch: 1.0, price: 0, accent: '#00e5ff' },
  { id: 'kira', name: 'Hyper Spark', tone: 'Energetic & Playful', gender: 'female', pitch: 1.15, price: 0, accent: '#ff4d94' },
  { id: 'akira', name: 'Fierce Ace', tone: 'Confident & Sharp', gender: 'female', pitch: 1.02, price: 150, accent: '#f97316' },
  { id: 'ryo_blaze', name: 'Ring Master', tone: 'Crisp British Strategist', gender: 'male', pitch: 0.92, price: 220, accent: '#ffc400' },
  { id: 'kira_nova', name: 'Showstopper', tone: 'Theatrical Diva', gender: 'female', pitch: 1.08, price: 280, accent: '#a855f7' },
  { id: 'akira_crimson', name: 'Iron Champ', tone: 'Commanding Champion', gender: 'female', pitch: 0.94, price: 360, accent: '#ff2a55' },
];

export const SLAP_MOVES: SlapMoveItem[] = [
  { id: 'forehand', name: 'Classic Forehand', desc: 'Crisp wide-arc open-palm slap right across the cheek.', price: 0, accent: '#00e5ff' },
  { id: 'backhand', name: 'Whip Backhand', desc: 'Snappy reverse backhand slap with disrespect.', price: 140, accent: '#ffc400' },
  { id: 'power', name: 'Heavyweight Swing', desc: 'Full-body coiled power slap built for big hitters.', price: 260, accent: '#f97316' },
  { id: 'cross', name: 'Overdrive Cross', desc: 'High-arc dramatic diagonal open-palm slam.', price: 380, accent: '#ff2a55' },
];

export const TAUNT_MOVES: TauntMoveItem[] = [
  { id: 'clap', name: 'Chalk Clap', desc: 'Clap both palms together in a cloud of white chalk.', price: 0, accent: '#e2e8f0' },
  { id: 'power', name: 'Hype Flex', desc: 'Flex and charge up before marching across the ring.', price: 120, accent: '#ffc400' },
  { id: 'backflip', name: 'Showoff Backflip', desc: 'Pull a slick mid-ring backflip before walking in.', price: 240, accent: '#00e5ff' },
  { id: 'dance', name: 'Groove Taunt', desc: 'Hit a cocky body-roll dance to tilt your rival.', price: 320, accent: '#a855f7' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  name: 'STRIKER',
  gender: 'masculine',
  weight: 42,
  muscle: 52,
  height: 55,
  age: 18,
  handSize: 25,
  jawWidth: 54,
  chinShape: 52,
  cheekbones: 52,
  eyeSize: 50,
  eyeTilt: 50,
  noseWidth: 48,
  noseLength: 50,
  lipFullness: 50,
  mouthWidth: 50,
  skinTone: '#dca884',
  hairStyle: 'short02',
  hairColor: '#191614',
  eyeColor: '#3a2417',
  topStyle: 'hoodie',
  topColor: '#2c4d7a',
  bottomStyle: 'shorts',
  bottomColor: '#232730',
  shoeStyle: 'shoes',
  shoeColor: '#dfe4ec',
};

const VALID_HAIRS = new Set<string>(HAIR_STYLES.map((h) => h.id));
const VALID_TOPS = new Set<string>(TOP_STYLES.map((t) => t.id));
const VALID_BOTTOMS = new Set<string>(BOTTOM_STYLES.map((b) => b.id));
const VALID_SHOES = new Set<string>(SHOE_STYLES.map((s) => s.id));

const LEGACY_HAIR_MAP: Record<string, HairStyleId> = {
  spiky: 'short02',
  mohawk: 'short04',
  afro: 'afro01',
  ponytail: 'ponytail01',
  bob: 'bob02',
  curly: 'afro01',
  undercut: 'short04',
  bald: 'bald',
};

const LEGACY_TOP_MAP: Record<string, TopStyleId> = {
  hoodie: 'hoodie',
  vest: 'jacket',
  tank: 'tshirt',
  varsity: 'jacket',
  tee: 'tshirt',
};

const LEGACY_BOTTOM_MAP: Record<string, BottomStyleId> = {
  joggers: 'jeans',
  shorts: 'shorts',
  cargo: 'jeans',
};

const LEGACY_SHOE_MAP: Record<string, ShoeStyleId> = {
  sneakers: 'shoes',
  boots: 'boots',
  hightops: 'shoes',
};

/**
 * Safely migrates any older v0.2.0 AvatarConfig from localStorage into the CC0 likeness schema.
 */
export function sanitizeAvatarConfig(raw?: Partial<AvatarConfig> | null): AvatarConfig {
  const merged = { ...DEFAULT_AVATAR, ...(raw ?? {}) };
  const rawHair = String(merged.hairStyle ?? 'short02');
  const rawTop = String(merged.topStyle ?? 'hoodie');
  const rawBottom = String(merged.bottomStyle ?? 'shorts');
  const rawShoe = String(merged.shoeStyle ?? 'shoes');

  return {
    ...merged,
    hairStyle: (VALID_HAIRS.has(rawHair) ? rawHair : LEGACY_HAIR_MAP[rawHair] ?? 'short02') as HairStyleId,
    topStyle: (VALID_TOPS.has(rawTop) ? rawTop : LEGACY_TOP_MAP[rawTop] ?? 'hoodie') as TopStyleId,
    bottomStyle: (VALID_BOTTOMS.has(rawBottom) ? rawBottom : LEGACY_BOTTOM_MAP[rawBottom] ?? 'jeans') as BottomStyleId,
    shoeStyle: (VALID_SHOES.has(rawShoe) ? rawShoe : LEGACY_SHOE_MAP[rawShoe] ?? 'shoes') as ShoeStyleId,
  };
}

export interface AvatarPreset {
  id: string;
  label: string;
  voiceId: VoicePackId;
  config: AvatarConfig;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'athletic_m',
    label: 'Athletic',
    voiceId: 'ryo',
    config: { ...DEFAULT_AVATAR },
  },
  {
    id: 'heavy_brawler',
    label: 'Heavyweight',
    voiceId: 'ryo_blaze',
    config: {
      ...DEFAULT_AVATAR,
      name: 'BRUTUS',
      gender: 'masculine',
      weight: 86,
      muscle: 94,
      height: 76,
      age: 35,
      handSize: 60,
      jawWidth: 82,
      chinShape: 72,
      cheekbones: 62,
      noseWidth: 68,
      lipFullness: 60,
      skinTone: '#78492e',
      hairStyle: 'afro01',
      hairColor: '#191614',
      eyeColor: '#3a2417',
      topStyle: 'tshirt',
      topColor: '#b8283a',
      bottomStyle: 'jeans',
      bottomColor: '#2c4d7a',
      shoeStyle: 'boots',
      shoeColor: '#232730',
    },
  },
  {
    id: 'female_ace',
    label: 'Fierce Ace',
    voiceId: 'kira',
    config: {
      ...DEFAULT_AVATAR,
      name: 'NOVA',
      gender: 'feminine',
      weight: 34,
      muscle: 42,
      height: 44,
      age: 14,
      handSize: 20,
      jawWidth: 38,
      chinShape: 42,
      cheekbones: 68,
      eyeSize: 64,
      eyeTilt: 58,
      noseWidth: 40,
      lipFullness: 62,
      skinTone: '#ecc0a0',
      hairStyle: 'ponytail01',
      hairColor: '#5c3b24',
      eyeColor: '#3b6b4a',
      topStyle: 'tshirt',
      topColor: '#d48a1c',
      bottomStyle: 'jeans',
      bottomColor: '#232730',
      shoeStyle: 'shoes',
      shoeColor: '#dfe4ec',
    },
  },
  {
    id: 'slim_street',
    label: 'Slim Street',
    voiceId: 'akira',
    config: {
      ...DEFAULT_AVATAR,
      name: 'KAI',
      gender: 'neutral',
      weight: 16,
      muscle: 22,
      height: 70,
      age: 10,
      handSize: 30,
      jawWidth: 44,
      cheekbones: 60,
      eyeSize: 56,
      skinTone: '#f5d5be',
      hairStyle: 'bob01',
      hairColor: '#19a8a2',
      eyeColor: '#2d5d8c',
      topStyle: 'jacket',
      topColor: '#232730',
      bottomStyle: 'jeans',
      bottomColor: '#2c4d7a',
      shoeStyle: 'boots',
      shoeColor: '#4d4035',
    },
  },
];

export interface GeneratedRival {
  name: string;
  title: string;
  voiceId: VoicePackId;
  ultId: UltimateId;
  slapMoveId: SlapMoveId;
  tauntId: TauntMoveId;
  avatar: AvatarConfig;
  accent: string;
}

const RIVAL_ROSTER: GeneratedRival[] = [
  {
    name: 'BRUTUS',
    title: 'Heavyweight Slap King',
    voiceId: 'ryo_blaze',
    ultId: 'giga',
    slapMoveId: 'power',
    tauntId: 'power',
    accent: '#f97316',
    avatar: AVATAR_PRESETS[1].config,
  },
  {
    name: 'ZARA',
    title: 'Ring Trickster',
    voiceId: 'kira',
    ultId: 'flurry',
    slapMoveId: 'backhand',
    tauntId: 'backflip',
    accent: '#ff4d94',
    avatar: {
      ...AVATAR_PRESETS[2].config,
      name: 'ZARA',
      skinTone: '#b47852',
      hairStyle: 'bob02',
      hairColor: '#191614',
      eyeColor: '#634128',
      topStyle: 'hoodie',
      topColor: '#5c3d8c',
      bottomStyle: 'shorts',
      bottomColor: '#232730',
      shoeStyle: 'shoes',
      shoeColor: '#dfe4ec',
    },
  },
  {
    name: 'TITAN',
    title: 'Sumo Palm Legend',
    voiceId: 'ryo',
    ultId: 'meteor',
    slapMoveId: 'power',
    tauntId: 'clap',
    accent: '#ffc400',
    avatar: {
      ...DEFAULT_AVATAR,
      name: 'TITAN',
      gender: 'masculine',
      weight: 96,
      muscle: 78,
      height: 84,
      age: 48,
      handSize: 75,
      jawWidth: 88,
      chinShape: 76,
      noseWidth: 72,
      skinTone: '#965f3d',
      hairStyle: 'bald',
      hairColor: '#191614',
      eyeColor: '#3a2417',
      topStyle: 'tshirt',
      topColor: '#d48a1c',
      bottomStyle: 'shorts',
      bottomColor: '#232730',
      shoeStyle: 'boots',
      shoeColor: '#232730',
    },
  },
  {
    name: 'VEX',
    title: 'Lanky Street Slinger',
    voiceId: 'akira',
    ultId: 'eraser',
    slapMoveId: 'cross',
    tauntId: 'dance',
    accent: '#00e5ff',
    avatar: {
      ...DEFAULT_AVATAR,
      name: 'VEX',
      gender: 'masculine',
      weight: 12,
      muscle: 20,
      height: 90,
      age: 16,
      handSize: 40,
      jawWidth: 38,
      cheekbones: 68,
      noseLength: 62,
      skinTone: '#f5d5be',
      hairStyle: 'short04',
      hairColor: '#9a3b22',
      eyeColor: '#3b6b4a',
      topStyle: 'shirt',
      topColor: '#236b4e',
      bottomStyle: 'jeans',
      bottomColor: '#232730',
      shoeStyle: 'shoes',
      shoeColor: '#c85a24',
    },
  },
  {
    name: 'ELENA',
    title: 'Velvet Viper',
    voiceId: 'kira_nova',
    ultId: 'flurry',
    slapMoveId: 'forehand',
    tauntId: 'dance',
    accent: '#f43f5e',
    avatar: {
      ...AVATAR_PRESETS[2].config,
      name: 'ELENA',
      weight: 48,
      muscle: 30,
      height: 36,
      skinTone: '#f8dfd0',
      hairStyle: 'long01',
      hairColor: '#c99b52',
      eyeColor: '#2d5d8c',
      topStyle: 'dress',
      topColor: '#b8283a',
      bottomStyle: 'skirt',
      bottomColor: '#232730',
      shoeStyle: 'boots',
      shoeColor: '#232730',
    },
  },
  {
    name: 'IRON JAW',
    title: 'Undefeated Boss',
    voiceId: 'akira_crimson',
    ultId: 'giga',
    slapMoveId: 'cross',
    tauntId: 'power',
    accent: '#ef4444',
    avatar: {
      ...DEFAULT_AVATAR,
      name: 'IRON JAW',
      gender: 'masculine',
      weight: 66,
      muscle: 100,
      height: 82,
      age: 58,
      handSize: 70,
      jawWidth: 92,
      chinShape: 82,
      cheekbones: 74,
      eyeTilt: 65,
      skinTone: '#593420',
      hairStyle: 'short02',
      hairColor: '#c8ccd4',
      eyeColor: '#7c6334',
      topStyle: 'jacket',
      topColor: '#232730',
      bottomStyle: 'jeans',
      bottomColor: '#232730',
      shoeStyle: 'boots',
      shoeColor: '#b8283a',
    },
  },
];

export function pickVoicePack(id: VoicePackId): VoicePackItem {
  return VOICE_PACKS.find((v) => v.id === id) ?? VOICE_PACKS[0];
}

export function pickSlapMove(id: SlapMoveId): SlapMoveItem {
  return SLAP_MOVES.find((s) => s.id === id) ?? SLAP_MOVES[0];
}

export function pickTauntMove(id: TauntMoveId): TauntMoveItem {
  return TAUNT_MOVES.find((t) => t.id === id) ?? TAUNT_MOVES[0];
}

export function generateRival(rng: () => number, excludeName?: string): GeneratedRival {
  const pool = RIVAL_ROSTER.filter((r) => r.name !== excludeName);
  const pick = pool[Math.floor(rng() * pool.length)] ?? RIVAL_ROSTER[0];
  return pick;
}

export function randomizeAvatar(currentName = 'STRIKER'): AvatarConfig {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const genders: GenderBody[] = ['masculine', 'feminine', 'neutral'];
  const gender = pick(genders);
  const randFace = () => Math.round(25 + Math.random() * 50);
  return {
    name: currentName,
    gender,
    weight: Math.round(12 + Math.random() * 82),
    muscle: Math.round(10 + Math.random() * 88),
    height: Math.round(15 + Math.random() * 75),
    age: Math.round(Math.random() * 65),
    handSize: Math.round(10 + Math.random() * 50),
    jawWidth: randFace(),
    chinShape: randFace(),
    cheekbones: randFace(),
    eyeSize: randFace(),
    eyeTilt: randFace(),
    noseWidth: randFace(),
    noseLength: randFace(),
    lipFullness: randFace(),
    mouthWidth: randFace(),
    skinTone: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES).id,
    hairColor: pick(HAIR_COLORS),
    eyeColor: pick(EYE_COLORS),
    topStyle: gender === 'masculine' ? pick(['hoodie', 'tshirt', 'shirt', 'jacket'] as const) : pick(TOP_STYLES).id,
    topColor: pick(OUTFIT_COLORS),
    bottomStyle: gender === 'masculine' ? pick(['jeans', 'shorts'] as const) : pick(BOTTOM_STYLES).id,
    bottomColor: pick(OUTFIT_COLORS),
    shoeStyle: pick(SHOE_STYLES).id,
    shoeColor: pick(OUTFIT_COLORS),
  };
}
