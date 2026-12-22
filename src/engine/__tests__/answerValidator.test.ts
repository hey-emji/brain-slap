import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '../../data/categories';
import { TWIST_MODIFIERS } from '../../data/modifiers';
import {
  computeSlapDamage,
  evaluateAnswer,
  hashSeed,
  mulberry32,
  pickRivalAnswer,
  powerToTier,
  seededShuffle
} from '../answerValidator';

describe('Brain Slap 5-tier global trivia & validation engine', () => {
  it('loads 35+ 100% global categories with 3,000+ ranked answers', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(35);
    const total = CATEGORIES.reduce((acc, cat) => acc + Object.keys(cat.answers).length, 0);
    expect(total).toBeGreaterThan(3000);
  });

  it('maps all 5 rarity tiers accurately (COMMON -> UNCOMMON -> RARE -> EPIC -> MYTHIC)', () => {
    expect(powerToTier(12)).toBe('COMMON');
    expect(powerToTier(38)).toBe('UNCOMMON');
    expect(powerToTier(62)).toBe('RARE');
    expect(powerToTier(80)).toBe('EPIC');
    expect(powerToTier(94)).toBe('MYTHIC');
  });

  it('matches exact, plural, fuzzy typos, and dynamic crowd overrides', () => {
    const animal = CATEGORIES.find((c) => c.id === 'animal')!;
    const common = evaluateAnswer('dogs', animal, null);
    expect(common.valid).toBe(true);
    expect(common.word).toBe('DOG');
    expect(common.tier).toBe('COMMON');

    const mythicTypo = evaluateAnswer('axolotol', animal, null);
    expect(mythicTypo.valid).toBe(true);
    expect(mythicTypo.word).toBe('AXOLOTL');
    expect(mythicTypo.tier).toBe('MYTHIC');

    // Dynamic crowd override lowers axolotl if everyone starts spamming it!
    const overridden = evaluateAnswer('axolotl', animal, null, { axolotl: 45 });
    expect(overridden.power).toBe(45);
    expect(overridden.tier).toBe('UNCOMMON');
  });

  it('rejects gibberish and enforces Twist Modifiers', () => {
    const myth = CATEGORIES.find((c) => c.id === 'myth')!;
    expect(evaluateAnswer('xyzqwert', myth, null).valid).toBe(false);

    const min6 = TWIST_MODIFIERS.find((m) => m.id === 'min6')!;
    expect(evaluateAnswer('elf', myth, min6).valid).toBe(false);
    expect(evaluateAnswer('manticore', myth, min6).tier).toBe('EPIC');
    expect(evaluateAnswer('nuckelavee', myth, min6).tier).toBe('MYTHIC');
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

  it('scales slap damage cleanly across all 5 rarity tiers', () => {
    const dCommon = computeSlapDamage(15, true);
    const dUncommon = computeSlapDamage(40, true);
    const dRare = computeSlapDamage(62, true);
    const dEpic = computeSlapDamage(80, true);
    const dMythic = computeSlapDamage(95, true);
    expect(dCommon).toBeLessThan(dUncommon);
    expect(dUncommon).toBeLessThan(dRare);
    expect(dRare).toBeLessThan(dEpic);
    expect(dEpic).toBeLessThan(dMythic);
    expect(computeSlapDamage(95, false)).toBeGreaterThan(dMythic);
  });
});
