export type FighterPersonality = 'ryo' | 'kira' | 'akira';

export interface FighterVariantTint {
  /** Subtle multiplicative color tint applied to clothing/outfit meshes (never skin/eyes!) */
  outfitTint?: number;
  /** Subtle multiplicative tint applied to hair meshes */
  hairTint?: number;
}

export interface FighterProfileSheet {
  archetype: string;
  voiceTone: string;
  bio: string;
  traits: [string, string, string];
  power: number;
  speed: number;
  slapStyle: string;
}

export interface FighterSkin {
  id: string;
  name: string;
  title: string;
  tagline: string;
  personality: FighterPersonality;
  profile: FighterProfileSheet;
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
    tagline: 'Breathe. Focus. One clean strike.',
    personality: 'ryo',
    profile: {
      archetype: 'Stoic Martial Artist',
      voiceTone: 'Deep, calm, disciplined',
      bio: 'Trained in open-palm discipline, Ryo stays ice-calm under a 10-second clock and delivers crushing heavy forehands.',
      traits: ['Disciplined', 'Heavy Palm', 'Unshakable'],
      power: 88,
      speed: 80,
      slapStyle: 'Heavy Forehand',
    },
    accent: '#ffc400',
    badgeBg: '#78350f',
    price: 0,
    vrmUrl: '/models/ryo.vrm',
    portraitUrl: '/assets/portraits/ryo.png',
    auraHex: 0xffc400,
    rimHex: 0x38bdf8,
    voicePitch: 0.86,
    voiceRate: 1.0,
    voiceGender: 'male'
  },
  {
    id: 'kira',
    name: 'KIRA',
    title: 'Volt Prodigy',
    tagline: 'Ooh, ready to get outsmarted?',
    personality: 'kira',
    profile: {
      archetype: 'Hyper Quiz Prodigy',
      voiceTone: 'Bright, bubbly, playful',
      bio: 'A trivia prodigy with lightning-quick fingers who loves teasing rivals with obscure facts and snappy backhands.',
      traits: ['Energetic', 'Playful', 'Lightning Fast'],
      power: 78,
      speed: 96,
      slapStyle: 'Lightning Backhand',
    },
    accent: '#00e5ff',
    badgeBg: '#164e63',
    price: 0,
    vrmUrl: '/models/kira.vrm',
    portraitUrl: '/assets/portraits/kira.png',
    auraHex: 0x00e5ff,
    rimHex: 0x60a5fa,
    voicePitch: 1.32,
    voiceRate: 1.08,
    voiceGender: 'female'
  },
  {
    id: 'akira',
    name: 'AKIRA',
    title: 'Street Queen',
    tagline: "Keep your chin up, rookie. Don't blink.",
    personality: 'akira',
    profile: {
      archetype: 'Sharp Street Rival',
      voiceTone: 'Cool, sassy, fearless',
      bio: 'Reigning queen of the underground slap circuit. Bold, razor-tongued, and relentless when she smells a common answer.',
      traits: ['Fearless', 'Sassy', 'Zero Mercy'],
      power: 91,
      speed: 85,
      slapStyle: 'Spinning Tornado',
    },
    accent: '#ff476c',
    badgeBg: '#7c2d12',
    price: 90,
    vrmUrl: '/models/akira.vrm',
    portraitUrl: '/assets/portraits/akira.png',
    auraHex: 0xff2a55,
    rimHex: 0xc084fc,
    voicePitch: 1.05,
    voiceRate: 1.04,
    voiceGender: 'female'
  },
  {
    id: 'ryo_blaze',
    name: 'AZURE RYO',
    title: 'Frost Dragon',
    tagline: 'Calculated. Zero wasted motion.',
    personality: 'ryo',
    profile: {
      archetype: 'Cold Tactical Strategist',
      voiceTone: 'Refined, surgical, British',
      bio: 'An analytical perfectionist who treats every trivia round like chess—and every slap like a clinical checkmate.',
      traits: ['Analytical', 'Ice-Cold', 'Surgical'],
      power: 93,
      speed: 87,
      slapStyle: 'Frost Counter-Slap',
    },
    accent: '#38bdf8',
    badgeBg: '#0c4a6e',
    price: 140,
    vrmUrl: '/models/ryo.vrm',
    portraitUrl: '/assets/portraits/ryo_blaze.png',
    auraHex: 0x38bdf8,
    rimHex: 0x00e5ff,
    variantTint: { outfitTint: 0x6ecbff, hairTint: 0x7dd3fc },
    voicePitch: 0.82,
    voiceRate: 0.98,
    voiceGender: 'male'
  },
  {
    id: 'kira_nova',
    name: 'NOVA KIRA',
    title: 'Starlight',
    tagline: 'Lights, camera—time to steal the show!',
    personality: 'kira',
    profile: {
      archetype: 'Cosmic Pop-Idol Ace',
      voiceTone: 'Sparkling, theatrical, lively',
      bio: 'Turns every arena match into a sold-out concert. Dramatic flair, dazzling speed, and unpredictable mythic words.',
      traits: ['Theatrical', 'Showstopper', 'Wildcard'],
      power: 85,
      speed: 98,
      slapStyle: 'Starlight Flurry',
    },
    accent: '#f472b6',
    badgeBg: '#831843',
    price: 180,
    vrmUrl: '/models/kira.vrm',
    portraitUrl: '/assets/portraits/kira_nova.png',
    auraHex: 0xf472b6,
    rimHex: 0xffc400,
    variantTint: { outfitTint: 0xffa6d8, hairTint: 0xf0abfc },
    voicePitch: 1.28,
    voiceRate: 1.06,
    voiceGender: 'female'
  },
  {
    id: 'akira_crimson',
    name: 'CRIMSON AKIRA',
    title: 'Red Overlord',
    tagline: 'Kneel before the undisputed champion.',
    personality: 'akira',
    profile: {
      archetype: 'Undefeated Arena Empress',
      voiceTone: 'Regal, fierce, commanding',
      bio: 'The final boss of the slap league. Imperious, intimidating, and unmatched when unleashing a finisher.',
      traits: ['Imperious', 'Ruthless', 'Champion'],
      power: 98,
      speed: 91,
      slapStyle: 'Crimson Overdrive',
    },
    accent: '#ff2a55',
    badgeBg: '#881337',
    price: 240,
    vrmUrl: '/models/akira.vrm',
    portraitUrl: '/assets/portraits/akira_crimson.png',
    auraHex: 0xff2a55,
    rimHex: 0xff8800,
    variantTint: { outfitTint: 0xff7b89, hairTint: 0xff6b8b },
    voicePitch: 0.96,
    voiceRate: 0.96,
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
