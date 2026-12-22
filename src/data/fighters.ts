export type FighterPersonality = 'ryo' | 'kira' | 'akira';

export interface FighterVariantTint {
  /** Subtle multiplicative color tint applied to clothing/outfit meshes (never skin/eyes!) */
  outfitTint?: number;
  /** Subtle multiplicative tint applied to hair meshes */
  hairTint?: number;
}

export interface FighterSkin {
  id: string;
  name: string;
  title: string;
  tagline: string;
  personality: FighterPersonality;
  accent: string;
  badgeBg: string;
  price: number;
  vrmUrl: string;
  portraitUrl: string;
  auraHex: number;
  rimHex: number;
  variantTint?: FighterVariantTint;
  voicePitch: number;
  voiceRate: number;
  voiceGender: 'male' | 'female';
}

export type UltimateId = 'giga' | 'flurry' | 'eraser' | 'meteor';

export interface SlapUltimate {
  id: UltimateId;
  name: string;
  desc: string;
  price: number;
}

export const FIGHTERS: FighterSkin[] = [
  {
    id: 'ryo',
    name: 'RYO',
    title: 'Solar Striker',
    tagline: 'Calm stance. Heavy palm.',
    personality: 'ryo',
    accent: '#ffc400',
    badgeBg: '#78350f',
    price: 0,
    vrmUrl: '/models/ryo.vrm',
    portraitUrl: '/assets/portraits/ryo.png',
    auraHex: 0xffc400,
    rimHex: 0x38bdf8,
    voicePitch: 0.86,
    voiceRate: 1.08,
    voiceGender: 'male'
  },
  {
    id: 'kira',
    name: 'KIRA',
    title: 'Volt Prodigy',
    tagline: 'Fast wit. Faster hands.',
    personality: 'kira',
    accent: '#00e5ff',
    badgeBg: '#164e63',
    price: 0,
    vrmUrl: '/models/kira.vrm',
    portraitUrl: '/assets/portraits/kira.png',
    auraHex: 0x00e5ff,
    rimHex: 0x60a5fa,
    voicePitch: 1.32,
    voiceRate: 1.14,
    voiceGender: 'female'
  },
  {
    id: 'akira',
    name: 'AKIRA',
    title: 'Street Queen',
    tagline: 'Zero mercy at the table.',
    personality: 'akira',
    accent: '#ff476c',
    badgeBg: '#7c2d12',
    price: 90,
    vrmUrl: '/models/akira.vrm',
    portraitUrl: '/assets/portraits/akira.png',
    auraHex: 0xff2a55,
    rimHex: 0xc084fc,
    voicePitch: 1.12,
    voiceRate: 1.06,
    voiceGender: 'female'
  },
  {
    id: 'ryo_blaze',
    name: 'AZURE RYO',
    title: 'Frost Dragon',
    tagline: 'Ice-cold counter slapper.',
    personality: 'ryo',
    accent: '#38bdf8',
    badgeBg: '#0c4a6e',
    price: 140,
    vrmUrl: '/models/ryo.vrm',
    portraitUrl: '/assets/portraits/ryo_blaze.png',
    auraHex: 0x38bdf8,
    rimHex: 0x00e5ff,
    variantTint: { outfitTint: 0x6ecbff, hairTint: 0x7dd3fc },
    voicePitch: 0.78,
    voiceRate: 1.02,
    voiceGender: 'male'
  },
  {
    id: 'kira_nova',
    name: 'NOVA KIRA',
    title: 'Starlight',
    tagline: 'Unpredictable rare-word ace.',
    personality: 'kira',
    accent: '#f472b6',
    badgeBg: '#831843',
    price: 180,
    vrmUrl: '/models/kira.vrm',
    portraitUrl: '/assets/portraits/kira_nova.png',
    auraHex: 0xf472b6,
    rimHex: 0xffc400,
    variantTint: { outfitTint: 0xffa6d8, hairTint: 0xf0abfc },
    voicePitch: 1.42,
    voiceRate: 1.18,
    voiceGender: 'female'
  },
  {
    id: 'akira_crimson',
    name: 'CRIMSON AKIRA',
    title: 'Red Overlord',
    tagline: 'Undisputed slap champion.',
    personality: 'akira',
    accent: '#ff2a55',
    badgeBg: '#881337',
    price: 240,
    vrmUrl: '/models/akira.vrm',
    portraitUrl: '/assets/portraits/akira_crimson.png',
    auraHex: 0xff2a55,
    rimHex: 0xff8800,
    variantTint: { outfitTint: 0xff7b89, hairTint: 0xff6b8b },
    voicePitch: 1.04,
    voiceRate: 1.04,
    voiceGender: 'female'
  }
];

export const ULTIMATES: SlapUltimate[] = [
  { id: 'giga',   name: 'Solar Palm Overdrive',  desc: 'Tekken slow-mo close-up + 360° solar orbit K.O.',       price: 0 },
  { id: 'flurry', name: '100-Palm Meteor Rush',  desc: '5-hit hyper-speed left-right open-palm slap barrage!',   price: 120 },
  { id: 'eraser', name: 'Crimson Dimension Cut', desc: 'Anime blitz-slap tearing 3 crimson ribbons across stage', price: 160 },
  { id: 'meteor', name: 'Skybreaker Impact',     desc: 'Rising sky-launch uppercut slap + shockwave slam!',     price: 220 }
];

export function getFighterById(id: string): FighterSkin {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

export function getUltimateById(id: UltimateId): SlapUltimate {
  return ULTIMATES.find((u) => u.id === id) ?? ULTIMATES[0];
}
