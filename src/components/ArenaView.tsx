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
  drawJaggedBurst,
  drawSketchFighter,
  drawSketchPaper,
  drawSpeechBubble,
  type FighterPose
} from '../engine/sketchRenderer';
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

interface EraserStroke {
  x: number;
  y: number;
  w: number;
  life: number;
}

interface PaperMeteor {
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
  eraserStrokes: EraserStroke[];
  meteor: PaperMeteor | null;
  p1Hp: number;
  p2Hp: number;
}

const MAX_HP = 150;
const RIVAL_NAMES = ['RIKU', 'ZOE', 'KENJI', 'MINA', 'KAI', 'SORA'];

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
    eraserStrokes: [],
    meteor: null,
    p1Hp: MAX_HP,
    p2Hp: MAX_HP
  };
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  options,
  profile,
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
    const fIdx = Math.floor(r() * FIGHTERS.length);
    const nIdx = Math.floor(r() * RIVAL_NAMES.length);
    return { name: RIVAL_NAMES[nIdx], fighter: FIGHTERS[fIdx] };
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

  // Live room sync refs
  const localSubmissionRef = useRef<EvaluatedAnswer | null>(null);
  const opponentSubmissionRef = useRef<EvaluatedAnswer | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;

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

  // Fetch crowd-sourced rarity overrides for current category (non-blocking)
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
      const sp = 2.5 + Math.random() * 7;
      animRef.current.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2.5,
        life: 28 + Math.random() * 24,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 3 + Math.random() * 6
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

      scheduleTimeout(() => {
        setPhase('ko');
      }, 600);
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
          anim.shake = 10;
          anim.burstText = 'AWKWARD HIGH-FIVE!!';
          anim.burstSub = `BOTH TYPED ${pRes.word} — 0 DMG!`;
          audioEngine.highFive();
          void haptics.medium();
          spawnParticles(210, 165, 22, ['#fde047', '#22d3ee', '#141414']);
          scheduleTimeout(() => setPhase('recap'), 950);
        }, 300);
        return;
      }

      const pPwr = pRes.valid ? pRes.power : 0;
      const rPwr = rRes.valid ? rRes.power : 0;

      if (pPwr === rPwr) {
        anim.animType = 'clash';
        anim.tier = 'COMMON';
        anim.burstText = 'EXACT TIE!!';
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
        p1Wins
          ? isMythic
            ? '⚡'
            : isEpic
            ? '🔥'
            : isRare
            ? '💥'
            : '✋'
          : '🤕'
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
        const impactX = p1Wins ? 275 : 145;
        const impactY = 175;
        const recoilScale = isMythic
          ? 1.65
          : isEpic
          ? 1.2
          : isRare
          ? 0.85
          : isCommon
          ? 0.14
          : 0.48;

        if (p1Wins) {
          anim.p2Hurt = isCommon ? 0.12 : 1;
          anim.p2Recoil = recoilScale;
        } else {
          anim.p1Hurt = isCommon ? 0.12 : 1;
          anim.p1Recoil = recoilScale;
        }

        if (isCommon) {
          audioEngine.pat();
          void haptics.light();
          if (p1Wins) anim.p2Smug = true;
          else anim.p1Smug = true;
          anim.burstText = 'COMMON PAT...';
          anim.burstSub = `${winRes.word} (${winRes.power}) • -${dmg} HP`;
        } else if (isMythic) {
          audioEngine.ultImpact();
          void haptics.mythicImpact();
          anim.hitstopFrames = 14;
          anim.flashFrames = 6;
          anim.shake = 24;
          anim.burstText = 'MYTHIC ULTIMATE!!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP!`;
          spawnParticles(impactX, impactY, 48, ['#fde047', '#ff2e4c', '#141414', '#22d3ee']);
          anim.flyingProps.push(
            { x: impactX, y: impactY - 25, vx: (p1Wins ? 1 : -1) * 5.2, vy: -7.5, rot: 0, vr: 0.25, icon: '👓' },
            { x: impactX, y: impactY - 35, vx: (p1Wins ? 1 : -1) * 3.4, vy: -9.0, rot: 0, vr: -0.3, icon: '🧢' }
          );
          if (p1Wins && profileRef.current.ultId === 'eraser') {
            for (let i = 0; i < 6; i++) {
              anim.eraserStrokes.push({
                x: impactX - 32,
                y: impactY - 40 + i * 18,
                w: 78,
                life: 48
              });
            }
          }
          if (p1Wins && profileRef.current.ultId === 'meteor') {
            anim.meteor = { x: impactX, y: -40, targetY: impactY - 8, rot: 0, life: 52 };
          }
        } else if (isEpic) {
          audioEngine.heavySmack();
          void haptics.heavy();
          anim.hitstopFrames = 10;
          anim.flashFrames = 2;
          anim.shake = 16;
          anim.burstText = 'EPIC SUPER SLAP!!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          spawnParticles(impactX, impactY, 32, ['#fb923c', '#ff2e4c', '#fde047', '#141414']);
          anim.flyingProps.push({
            x: impactX,
            y: impactY - 28,
            vx: (p1Wins ? 1 : -1) * 4.6,
            vy: -7.2,
            rot: 0,
            vr: 0.24,
            icon: '💥'
          });
        } else if (isRare) {
          audioEngine.heavySmack();
          void haptics.heavy();
          anim.hitstopFrames = 6;
          anim.shake = 11;
          anim.burstText = 'RARE SMACK!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          spawnParticles(impactX, impactY, 20, ['#38bdf8', '#fde047', '#141414']);
          anim.flyingProps.push({
            x: impactX,
            y: impactY - 25,
            vx: (p1Wins ? 1 : -1) * 3.8,
            vy: -6.0,
            rot: 0,
            vr: 0.2,
            icon: '💫'
          });
        } else {
          // UNCOMMON
          audioEngine.smack();
          void haptics.medium();
          anim.hitstopFrames = 3;
          anim.shake = 6;
          anim.burstText = 'UNCOMMON SLAP!';
          anim.burstSub = `${winRes.word} (${winRes.power} PWR) • -${dmg} HP`;
          spawnParticles(impactX, impactY, 14, ['#22d3ee', '#141414']);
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
            if (isKO) {
              finalizeKO(nextP1Hp, nextP2Hp, nextBestWord, nextBestPwr);
            } else {
              setPhase('recap');
            }
          },
          isMythic ? 1200 : isEpic ? 1050 : 900
        );
      };

      if (isMythic) {
        audioEngine.ultCharge();
        setAttackerPose('windup');
        anim.cutinFrames = 56;

        scheduleTimeout(() => {
          if (p1Wins && profileRef.current.ultId === 'flurry') {
            let hits = 0;
            const flurryId = scheduleInterval(() => {
              hits++;
              anim.slapProgress = 0.2 + (hits % 2) * 0.72;
              setAttackerPose('slap');
              audioEngine.smack();
              void haptics.light();
              anim.shake = 8;
              anim.p2Hurt = 0.72;
              spawnParticles(275, 175 + (Math.random() - 0.5) * 30, 8, ['#fde047', '#ff2e4c']);
              if (hits >= 5) {
                window.clearInterval(flurryId);
                anim.slapProgress = 1;
                applyImpact();
              }
            }, 95);
          } else {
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
        }, 920);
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

  // Boot Demo Ultimate immediately if requested
  useEffect(() => {
    if (options.mode === 'demo') {
      const pRes: EvaluatedAnswer = { valid: true, key: 'okapi', word: 'OKAPI', power: 96, tier: 'MYTHIC' };
      const rRes: EvaluatedAnswer = { valid: true, key: 'dog', word: 'DOG', power: 11, tier: 'COMMON' };
      runSlapExchange(pRes, rRes, CATEGORIES[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live 2-Phone Room broadcast handler (when both players submit, resolve together!)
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

  // Round Countdown Timer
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

  // 60FPS Battle Canvas Loop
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
          ctx.fillStyle = anim.flashFrames % 2 === 0 ? '#fde047' : '#141414';
          ctx.globalAlpha = 0.32;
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

      if (anim.cutinFrames > 0) {
        anim.cutinFrames--;
        drawSketchPaper(ctx, w, h, true);

        ctx.save();
        ctx.translate(w / 2, h / 2);
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2 + tick * 0.08;
          ctx.strokeStyle = i % 2 === 0 ? '#fde047' : '#ff2e4c';
          ctx.lineWidth = 2 + (i % 3) * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 45, Math.sin(a) * 45);
          ctx.lineTo(Math.cos(a) * 290, Math.sin(a) * 290);
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-0.14);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#ff2e4c';
        ctx.lineWidth = 6;
        ctx.fillRect(-260, -76, 520, 152);
        ctx.strokeRect(-260, -76, 520, 152);

        const attFighter =
          anim.animType === 'p1_slap'
            ? getFighterById(profileRef.current.fighterId)
            : rivalMeta.fighter;
        drawSketchFighter(ctx, {
          x: -105,
          y: 24,
          dir: 1,
          fighter: attFighter,
          pose: 'windup',
          ultGlow: true,
          scale: 1.35,
          tick
        });

        ctx.fillStyle = '#141414';
        ctx.textAlign = 'left';
        ctx.font = '900 15px "Comic Sans MS", sans-serif';
        ctx.fillText('⚡ MYTHIC ULTIMATE!! ⚡', -18, -32);
        ctx.font = '900 28px "Comic Sans MS", sans-serif';
        ctx.fillStyle = '#dc2626';
        ctx.fillText(anim.attackerWord, -18, 6);
        ctx.fillStyle = '#141414';
        ctx.font = '900 14px "Comic Sans MS", sans-serif';
        const ultTitle =
          anim.animType === 'p1_slap'
            ? getUltimateById(profileRef.current.ultId).name.toUpperCase()
            : 'MEGA FINISHER';
        ctx.fillText(`${anim.attackerPwr}% RARE • ${ultTitle}`, -18, 34);
        ctx.restore();

        rafId = window.requestAnimationFrame(render);
        return;
      }

      ctx.save();
      if (anim.shake > 0.3) {
        ctx.translate((Math.random() - 0.5) * anim.shake, (Math.random() - 0.5) * anim.shake);
        anim.shake *= 0.84;
      }

      drawSketchPaper(ctx, w, h, false);

      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(18, 286);
      ctx.lineTo(w - 18, 286);
      ctx.stroke();

      // Doodled Central SLAP TABLE
      ctx.fillStyle = '#e7d5b5';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(148, 214);
      ctx.lineTo(272, 214);
      ctx.lineTo(286, 238);
      ctx.lineTo(134, 238);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(145, 238);
      ctx.lineTo(145, 286);
      ctx.moveTo(275, 238);
      ctx.lineTo(275, 286);
      ctx.moveTo(162, 238);
      ctx.lineTo(162, 276);
      ctx.moveTo(258, 238);
      ctx.lineTo(258, 276);
      ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.font = 'bold 11px "Comic Sans MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('→ SLAP TABLE ←', 210, 230);

      const p1Ult = anim.animType === 'p1_slap' && (anim.tier === 'MYTHIC' || anim.tier === 'EPIC');
      const p2Ult = anim.animType === 'p2_slap' && (anim.tier === 'MYTHIC' || anim.tier === 'EPIC');
      const playerFighter = getFighterById(profileRef.current.fighterId);

      const drawP1 = () =>
        drawSketchFighter(ctx, {
          x: 112,
          y: 230,
          dir: 1,
          fighter: playerFighter,
          pose: anim.p1Pose,
          slapT: anim.slapProgress,
          recoil: anim.p1Recoil,
          hurt: anim.p1Hurt,
          dizzy: anim.p1Hp <= 0,
          smug: anim.p1Smug,
          ultGlow: p1Ult,
          scale: 1.05,
          tick
        });

      const drawP2 = () =>
        drawSketchFighter(ctx, {
          x: 308,
          y: 230,
          dir: -1,
          fighter: rivalMeta.fighter,
          pose: anim.p2Pose,
          slapT: anim.slapProgress,
          recoil: anim.p2Recoil,
          hurt: anim.p2Hurt,
          dizzy: anim.p2Hp <= 0,
          smug: anim.p2Smug,
          ultGlow: p2Ult,
          scale: 1.05,
          tick
        });

      if (anim.animType === 'p2_slap') {
        drawP1();
        drawP2();
      } else {
        drawP2();
        drawP1();
      }

      if (anim.meteor && anim.meteor.life > 0) {
        const m = anim.meteor;
        m.y += (m.targetY - m.y) * 0.25;
        m.rot += 0.14;
        m.life--;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.globalAlpha = Math.min(1, m.life / 18);
        ctx.fillStyle = '#fef9c3';
        ctx.strokeStyle = '#141414';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const rad = i % 2 === 0 ? 44 : 31;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-20, -14);
        ctx.lineTo(14, 16);
        ctx.moveTo(18, -16);
        ctx.lineTo(-14, 18);
        ctx.stroke();
        ctx.restore();
      }

      anim.eraserStrokes = anim.eraserStrokes.filter((s) => s.life > 0);
      anim.eraserStrokes.forEach((s) => {
        s.life--;
        ctx.strokeStyle = 'rgba(255, 46, 76, 0.88)';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.w, s.y - 6);
        ctx.stroke();
      });

      anim.flyingProps = anim.flyingProps.filter((p) => p.y < h + 40);
      anim.flyingProps.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.font = '24px sans-serif';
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

      if (anim.p2Smug) drawSpeechBubble(ctx, 308, 145, 'Was that a breeze? 😴');
      if (anim.p1Smug) drawSpeechBubble(ctx, 112, 145, 'Tickled! 😴');

      if (anim.burstText) {
        drawJaggedBurst(ctx, w / 2, 74, anim.burstText, anim.burstSub, anim.tier);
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
    `✋ BRAIN SLAP! ${
      options.mode === 'daily'
        ? `(Daily ${seedStr})`
        : options.mode === 'friend' || options.mode === 'live'
        ? `(Code ${seedStr})`
        : ''
    }\n` +
    `${p2Hp <= 0 ? '🏆 SLAP K.O.!!' : '💀 KNOCKED OUT'} in ${round} Rd${round > 1 ? 's' : ''} • ${roundEmojis.join(' ')}\n` +
    (bestWord ? `Best Slap: ${bestWord} (${bestPwr} PWR)\n` : '') +
    `5 Rarity Tiers • Can you out-weird me?`;

  const p1Pct = Math.max(0, (p1Hp / MAX_HP) * 100);
  const p2Pct = Math.max(0, (p2Hp / MAX_HP) * 100);
  const p1GhostPct = Math.max(0, (p1GhostHp / MAX_HP) * 100);
  const p2GhostPct = Math.max(0, (p2GhostHp / MAX_HP) * 100);

  return (
    <section className="space-y-2.5">
      {/* Top Prompt Tape + Dual Fighting HP Bars */}
      <div className="paper-card rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="tape-strip px-3 py-1 rounded flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm sm:text-base font-black uppercase truncate">
                {currentCat.title}
              </span>
              <span
                className={`text-sm font-black tabular-nums px-1.5 py-0.5 rounded border border-stone-950 shrink-0 ${
                  timeLeft <= 3 && phase === 'typing' ? 'bg-red-500 text-white' : 'bg-yellow-300'
                }`}
              >
                {options.mode === 'demo' ? 'DEMO' : `${timeLeft}s`}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              clearScheduledTimers();
              onExit();
            }}
            className="text-xs font-black underline text-stone-700 hover:text-stone-950 shrink-0 cursor-pointer"
          >
            Lobby
          </button>
        </div>

        {/* Mode / Seed Tag + Reroll */}
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-stone-600">
          <span>
            Round {round}
            {options.mode === 'daily' && ` • 🔥 Daily ${seedStr}`}
            {options.mode === 'friend' && ` • 🤝 Seed ${seedStr}`}
            {options.mode === 'live' && ` • 🌐 LIVE ${options.liveRoom?.roomCode}`}
          </span>
          {phase === 'typing' && !rerollUsed && options.mode === 'quick' && (
            <button
              type="button"
              onClick={() => void handleRerollCategory()}
              className="underline font-black text-stone-900 cursor-pointer"
            >
              🔄 Reroll {profile.adFree ? '(VIP)' : '(Ad)'}
            </button>
          )}
        </div>

        {currentModifier && (
          <div className="text-xs font-black px-2.5 py-1 rounded-lg bg-red-100 border-2 border-red-600 text-red-800 text-center">
            {currentModifier.label}
          </div>
        )}

        {/* Dual Fighting-Game HP Bars */}
        <div className="grid grid-cols-2 gap-3 items-center">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-black">
              <span>YOU</span>
              <span className="tabular-nums">
                {p1Hp}/{MAX_HP}
              </span>
            </div>
            <div className="h-4 rounded bg-stone-200 border-2 border-stone-950 relative overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-yellow-300 transition-all duration-500"
                style={{ width: `${p1GhostPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-emerald-500 transition-all duration-150"
                style={{ width: `${p1Pct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-black">
              <span className="tabular-nums">
                {p2Hp}/{MAX_HP}
              </span>
              <span>{rivalMeta.name}</span>
            </div>
            <div className="h-4 rounded bg-stone-200 border-2 border-stone-950 relative overflow-hidden">
              <div
                className="absolute inset-y-0 right-0 bg-yellow-300 transition-all duration-500"
                style={{ width: `${p2GhostPct}%` }}
              />
              <div
                className="absolute inset-y-0 right-0 bg-red-500 transition-all duration-150"
                style={{ width: `${p2Pct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Slap Battle Canvas */}
      <div className="relative rounded-xl overflow-hidden paper-card">
        <canvas ref={canvasRef} width={420} height={355} className="w-full h-auto block" />
      </div>

      {/* Waiting for Live Opponent */}
      {phase === 'waiting' && (
        <div className="paper-card rounded-xl p-3 text-center text-xs font-black pop-slam">
          ⏳ Answer locked! Waiting for {rivalMeta.name}&apos;s slap...
        </div>
      )}

      {/* Rewarded Ad Progress */}
      {adProgress !== null && (
        <div className="paper-card rounded-xl p-3 space-y-1.5 pop-slam">
          <div className="text-xs font-black text-center">🎬 Optional Rewarded Ad...</div>
          <div className="h-2.5 rounded-full bg-stone-200 border border-stone-950 overflow-hidden">
            <div
              className="h-full bg-yellow-400 transition-all duration-150"
              style={{ width: `${adProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Typing Bar + 5-Tier Legend */}
      {phase === 'typing' && (
        <form onSubmit={handleSubmit} className="paper-card rounded-xl p-2.5 space-y-2">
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
              className="flex-1 min-w-0 text-sm font-black px-3 py-2.5 rounded-lg border-2 border-stone-950 bg-white text-stone-950 focus:outline-none focus:ring-2 focus:ring-yellow-400"
            />
            <button
              type="submit"
              className="sketch-btn highlighter-yellow px-4 py-2.5 rounded-lg font-black text-xs uppercase tracking-wider shrink-0"
            >
              SLAP!!
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-black text-stone-700 px-0.5">
            <span>Common &lt;30</span>
            <span>•</span>
            <span>Uncommon 30+</span>
            <span>•</span>
            <span>Rare 53+</span>
            <span>•</span>
            <span className="text-orange-700">Epic 73+</span>
            <span>•</span>
            <span className="text-red-600">Mythic 89+</span>
          </div>
        </form>
      )}

      {/* Round Recap Card */}
      {phase === 'recap' && lastExchange && (
        <div className="paper-card rounded-xl p-3 space-y-2 pop-slam">
          <div className="text-xs font-bold leading-relaxed">
            <strong>YOU:</strong>{' '}
            {lastExchange.pRes.valid
              ? `${lastExchange.pRes.word} (${lastExchange.pRes.tier} • ${lastExchange.pRes.power} PWR)`
              : lastExchange.pRes.reason}
            <br />
            <strong>{rivalMeta.name}:</strong> {lastExchange.rRes.word} ({lastExchange.rRes.tier} •{' '}
            {lastExchange.rRes.power} PWR)
          </div>
          <div className="text-xs p-2 rounded-lg bg-yellow-100 border-2 border-stone-900 font-bold">
            🔥 Mythic Ult Answers (89+): {lastExchange.cat.mythicHints.join(' • ')}
          </div>
          <button
            type="button"
            onClick={handleNextRound}
            className="sketch-btn highlighter-yellow w-full py-2.5 rounded-lg font-black text-xs uppercase tracking-wider"
          >
            NEXT ROUND →
          </button>
        </div>
      )}

      {/* Match K.O. Modal */}
      {phase === 'ko' && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="paper-card rounded-xl max-w-sm w-full p-5 space-y-3 text-center pop-slam max-h-[90vh] overflow-y-auto">
            <div
              className={`inline-block px-3 py-1 rounded-lg border-2 border-stone-950 font-black text-xs uppercase ${
                p2Hp <= 0 ? 'bg-yellow-300 text-stone-950' : 'bg-red-500 text-white'
              }`}
            >
              {p2Hp <= 0 ? '🏆 KNOCKOUT VICTORY' : '💀 KNOCKED OUT'}
            </div>

            <h2 className="text-2xl font-black tracking-tight">
              {p2Hp <= 0 ? 'SLAP K.O.!!' : 'SLAPPED INTO ORBIT!!'}
            </h2>

            <div className="rounded-lg p-3 bg-yellow-100 border-2 border-stone-900 text-xs font-black space-y-1">
              <div>Duel Purse: +🪙 {rewardedCoins.base}</div>
              {rewardedCoins.bonus > 0 && (
                <div>
                  High-Tier Bonus ({bestWord}): +🪙 {rewardedCoins.bonus}
                </div>
              )}
              <div className="pt-1 border-t border-stone-900/20">
                Earned: +🪙{' '}
                {(rewardedCoins.base + rewardedCoins.bonus) * (doubledReward ? 2 : 1)}
              </div>
            </div>

            {!doubledReward && (
              <button
                type="button"
                onClick={() => void handleDoubleCoins()}
                className="sketch-btn bg-white w-full py-2 rounded-lg text-xs font-black"
              >
                {profile.adFree ? '⚡ VIP Instant 2× Coins!' : '🎬 Watch Short Ad for 2× Coins!'}
              </button>
            )}

            <pre className="text-left font-mono text-xs p-2.5 rounded-lg bg-white border-2 border-stone-900 whitespace-pre-wrap">
              {shareText}
            </pre>

            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareText);
                setCopiedShare(true);
                audioEngine.pop();
              }}
              className="sketch-btn bg-white w-full py-2 rounded-lg text-xs font-black"
            >
              {copiedShare ? '✓ COPIED SHARE CARD!' : '📋 COPY SHARE CARD'}
            </button>

            {showInterstitialBanner && (
              <div className="rounded-lg p-2 bg-stone-200 border border-stone-900 text-[11px] font-bold flex items-center justify-between gap-2">
                <span>Post-match ad slot (every 3rd match)</span>
                <button
                  type="button"
                  onClick={onOpenStore}
                  className="underline font-black text-red-700 cursor-pointer shrink-0"
                >
                  Remove Ads
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleResetMatch}
                className="sketch-btn highlighter-yellow flex-1 py-2.5 rounded-lg text-xs font-black"
              >
                ✋ REMATCH!
              </button>
              <button
                type="button"
                onClick={onExit}
                className="sketch-btn bg-white text-stone-950 flex-1 py-2.5 rounded-lg text-xs font-black"
              >
                ✏️ LOBBY
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
