import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '../../data/categories';
import { TWIST_MODIFIERS } from '../../data/modifiers';
import {
  computeSlapDamage,
  evaluateAnswer,
  hashSeed,
  mulberry32,
  pickRivalAnswer,
  seededShuffle
} from '../answerValidator';

describe('Brain Slap global trivia & validation engine', () => {
  it('loads 12 global categories with 900+ ranked answers', () => {
    expect(CATEGORIES.length).toBe(12);
    const total = CATEGORIES.reduce((acc, cat) => acc + Object.keys(cat.answers).length, 0);
    expect(total).toBeGreaterThan(900);
  });

  it('matches exact, plural, and fuzzy typo answers accurately', () => {
    const animal = CATEGORIES.find((c) => c.id === 'animal')!;
    const common = evaluateAnswer('dogs', animal, null);
    expect(common.valid).toBe(true);
    expect(common.word).toBe('DOG');
    expect(common.tier).toBe('COMMON');

    const mythicTypo = evaluateAnswer('axolotol', animal, null);
    expect(mythicTypo.valid).toBe(true);
    expect(mythicTypo.word).toBe('AXOLOTL');
    expect(mythicTypo.tier).toBe('MYTHIC');
    expect(mythicTypo.power).toBeGreaterThanOrEqual(85);
  });

  it('rejects unrecognized gibberish and enforces Twist Modifiers', () => {
    const animal = CATEGORIES.find((c) => c.id === 'animal')!;
    expect(evaluateAnswer('xyzqwert', animal, null).valid).toBe(false);

    const min6 = TWIST_MODIFIERS.find((m) => m.id === 'min6')!;
    expect(evaluateAnswer('dog', animal, min6).valid).toBe(false);
    expect(evaluateAnswer('pangolin', animal, min6).valid).toBe(true);
  });

  it('produces deterministic Daily & Friend Code sequences', () => {
    const rngA = mulberry32(hashSeed('BRAINSLAP-friend-S7K2'));
    const rngB = mulberry32(hashSeed('BRAINSLAP-friend-S7K2'));
    const orderA = seededShuffle(CATEGORIES, rngA).map((c) => c.id);
    const orderB = seededShuffle(CATEGORIES, rngB).map((c) => c.id);
    expect(orderA).toEqual(orderB);

    const rivalA = pickRivalAnswer(CATEGORIES[0], null, rngA);
    const rivalB = pickRivalAnswer(CATEGORIES[0], null, rngB);
    expect(rivalA.word).toBe(rivalB.word);
  });

  it('scales slap damage aggressively for Mythic answers', () => {
    expect(computeSlapDamage(12, true)).toBe(14);
    expect(computeSlapDamage(72, true)).toBeGreaterThan(50);
    expect(computeSlapDamage(96, true)).toBeGreaterThanOrEqual(95);
    expect(computeSlapDamage(96, false)).toBeGreaterThan(computeSlapDamage(96, true));
  });
});
