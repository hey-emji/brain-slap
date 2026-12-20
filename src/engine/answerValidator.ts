import type { TriviaCategory } from '../data/categories';
import type { TwistModifier } from '../data/modifiers';

export type RarityTier = 'MISS' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'MYTHIC';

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

/**
 * 5 Distinct Rarity Tiers:
 * - COMMON   (10..29): Weak pat slap
 * - UNCOMMON (30..52): Crisp cyan smack
 * - RARE     (53..72): Heavy smack
 * - EPIC     (73..88): Blazing Super Slap + flying props
 * - MYTHIC   (89..99): Tekken/MK-style Full-Screen Ultimate K.O.!
 */
export function powerToTier(power: number): RarityTier {
  if (power >= 89) return 'MYTHIC';
  if (power >= 73) return 'EPIC';
  if (power >= 53) return 'RARE';
  if (power >= 30) return 'UNCOMMON';
  if (power > 0) return 'COMMON';
  return 'MISS';
}

export function evaluateAnswer(
  rawInput: string,
  category: TriviaCategory,
  modifier: TwistModifier | null,
  dynamicOverrides?: Record<string, number>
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

  const basePower = category.answers[matched];
  const power = dynamicOverrides?.[matched] ?? basePower;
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
  if (roll < 0.28) pool = keys.filter((k) => category.answers[k] < 30);
  else if (roll < 0.58) pool = keys.filter((k) => category.answers[k] >= 30 && category.answers[k] < 53);
  else if (roll < 0.80) pool = keys.filter((k) => category.answers[k] >= 53 && category.answers[k] < 73);
  else if (roll < 0.94) pool = keys.filter((k) => category.answers[k] >= 73 && category.answers[k] < 89);
  else pool = keys.filter((k) => category.answers[k] >= 89);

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
  if (winnerPower >= 89) {
    // MYTHIC: 88..106 DMG
    dmg = 88 + Math.round((winnerPower - 89) * 1.8);
  } else if (winnerPower >= 73) {
    // EPIC: 62..78 DMG
    dmg = 62 + Math.round((winnerPower - 73) * 1.0);
  } else if (winnerPower >= 53) {
    // RARE: 40..54 DMG
    dmg = 40 + Math.round((winnerPower - 53) * 0.7);
  } else if (winnerPower >= 30) {
    // UNCOMMON: 24..34 DMG
    dmg = 24 + Math.round((winnerPower - 30) * 0.45);
  } else {
    // COMMON: 12 DMG weak pat
    dmg = 12;
  }
  if (!loserValid) dmg += 10;
  return dmg;
}
