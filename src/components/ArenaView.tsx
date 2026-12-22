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
    // Prefer picking a rival with a different 3D VRM model so both fighters look distinct!
    const distinctModel = FIGHTERS.filter((f) => f.vrmUrl !== playerF.vrmUrl);
    const pool = distinctModel.length > 0 ? distinctModel : FIGHTERS.filter((f) => f.id !== profile.fighterId);
    const chosen = pool[Math.floor(r() * pool.length)] ?? FIGHTERS[2];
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

  // Intercept Android Back button inside Arena: show Leave Match confirm modal instead of exiting!
  useEffect(() => {
    backInterceptorRef.current = () => {
      if (phase === 'ko') {
        clearScheduledTimers();
        onExit();
        return true;
      }
      audioEngine.pop();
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
      // Drop soft keyboard immediately so the player sees the FULL 3D Slap Competition animation!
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

      // Duplicate answer or exact power tie -> 3D Clash over chalk bowl!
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

      // Audio cues timed cleanly to wind-up + whip + contact!
      if (tier === 'MYTHIC' || tier === 'EPIC' || isKO) {
        scheduleTimeout(() => audioEngine.ultCharge(), 420);
      }
      scheduleTimeout(() => audioEngine.whoosh(), 1140);

      slapIdRef.current += 1;
      setActiveSlap({
        id: slapIdRef.current,
        attacker: p1Wins ? 'p1' : 'p2',
        tier,
        word: winRes.word,
        power: winRes.power,
        damage: dmg,
        isKO,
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

  // Demo Ult Showcase Mode (auto-plays a Mythic K.O.!)
  useEffect(() => {
    if (options.mode === 'demo') {
      const pRes: EvaluatedAnswer = { valid: true, key: 'axolotl', word: 'AXOLOTL', power: 96, tier: 'MYTHIC' };
      const rRes: EvaluatedAnswer = { valid: true, key: 'dog', word: 'DOG', power: 11, tier: 'COMMON' };
      hpRef.current = { p1: MAX_HP, p2: 60 };
      setP2Hp(60);
      setP2GhostHp(60);
      scheduleTimeout(() => runSlapExchange(pRes, rRes, CATEGORIES[0]), 650);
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
          setActiveSlap(null);
          setAnswerText('');
          setTimeLeft(10);
          setRound(nextR);
          setPhase('typing');
        }
      }
    });
  }, [isLive, options.liveRoom, round, currentCat, tryResolveLiveRound]);

  // Countdown Timer (paused while Leave Match confirmation is open!)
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
        if (prev <= 4) audioEngine.tick();
        return prev - 1;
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
    audioEngine.pop();
    setActiveSlap(null);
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
  const isCompact = viewport.isKeyboardOpen || viewport.isCompact;

  return (
    <div className="relative h-full w-full flex flex-col justify-between overflow-hidden select-none">
      {/* FULL-BLEED 60FPS 3D VRM SLAP COMPETITION ARENA */}
      <SlapArena3D
        p1Fighter={playerFighter}
        p2Fighter={rivalMeta.fighter}
        activeSlap={activeSlap}
        p1KO={p1Hp <= 0}
        p2KO={p2Hp <= 0}
        isKeyboardOpen={isCompact}
      />

      {/* SLIM TOP BROADCAST FIGHT HUD (stays crisp & compact even when keyboard is open!) */}
      <header className={`relative z-20 px-2.5 ${isCompact ? 'pt-1.5' : 'pt-2.5'}`}>
        <div className="glass-hud rounded-2xl px-2.5 py-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              if (phase === 'ko') {
                clearScheduledTimers();
                onExit();
              } else {
                setShowLeaveConfirm(true);
              }
            }}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs font-black text-white shrink-0 cursor-pointer"
            aria-label="Leave Match"
          >
            ←
          </button>

          {/* Dual Skewed HP Bars + Round Badge */}
          <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            {/* P1 HP */}
            <div className="space-y-0.5 min-w-0">
              <div className="flex justify-between gap-1.5 text-[10px] font-black text-white leading-none">
                <span className="truncate">{playerFighter.name}</span>
                <span className="tabular-nums text-cyan-300 shrink-0">{p1Hp}</span>
              </div>
              <div className="h-3 skew-plate bg-slate-950/90 border border-white/30 overflow-hidden relative rounded-sm">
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

            {/* Center Round Badge */}
            <div className="px-2 py-0.5 rounded-md bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200 text-slate-950 font-black italic text-[10px] leading-tight shrink-0">
              RD {round}
            </div>

            {/* P2 HP */}
            <div className="space-y-0.5 min-w-0">
              <div className="flex justify-between gap-1.5 text-[10px] font-black text-white leading-none">
                <span className="tabular-nums text-rose-300 shrink-0">{p2Hp}</span>
                <span className="truncate">{rivalMeta.name}</span>
              </div>
              <div className="h-3 skew-plate bg-slate-950/90 border border-white/30 overflow-hidden relative rounded-sm">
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

          <button
            type="button"
            onClick={onToggleSound}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs shrink-0 cursor-pointer"
            aria-label="Toggle Sound"
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        </div>
      </header>

      {/* BOTTOM KEYBOARD-SAFE COMMAND DOCK (Question + Timer + Input stay 100% visible above keyboard!) */}
      <footer className={`relative z-20 px-2.5 ${isCompact ? 'pb-2' : 'pb-3.5'} space-y-1.5`}>
        {phase === 'anim' && activeSlap && (
          <div className="flex justify-center pb-1">
            <div className="glass-hud px-4 py-1.5 rounded-full border-amber-400/70 text-xs font-black tracking-wide uppercase text-amber-200 slam-in">
              {activeSlap.attacker === 'clash'
                ? `🤝 CLASH: "${activeSlap.word}"`
                : `${activeSlap.tier} ANSWER: "${activeSlap.word}" · ${activeSlap.power} PWR`}
            </div>
          </div>
        )}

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

        {/* UNIFIED QUESTION + TIMER + INPUT DOCK (Guaranteed visible above Android soft keyboard!) */}
        {phase === 'typing' && (
          <form onSubmit={handleSubmit} className="glass-hud rounded-2xl p-2.5 space-y-2 border-amber-400/35">
            {/* Question Header directly attached to the Input Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.14em] text-amber-300 uppercase">
                  <span>RARE ANSWER PROMPT</span>
                  {options.mode === 'daily' && <span className="text-cyan-300">• DAILY</span>}
                  {options.mode === 'live' && (
                    <span className="text-emerald-300">• LIVE {options.liveRoom?.roomCode}</span>
                  )}
                  {!rerollUsed && options.mode === 'quick' && (
                    <button
                      type="button"
                      onClick={() => void handleRerollCategory()}
                      className="ml-auto text-cyan-300 underline cursor-pointer"
                    >
                      🔄 Reroll
                    </button>
                  )}
                </div>
                <div className="anime-title text-base sm:text-lg text-white leading-tight break-words">
                  {currentCat.title}
                </div>
              </div>

              {/* Countdown Timer Ring */}
              <div
                className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-black text-sm tabular-nums shrink-0 ${
                  timeLeft <= 3
                    ? 'border-rose-400 bg-rose-600 text-white animate-pulse'
                    : 'border-amber-400 bg-slate-900 text-amber-300'
                }`}
              >
                {timeLeft}s
              </div>
            </div>

            {/* Active Twist Modifier Badge */}
            {currentModifier && (
              <div className="px-2.5 py-1 rounded-lg bg-rose-600/85 border border-rose-300/80 text-[11px] font-black text-white text-center">
                ⚡ {currentModifier.label}
              </div>
            )}

            {/* Answer Input + SLAP Submit */}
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
                className="flex-1 min-w-0 text-sm font-bold px-3.5 py-2.5 rounded-xl bg-slate-900/95 border border-white/25 text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="anime-btn-gold px-5 py-2.5 rounded-xl font-black italic text-sm uppercase tracking-wider shrink-0"
              >
                SLAP!
              </button>
            </div>

            {/* 5-Tier Rarity Legend (auto-collapses while keyboard is open to keep 3D fighters large!) */}
            {!isCompact && (
              <div className="flex items-center justify-between px-1 text-[10px] font-black uppercase tracking-wide">
                <span className="text-slate-400">Common</span>
                <span className="text-teal-300">Uncommon</span>
                <span className="text-sky-400">Rare</span>
                <span className="text-orange-400">Epic</span>
                <span className="text-amber-300">⚡Mythic 89+</span>
              </div>
            )}
          </form>
        )}

        {/* Round Recap Card */}
        {phase === 'recap' && lastExchange && (
          <div className="glass-hud rounded-2xl p-3 space-y-2 slam-in">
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

      {/* LEAVE MATCH CONFIRMATION MODAL (Triggered by Android Back Button or ← button!) */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-hud rounded-2xl max-w-xs w-full p-5 space-y-4 text-center slam-in">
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
                className="anime-btn-gold flex-1 py-2.5 rounded-xl text-xs font-black uppercase"
              >
                Keep Fighting
              </button>
              <button
                type="button"
                onClick={() => {
                  clearScheduledTimers();
                  onExit();
                }}
                className="anime-btn-dark flex-1 py-2.5 rounded-xl text-xs font-black uppercase text-rose-300"
              >
                Exit to Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCH K.O. OVERLAY MODAL */}
      {phase === 'ko' && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-hud rounded-2xl max-w-sm w-full p-5 space-y-3.5 text-center slam-in max-h-[90%] overflow-y-auto">
            <div
              className={`inline-block px-3 py-1 rounded-full font-black text-xs uppercase tracking-wider ${
                p2Hp <= 0 ? 'bg-amber-400 text-slate-950' : 'bg-rose-600 text-white'
              }`}
            >
              {p2Hp <= 0 ? '🏆 KNOCKOUT VICTORY' : '💀 KNOCKED OUT'}
            </div>

            <h2 className="anime-title text-3xl text-white">
              {p2Hp <= 0 ? 'SLAP K.O.!!' : 'DEFEATED!!'}
            </h2>

            <div className="rounded-xl p-3 bg-slate-900/90 border border-amber-400/40 text-xs font-bold text-slate-200 space-y-1">
              <div>
                Duel Purse: <span className="text-amber-300">+🪙 {rewardedCoins.base}</span>
              </div>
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
