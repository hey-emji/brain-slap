import type { TriviaCategory } from '../data/categories';
import type { TwistModifier } from '../data/modifiers';

export type RarityTier = 'MISS' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'MYTHIC';

export interface EvaluatedAnswer {
  valid: boolean;
  key?: string;
  word: string;
  power: number;
  tier: RarityTier;
  reason?: string;
}

/** Deterministic PRNG for Daily Gauntlet & zero-server 4-letter Friend Duel Codes. */
export function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateSeed(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function generateFriendCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function seededShuffle<T>(items: T[], rng: () => number): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

export function powerToTier(power: number): RarityTier {
  if (power >= 85) return 'MYTHIC';
  if (power >= 62) return 'RARE';
  if (power >= 33) return 'UNCOMMON';
  if (power > 0) return 'COMMON';
  return 'MISS';
}

export function evaluateAnswer(
  rawInput: string,
  category: TriviaCategory,
  modifier: TwistModifier | null
): EvaluatedAnswer {
  const cleaned = (rawInput || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s-]/g, '')
    .replace(/\s+/g, ' ');

  if (!cleaned) {
    return { valid: false, word: '', power: 0, tier: 'MISS', reason: 'Time ran out!' };
  }

  let matched: string | null = null;
  if (category.answers[cleaned] !== undefined) {
    matched = cleaned;
  } else if (cleaned.endsWith('s') && category.answers[cleaned.slice(0, -1)] !== undefined) {
    matched = cleaned.slice(0, -1);
  } else if (cleaned.endsWith('es') && category.answers[cleaned.slice(0, -2)] !== undefined) {
    matched = cleaned.slice(0, -2);
  } else {
    let bestDist = 99;
    for (const key of Object.keys(category.answers)) {
      const maxAllowed = key.length >= 7 ? 2 : key.length >= 4 ? 1 : 0;
      if (maxAllowed === 0) continue;
      const dist = levenshtein(cleaned, key);
      if (dist <= maxAllowed && dist < bestDist) {
        bestDist = dist;
        matched = key;
      }
    }
  }

  if (!matched) {
    return {
      valid: false,
      word: rawInput.trim().toUpperCase(),
      power: 0,
      tier: 'MISS',
      reason: `"${rawInput.trim()}" wasn't recognized in ${category.title}!`
    };
  }

  if (modifier && !modifier.test(matched)) {
    return {
      valid: false,
      word: matched.toUpperCase(),
      power: 0,
      tier: 'MISS',
      reason: `"${matched.toUpperCase()}" broke the Twist Rule!`
    };
  }

  const power = category.answers[matched];
  return {
    valid: true,
    key: matched,
    word: matched.toUpperCase(),
    power,
    tier: powerToTier(power)
  };
}

export function pickRivalAnswer(
  category: TriviaCategory,
  modifier: TwistModifier | null,
  rng: () => number = Math.random
): EvaluatedAnswer {
  let keys = Object.keys(category.answers);
  if (modifier) {
    const filtered = keys.filter((k) => modifier.test(k));
    if (filtered.length > 0) keys = filtered;
  }
  const roll = rng();
  let pool: string[];
  if (roll < 0.34) pool = keys.filter((k) => category.answers[k] < 33);
  else if (roll < 0.72) pool = keys.filter((k) => category.answers[k] >= 33 && category.answers[k] < 64);
  else if (roll < 0.93) pool = keys.filter((k) => category.answers[k] >= 64 && category.answers[k] < 85);
  else pool = keys.filter((k) => category.answers[k] >= 85);

  if (pool.length === 0) pool = keys;
  const pick = pool[Math.floor(rng() * pool.length)];
  const power = category.answers[pick];
  return {
    valid: true,
    key: pick,
    word: pick.toUpperCase(),
    power,
    tier: powerToTier(power)
  };
}

export function computeSlapDamage(winnerPower: number, loserValid: boolean): number {
  let dmg: number;
  if (winnerPower >= 85) {
    dmg = 82 + Math.round((winnerPower - 85) * 1.4);
  } else if (winnerPower >= 62) {
    dmg = 46 + Math.round((winnerPower - 62) * 0.8);
  } else if (winnerPower < 33) {
    dmg = 14;
  } else {
    dmg = 28 + Math.round((winnerPower - 33) * 0.5);
  }
  if (!loserValid) dmg += 10;
  return dmg;
}
