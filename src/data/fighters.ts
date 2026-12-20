export type HairStyle = 'spiky' | 'neat' | 'cap' | 'band' | 'bun' | 'mohawk';
export type FighterProp = 'spike' | 'glasses' | 'cap' | 'headband' | 'headphones' | 'shades';

export interface FighterSkin {
  id: string;
  name: string;
  icon: string;
  hair: HairStyle;
  shirt: string;
  accent: string;
  prop: FighterProp;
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
  { id: 'punk',   name: 'Spiky Punk',   icon: '⚡', hair: 'spiky',  shirt: '#fde047', accent: '#ff2e4c', prop: 'spike',      price: 0 },
  { id: 'nerd',   name: 'Quiz Boss',    icon: '🤓', hair: 'neat',   shirt: '#93c5fd', accent: '#f59e0b', prop: 'glasses',    price: 0 },
  { id: 'rebel',  name: 'Cap Rebel',    icon: '🧢', hair: 'cap',    shirt: '#fca5a5', accent: '#22d3ee', prop: 'cap',        price: 90 },
  { id: 'sensei', name: 'Slap Sensei',  icon: '🥋', hair: 'band',   shirt: '#f5f5f4', accent: '#ff2e4c', prop: 'headband',   price: 140 },
  { id: 'dj',     name: 'Lo-Fi Beats',  icon: '🎧', hair: 'bun',    shirt: '#a7f3d0', accent: '#f97316', prop: 'headphones', price: 180 },
  { id: 'ace',    name: 'Ink Ace',      icon: '🕶️', hair: 'mohawk', shirt: '#fdba74', accent: '#141414', prop: 'shades',     price: 240 }
];

export const ULTIMATES: SlapUltimate[] = [
  { id: 'giga',   name: 'Golden Giga-Slap',     desc: 'Giant glowing highlighter-gold palm + seismic hitstop', price: 0 },
  { id: 'flurry', name: '100-Hand Doodle Rush', desc: 'Rapid 6-hit sketch barrage into a mega finisher',       price: 120 },
  { id: 'eraser', name: 'Red-Marker Eraser',    desc: 'Bold crimson cross-out slash strokes across your rival', price: 160 },
  { id: 'meteor', name: 'Origami Paper Meteor', desc: 'Drops a giant crumpled notebook boulder mid-slap!',      price: 220 }
];

export function getFighterById(id: string): FighterSkin {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

export function getUltimateById(id: UltimateId): SlapUltimate {
  return ULTIMATES.find((u) => u.id === id) ?? ULTIMATES[0];
}
