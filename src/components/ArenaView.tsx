import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORIES, type TriviaCategory } from '../data/categories';
import { FIGHTERS, getFighterById, getUltimateById, type FighterSkin } from '../data/fighters';
import { TWIST_MODIFIERS, type TwistModifier } from '../data/modifiers';
import {
  computeSlapDamage,
  evaluateAnswer,
  getTodayDateSeed,
  hashSeed,
  mulberry32,
  pickRivalAnswer,
  seededShuffle,
  type EvaluatedAnswer,
  type RarityTier
} from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import {
  drawAnimeFighter,
  drawAnimeStage,
  drawJaggedBurst,
  drawSlapTable,
  drawSpeechBubble,
  type FighterPose
} from '../engine/sketchRenderer';
import { getSpriteUrl } from '../engine/spriteLoader';
import { haptics } from '../services/haptics';
import { runRewardedAction, shouldShowPostMatchInterstitial } from '../services/monetization';
import {
  fetchCrowdRarityOverrides,
  recordCrowdWordSubmission,
  type RoundSubmissionPayload
} from '../services/multiplayer';
import type { DiscoveredWord, PlayerProfile } from '../services/storage';
import type { StartDuelOptions } from './LobbyView';

interface ArenaViewProps {
  options: StartDuelOptions;
  profile: PlayerProfile;
  soundOn: boolean;
  onToggleSound: () => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onExit: () => void;
  onOpenStore: () => void;
}

interface FlyingProp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  icon: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  alpha: number;
}

interface SlashLine {
  x: number;
  y: number;
  w: number;
  life: number;
}

interface EnergyMeteor {
  x: number;
  y: number;
  targetY: number;
  rot: number;
  life: number;
}

interface AnimState {
  animType: 'p1_slap' | 'p2_slap' | 'clash' | null;
  tier: RarityTier;
  attackerWord: string;
  attackerPwr: number;
  hitstopFrames: number;
  flashFrames: number;
  cutinFrames: number;
  shake: number;
  slapProgress: number;
  p1Pose: FighterPose;
  p2Pose: FighterPose;
  p1Hurt: number;
  p2Hurt: number;
  p1Recoil: number;
  p2Recoil: number;
  p1Smug: boolean;
  p2Smug: boolean;
  burstText: string;
  burstSub: string;
  flyingProps: FlyingProp[];
  particles: Particle[];
  shockRings: ShockRing[];
  slashLines: SlashLine[];
  meteor: EnergyMeteor | null;
  p1Hp: number;
  p2Hp: number;
}

const MAX_HP = 150;
const CANVAS_W = 450;
const CANVAS_H = 800;

function createInitialAnim(): AnimState {
  return {
    animType: null,
    tier: 'COMMON',
    attackerWord: '',
    attackerPwr: 0,
    hitstopFrames: 0,
    flashFrames: 0,
    cutinFrames: 0,
    shake: 0,
    slapProgress: 0,
    p1Pose: 'idle',
    p2Pose: 'idle',
    p1Hurt: 0,
    p2Hurt: 0,
    p1Recoil: 0,
    p2Recoil: 0,
    p1Smug: false,
    p2Smug: false,
    burstText: '',
    burstSub: '',
    flyingProps: [],
    particles: [],
    shockRings: [],
    slashLines: [],
    meteor: null,
    p1Hp: MAX_HP,
    p2Hp: MAX_HP
  };
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  options,
  profile,
  soundOn,
  onToggleSound,
  onUpdateProfile,
  onExit,
  onOpenStore
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const animRef = useRef<AnimState>(createInitialAnim());
  const timersRef = useRef<number[]>([]);

  const isLive = options.mode === 'live' && Boolean(options.liveRoom && options.opponentPeer);
  const seedStr = options.seed || (options.mode === 'daily' ? getTodayDateSeed() : undefined);
  const rngRef = useRef<() => number>(
    seedStr ? mulberry32(hashSeed(`BRAINSLAP-${options.mode}-${seedStr}`)) : Math.random
  );

  const [catQueue] = useState<TriviaCategory[]>(() => seededShuffle(CATEGORIES, rngRef.current));
  const [rivalMeta] = useState<{ name: string; fighter: FighterSkin }>(() => {
    if (options.opponentPeer) {
      return {
        name: options.opponentPeer.name,
        fighter: getFighterById(options.opponentPeer.fighterId)
      };
    }
    const r = rngRef.current;
    // Prefer picking a rival visually distinct from player's current fighter!
    const candidates = FIGHTERS.filter((f) => f.id !== profile.fighterId);
    const chosen = candidates[Math.floor(r() * candidates.length)] ?? FIGHTERS[2];
    return { name: chosen.name, fighter: chosen };
  });

  const [round, setRound] = useState(1);
  const [catOffset, setCatOffset] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'waiting' | 'anim' | 'recap' | 'ko'>('typing');
  const [timeLeft, setTimeLeft] = useState(10);
  const [answerText, setAnswerText] = useState('');
  const [p1Hp, setP1Hp] = useState(MAX_HP);
  const [p2Hp, setP2Hp] = useState(MAX_HP);
  const [p1GhostHp, setP1GhostHp] = useState(MAX_HP);
  const [p2GhostHp, setP2GhostHp] = useState(MAX_HP);
  const [crowdOverrides, setCrowdOverrides] = useState<Record<string, number>>({});
  const [lastExchange, setLastExchange] = useState<{
    pRes: EvaluatedAnswer;
    rRes: EvaluatedAnswer;
    cat: TriviaCategory;
  } | null>(null);
  const [bestWord, setBestWord] = useState('');
  const [bestPwr, setBestPwr] = useState(0);
  const [roundEmojis, setRoundEmojis] = useState<string[]>([]);
  const [rerollUsed, setRerollUsed] = useState(false);
  const [adProgress, setAdProgress] = useState<number | null>(null);
  const [doubledReward, setDoubledReward] = useState(false);
  const [rewardedCoins, setRewardedCoins] = useState({ base: 0, bonus: 0 });
  const [copiedShare, setCopiedShare] = useState(false);
  const [showInterstitialBanner, setShowInterstitialBanner] = useState(false);

  const localSubmissionRef = useRef<EvaluatedAnswer | null>(null);
  const opponentSubmissionRef = useRef<EvaluatedAnswer | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const playerFighter = getFighterById(profile.fighterId);
  const currentCat = catQueue[(round - 1 + catOffset) % catQueue.length];
  const currentModifier: TwistModifier | null =
    options.mode === 'demo'
      ? null
      : round >= 3
      ? TWIST_MODIFIERS[(round - 3) % TWIST_MODIFIERS.length]
      : null;

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => {
      window.clearTimeout(id);
      window.clearInterval(id);
    });
    timersRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const scheduleInterval = useCallback((fn: () => void, ms: number) => {
    const id = window.setInterval(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      options.liveRoom?.leave();
    };
  }, [clearScheduledTimers, options.liveRoom]);

  useEffect(() => {
    let active = true;
    void fetchCrowdRarityOverrides(currentCat.id).then((map) => {
      if (active) setCrowdOverrides(map);
    });
    return () => {
      active = false;
    };
  }, [currentCat.id]);

  const spawnParticles = (x: number, y: number, count: number, colors: string[]) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 8.5;
      animRef.current.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2.5,
        life: 30 + Math.random() * 24,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 3.5 + Math.random() * 6
      });
    }
  };

  const recordDiscovery = useCallback(
    (res: EvaluatedAnswer, cat: TriviaCategory) => {
      if (res.valid && res.key) {
        void recordCrowdWordSubmission(cat.id, res.key);
      }
      if (!res.valid || (res.tier !== 'RARE' && res.tier !== 'EPIC' && res.tier !== 'MYTHIC')) {
        return;
      }
      const entry: DiscoveredWord = {
        word: res.word,
        categoryTitle: cat.title,
        power: res.power,
        tier: res.tier
      };
      onUpdateProfile((prev) => {
        const exists = prev.discoveredWords.some(
          (w) => w.word === entry.word && w.categoryTitle === entry.categoryTitle
        );
        if (exists) return prev;
        return { ...prev, discoveredWords: [entry, ...prev.discoveredWords] };
      });
    },
    [onUpdateProfile]
  );

  const finalizeKO = useCallback(
    (finalP1Hp: number, finalP2Hp: number, topWord: string, topPwr: number) => {
      audioEngine.koBell();
      const won = finalP2Hp <= 0;
      const base = won ? 90 : 30;
      const bonus = topPwr >= 89 ? 55 : topPwr >= 73 ? 25 : 0;
      setRewardedCoins({ base, bonus });

      const today = getTodayDateSeed();
      const nextMatches = profileRef.current.matchesPlayed + 1;
      setShowInterstitialBanner(
        shouldShowPostMatchInterstitial(profileRef.current.adFree, nextMatches)
      );

      onUpdateProfile((prev) => {
        const isDailyWin = options.mode === 'daily' && won && prev.lastDailyDate !== today;
        return {
          ...prev,
          coins: prev.coins + base + bonus,
          wins: won ? prev.wins + 1 : prev.wins,
          matchesPlayed: prev.matchesPlayed + 1,
          dailyStreak: isDailyWin ? prev.dailyStreak + 1 : prev.dailyStreak,
          lastDailyDate: isDailyWin ? today : prev.lastDailyDate
        };
      });

      scheduleTimeout(() => setPhase('ko'), 650);
    },
    [onUpdateProfile, options.mode, scheduleTimeout]
  );

  const runSlapExchange = useCallback(
    (pRes: EvaluatedAnswer, rRes: EvaluatedAnswer, cat: TriviaCategory) => {
      clearScheduledTimers();
      setPhase('anim');
      setLastExchange({ pRes, rRes, cat });

      let nextBestWord = bestWord;
      let nextBestPwr = bestPwr;
      if (pRes.valid && pRes.power > bestPwr) {
        nextBestWord = pRes.word;
        nextBestPwr = pRes.power;
        setBestWord(nextBestWord);
        setBestPwr(nextBestPwr);
      }
      recordDiscovery(pRes, cat);

      const anim = animRef.current;

      // Duplicate High-Five Clash!
      if (pRes.valid && rRes.valid && pRes.key === rRes.key) {
        anim.animType = 'clash';
        anim.tier = 'COMMON';
        anim.p1Pose = 'windup';
        anim.p2Pose = 'windup';
        setRoundEmojis((prev) => [...prev, '🤝']);
        scheduleTimeout(() => {
          anim.p1Pose = 'clash';
          anim.p2Pose = 'clash';
          anim.shake = 12;
          anim.burstText = 'HIGH-FIVE CLASH!!';
          anim.burstSub = `BOTH TYPED ${pRes.word} — 0 DMG`;
          anim.shockRings.push({ x: 225, y: 470, r: 10, maxR: 130, color: '#22d3ee', alpha: 1 });
          audioEngine.highFive();
          void haptics.medium();
          spawnParticles(225, 470, 24, ['#fde047', '#22d3ee', '#ffffff']);
          scheduleTimeout(() => setPhase('recap'), 950);
        }, 300);
        return;
      }

      const pPwr = pRes.valid ? pRes.power : 0;
      const rPwr = rRes.valid ? rRes.power : 0;

      if (pPwr === rPwr) {
        anim.animType = 'clash';
        anim.tier = 'COMMON';
        anim.burstText = 'EXACT DRAW!!';
        anim.burstSub = `${pPwr} vs ${rPwr} PWR — 0 DMG`;
        setRoundEmojis((prev) => [...prev, '⚖️']);
        audioEngine.highFive();
        scheduleTimeout(() => setPhase('recap'), 900);
        return;
      }

      const p1Wins = pPwr > rPwr;
      const winRes = p1Wins ? pRes : rRes;
      const loseRes = p1Wins ? rRes : pRes;
      const tier = winRes.tier;
      const isMythic = tier === 'MYTHIC';
      const isEpic = tier === 'EPIC';
      const isRare = tier === 'RARE';
      const isCommon = tier === 'COMMON';
      const dmg = computeSlapDamage(winRes.power, loseRes.valid);

      setRoundEmojis((prev) => [
        ...prev,
        p1Wins ? (isMythic ? '⚡' : isEpic ? '🔥' : isRare ? '💥' : '✋') : '🤕'
      ]);

      anim.animType = p1Wins ? 'p1_slap' : 'p2_slap';
      anim.tier = tier;
      anim.attackerWord = winRes.word;
      anim.attackerPwr = winRes.power;

      const setAttackerPose = (pose: FighterPose) => {
        if (p1Wins) anim.p1Pose = pose;
        else anim.p2Pose = pose;
      };

      const applyImpact = () => {
        const impactX = p1Wins ? 305 : 145;
        const impactY = 470;
        const recoilScale = isMythic ? 1.65 : isEpic ? 1.2 : isRare ? 0.85 : isCommon ? 0.14 : 0.48;

        if (p1Wins) {
          anim.p2Hurt = isCommon ? 0.1 : 1;
          anim.p2Recoil = recoilScale;
        } else {
          anim.p1Hurt = isCommon ? 0.1 : 1;
          anim.p1Recoil = recoilScale;
        }

        if (isCommon) {
          audioEngine.pat();
          void haptics.light();
          if (p1Wins) anim.p2Smug = true;
          else anim.p1Smug = true;
          anim.burstText = 'WEAK PAT...';
          anim.burstSub = `${winRes.word} (${winRes.power}) • -${dmg} HP`;
        } else if (isMythic) {
          audioEngine.ultImpact();
          void haptics.mythicImpact();
          anim.hitstopFrames = 14;
          anim.flashFrames = 6;
          anim.shake = 26;
          anim.burstText = 'MYTHIC SLAP K.O.!!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          anim.shockRings.push(
            { x: impactX, y: impactY, r: 16, maxR: 220, color: '#fde047', alpha: 1 },
            { x: impactX, y: impactY, r: 8, maxR: 150, color: '#f43f5e', alpha: 0.9 }
          );
          spawnParticles(impactX, impactY, 52, ['#fde047', '#f43f5e', '#ffffff', '#22d3ee']);
          anim.flyingProps.push(
            { x: impactX, y: impactY - 35, vx: (p1Wins ? 1 : -1) * 5.2, vy: -8.0, rot: 0, vr: 0.25, icon: '🕶️' },
            { x: impactX, y: impactY - 45, vx: (p1Wins ? 1 : -1) * 3.4, vy: -9.5, rot: 0, vr: -0.3, icon: '⚡' }
          );
          if (p1Wins && profileRef.current.ultId === 'eraser') {
            for (let i = 0; i < 6; i++) {
              anim.slashLines.push({ x: impactX - 45, y: impactY - 55 + i * 22, w: 96, life: 48 });
            }
          }
          if (p1Wins && profileRef.current.ultId === 'meteor') {
            anim.meteor = { x: impactX, y: 120, targetY: impactY - 12, rot: 0, life: 52 };
          }
        } else if (isEpic) {
          audioEngine.heavySmack();
          void haptics.heavy();
          anim.hitstopFrames = 10;
          anim.flashFrames = 2;
          anim.shake = 18;
          anim.burstText = 'EPIC SUPER SLAP!!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          anim.shockRings.push({ x: impactX, y: impactY, r: 12, maxR: 165, color: '#fb923c', alpha: 1 });
          spawnParticles(impactX, impactY, 34, ['#fb923c', '#f43f5e', '#fde047', '#ffffff']);
          anim.flyingProps.push({
            x: impactX,
            y: impactY - 30,
            vx: (p1Wins ? 1 : -1) * 4.6,
            vy: -7.5,
            rot: 0,
            vr: 0.24,
            icon: '💥'
          });
        } else if (isRare) {
          audioEngine.heavySmack();
          void haptics.heavy();
          anim.hitstopFrames = 6;
          anim.shake = 12;
          anim.burstText = 'RARE SMACK!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          anim.shockRings.push({ x: impactX, y: impactY, r: 10, maxR: 120, color: '#38bdf8', alpha: 0.9 });
          spawnParticles(impactX, impactY, 22, ['#38bdf8', '#fde047', '#ffffff']);
          anim.flyingProps.push({
            x: impactX,
            y: impactY - 28,
            vx: (p1Wins ? 1 : -1) * 3.8,
            vy: -6.2,
            rot: 0,
            vr: 0.2,
            icon: '💫'
          });
        } else {
          audioEngine.smack();
          void haptics.medium();
          anim.hitstopFrames = 3;
          anim.shake = 7;
          anim.burstText = 'CLEAN SLAP!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          anim.shockRings.push({ x: impactX, y: impactY, r: 8, maxR: 85, color: '#22d3ee', alpha: 0.85 });
          spawnParticles(impactX, impactY, 14, ['#22d3ee', '#ffffff']);
        }

        const nextP1Hp = p1Wins ? anim.p1Hp : Math.max(0, anim.p1Hp - dmg);
        const nextP2Hp = p1Wins ? Math.max(0, anim.p2Hp - dmg) : anim.p2Hp;
        anim.p1Hp = nextP1Hp;
        anim.p2Hp = nextP2Hp;
        setP1Hp(nextP1Hp);
        setP2Hp(nextP2Hp);

        scheduleTimeout(() => {
          setP1GhostHp(nextP1Hp);
          setP2GhostHp(nextP2Hp);
        }, 420);

        const isKO = nextP1Hp <= 0 || nextP2Hp <= 0;
        scheduleTimeout(
          () => {
            if (isKO) finalizeKO(nextP1Hp, nextP2Hp, nextBestWord, nextBestPwr);
            else setPhase('recap');
          },
          isMythic ? 1250 : isEpic ? 1050 : 900
        );
      };

      if (isMythic) {
        audioEngine.ultCharge();
        setAttackerPose('windup');
        anim.cutinFrames = 58;

        scheduleTimeout(() => {
          if (p1Wins && profileRef.current.ultId === 'flurry') {
            let hits = 0;
            const flurryId = scheduleInterval(() => {
              hits++;
              anim.slapProgress = 0.2 + (hits % 2) * 0.72;
              setAttackerPose('slap');
              audioEngine.smack();
              void haptics.light();
              anim.shake = 9;
              anim.p2Hurt = 0.72;
              spawnParticles(305, 465 + (Math.random() - 0.5) * 35, 9, ['#fde047', '#f43f5e', '#ffffff']);
              if (hits >= 5) {
                window.clearInterval(flurryId);
                anim.slapProgress = 1;
                applyImpact();
              }
            }, 95);
          } else {
            audioEngine.whoosh();
            let s = 0;
            setAttackerPose('slap');
            const swId = scheduleInterval(() => {
              s += 0.16;
              anim.slapProgress = Math.min(1, s);
              if (s >= 1) {
                window.clearInterval(swId);
                applyImpact();
              }
            }, 22);
          }
        }, 950);
      } else if (isCommon) {
        setAttackerPose('pat');
        let s = 0;
        let hitDone = false;
        const swId = scheduleInterval(() => {
          s += 0.1;
          anim.slapProgress = s;
          if (!hitDone && s >= 0.48) {
            hitDone = true;
            applyImpact();
          }
          if (s >= 1) window.clearInterval(swId);
        }, 35);
      } else {
        setAttackerPose('windup');
        scheduleTimeout(
          () => {
            audioEngine.whoosh();
            setAttackerPose('slap');
            let s = 0;
            const swId = scheduleInterval(() => {
              s += 0.18;
              anim.slapProgress = Math.min(1, s);
              if (s >= 1) {
                window.clearInterval(swId);
                applyImpact();
              }
            }, 22);
          },
          isEpic ? 340 : 240
        );
      }
    },
    [bestPwr, bestWord, clearScheduledTimers, finalizeKO, recordDiscovery, scheduleInterval, scheduleTimeout]
  );

  useEffect(() => {
    if (options.mode === 'demo') {
      const pRes: EvaluatedAnswer = { valid: true, key: 'okapi', word: 'OKAPI', power: 96, tier: 'MYTHIC' };
      const rRes: EvaluatedAnswer = { valid: true, key: 'dog', word: 'DOG', power: 11, tier: 'COMMON' };
      runSlapExchange(pRes, rRes, CATEGORIES[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tryResolveLiveRound = useCallback(
    (cat: TriviaCategory) => {
      if (localSubmissionRef.current && opponentSubmissionRef.current) {
        const p = localSubmissionRef.current;
        const r = opponentSubmissionRef.current;
        localSubmissionRef.current = null;
        opponentSubmissionRef.current = null;
        runSlapExchange(p, r, cat);
      }
    },
    [runSlapExchange]
  );

  useEffect(() => {
    if (!isLive || !options.liveRoom) return;
    options.liveRoom.setArenaListeners({
      onOpponentSubmission: (payload) => {
        if (payload.round !== round) return;
        opponentSubmissionRef.current = payload.answer;
        tryResolveLiveRound(currentCat);
      },
      onNextRound: (nextR) => {
        if (nextR > round) {
          const a = animRef.current;
          a.p1Pose = 'idle';
          a.p2Pose = 'idle';
          a.p1Hurt = 0;
          a.p2Hurt = 0;
          a.p1Recoil = 0;
          a.p2Recoil = 0;
          a.p1Smug = false;
          a.p2Smug = false;
          a.burstText = '';
          a.burstSub = '';
          a.meteor = null;
          setAnswerText('');
          setTimeLeft(10);
          setRound(nextR);
          setPhase('typing');
        }
      }
    });
  }, [isLive, options.liveRoom, round, currentCat, tryResolveLiveRound]);

  // Countdown Timer
  useEffect(() => {
    if (phase !== 'typing') return;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const iv = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(iv);
          const pRes = evaluateAnswer(
            inputRef.current?.value ?? '',
            currentCat,
            currentModifier,
            crowdOverrides
          );
          if (isLive && options.liveRoom && options.localPeer) {
            localSubmissionRef.current = pRes;
            const payload: RoundSubmissionPayload = {
              playerId: options.localPeer.playerId,
              round,
              answer: pRes
            };
            options.liveRoom.sendSubmission(payload);
            setPhase('waiting');
            tryResolveLiveRound(currentCat);
          } else {
            const rRes = pickRivalAnswer(currentCat, currentModifier, rngRef.current);
            runSlapExchange(pRes, rRes, currentCat);
          }
          return 0;
        }
        if (prev <= 4) audioEngine.tick();
        return prev - 1;
      });
    }, 1000);
    return () => {
      window.clearTimeout(focusTimer);
      window.clearInterval(iv);
    };
  }, [
    phase,
    currentCat,
    currentModifier,
    crowdOverrides,
    isLive,
    options.liveRoom,
    options.localPeer,
    round,
    runSlapExchange,
    tryResolveLiveRound
  ]);

  // 60FPS FULL-BLEED HD ANIME ARENA CANVAS LOOP
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick++;
      const anim = animRef.current;
      const w = canvas.width;
      const h = canvas.height;

      if (anim.hitstopFrames > 0) {
        anim.hitstopFrames--;
        if (anim.flashFrames > 0) {
          anim.flashFrames--;
          ctx.fillStyle = anim.flashFrames % 2 === 0 ? '#fef08a' : '#020617';
          ctx.globalAlpha = 0.34;
          ctx.fillRect(0, 0, w, h);
          ctx.globalAlpha = 1;
        }
        rafId = window.requestAnimationFrame(render);
        return;
      }

      anim.p1Hurt *= 0.9;
      anim.p2Hurt *= 0.9;
      anim.p1Recoil *= 0.9;
      anim.p2Recoil *= 0.9;

      // FULL-SCREEN PERSONA / TEKKEN HD ANIME MYTHIC CUT-IN!
      if (anim.cutinFrames > 0) {
        anim.cutinFrames--;
        drawAnimeStage(ctx, w, h, true);

        // Blazing anime radial speedlines
        ctx.save();
        ctx.translate(w / 2, h / 2);
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2 + tick * 0.08;
          ctx.strokeStyle = i % 3 === 0 ? '#fde047' : i % 3 === 1 ? '#f43f5e' : '#38bdf8';
          ctx.lineWidth = 2 + (i % 3) * 1.8;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 55, Math.sin(a) * 55);
          ctx.lineTo(Math.cos(a) * 460, Math.sin(a) * 460);
          ctx.stroke();
        }
        ctx.restore();

        // Dramatic diagonal gold & obsidian slash cut-in
        ctx.save();
        ctx.translate(w / 2, h * 0.48);
        ctx.rotate(-0.14);

        const barGrad = ctx.createLinearGradient(-280, -100, 280, 100);
        barGrad.addColorStop(0, '#0f172a');
        barGrad.addColorStop(0.45, '#7c2d12');
        barGrad.addColorStop(1, '#f59e0b');
        ctx.fillStyle = barGrad;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 6;
        ctx.fillRect(-300, -105, 600, 210);
        ctx.strokeRect(-300, -105, 600, 210);

        const attFighter =
          anim.animType === 'p1_slap'
            ? getFighterById(profileRef.current.fighterId)
            : rivalMeta.fighter;
        drawAnimeFighter(ctx, {
          x: -105,
          y: 42,
          dir: 1,
          fighter: attFighter,
          pose: 'windup',
          ultGlow: true,
          scale: 1.28,
          tick
        });

        ctx.textAlign = 'left';
        ctx.font = 'italic 900 16px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.fillText('⚡ MYTHIC ULTIMATE!!', -10, -48);

        ctx.font = 'italic 900 34px Inter, system-ui, sans-serif';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 6;
        ctx.strokeText(anim.attackerWord, -10, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(anim.attackerWord, -10, 0);

        ctx.font = '900 15px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#fef08a';
        const ultTitle =
          anim.animType === 'p1_slap'
            ? getUltimateById(profileRef.current.ultId).name.toUpperCase()
            : 'ULTIMATE FINISHER';
        ctx.fillText(`${anim.attackerPwr}% RARE`, -10, 28);
        ctx.font = '800 12px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(ultTitle, -10, 50);
        ctx.restore();

        rafId = window.requestAnimationFrame(render);
        return;
      }

      ctx.save();
      const isBigHit =
        (anim.tier === 'MYTHIC' || anim.tier === 'EPIC') && (anim.p1Hurt > 0.14 || anim.p2Hurt > 0.14);
      if (isBigHit) {
        const z = 1.09;
        ctx.translate(w / 2, h * 0.56);
        ctx.scale(z, z);
        ctx.translate(-w / 2, -h * 0.56);
      }
      if (anim.shake > 0.3) {
        ctx.translate((Math.random() - 0.5) * anim.shake, (Math.random() - 0.5) * anim.shake);
        anim.shake *= 0.84;
      }

      // 1. Full-bleed HD painted anime tournament stadium!
      drawAnimeStage(ctx, w, h, false);

      // 2. Chrome-and-neon Championship Slap Table in center of wooden ring
      drawSlapTable(ctx, w / 2, 512, anim.tier === 'MYTHIC' || anim.tier === 'EPIC');

      const p1Ult = anim.animType === 'p1_slap' && (anim.tier === 'MYTHIC' || anim.tier === 'EPIC');
      const p2Ult = anim.animType === 'p2_slap' && (anim.tier === 'MYTHIC' || anim.tier === 'EPIC');
      const pFighter = getFighterById(profileRef.current.fighterId);

      // 3. HUGE HD Anime Fighters facing off across the ring!
      const drawP1 = () =>
        drawAnimeFighter(ctx, {
          x: 102,
          y: 525,
          dir: 1,
          fighter: pFighter,
          pose: anim.p1Pose,
          slapT: anim.slapProgress,
          recoil: anim.p1Recoil,
          hurt: anim.p1Hurt,
          dizzy: anim.p1Hp <= 0,
          smug: anim.p1Smug,
          ultGlow: p1Ult,
          scale: 1.06,
          tick
        });

      const drawP2 = () =>
        drawAnimeFighter(ctx, {
          x: 348,
          y: 525,
          dir: -1,
          fighter: rivalMeta.fighter,
          pose: anim.p2Pose,
          slapT: anim.slapProgress,
          recoil: anim.p2Recoil,
          hurt: anim.p2Hurt,
          dizzy: anim.p2Hp <= 0,
          smug: anim.p2Smug,
          ultGlow: p2Ult,
          scale: 1.06,
          tick
        });

      if (anim.animType === 'p2_slap') {
        drawP1();
        drawP2();
      } else {
        drawP2();
        drawP1();
      }

      // 4. Expanding glowing anime shockwave rings
      anim.shockRings = anim.shockRings.filter((sr) => sr.alpha > 0.04);
      anim.shockRings.forEach((sr) => {
        sr.r += (sr.maxR - sr.r) * 0.22;
        sr.alpha *= 0.88;
        ctx.save();
        ctx.strokeStyle = sr.color;
        ctx.globalAlpha = sr.alpha;
        ctx.lineWidth = 6 * sr.alpha;
        ctx.beginPath();
        ctx.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      // 5. Skybreaker Energy Meteor Ultimate VFX
      if (anim.meteor && anim.meteor.life > 0) {
        const m = anim.meteor;
        m.y += (m.targetY - m.y) * 0.24;
        m.rot += 0.16;
        m.life--;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.globalAlpha = Math.min(1, m.life / 18);
        const mg = ctx.createRadialGradient(0, 0, 8, 0, 0, 52);
        mg.addColorStop(0, '#ffffff');
        mg.addColorStop(0.45, '#fde047');
        mg.addColorStop(1, '#f43f5e');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(0, 0, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. Crimson Dimension Cut Slash VFX
      anim.slashLines = anim.slashLines.filter((s) => s.life > 0);
      anim.slashLines.forEach((s) => {
        s.life--;
        ctx.save();
        ctx.strokeStyle = '#f43f5e';
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.w, s.y - 18);
        ctx.stroke();
        ctx.restore();
      });

      // 7. Flying props & particles
      anim.flyingProps = anim.flyingProps.filter((p) => p.y < h + 40);
      anim.flyingProps.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.font = '28px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.icon, 0, 0);
        ctx.restore();
      });

      anim.particles = anim.particles.filter((p) => p.life > 0);
      anim.particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.2;
        p.life--;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life / 40);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (anim.p2Smug) drawSpeechBubble(ctx, 340, 395, 'Was that a breeze? 😴');
      if (anim.p1Smug) drawSpeechBubble(ctx, 110, 395, 'Tickled! 😴');

      // 8. Bold Arcade Impact Burst Banner (centered above fighters in open sky!)
      if (anim.burstText) {
        drawJaggedBurst(ctx, w / 2, 295, anim.burstText, anim.burstSub, anim.tier);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [rivalMeta.fighter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'typing') return;
    const pRes = evaluateAnswer(answerText, currentCat, currentModifier, crowdOverrides);
    if (isLive && options.liveRoom && options.localPeer) {
      localSubmissionRef.current = pRes;
      options.liveRoom.sendSubmission({
        playerId: options.localPeer.playerId,
        round,
        answer: pRes
      });
      setPhase('waiting');
      tryResolveLiveRound(currentCat);
    } else {
      const rRes = pickRivalAnswer(currentCat, currentModifier, rngRef.current);
      runSlapExchange(pRes, rRes, currentCat);
    }
  };

  const handleNextRound = () => {
    audioEngine.pop();
    const a = animRef.current;
    a.p1Pose = 'idle';
    a.p2Pose = 'idle';
    a.p1Hurt = 0;
    a.p2Hurt = 0;
    a.p1Recoil = 0;
    a.p2Recoil = 0;
    a.p1Smug = false;
    a.p2Smug = false;
    a.burstText = '';
    a.burstSub = '';
    a.meteor = null;
    setAnswerText('');
    setTimeLeft(10);
    const nextRound = round + 1;
    setRound(nextRound);
    setPhase('typing');
    if (isLive && options.liveRoom) {
      options.liveRoom.sendNextRound(nextRound);
    }
  };

  const handleRerollCategory = async () => {
    if (phase !== 'typing' || rerollUsed || adProgress !== null) return;
    setAdProgress(0);
    const res = await runRewardedAction(profile.adFree, (pct) => setAdProgress(pct));
    setAdProgress(null);
    if (res.completed) {
      audioEngine.pop();
      setRerollUsed(true);
      setCatOffset((o) => o + 1);
      setTimeLeft(10);
      setAnswerText('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const handleDoubleCoins = async () => {
    if (doubledReward || adProgress !== null) return;
    setAdProgress(0);
    const res = await runRewardedAction(profile.adFree, (pct) => setAdProgress(pct));
    setAdProgress(null);
    if (res.completed) {
      const extra = rewardedCoins.base + rewardedCoins.bonus;
      audioEngine.koBell();
      setDoubledReward(true);
      onUpdateProfile((prev) => ({ ...prev, coins: prev.coins + extra }));
    }
  };

  const handleResetMatch = () => {
    clearScheduledTimers();
    animRef.current = createInitialAnim();
    setP1Hp(MAX_HP);
    setP2Hp(MAX_HP);
    setP1GhostHp(MAX_HP);
    setP2GhostHp(MAX_HP);
    setRound(1);
    setCatOffset((o) => o + 3);
    setBestWord('');
    setBestPwr(0);
    setRoundEmojis([]);
    setRerollUsed(false);
    setDoubledReward(false);
    setCopiedShare(false);
    setAnswerText('');
    setTimeLeft(10);
    setPhase('typing');
  };

  const shareText =
    `⚡ BRAIN SLAP! ${
      options.mode === 'daily'
        ? `(Daily ${seedStr})`
        : options.mode === 'friend' || options.mode === 'live'
        ? `(Code ${seedStr})`
        : ''
    }\n` +
    `${p2Hp <= 0 ? '🏆 SLAP K.O.!!' : '💀 KNOCKED OUT'} in ${round} Rd${round > 1 ? 's' : ''} • ${roundEmojis.join(' ')}\n` +
    (bestWord ? `Best Slap: ${bestWord} (${bestPwr} PWR)\n` : '') +
    `Can you out-weird me?`;

  const p1Pct = Math.max(0, (p1Hp / MAX_HP) * 100);
  const p2Pct = Math.max(0, (p2Hp / MAX_HP) * 100);
  const p1GhostPct = Math.max(0, (p1GhostHp / MAX_HP) * 100);
  const p2GhostPct = Math.max(0, (p2GhostHp / MAX_HP) * 100);

  return (
    <div className="relative h-full w-full flex flex-col justify-between overflow-hidden select-none">
      {/* FULL-BLEED 60FPS HD ANIME BATTLE CANVAS */}
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* TOP FLOATING STREET FIGHTER / TEKKEN ARCADE FIGHT HUD */}
      <header className="relative z-10 px-3 safe-top space-y-2">
        {/* Dual Slanted HP Bars + Portraits + VS */}
        <div className="flex items-center gap-2">
          {/* P1 Portrait */}
          <div
            className="w-11 h-11 rounded-xl border-2 border-cyan-400 overflow-hidden shrink-0 shadow-lg"
            style={{ background: `linear-gradient(135deg, ${playerFighter.badgeBg}, #0f172a)` }}
          >
            <img
              src={getSpriteUrl(playerFighter.id, 'idle')}
              alt={playerFighter.name}
              className="w-full h-full object-contain scale-125 translate-y-1"
            />
          </div>

          {/* Center Bars & VS */}
          <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            {/* P1 HP */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[11px] font-black text-white drop-shadow">
                <span className="truncate">{playerFighter.name}</span>
                <span className="tabular-nums text-cyan-300">{p1Hp}</span>
              </div>
              <div className="h-3.5 skew-plate bg-slate-950/90 border border-white/30 overflow-hidden relative rounded-sm">
                <div
                  className="absolute inset-y-0 left-0 bg-amber-300 transition-all duration-500"
                  style={{ width: `${p1GhostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-150"
                  style={{ width: `${p1Pct}%` }}
                />
              </div>
            </div>

            {/* Glowing VS */}
            <div className="anime-title text-base text-amber-400 px-1">VS</div>

            {/* P2 HP */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[11px] font-black text-white drop-shadow">
                <span className="tabular-nums text-rose-300">{p2Hp}</span>
                <span className="truncate">{rivalMeta.name}</span>
              </div>
              <div className="h-3.5 skew-plate bg-slate-950/90 border border-white/30 overflow-hidden relative rounded-sm">
                <div
                  className="absolute inset-y-0 right-0 bg-amber-300 transition-all duration-500"
                  style={{ width: `${p2GhostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 bg-gradient-to-l from-rose-500 to-orange-500 transition-all duration-150"
                  style={{ width: `${p2Pct}%` }}
                />
              </div>
            </div>
          </div>

          {/* P2 Portrait */}
          <div
            className="w-11 h-11 rounded-xl border-2 border-rose-500 overflow-hidden shrink-0 shadow-lg"
            style={{ background: `linear-gradient(135deg, ${rivalMeta.fighter.badgeBg}, #0f172a)` }}
          >
            <img
              src={getSpriteUrl(rivalMeta.fighter.id, 'idle')}
              alt={rivalMeta.name}
              className="w-full h-full object-contain scale-125 translate-y-1 -scale-x-125"
            />
          </div>
        </div>

        {/* Category Prompt Banner + Timer + Controls */}
        <div className="glass-hud rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              clearScheduledTimers();
              onExit();
            }}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs font-black text-white shrink-0 cursor-pointer"
            title="Return to Hub"
          >
            ✕
          </button>

          <div className="text-center min-w-0 flex-1">
            <div className="text-[10px] font-black tracking-[0.16em] text-amber-300 uppercase">
              ROUND {round}
              {options.mode === 'daily' && ` • DAILY ${seedStr}`}
              {options.mode === 'friend' && ` • SEED ${seedStr}`}
              {options.mode === 'live' && ` • LIVE ${options.liveRoom?.roomCode}`}
            </div>
            <div className="anime-title text-base sm:text-lg text-white truncate leading-tight">
              {currentCat.title}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-black text-sm tabular-nums ${
                timeLeft <= 3 && phase === 'typing'
                  ? 'border-rose-400 bg-rose-600 text-white animate-pulse'
                  : 'border-amber-400 bg-slate-900 text-amber-300'
              }`}
            >
              {options.mode === 'demo' ? '⚡' : `${timeLeft}s`}
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs cursor-pointer"
              aria-label="Toggle Sound"
            >
              {soundOn ? '🔊' : '🔇'}
            </button>
          </div>
        </div>

        {/* Twist Rule Ribbon */}
        {currentModifier && (
          <div className="slam-in mx-auto max-w-xs text-center text-xs font-black px-3 py-1 rounded-full bg-rose-600/90 border border-rose-300 text-white shadow-lg">
            {currentModifier.label}
          </div>
        )}
      </header>

      {/* BOTTOM FLOATING ARCADE INPUT / RECAP DOCK */}
      <footer className="relative z-10 px-3 safe-bottom space-y-2">
        {phase === 'waiting' && (
          <div className="glass-hud rounded-2xl p-3 text-center text-xs font-black text-amber-300 slam-in">
            ⏳ Answer locked! Waiting for {rivalMeta.name}&apos;s slap...
          </div>
        )}

        {adProgress !== null && (
          <div className="glass-hud rounded-2xl p-3 space-y-1.5 slam-in">
            <div className="text-xs font-black text-center text-white">🎬 Optional Rewarded Ad...</div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${adProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Typing Input Bar */}
        {phase === 'typing' && (
          <form onSubmit={handleSubmit} className="glass-hud rounded-2xl p-2.5 space-y-2">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={currentCat.placeholder}
                className="flex-1 min-w-0 text-sm font-bold px-3.5 py-2.5 rounded-xl bg-slate-900/95 border border-white/25 text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="anime-btn-gold px-5 py-2.5 rounded-xl font-black italic text-sm uppercase tracking-wider shrink-0"
              >
                SLAP!
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-1 text-[10px] font-black uppercase tracking-wide">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400">Common</span>
                <span className="text-teal-300">Uncommon</span>
                <span className="text-sky-400">Rare</span>
                <span className="text-orange-400">Epic</span>
                <span className="text-amber-300">⚡Mythic 89+</span>
              </div>
              {!rerollUsed && options.mode === 'quick' && (
                <button
                  type="button"
                  onClick={() => void handleRerollCategory()}
                  className="text-cyan-300 underline cursor-pointer shrink-0"
                >
                  🔄 Reroll
                </button>
              )}
            </div>
          </form>
        )}

        {/* Round Recap Card */}
        {phase === 'recap' && lastExchange && (
          <div className="glass-hud rounded-2xl p-3.5 space-y-2.5 slam-in">
            <div className="text-xs leading-relaxed text-slate-200">
              <strong className="text-cyan-300">YOU:</strong>{' '}
              {lastExchange.pRes.valid
                ? `${lastExchange.pRes.word} (${lastExchange.pRes.tier} • ${lastExchange.pRes.power} PWR)`
                : lastExchange.pRes.reason}
              <br />
              <strong className="text-rose-300">{rivalMeta.name}:</strong> {lastExchange.rRes.word}{' '}
              ({lastExchange.rRes.tier} • {lastExchange.rRes.power} PWR)
            </div>
            <div className="text-[11px] p-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 font-bold">
              ⚡ Mythic Answers (89+): {lastExchange.cat.mythicHints.join(' • ')}
            </div>
            <button
              type="button"
              onClick={handleNextRound}
              className="anime-btn-gold w-full py-2.5 rounded-xl font-black italic text-sm uppercase tracking-wider"
            >
              NEXT ROUND →
            </button>
          </div>
        )}
      </footer>

      {/* MATCH K.O. OVERLAY MODAL */}
      {phase === 'ko' && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-hud rounded-2xl max-w-sm w-full p-5 space-y-3.5 text-center slam-in max-h-[90dvh] overflow-y-auto">
            <div
              className={`inline-block px-3 py-1 rounded-full font-black text-xs uppercase tracking-wider ${
                p2Hp <= 0
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-rose-600 text-white'
              }`}
            >
              {p2Hp <= 0 ? '🏆 KNOCKOUT VICTORY' : '💀 KNOCKED OUT'}
            </div>

            <h2 className="anime-title text-3xl text-white">
              {p2Hp <= 0 ? 'SLAP K.O.!!' : 'DEFEATED!!'}
            </h2>

            <div className="rounded-xl p-3 bg-slate-900/90 border border-amber-400/40 text-xs font-bold text-slate-200 space-y-1">
              <div>Duel Purse: <span className="text-amber-300">+🪙 {rewardedCoins.base}</span></div>
              {rewardedCoins.bonus > 0 && (
                <div>
                  High-Tier Bonus ({bestWord}):{' '}
                  <span className="text-amber-300">+🪙 {rewardedCoins.bonus}</span>
                </div>
              )}
              <div className="pt-1 border-t border-white/15 font-black text-white">
                Total Earned: +🪙 {(rewardedCoins.base + rewardedCoins.bonus) * (doubledReward ? 2 : 1)}
              </div>
            </div>

            {!doubledReward && (
              <button
                type="button"
                onClick={() => void handleDoubleCoins()}
                className="anime-btn-dark w-full py-2.5 rounded-xl text-xs font-black uppercase"
              >
                {profile.adFree ? '⚡ VIP Instant 2× Coins!' : '🎬 Watch Ad for 2× Coins!'}
              </button>
            )}

            <pre className="text-left font-mono text-[11px] p-2.5 rounded-xl bg-slate-950/90 border border-white/15 text-slate-200 whitespace-pre-wrap">
              {shareText}
            </pre>

            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareText);
                setCopiedShare(true);
                audioEngine.pop();
              }}
              className="anime-btn-dark w-full py-2 rounded-xl text-xs font-black uppercase"
            >
              {copiedShare ? '✓ COPIED SHARE CARD!' : '📋 COPY SHARE CARD'}
            </button>

            {showInterstitialBanner && (
              <div className="rounded-xl p-2.5 bg-slate-900 border border-white/15 text-[11px] font-bold flex items-center justify-between gap-2 text-slate-300">
                <span>Post-match ad slot</span>
                <button
                  type="button"
                  onClick={onOpenStore}
                  className="text-amber-300 underline font-black cursor-pointer shrink-0"
                >
                  Remove Ads
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleResetMatch}
                className="anime-btn-gold flex-1 py-3 rounded-xl text-xs font-black italic uppercase"
              >
                ⚡ REMATCH!
              </button>
              <button
                type="button"
                onClick={onExit}
                className="anime-btn-dark flex-1 py-3 rounded-xl text-xs font-black uppercase"
              >
                🏠 HUB
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
