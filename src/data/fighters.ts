export interface FighterSkin {
  id: string;
  name: string;
  title: string;
  accent: string;
  badgeBg: string;
  price: number;
}

export type UltimateId = 'giga' | 'flurry' | 'eraser' | 'meteor';

export interface SlapUltimate {
  id: UltimateId;
  name: string;
  desc: string;
  price: number;
}

export const FIGHTERS: FighterSkin[] = [
  { id: 'ryo',           name: 'RYO',           title: 'Solar Striker',  accent: '#fbbf24', badgeBg: '#78350f', price: 0 },
  { id: 'kira',          name: 'KIRA',          title: 'Volt Prodigy',   accent: '#22d3ee', badgeBg: '#164e63', price: 0 },
  { id: 'akira',         name: 'AKIRA',         title: 'Street King',    accent: '#fb923c', badgeBg: '#7c2d12', price: 90 },
  { id: 'ryo_blaze',     name: 'AZURE RYO',     title: 'Frost Dragon',   accent: '#38bdf8', badgeBg: '#0c4a6e', price: 140 },
  { id: 'kira_nova',     name: 'NOVA KIRA',     title: 'Starlight',      accent: '#f472b6', badgeBg: '#831843', price: 180 },
  { id: 'akira_crimson', name: 'CRIMSON AKIRA', title: 'Red Overlord',   accent: '#f43f5e', badgeBg: '#881337', price: 240 }
];

export const ULTIMATES: SlapUltimate[] = [
  { id: 'giga',   name: 'Solar Palm Overdrive',  desc: 'Blazing golden anime shockwave + seismic hitstop',       price: 0 },
  { id: 'flurry', name: '100-Palm Meteor Rush',  desc: 'Rapid 6-hit hyper-speed anime barrage into K.O. finish', price: 120 },
  { id: 'eraser', name: 'Crimson Dimension Cut', desc: 'Tears glowing crimson energy slashes across the stage',  price: 160 },
  { id: 'meteor', name: 'Skybreaker Impact',     desc: 'Drops a blazing energy meteor directly onto your rival', price: 220 }
];

export function getFighterById(id: string): FighterSkin {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

export function getUltimateById(id: UltimateId): SlapUltimate {
  return ULTIMATES.find((u) => u.id === id) ?? ULTIMATES[0];
}
