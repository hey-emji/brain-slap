import type { UltimateId } from './fighters';

export type GenderBody = 'masculine' | 'feminine' | 'neutral';
export type HairStyleId =
  | 'spiky'
  | 'mohawk'
  | 'afro'
  | 'ponytail'
  | 'bob'
  | 'curly'
  | 'undercut'
  | 'bald';
export type EyeStyleId = 'hero' | 'fierce' | 'wide' | 'chill';
export type BrowStyleId = 'thick' | 'arched' | 'sharp' | 'chill';
export type FacialHairId = 'none' | 'mustache' | 'beard' | 'goatee' | 'bandage';
export type AccessoryId = 'none' | 'shades' | 'headband' | 'wristwraps' | 'cap';
export type TopStyleId = 'hoodie' | 'vest' | 'tank' | 'varsity' | 'tee';
export type BottomStyleId = 'joggers' | 'shorts' | 'cargo';
export type ShoeStyleId = 'sneakers' | 'boots' | 'hightops';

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
  /** 0 (very skinny) -> 50 (average) -> 100 (heavy/chubby) */
  weight: number;
  /** 0 (zero muscle) -> 100 (huge jacked bruiser) */
  muscle: number;
  /** 0 (compact) -> 100 (tall) */
  height: number;
  /** 0 (normal big vinyl hands) -> 100 (giant slapping mitts!) */
  handSize: number;
  skinTone: string;
  hairStyle: HairStyleId;
  hairColor: string;
  eyeStyle: EyeStyleId;
  eyeColor: string;
  browStyle: BrowStyleId;
  facialHair: FacialHairId;
  accessory: AccessoryId;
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
  '#f8d8c2',
  '#f0c19e',
  '#e0a87e',
  '#c98b5f',
  '#a66a44',
  '#7e4b2e',
  '#56311d',
  '#fae3d6',
] as const;

export const HAIR_COLORS = [
  '#1dd3c6', // Iconic vinyl teal!
  '#23262f', // Jet black
  '#5c3b28', // Chestnut brown
  '#e8b648', // Golden blonde
  '#ff4d6d', // Neon coral-pink
  '#e53935', // Crimson red
  '#3b82f6', // Electric blue
  '#a855f7', // Vivid purple
  '#f8fafc', // Silver white
  '#ff7a18', // Flame orange
] as const;

export const EYE_COLORS = [
  '#1e293b',
  '#0284c7',
  '#16a34a',
  '#b45309',
  '#7c3aed',
  '#dc2626',
  '#06b6d4',
  '#eab308',
] as const;

export const OUTFIT_COLORS = [
  '#5b7488', // Slate hoodie blue
  '#3b3733', // Bruiser charcoal vest
  '#e11d48', // Championship crimson
  '#0284c7', // Electric cobalt
  '#f59e0b', // Gold striker
  '#10b981', // Emerald street
  '#7c3aed', // Royal violet
  '#f97316', // Sunset orange
  '#f1f5f9', // Crisp white
  '#18181b', // Stealth black
] as const;

export const HAIR_STYLES: Array<{ id: HairStyleId; label: string }> = [
  { id: 'spiky', label: 'Spiky' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'afro', label: 'Afro' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bob', label: 'Bob' },
  { id: 'curly', label: 'Curly' },
  { id: 'undercut', label: 'Swept' },
  { id: 'bald', label: 'Bald' },
];

export const EYE_STYLES: Array<{ id: EyeStyleId; label: string }> = [
  { id: 'hero', label: 'Heroic' },
  { id: 'fierce', label: 'Fierce' },
  { id: 'wide', label: 'Wide' },
  { id: 'chill', label: 'Chill' },
];

export const BROW_STYLES: Array<{ id: BrowStyleId; label: string }> = [
  { id: 'thick', label: 'Thick' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'arched', label: 'Arched' },
  { id: 'chill', label: 'Relaxed' },
];

export const FACIAL_HAIR_STYLES: Array<{ id: FacialHairId; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'beard', label: 'Full Beard' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'bandage', label: 'Nose Tape' },
];

export const ACCESSORY_STYLES: Array<{ id: AccessoryId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'wristwraps', label: 'Wrist Wraps' },
  { id: 'shades', label: 'Shades' },
  { id: 'headband', label: 'Headband' },
  { id: 'cap', label: 'Back Cap' },
];

export const TOP_STYLES: Array<{ id: TopStyleId; label: string }> = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'vest', label: 'Open Vest' },
  { id: 'tank', label: 'Tank Top' },
  { id: 'varsity', label: 'Varsity' },
  { id: 'tee', label: 'Street Tee' },
];

export const BOTTOM_STYLES: Array<{ id: BottomStyleId; label: string }> = [
  { id: 'joggers', label: 'Joggers' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'cargo', label: 'Cargo' },
];

export const SHOE_STYLES: Array<{ id: ShoeStyleId; label: string }> = [
  { id: 'sneakers', label: 'Sneakers' },
  { id: 'boots', label: 'Boots' },
  { id: 'hightops', label: 'High-Tops' },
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
  { id: 'clap', name: 'Chalk Clap', desc: 'Clap both big palms together in a cloud of white chalk.', price: 0, accent: '#e2e8f0' },
  { id: 'power', name: 'Hype Flex', desc: 'Flex and charge up before marching across the ring.', price: 120, accent: '#ffc400' },
  { id: 'backflip', name: 'Showoff Backflip', desc: 'Pull a slick mid-ring backflip before walking in.', price: 240, accent: '#00e5ff' },
  { id: 'dance', name: 'Groove Taunt', desc: 'Hit a cocky body-roll dance to tilt your rival.', price: 320, accent: '#a855f7' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  name: 'STRIKER',
  gender: 'masculine',
  weight: 34,
  muscle: 35,
  height: 55,
  handSize: 65,
  skinTone: '#f0c19e',
  hairStyle: 'spiky',
  hairColor: '#1dd3c6',
  eyeStyle: 'hero',
  eyeColor: '#1e293b',
  browStyle: 'thick',
  facialHair: 'none',
  accessory: 'wristwraps',
  topStyle: 'hoodie',
  topColor: '#5b7488',
  bottomStyle: 'joggers',
  bottomColor: '#475c6e',
  shoeStyle: 'sneakers',
  shoeColor: '#5b7488',
};

export interface AvatarPreset {
  id: string;
  label: string;
  voiceId: VoicePackId;
  config: AvatarConfig;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'teal_striker',
    label: 'Teal Hoodie',
    voiceId: 'ryo',
    config: { ...DEFAULT_AVATAR },
  },
  {
    id: 'bruiser_tank',
    label: 'Mohawk Bruiser',
    voiceId: 'ryo_blaze',
    config: {
      name: 'BRUTUS',
      gender: 'masculine',
      weight: 76,
      muscle: 94,
      height: 52,
      handSize: 82,
      skinTone: '#e0a87e',
      hairStyle: 'mohawk',
      hairColor: '#4a3022',
      eyeStyle: 'fierce',
      eyeColor: '#1e293b',
      browStyle: 'sharp',
      facialHair: 'mustache',
      accessory: 'wristwraps',
      topStyle: 'vest',
      topColor: '#4b433c',
      bottomStyle: 'shorts',
      bottomColor: '#363538',
      shoeStyle: 'boots',
      shoeColor: '#544032',
    },
  },
  {
    id: 'spark_ace',
    label: 'Spark Brawler',
    voiceId: 'kira',
    config: {
      name: 'NOVA',
      gender: 'feminine',
      weight: 30,
      muscle: 28,
      height: 46,
      handSize: 55,
      skinTone: '#f8d8c2',
      hairStyle: 'ponytail',
      hairColor: '#ff4d6d',
      eyeStyle: 'wide',
      eyeColor: '#0284c7',
      browStyle: 'arched',
      facialHair: 'none',
      accessory: 'headband',
      topStyle: 'varsity',
      topColor: '#e11d48',
      bottomStyle: 'shorts',
      bottomColor: '#18181b',
      shoeStyle: 'hightops',
      shoeColor: '#f1f5f9',
    },
  },
  {
    id: 'heavy_champ',
    label: 'Big Champ',
    voiceId: 'akira_crimson',
    config: {
      name: 'TITAN',
      gender: 'neutral',
      weight: 92,
      muscle: 65,
      height: 68,
      handSize: 90,
      skinTone: '#a66a44',
      hairStyle: 'afro',
      hairColor: '#23262f',
      eyeStyle: 'chill',
      eyeColor: '#b45309',
      browStyle: 'thick',
      facialHair: 'beard',
      accessory: 'shades',
      topStyle: 'tank',
      topColor: '#f59e0b',
      bottomStyle: 'cargo',
      bottomColor: '#334155',
      shoeStyle: 'boots',
      shoeColor: '#18181b',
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
    title: 'Neon Ring Trickster',
    voiceId: 'kira',
    ultId: 'flurry',
    slapMoveId: 'backhand',
    tauntId: 'backflip',
    accent: '#ff4d94',
    avatar: {
      ...AVATAR_PRESETS[2].config,
      name: 'ZARA',
      skinTone: '#c98b5f',
      hairStyle: 'bob',
      hairColor: '#a855f7',
      topStyle: 'hoodie',
      topColor: '#7c3aed',
      bottomStyle: 'joggers',
      bottomColor: '#18181b',
      shoeStyle: 'hightops',
      shoeColor: '#0284c7',
      accessory: 'shades',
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
    avatar: AVATAR_PRESETS[3].config,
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
      name: 'VEX',
      gender: 'masculine',
      weight: 14,
      muscle: 18,
      height: 86,
      handSize: 78,
      skinTone: '#f8d8c2',
      hairStyle: 'curly',
      hairColor: '#ff7a18',
      eyeStyle: 'chill',
      eyeColor: '#16a34a',
      browStyle: 'sharp',
      facialHair: 'goatee',
      accessory: 'cap',
      topStyle: 'varsity',
      topColor: '#10b981',
      bottomStyle: 'cargo',
      bottomColor: '#1e293b',
      shoeStyle: 'sneakers',
      shoeColor: '#f97316',
    },
  },
  {
    name: 'MOMO',
    title: 'Pocket Rocket',
    voiceId: 'kira_nova',
    ultId: 'flurry',
    slapMoveId: 'forehand',
    tauntId: 'dance',
    accent: '#f43f5e',
    avatar: {
      name: 'MOMO',
      gender: 'feminine',
      weight: 56,
      muscle: 20,
      height: 18,
      handSize: 72,
      skinTone: '#fae3d6',
      hairStyle: 'ponytail',
      hairColor: '#e8b648',
      eyeStyle: 'wide',
      eyeColor: '#7c3aed',
      browStyle: 'arched',
      facialHair: 'bandage',
      accessory: 'headband',
      topStyle: 'tee',
      topColor: '#e11d48',
      bottomStyle: 'shorts',
      bottomColor: '#0284c7',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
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
      name: 'IRON JAW',
      gender: 'masculine',
      weight: 68,
      muscle: 100,
      height: 82,
      handSize: 95,
      skinTone: '#7e4b2e',
      hairStyle: 'undercut',
      hairColor: '#f8fafc',
      eyeStyle: 'fierce',
      eyeColor: '#dc2626',
      browStyle: 'sharp',
      facialHair: 'beard',
      accessory: 'wristwraps',
      topStyle: 'vest',
      topColor: '#18181b',
      bottomStyle: 'cargo',
      bottomColor: '#363538',
      shoeStyle: 'boots',
      shoeColor: '#e11d48',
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
  return {
    name: currentName,
    gender: pick(genders),
    weight: Math.round(10 + Math.random() * 85),
    muscle: Math.round(5 + Math.random() * 92),
    height: Math.round(15 + Math.random() * 78),
    handSize: Math.round(45 + Math.random() * 55),
    skinTone: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES).id,
    hairColor: pick(HAIR_COLORS),
    eyeStyle: pick(EYE_STYLES).id,
    eyeColor: pick(EYE_COLORS),
    browStyle: pick(BROW_STYLES).id,
    facialHair: Math.random() < 0.45 ? pick(FACIAL_HAIR_STYLES).id : 'none',
    accessory: pick(ACCESSORY_STYLES).id,
    topStyle: pick(TOP_STYLES).id,
    topColor: pick(OUTFIT_COLORS),
    bottomStyle: pick(BOTTOM_STYLES).id,
    bottomColor: pick(OUTFIT_COLORS),
    shoeStyle: pick(SHOE_STYLES).id,
    shoeColor: pick(OUTFIT_COLORS),
  };
}
