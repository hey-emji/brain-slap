export interface FighterSkin {
  id: string;
  name: string;
  title: string;
  accent: string;
  badgeBg: string;
  price: number;
  vrmUrl: string;
  auraHex: number;
  rimHex: number;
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
    accent: '#fbbf24',
    badgeBg: '#78350f',
    price: 0,
    vrmUrl: '/models/ryo.vrm',
    auraHex: 0xfacc15,
    rimHex: 0x38bdf8
  },
  {
    id: 'kira',
    name: 'KIRA',
    title: 'Volt Prodigy',
    accent: '#22d3ee',
    badgeBg: '#164e63',
    price: 0,
    vrmUrl: '/models/kira.vrm',
    auraHex: 0x38bdf8,
    rimHex: 0x60a5fa
  },
  {
    id: 'akira',
    name: 'AKIRA',
    title: 'Street Queen',
    accent: '#fb923c',
    badgeBg: '#7c2d12',
    price: 90,
    vrmUrl: '/models/akira.vrm',
    auraHex: 0xf43f5e,
    rimHex: 0xc084fc
  },
  {
    id: 'ryo_blaze',
    name: 'AZURE RYO',
    title: 'Frost Dragon',
    accent: '#38bdf8',
    badgeBg: '#0c4a6e',
    price: 140,
    vrmUrl: '/models/ryo.vrm',
    auraHex: 0x38bdf8,
    rimHex: 0x06b6d4
  },
  {
    id: 'kira_nova',
    name: 'NOVA KIRA',
    title: 'Starlight',
    accent: '#f472b6',
    badgeBg: '#831843',
    price: 180,
    vrmUrl: '/models/kira.vrm',
    auraHex: 0xf472b6,
    rimHex: 0xfacc15
  },
  {
    id: 'akira_crimson',
    name: 'CRIMSON AKIRA',
    title: 'Red Overlord',
    accent: '#f43f5e',
    badgeBg: '#881337',
    price: 240,
    vrmUrl: '/models/akira.vrm',
    auraHex: 0xef4444,
    rimHex: 0xfb923c
  }
];

export const ULTIMATES: SlapUltimate[] = [
  { id: 'giga',   name: 'Solar Palm Overdrive',  desc: 'Blazing golden anime shockwave + seismic hitstop',       price: 0 },
  { id: 'flurry', name: '100-Palm Meteor Rush',  desc: 'Rapid hyper-speed anime shockwaves into K.O. finish',   price: 120 },
  { id: 'eraser', name: 'Crimson Dimension Cut', desc: 'Tears glowing crimson energy slashes across the stage', price: 160 },
  { id: 'meteor', name: 'Skybreaker Impact',     desc: 'Massive Tekken orbit launch + chalk explosion',         price: 220 }
];

export function getFighterById(id: string): FighterSkin {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

export function getUltimateById(id: UltimateId): SlapUltimate {
  return ULTIMATES.find((u) => u.id === id) ?? ULTIMATES[0];
}
