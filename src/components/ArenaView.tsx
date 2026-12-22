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
} from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import type { ViewportMetrics } from '../hooks/useViewportMetrics';
import { haptics } from '../services/haptics';
import { runRewardedAction, shouldShowPostMatchInterstitial } from '../services/monetization';
import {
  fetchCrowdRarityOverrides,
  recordCrowdWordSubmission,
  type RoundSubmissionPayload
} from '../services/multiplayer';
import type { DiscoveredWord, PlayerProfile } from '../services/storage';
import {
  BackChevronIcon,
  BoltIcon,
  CoinIcon,
  RefreshIcon,
  SlapHandIcon,
  SoundOffIcon,
  SoundOnIcon,
  TimerIcon,
  TrophyIcon,
} from './GameIcons';
import type { StartDuelOptions } from './LobbyView';
import { SlapArena3D, type SlapSequenceEvent } from './SlapArena3D';

interface ArenaViewProps {
  options: StartDuelOptions;
  profile: PlayerProfile;
  soundOn: boolean;
  viewport: ViewportMetrics;
  backInterceptorRef: React.MutableRefObject<(() => boolean) | null>;
  onToggleSound: () => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onExit: () => void;
  onOpenStore: () => void;
}

const MAX_HP = 150;
const ROUND_SECONDS = 10;

export const ArenaView: React.FC<ArenaViewProps> = ({
  options,
  profile,
  soundOn,
  viewport,
  backInterceptorRef,
  onToggleSound,
  onUpdateProfile,
  onExit,
  onOpenStore
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const slapIdRef = useRef(0);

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
    const playerF = getFighterById(profile.fighterId);
    const distinctModel = FIGHTERS.filter((f) => f.vrmUrl !== playerF.vrmUrl);
    const pool = distinctModel.length > 0 ? distinctModel : FIGHTERS.filter((f) => f.id !== profile.fighterId);
    const chosen = pool[Math.floor(r() * pool.length)] ?? FIGHTERS[2];
    return { name: chosen.name, fighter: chosen };
  });

  const [round, setRound] = useState(1);
  const [catOffset, setCatOffset] = useState(0);
  // Start cleanly on 'loading' (VS Splash Curtain) -> 'intro' (3D Fighter Intros) -> 'typing'!
  const [phase, setPhase] = useState<'loading' | 'intro' | 'typing' | 'waiting' | 'anim' | 'recap' | 'ko'>('loading');
  const [loadPct, setLoadPct] = useState(18);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [answerText, setAnswerText] = useState('');
  const [p1Hp, setP1Hp] = useState(MAX_HP);
  const [p2Hp, setP2Hp] = useState(MAX_HP);
  const [p1GhostHp, setP1GhostHp] = useState(MAX_HP);
  const [p2GhostHp, setP2GhostHp] = useState(MAX_HP);
  const [activeSlap, setActiveSlap] = useState<SlapSequenceEvent | null>(null);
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
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const hpRef = useRef({ p1: MAX_HP, p2: MAX_HP });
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

  // Smooth visual progress bar while VS Loading Curtain is up
  useEffect(() => {
    if (phase !== 'loading') return;
    const iv = window.setInterval(() => {
      setLoadPct((prev) => (prev < 92 ? prev + 7 : prev));
    }, 120);
    return () => window.clearInterval(iv);
  }, [phase]);

  // Intercept Android Back button inside Arena: show Leave Match confirm modal instead of exiting!
  useEffect(() => {
    backInterceptorRef.current = () => {
      if (phase === 'ko' || phase === 'loading') {
        clearScheduledTimers();
        onExit();
        return true;
      }
      audioEngine.back();
      setShowLeaveConfirm((open) => !open);
      return true;
    };
    return () => {
      backInterceptorRef.current = null;
    };
  }, [backInterceptorRef, clearScheduledTimers, onExit, phase]);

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
    (finalP1Hp: number, finalP2Hp: number, topPwr: number) => {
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

      scheduleTimeout(() => setPhase('ko'), 450);
    },
    [onUpdateProfile, options.mode, scheduleTimeout]
  );

  const runSlapExchange = useCallback(
    (pRes: EvaluatedAnswer, rRes: EvaluatedAnswer, cat: TriviaCategory) => {
      clearScheduledTimers();
      inputRef.current?.blur();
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

      const pPwr = pRes.valid ? pRes.power : 0;
      const rPwr = rRes.valid ? rRes.power : 0;

      if ((pRes.valid && rRes.valid && pRes.key === rRes.key) || pPwr === rPwr) {
        setRoundEmojis((prev) => [...prev, pRes.key === rRes.key ? '🤝' : '⚖️']);
        slapIdRef.current += 1;
        setActiveSlap({
          id: slapIdRef.current,
          attacker: 'clash',
          tier: 'COMMON',
          word: pRes.valid ? pRes.word : 'TIE',
          power: pPwr,
          damage: 0,
          isKO: false,
          onImpact: () => {
            audioEngine.highFive();
            void haptics.medium();
          },
          onComplete: () => {
            setActiveSlap(null);
            setPhase('recap');
          }
        });
        return;
      }

      const p1Wins = pPwr > rPwr;
      const winRes = p1Wins ? pRes : rRes;
      const loseRes = p1Wins ? rRes : pRes;
      const tier = winRes.tier;
      const dmg = computeSlapDamage(winRes.power, loseRes.valid);
      const nextP1Hp = p1Wins ? hpRef.current.p1 : Math.max(0, hpRef.current.p1 - dmg);
      const nextP2Hp = p1Wins ? Math.max(0, hpRef.current.p2 - dmg) : hpRef.current.p2;
      const isKO = nextP1Hp <= 0 || nextP2Hp <= 0;

      setRoundEmojis((prev) => [
        ...prev,
        p1Wins
          ? tier === 'MYTHIC'
            ? '⚡'
            : tier === 'EPIC'
            ? '🔥'
            : tier === 'RARE'
            ? '💥'
            : '✋'
          : '🤕'
      ]);

      slapIdRef.current += 1;
      setActiveSlap({
        id: slapIdRef.current,
        attacker: p1Wins ? 'p1' : 'p2',
        tier,
        word: winRes.word,
        power: winRes.power,
        damage: dmg,
        isKO,
        ultId: p1Wins
          ? profileRef.current.ultId
          : getUltimateById((options.opponentPeer?.ultId as never) ?? 'giga').id,
        ultName: p1Wins ? getUltimateById(profileRef.current.ultId).name : undefined,
        onImpact: () => {
          if (tier === 'MYTHIC' || isKO) {
            audioEngine.ultImpact();
            void haptics.mythicImpact();
          } else if (tier === 'EPIC' || tier === 'RARE') {
            audioEngine.heavySmack();
            void haptics.heavy();
          } else if (tier === 'COMMON') {
            audioEngine.pat();
            void haptics.light();
          } else {
            audioEngine.smack();
            void haptics.medium();
          }

          hpRef.current = { p1: nextP1Hp, p2: nextP2Hp };
          setP1Hp(nextP1Hp);
          setP2Hp(nextP2Hp);
          scheduleTimeout(() => {
            setP1GhostHp(nextP1Hp);
            setP2GhostHp(nextP2Hp);
          }, 420);
        },
        onComplete: () => {
          setActiveSlap(null);
          if (isKO) {
            finalizeKO(nextP1Hp, nextP2Hp, nextBestPwr);
          } else {
            setPhase('recap');
          }
        }
      });
    },
    [bestPwr, bestWord, clearScheduledTimers, finalizeKO, recordDiscovery, scheduleTimeout]
  );

  // Called when both 3D VRM fighters are ready -> smoothly reveal the 3D Fighter Intro!
  const handleModelsReady = useCallback(() => {
    setLoadPct(100);
    scheduleTimeout(() => {
      setPhase((curr) => (curr === 'loading' ? 'intro' : curr));
    }, 320);
  }, [scheduleTimeout]);

  // Called when the 3D Fighter Intro finishes (or player taps Skip) -> begin Round 1!
  const handleIntroComplete = useCallback(() => {
    if (options.mode === 'demo') {
      const pRes: EvaluatedAnswer = { valid: true, key: 'axolotl', word: 'AXOLOTL', power: 96, tier: 'MYTHIC' };
      const rRes: EvaluatedAnswer = { valid: true, key: 'dog', word: 'DOG', power: 11, tier: 'COMMON' };
      hpRef.current = { p1: MAX_HP, p2: 60 };
      setP2Hp(60);
      setP2GhostHp(60);
      runSlapExchange(pRes, rRes, CATEGORIES[0]);
      return;
    }
    setTimeLeft(ROUND_SECONDS);
    setPhase('typing');
  }, [options.mode, runSlapExchange]);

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
          setActiveSlap(null);
          setAnswerText('');
          setTimeLeft(ROUND_SECONDS);
          setRound(nextR);
          setPhase('typing');
        }
      }
    });
  }, [isLive, options.liveRoom, round, currentCat, tryResolveLiveRound]);

  // Countdown Timer (ONLY ticks during 'typing' after VS loading + 3D Intro complete!)
  useEffect(() => {
    if (phase !== 'typing' || showLeaveConfirm) return;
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
        const nextVal = prev - 1;
        if (nextVal <= 5) {
          audioEngine.tick(nextVal);
          if (nextVal <= 3) void haptics.light();
        }
        return nextVal;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [
    phase,
    showLeaveConfirm,
    currentCat,
    currentModifier,
    crowdOverrides,
    isLive,
    options.liveRoom,
    options.localPeer,
    round,
    tryResolveLiveRound,
    runSlapExchange
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'typing') return;
    audioEngine.pop();
    const pRes = evaluateAnswer(answerText, currentCat, currentModifier, crowdOverrides);
    if (isLive && options.liveRoom && options.localPeer) {
      inputRef.current?.blur();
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
    audioEngine.confirm();
    setActiveSlap(null);
    setAnswerText('');
    setTimeLeft(ROUND_SECONDS);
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
      audioEngine.confirm();
      setRerollUsed(true);
      setCatOffset((o) => o + 1);
      setTimeLeft(ROUND_SECONDS);
      setAnswerText('');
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
    audioEngine.confirm();
    clearScheduledTimers();
    setActiveSlap(null);
    hpRef.current = { p1: MAX_HP, p2: MAX_HP };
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
    setTimeLeft(ROUND_SECONDS);
    setPhase('intro');
  };

  const shareText =
    `BRAIN SLAP! ${
      options.mode === 'daily'
        ? `(Daily ${seedStr})`
        : options.mode === 'friend' || options.mode === 'live'
        ? `(Code ${seedStr})`
        : ''
    }\n` +
    `${p2Hp <= 0 ? 'SLAP K.O.!!' : 'KNOCKED OUT'} in ${round} Rd${round > 1 ? 's' : ''} • ${roundEmojis.join(' ')}\n` +
    (bestWord ? `Best Slap: ${bestWord} (${bestPwr} PWR)\n` : '') +
    `Can you out-weird me?`;

  const p1Pct = Math.max(0, (p1Hp / MAX_HP) * 100);
  const p2Pct = Math.max(0, (p2Hp / MAX_HP) * 100);
  const p1GhostPct = Math.max(0, (p1GhostHp / MAX_HP) * 100);
  const p2GhostPct = Math.max(0, (p2GhostHp / MAX_HP) * 100);
  const timerPct = Math.max(0, (timeLeft / ROUND_SECONDS) * 100);
  const isDangerTime = phase === 'typing' && timeLeft <= 3;
  const isWarnTime = phase === 'typing' && timeLeft <= 5 && timeLeft > 3;
  const isCompact = viewport.isKeyboardOpen || viewport.isCompact;

  return (
    <div className="relative h-full w-full flex flex-col justify-between overflow-hidden select-none">
      {/* FULL-BLEED 60FPS 3D VRM SLAP COMPETITION ARENA */}
      <SlapArena3D
        p1Fighter={playerFighter}
        p2Fighter={rivalMeta.fighter}
        p2Name={rivalMeta.name}
        p1Hp={p1Hp}
        p2Hp={p2Hp}
        maxHp={MAX_HP}
        activeSlap={activeSlap}
        playIntro={phase === 'intro'}
        p1KO={p1Hp <= 0}
        p2KO={p2Hp <= 0}
        isKeyboardOpen={isCompact}
        onModelsReady={handleModelsReady}
        onIntroComplete={handleIntroComplete}
      />

      {/* DANGER COUNTDOWN SCREEN-EDGE PULSE VIGNETTE (<= 3s!) */}
      {isDangerTime && (
        <div className="absolute inset-0 z-10 pointer-events-none danger-vignette" />
      )}

      {/* TOP BROADCAST FIGHT HUD (Hidden during VS Loading & Intro for pure cinema!) */}
      {phase !== 'loading' && phase !== 'intro' && (
        <header className={`relative z-20 px-2.5 ${isCompact ? 'pt-1.5' : 'pt-2.5'}`}>
          <div className="broadcast-plate chamfer-sm px-2.5 py-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.back();
                if (phase === 'ko') {
                  clearScheduledTimers();
                  onExit();
                } else {
                  setShowLeaveConfirm(true);
                }
              }}
              className="w-8 h-8 chamfer-sm bg-slate-900 border border-white/20 hover:border-amber-400 flex items-center justify-center text-white shrink-0 cursor-pointer"
              aria-label="Leave Match"
            >
              <BackChevronIcon className="w-4 h-4" />
            </button>

            {/* Dual Skewed Arcade HP Bars + Championship Round Plate */}
            <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex justify-between gap-1.5 text-[10px] font-bold tracking-wider text-white leading-none">
                  <span className="truncate">{playerFighter.name}</span>
                  <span className="tabular-nums text-cyan-300 shrink-0">{p1Hp}</span>
                </div>
                <div className="h-3 skew-plate bg-slate-950 border border-white/30 overflow-hidden relative">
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

              <div className="skew-plate px-2 py-0.5 bg-gradient-to-b from-[#ffe53b] to-[#ff8800] border border-[#090d18] text-[#090d18] font-display italic text-[11px] leading-tight shrink-0 shadow">
                <span className="unskew block">R{round}</span>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="flex justify-between gap-1.5 text-[10px] font-bold tracking-wider text-white leading-none">
                  <span className="tabular-nums text-rose-400 shrink-0">{p2Hp}</span>
                  <span className="truncate">{rivalMeta.name}</span>
                </div>
                <div className="h-3 skew-plate bg-slate-950 border border-white/30 overflow-hidden relative">
                  <div
                    className="absolute inset-y-0 right-0 bg-amber-300 transition-all duration-500"
                    style={{ width: `${p2GhostPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 bg-gradient-to-l from-[#ff2a55] to-orange-500 transition-all duration-150"
                    style={{ width: `${p2Pct}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              className="w-8 h-8 chamfer-sm bg-slate-900 border border-white/20 hover:border-cyan-400 flex items-center justify-center text-cyan-300 shrink-0 cursor-pointer"
              aria-label="Toggle Sound"
            >
              {soundOn ? (
                <SoundOnIcon className="w-4 h-4" />
              ) : (
                <SoundOffIcon className="w-4 h-4 text-slate-400" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* SKIP INTRO BUTTON DURING 3D FIGHTER INTRO */}
      {phase === 'intro' && (
        <div className="relative z-30 flex justify-end px-3.5 pt-3.5">
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              handleIntroComplete();
            }}
            className="arcade-btn-steel px-3.5 py-1.5 text-[11px] tracking-widest"
          >
            SKIP INTRO ▸▸
          </button>
        </div>
      )}

      {/* BOTTOM KEYBOARD-SAFE COMMAND DOCK */}
      <footer className={`relative z-20 px-2.5 ${isCompact ? 'pb-2' : 'pb-3.5'} space-y-1.5`}>
        {phase === 'anim' && activeSlap && (
          <div className="flex justify-center pb-1">
            <div className="broadcast-plate-gold chamfer-sm px-4 py-1.5 text-xs font-bold tracking-wider uppercase text-amber-200 slam-in">
              {activeSlap.attacker === 'clash'
                ? `CLASH // "${activeSlap.word}"`
                : `${activeSlap.tier} ANSWER // "${activeSlap.word}" · ${activeSlap.power} PWR`}
            </div>
          </div>
        )}

        {phase === 'waiting' && (
          <div className="broadcast-plate chamfer-sm p-3 text-center text-xs font-bold tracking-wider uppercase text-amber-300 slam-in">
            ANSWER LOCKED — WAITING FOR {rivalMeta.name}...
          </div>
        )}

        {adProgress !== null && (
          <div className="broadcast-plate chamfer-sm p-3 space-y-1.5 slam-in">
            <div className="text-xs font-bold text-center text-white uppercase tracking-wider">
              Optional Rewarded Boost...
            </div>
            <div className="h-2 bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${adProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* UNIFIED QUESTION + OBVIOUS FUSE TIMER + INPUT COMMAND DOCK */}
        {phase === 'typing' && (
          <form
            onSubmit={handleSubmit}
            className={`broadcast-plate-gold chamfer-md overflow-hidden transition-colors ${
              isDangerTime ? 'border-[#ff2a55] shadow-[0_0_24px_rgba(255,42,85,0.5)]' : ''
            }`}
          >
            {/* FULL-WIDTH UNMISSABLE COUNTDOWN FUSE BAR */}
            <div className="h-2.5 w-full bg-slate-950 border-b border-white/15 relative overflow-hidden">
              <div
                className={`h-full timer-fuse-bar transition-all duration-900 ease-linear ${
                  isDangerTime
                    ? 'bg-[#ff2a55]'
                    : isWarnTime
                    ? 'bg-amber-400'
                    : 'bg-cyan-400'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>

            <div className="p-2.5 space-y-2">
              {/* Category Prompt + HUGE Broadcast Countdown Clock */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                    <span>RARE PROMPT</span>
                    {options.mode === 'daily' && <span className="text-cyan-300">// DAILY</span>}
                    {options.mode === 'live' && (
                      <span className="text-emerald-300">// LIVE {options.liveRoom?.roomCode}</span>
                    )}
                    {!rerollUsed && options.mode === 'quick' && (
                      <button
                        type="button"
                        onClick={() => void handleRerollCategory()}
                        className="ml-auto inline-flex items-center gap-1 text-cyan-300 hover:text-white cursor-pointer"
                      >
                        <RefreshIcon className="w-3 h-3" />
                        <span>REROLL</span>
                      </button>
                    )}
                  </div>
                  <div className="anime-title text-lg sm:text-xl text-white leading-tight break-words mt-0.5">
                    {currentCat.title}
                  </div>
                </div>

                {/* BIG OBVIOUS BROADCAST CLOCK PLATE */}
                <div
                  className={`chamfer-sm px-2.5 py-1.5 min-w-[66px] border-2 flex items-center justify-center gap-1 shrink-0 transition-transform ${
                    isDangerTime
                      ? 'bg-[#ff2a55] border-[#ffe53b] text-white scale-110 animate-pulse shadow-[0_0_20px_rgba(255,42,85,0.85)]'
                      : isWarnTime
                      ? 'bg-amber-400 border-[#090d18] text-[#090d18]'
                      : 'bg-slate-950 border-cyan-400 text-cyan-300'
                  }`}
                >
                  <TimerIcon className="w-4 h-4 shrink-0" />
                  <span className="font-display italic text-xl leading-none tabular-nums">
                    {String(timeLeft).padStart(2, '0')}
                  </span>
                </div>
              </div>

              {/* Active Twist Modifier Ribbon */}
              {currentModifier && (
                <div className="px-2.5 py-1 bg-[#ff2a55]/90 border-l-4 border-[#ffe53b] text-[11px] font-bold uppercase tracking-wider text-white">
                  TWIST // {currentModifier.label}
                </div>
              )}

              {/* Answer Input + Custom Slap Button */}
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  enterKeyHint="send"
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={currentCat.placeholder}
                  className="flex-1 min-w-0 text-sm font-bold px-3.5 py-2.5 bg-slate-950 border-2 border-white/25 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#ffe53b]"
                />
                <button
                  type="submit"
                  className="arcade-btn-strike px-5 py-2.5 text-sm inline-flex items-center gap-1.5 shrink-0"
                >
                  <SlapHandIcon className="w-4 h-4" />
                  <span>SLAP!</span>
                </button>
              </div>

              {/* 5-Tier Rarity Legend (auto-collapses while keyboard is open) */}
              {!isCompact && (
                <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-widest">
                  <span className="text-slate-400">Common</span>
                  <span className="text-teal-300">Uncommon</span>
                  <span className="text-cyan-300">Rare</span>
                  <span className="text-orange-400">Epic</span>
                  <span className="text-amber-300 inline-flex items-center gap-0.5">
                    <BoltIcon className="w-3 h-3" />
                    Mythic 89+
                  </span>
                </div>
              )}
            </div>
          </form>
        )}

        {/* Round Recap Card */}
        {phase === 'recap' && lastExchange && (
          <div className="broadcast-plate chamfer-md p-3 space-y-2.5 slam-in">
            <div className="text-xs leading-relaxed text-slate-200 font-semibold">
              <strong className="text-cyan-300 tracking-wider">YOU:</strong>{' '}
              {lastExchange.pRes.valid
                ? `${lastExchange.pRes.word} (${lastExchange.pRes.tier} • ${lastExchange.pRes.power} PWR)`
                : lastExchange.pRes.reason}
              <br />
              <strong className="text-rose-400 tracking-wider">{rivalMeta.name}:</strong>{' '}
              {lastExchange.rRes.word} ({lastExchange.rRes.tier} • {lastExchange.rRes.power} PWR)
            </div>
            <div className="text-[11px] p-2 bg-amber-400/12 border-l-3 border-amber-400 text-amber-200 font-bold">
              MYTHIC ANSWERS (89+): {lastExchange.cat.mythicHints.join(' • ')}
            </div>
            <button
              type="button"
              onClick={handleNextRound}
              className="arcade-btn-strike w-full py-2.5 text-sm"
            >
              NEXT ROUND ▸
            </button>
          </div>
        )}
      </footer>

      {/* =====================================================
          HYPE ANIME VS LOADING SCREEN (While 3D VRM Models Load)
         ===================================================== */}
      {phase === 'loading' && (
        <div className="fixed inset-0 z-40 bg-[#060913] flex flex-col justify-between overflow-hidden p-5">
          {/* Diagonal Anime Arena Split Background */}
          <div
            className="absolute inset-0 pointer-events-none opacity-45"
            style={{
              background:
                'linear-gradient(122deg, rgba(0,229,255,0.28) 0%, rgba(0,229,255,0.08) 49.5%, #ffe53b 49.5%, #ffe53b 50.5%, rgba(255,42,85,0.12) 50.5%, rgba(255,42,85,0.32) 100%)',
            }}
          />

          {/* Top Broadcast Header */}
          <div className="relative z-10 text-center pt-4">
            <div className="inline-block skew-plate px-4 py-1 bg-[#090d18] border-y-2 border-amber-400">
              <span className="unskew block text-[11px] font-bold tracking-[0.28em] text-amber-300 uppercase">
                PRO SLAP LEAGUE // MATCHUP
              </span>
            </div>
          </div>

          {/* Center Fighter VS Splash */}
          <div className="relative z-10 flex flex-col items-center gap-4 my-auto">
            {/* P1 Card */}
            <div className="w-full broadcast-plate chamfer-md border-l-4 border-l-cyan-400 p-3.5 flex items-center gap-3.5 intro-banner-left">
              <div className="w-16 h-16 chamfer-sm border-2 border-cyan-400 overflow-hidden shrink-0 shadow-[0_0_20px_rgba(0,229,255,0.4)]">
                <img
                  src={playerFighter.portraitUrl}
                  alt={playerFighter.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-[0.22em] text-cyan-300 uppercase">
                  CHALLENGER // P1
                </div>
                <div className="logo-stroke text-2xl text-white leading-none mt-0.5">
                  {playerFighter.name}
                </div>
                <div className="text-xs font-bold text-slate-300 mt-0.5">
                  {playerFighter.title} — {playerFighter.tagline}
                </div>
              </div>
            </div>

            {/* Bold Slanted VS Emblem */}
            <div className="slam-in skew-plate px-5 py-1.5 bg-gradient-to-b from-[#ffe53b] to-[#ff8800] border-2 border-[#090d18] shadow-[0_6px_26px_rgba(255,136,0,0.6)]">
              <span className="unskew block font-display italic text-3xl text-[#090d18] leading-none">
                VS
              </span>
            </div>

            {/* P2 Card */}
            <div className="w-full broadcast-plate chamfer-md border-r-4 border-r-[#ff2a55] p-3.5 flex items-center justify-end gap-3.5 text-right intro-banner-right">
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-[0.22em] text-rose-400 uppercase">
                  DEFENDING RIVAL // P2
                </div>
                <div className="logo-stroke text-2xl text-white leading-none mt-0.5">
                  {rivalMeta.name}
                </div>
                <div className="text-xs font-bold text-slate-300 mt-0.5">
                  {rivalMeta.fighter.title} — {rivalMeta.fighter.tagline}
                </div>
              </div>
              <div className="w-16 h-16 chamfer-sm border-2 border-[#ff2a55] overflow-hidden shrink-0 shadow-[0_0_20px_rgba(255,42,85,0.4)]">
                <img
                  src={rivalMeta.fighter.portraitUrl}
                  alt={rivalMeta.name}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Bottom Loading Progress Bar */}
          <div className="relative z-10 pb-4 space-y-2">
            <div className="flex justify-between text-[11px] font-bold tracking-[0.2em] uppercase text-amber-300">
              <span>CHALKING THE SLAP TABLE...</span>
              <span className="tabular-nums">{loadPct}%</span>
            </div>
            <div className="h-3 skew-plate bg-slate-900 border border-white/25 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 via-[#ffe53b] to-[#ff2a55] transition-all duration-150"
                style={{ width: `${loadPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* LEAVE MATCH CONFIRMATION MODAL */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="broadcast-plate chamfer-md max-w-xs w-full p-5 space-y-4 text-center slam-in">
            <h3 className="anime-title text-xl text-white">Leave Slap Duel?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your current match progress will be lost if you return to the Hub.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  audioEngine.pop();
                  setShowLeaveConfirm(false);
                }}
                className="arcade-btn-strike flex-1 py-2.5 text-xs"
              >
                Keep Fighting
              </button>
              <button
                type="button"
                onClick={() => {
                  audioEngine.back();
                  clearScheduledTimers();
                  onExit();
                }}
                className="arcade-btn-crimson flex-1 py-2.5 text-xs"
              >
                Exit Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCH K.O. OVERLAY MODAL */}
      {phase === 'ko' && (
        <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="broadcast-plate-gold chamfer-lg max-w-sm w-full p-5 space-y-3.5 text-center slam-in max-h-[90%] overflow-y-auto">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 skew-plate font-bold text-xs uppercase tracking-wider ${
                p2Hp <= 0 ? 'bg-amber-400 text-slate-950' : 'bg-[#ff2a55] text-white'
              }`}
            >
              <span className="unskew inline-flex items-center gap-1.5">
                <TrophyIcon className="w-3.5 h-3.5" />
                {p2Hp <= 0 ? 'KNOCKOUT VICTORY' : 'KNOCKED OUT'}
              </span>
            </div>

            <h2 className="logo-stroke text-3xl text-white">
              {p2Hp <= 0 ? 'SLAP K.O.!!' : 'DEFEATED!!'}
            </h2>

            <div className="p-3 bg-slate-950/90 border border-amber-400/40 text-xs font-bold text-slate-200 space-y-1">
              <div className="flex items-center justify-center gap-1.5">
                <span>Duel Purse:</span>
                <span className="text-amber-300 inline-flex items-center gap-1">
                  <CoinIcon className="w-3.5 h-3.5" />+{rewardedCoins.base}
                </span>
              </div>
              {rewardedCoins.bonus > 0 && (
                <div className="flex items-center justify-center gap-1.5">
                  <span>High-Tier Bonus ({bestWord}):</span>
                  <span className="text-amber-300 inline-flex items-center gap-1">
                    <CoinIcon className="w-3.5 h-3.5" />+{rewardedCoins.bonus}
                  </span>
                </div>
              )}
              <div className="pt-1 border-t border-white/15 font-bold text-white flex items-center justify-center gap-1.5">
                <span>Total Earned:</span>
                <span className="text-amber-300 inline-flex items-center gap-1">
                  <CoinIcon className="w-4 h-4" />+
                  {(rewardedCoins.base + rewardedCoins.bonus) * (doubledReward ? 2 : 1)}
                </span>
              </div>
            </div>

            {!doubledReward && (
              <button
                type="button"
                onClick={() => void handleDoubleCoins()}
                className="arcade-btn-steel w-full py-2.5 text-xs"
              >
                {profile.adFree ? 'VIP INSTANT 2X COINS' : 'WATCH AD FOR 2X COINS'}
              </button>
            )}

            <pre className="text-left font-mono text-[11px] p-2.5 bg-slate-950/90 border border-white/15 text-slate-200 whitespace-pre-wrap">
              {shareText}
            </pre>

            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareText);
                setCopiedShare(true);
                audioEngine.pop();
              }}
              className="arcade-btn-steel w-full py-2 text-xs"
            >
              {copiedShare ? 'COPIED SHARE CARD' : 'COPY SHARE CARD'}
            </button>

            {showInterstitialBanner && (
              <div className="p-2.5 bg-slate-900 border border-white/15 text-[11px] font-bold flex items-center justify-between gap-2 text-slate-300">
                <span>Post-match ad slot</span>
                <button
                  type="button"
                  onClick={onOpenStore}
                  className="text-amber-300 underline font-bold cursor-pointer shrink-0"
                >
                  Remove Ads
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleResetMatch}
                className="arcade-btn-strike flex-1 py-3 text-xs"
              >
                REMATCH!
              </button>
              <button
                type="button"
                onClick={() => {
                  audioEngine.back();
                  onExit();
                }}
                className="arcade-btn-steel flex-1 py-3 text-xs"
              >
                HUB
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
