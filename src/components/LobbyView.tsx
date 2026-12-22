import React, { useEffect, useRef, useState } from 'react';
import { getFighterById, getUltimateById } from '../data/fighters';
import { audioEngine, type LobbyEmoteSfx } from '../engine/audioEngine';
import { generateFriendCode, getTodayDateSeed } from '../engine/answerValidator';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import { voiceEngine } from '../engine/voiceEngine';
import {
  isSupabaseConfigured,
  joinLiveRoom,
  type LiveRoomHandle,
  type RoomPeer
} from '../services/multiplayer';
import type { PlayerProfile } from '../services/storage';
import {
  BoltIcon,
  CoinIcon,
  CrownIcon,
  DexBookIcon,
  DuelPhonesIcon,
  FlameIcon,
  RefreshIcon,
  RosterIcon,
  SlapHandIcon,
  SoundOffIcon,
  SoundOnIcon,
  TrophyIcon,
} from './GameIcons';
import { LobbyHero3D, type LobbyEmoteEvent } from './LobbyHero3D';

export type DuelMode = 'quick' | 'daily' | 'friend' | 'live' | 'demo';

export interface StartDuelOptions {
  mode: DuelMode;
  seed?: string;
  liveRoom?: LiveRoomHandle;
  localPeer?: RoomPeer;
  opponentPeer?: RoomPeer;
}

interface LobbyViewProps {
  profile: PlayerProfile;
  soundOn: boolean;
  backInterceptorRef: React.MutableRefObject<(() => boolean) | null>;
  onToggleSound: () => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onOpenLocker: () => void;
  onOpenDex: () => void;
  onOpenStore: () => void;
  onStartDuel: (opts: StartDuelOptions) => void;
}

const LOBBY_EMOTES: Array<{ kind: LobbyEmoteSfx; label: string; line: string }> = [
  { kind: 'chalk',   label: 'CHALK UP!',     line: 'Powdered up. Ready to slap.' },
  { kind: 'taunt',   label: 'BRING IT ON!',  line: 'Hit me with your rarest word!' },
  { kind: 'combo',   label: 'SHADOW SLAP!',  line: 'One-two straight across the table!' },
  { kind: 'victory', label: 'CHAMP FLEX!',   line: 'Common answers? Easy K.O.' },
  { kind: 'stretch', label: 'WARM UP!',      line: 'Staying loose for Round 1.' },
];

export const LobbyView: React.FC<LobbyViewProps> = ({
  profile,
  soundOn,
  backInterceptorRef,
  onToggleSound,
  onOpenLocker,
  onOpenDex,
  onOpenStore,
  onStartDuel
}) => {
  const fighter = getFighterById(profile.fighterId);
  const ult = getUltimateById(profile.ultId);
  const [emote, setEmote] = useState<LobbyEmoteEvent | null>(null);
  const [emoteBanner, setEmoteBanner] = useState<{ label: string; line: string } | null>(null);
  const lastEmoteIdxRef = useRef(-1);
  const emoteTimerRef = useRef<number | null>(null);

  const [showRoomModal, setShowRoomModal] = useState(false);
  const [friendCode, setFriendCode] = useState(() => generateFriendCode());
  const [playerName, setPlayerName] = useState('STRIKER');

  const [liveHandle, setLiveHandle] = useState<LiveRoomHandle | null>(null);
  const [livePeers, setLivePeers] = useState<RoomPeer[]>([]);
  const [liveStatus, setLiveStatus] = useState('');
  const localPeerRef = useRef<RoomPeer | null>(null);
  const peersRef = useRef<RoomPeer[]>([]);
  const handleRef = useRef<LiveRoomHandle | null>(null);
  const handedOffRef = useRef(false);

  const todaySeed = getTodayDateSeed();
  const dailyDone = profile.lastDailyDate === todaySeed;
  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    backInterceptorRef.current = () => {
      if (showRoomModal) {
        audioEngine.back();
        setShowRoomModal(false);
        return true;
      }
      return false;
    };
    return () => {
      backInterceptorRef.current = null;
    };
  }, [backInterceptorRef, showRoomModal]);

  useEffect(() => {
    return () => {
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      if (!handedOffRef.current && handleRef.current) {
        handleRef.current.leave();
      }
    };
  }, []);

  const handleHeroTap = () => {
    // Pick a random non-repeating personality animation!
    let idx = Math.floor(Math.random() * LOBBY_EMOTES.length);
    if (idx === lastEmoteIdxRef.current) {
      idx = (idx + 1) % LOBBY_EMOTES.length;
    }
    lastEmoteIdxRef.current = idx;
    const chosen = LOBBY_EMOTES[idx];

    audioEngine.emote(chosen.kind);
    voiceEngine.speakEmote(
      fighter,
      chosen.line,
      chosen.kind === 'combo' ? 'kiai' : chosen.kind === 'chalk' ? 'chalk' : 'smug'
    );
    setEmote({ id: Date.now(), kind: chosen.kind });
    setEmoteBanner({ label: chosen.label, line: chosen.line });

    if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
    emoteTimerRef.current = window.setTimeout(() => setEmoteBanner(null), 1650);
  };

  const handleConnectLiveRoom = (isHost: boolean) => {
    const cleanCode = (isHost ? generateFriendCode() : friendCode).trim().toUpperCase();
    if (!cleanCode) return;
    setFriendCode(cleanCode);
    if (handleRef.current) handleRef.current.leave();

    const peer: RoomPeer = {
      playerId: `p-${Math.random().toString(36).slice(2, 8)}`,
      name: playerName.trim().toUpperCase() || 'STRIKER',
      fighterId: profile.fighterId,
      ultId: profile.ultId,
      isHost
    };
    localPeerRef.current = peer;
    setLiveStatus('CONNECTING...');

    const room = joinLiveRoom(cleanCode, peer, {
      onPeerUpdate: (peers) => {
        peersRef.current = peers;
        setLivePeers(peers);
      },
      onMatchStart: (seed) => {
        const opp = peersRef.current.find((p) => p.playerId !== peer.playerId);
        if (handleRef.current && opp) {
          handedOffRef.current = true;
          onStartDuel({
            mode: 'live',
            seed,
            liveRoom: handleRef.current,
            localPeer: peer,
            opponentPeer: opp
          });
        }
      },
      onOpponentSubmission: () => {},
      onNextRound: () => {},
      onRematch: () => {},
      onStatusChange: (s) => setLiveStatus(s === 'SUBSCRIBED' ? 'LIVE READY' : s)
    });

    if (room) {
      handleRef.current = room;
      setLiveHandle(room);
      audioEngine.confirm();
    }
  };

  const handleLaunchLiveMatch = () => {
    if (!handleRef.current || !localPeerRef.current) return;
    const opp = peersRef.current.find((p) => p.playerId !== localPeerRef.current!.playerId);
    if (!opp) return;
    const matchSeed = `${handleRef.current.roomCode}-${Date.now().toString(36).slice(-4)}`;
    handleRef.current.sendStartMatch(matchSeed);
    handedOffRef.current = true;
    audioEngine.confirm();
    onStartDuel({
      mode: 'live',
      seed: matchSeed,
      liveRoom: handleRef.current,
      localPeer: localPeerRef.current,
      opponentPeer: opp
    });
  };

  const opponentInRoom = livePeers.find((p) => p.playerId !== localPeerRef.current?.playerId);

  return (
    <div className="relative h-full w-full flex flex-col justify-between overflow-hidden select-none">
      {/* FULL-BLEED HD ANIME STADIUM BACKDROP */}
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
      />
      <div className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-[#060913]/92 via-[#060913]/45 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#060913]/96 via-[#060913]/72 to-transparent pointer-events-none" />

      {/* TOP BROADCAST HUD BAR (Custom Chamfered Plates, Zero Emojis) */}
      <header className="relative z-20 px-3 pt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenLocker}
          className="broadcast-plate chamfer-sm px-2.5 py-1.5 flex items-center gap-2.5 cursor-pointer hover:border-amber-400/70 transition"
        >
          <div
            className="w-10 h-10 chamfer-sm border-2 overflow-hidden shrink-0"
            style={{ borderColor: fighter.accent }}
          >
            <img
              src={fighter.portraitUrl}
              alt={fighter.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="text-left leading-tight pr-1">
            <div className="flex items-center gap-1.5">
              <span className="font-display italic text-xs tracking-wider text-white">
                {fighter.name}
              </span>
              {profile.adFree && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 bg-amber-400 text-slate-950 tracking-wider">
                  VIP
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-amber-300 mt-0.5">
              <span className="inline-flex items-center gap-1">
                <TrophyIcon className="w-3.5 h-3.5 text-amber-400" />
                {profile.wins} K.O.
              </span>
              {profile.dailyStreak > 0 && (
                <span className="inline-flex items-center gap-0.5 text-orange-400">
                  <FlameIcon className="w-3.5 h-3.5" />
                  {profile.dailyStreak}
                </span>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenStore}
            className="broadcast-plate chamfer-sm px-3 py-2 flex items-center gap-1.5 text-xs font-bold text-amber-300 cursor-pointer hover:border-amber-400/70"
          >
            <CoinIcon className="w-4 h-4 text-amber-400" />
            <span className="tabular-nums tracking-wider">{profile.coins}</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            className="broadcast-plate chamfer-sm w-9 h-9 flex items-center justify-center text-cyan-300 cursor-pointer hover:border-cyan-400/70"
            aria-label="Toggle Sound"
          >
            {soundOn ? <SoundOnIcon className="w-4 h-4" /> : <SoundOffIcon className="w-4 h-4 text-slate-400" />}
          </button>
        </div>
      </header>

      {/* CENTER STAGE: CUSTOM CHAMPIONSHIP TITLE + LIVE 3D FIGHTER + FLUSH ARCADE SIDE RAIL */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-between px-3 py-1">
        {/* Custom Fighting-Game Title Lockup */}
        <div className="text-center mt-1 pointer-events-none">
          <div className="inline-block skew-plate px-4 py-0.5 bg-[#090d18] border-y-2 border-amber-400 shadow-lg">
            <span className="unskew block font-condensed font-extrabold text-[11px] tracking-[0.26em] text-amber-300 uppercase">
              PRO SLAP LEAGUE // 3D ARENA
            </span>
          </div>
          <h1 className="logo-stroke text-4xl text-white mt-0.5 leading-none">
            BRAIN <span className="text-[#ffc400]">SLAP!</span>
          </h1>
        </div>

        {/* Flush Right-Edge Sharp Arcade Navigation Rail (Zero floating generic cards) */}
        <div className="absolute right-0 top-20 flex flex-col gap-2 z-30">
          <button
            type="button"
            onClick={onOpenLocker}
            style={{ '--tab-accent': '#ffc400' } as React.CSSProperties}
            className="rail-tab pl-3 pr-2.5 py-2 flex flex-col items-center gap-0.5 text-white w-[64px]"
          >
            <RosterIcon className="w-5 h-5 text-amber-400" />
            <span className="text-[9px] tracking-widest">ROSTER</span>
          </button>
          <button
            type="button"
            onClick={onOpenDex}
            style={{ '--tab-accent': '#00e5ff' } as React.CSSProperties}
            className="rail-tab pl-3 pr-2.5 py-2 flex flex-col items-center gap-0.5 text-white w-[64px]"
          >
            <DexBookIcon className="w-5 h-5 text-cyan-400" />
            <span className="text-[9px] tracking-widest">DEX {profile.discoveredWords.length}</span>
          </button>
          <button
            type="button"
            onClick={onOpenStore}
            style={{ '--tab-accent': '#ffe53b' } as React.CSSProperties}
            className="rail-tab pl-3 pr-2.5 py-2 flex flex-col items-center gap-0.5 text-amber-300 w-[64px]"
          >
            <CrownIcon className="w-5 h-5 text-amber-400" />
            <span className="text-[9px] tracking-widest">{profile.adFree ? 'VIP' : 'NO ADS'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.confirm();
              onStartDuel({ mode: 'demo' });
            }}
            style={{ '--tab-accent': '#ff2a55' } as React.CSSProperties}
            className="rail-tab pl-3 pr-2.5 py-2 flex flex-col items-center gap-0.5 text-rose-300 w-[64px]"
          >
            <BoltIcon className="w-5 h-5 text-rose-400" />
            <span className="text-[9px] tracking-widest">ULT FX</span>
          </button>
        </div>

        {/* Live 60fps 3D Anime Hero with Personality Idle + 5 Random Tap Emotes */}
        <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-end">
          {emoteBanner ? (
            <div className="absolute top-1 z-30 slam-in broadcast-plate-gold chamfer-sm px-3.5 py-1.5 text-center pointer-events-none">
              <div className="font-display italic text-xs tracking-wider text-amber-300 leading-none">
                {emoteBanner.label}
              </div>
              <div className="text-[11px] font-semibold text-white mt-0.5">
                &ldquo;{emoteBanner.line}&rdquo;
              </div>
            </div>
          ) : (
            <div className="absolute bottom-9 left-3 z-20 pointer-events-none">
              <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-slate-300/85 bg-slate-950/65 px-2 py-0.5 border-l-2 border-cyan-400">
                TAP FIGHTER TO EMOTE
              </div>
            </div>
          )}

          <div className="w-full flex-1 min-h-0">
            <LobbyHero3D fighter={fighter} emote={emote} onTap={handleHeroTap} />
          </div>

          <div className="broadcast-plate chamfer-sm px-3.5 py-1 mb-1 text-[10px] font-bold tracking-wider uppercase text-slate-300 flex items-center gap-1.5 pointer-events-none border-amber-400/35">
            <BoltIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-amber-300">ULTIMATE:</span>
            <span className="text-white">{ult.name}</span>
          </div>
        </div>
      </div>

      {/* BOTTOM BESPOKE ARCADE PLAY DOCK */}
      <footer className="relative z-20 px-4 pb-4 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            audioEngine.confirm();
            onStartDuel({ mode: 'quick' });
          }}
          className="arcade-btn-strike w-full py-3.5 flex items-center justify-center gap-2.5 text-lg"
        >
          <SlapHandIcon className="w-6 h-6" />
          <span>ENTER SLAP ARENA</span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              audioEngine.confirm();
              onStartDuel({ mode: 'daily', seed: todaySeed });
            }}
            className="arcade-btn-steel py-2.5 px-3 flex items-center justify-center gap-1.5 text-xs"
          >
            <FlameIcon className="w-4 h-4 text-orange-400" />
            <span>DAILY {dailyDone ? 'DONE' : 'GAUNTLET'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              setShowRoomModal(true);
            }}
            className="arcade-btn-volt py-2.5 px-3 flex items-center justify-center gap-1.5 text-xs"
          >
            <DuelPhonesIcon className="w-4 h-4" />
            <span>2-PHONE DUEL</span>
          </button>
        </div>
      </footer>

      {/* 2-PHONE LIVE ROOM / FRIEND CODE MODAL */}
      {showRoomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="broadcast-plate chamfer-md max-w-sm w-full p-5 space-y-4 slam-in max-h-[90%] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DuelPhonesIcon className="w-5 h-5 text-cyan-400" />
                <h2 className="anime-title text-xl text-white">2-Phone Duel</h2>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-cyan-500/20 text-cyan-300 border border-cyan-400/50">
                {supabaseReady ? 'Realtime' : 'Synced Seed'}
              </span>
            </div>

            {liveHandle ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between bg-slate-900/90 p-3 border border-amber-400/50">
                  <span className="text-slate-300 font-bold">
                    ROOM CODE:{' '}
                    <strong className="font-mono text-base text-amber-300 tracking-widest">
                      {liveHandle.roomCode}
                    </strong>
                  </span>
                  <span className="font-bold text-emerald-400">{liveStatus}</span>
                </div>

                <div className="space-y-1.5">
                  {livePeers.map((peer) => (
                    <div
                      key={peer.playerId}
                      className="flex items-center justify-between px-3 py-2 bg-slate-900/80 border border-white/10 font-bold"
                    >
                      <span>
                        {peer.name}
                        {peer.playerId === localPeerRef.current?.playerId ? ' (YOU)' : ''}
                      </span>
                      <span className="text-[10px] font-bold text-amber-300 uppercase">
                        {peer.isHost ? 'HOST' : 'GUEST'}
                      </span>
                    </div>
                  ))}
                </div>

                {opponentInRoom ? (
                  localPeerRef.current?.isHost ? (
                    <button
                      type="button"
                      onClick={handleLaunchLiveMatch}
                      className="arcade-btn-strike w-full py-3 text-xs"
                    >
                      START LIVE 1v1 DUEL
                    </button>
                  ) : (
                    <div className="text-center font-bold text-slate-300 py-1">
                      Waiting for Host to launch...
                    </div>
                  )
                ) : (
                  <div className="text-center font-semibold text-slate-300 py-1">
                    Share room code <strong className="text-amber-300">{liveHandle.roomCode}</strong> with your rival.
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.back();
                    liveHandle.leave();
                    handleRef.current = null;
                    setLiveHandle(null);
                    setLivePeers([]);
                  }}
                  className="w-full text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  Leave Room
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold tracking-wider text-slate-400 mb-1">
                      YOUR TAG
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value.toUpperCase())}
                      className="w-full text-xs font-bold px-3 py-2 bg-slate-950 border border-white/25 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold tracking-wider text-slate-400 mb-1">
                      ROOM CODE
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        maxLength={8}
                        value={friendCode}
                        onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                        className="w-full font-mono uppercase text-xs font-bold px-2.5 py-2 bg-slate-950 border border-white/25 text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.pop();
                          setFriendCode(generateFriendCode());
                        }}
                        className="arcade-btn-steel px-2.5 flex items-center justify-center"
                        title="Random code"
                      >
                        <RefreshIcon className="w-4 h-4 text-amber-300" />
                      </button>
                    </div>
                  </div>
                </div>

                {supabaseReady ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(true)}
                      className="arcade-btn-strike py-2.5 text-xs"
                    >
                      Host Room
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(false)}
                      className="arcade-btn-volt py-2.5 text-xs"
                    >
                      Join {friendCode}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.confirm();
                        onStartDuel({
                          mode: 'friend',
                          seed: friendCode.trim().toUpperCase() || generateFriendCode()
                        });
                      }}
                      className="arcade-btn-strike w-full py-3 text-xs"
                    >
                      START SYNCED DUEL ({friendCode})
                    </button>
                    <p className="text-[11px] text-slate-400 leading-snug text-center">
                      Both phones receive identical prompts &amp; twists using the same room code.
                    </p>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                audioEngine.back();
                setShowRoomModal(false);
              }}
              className="arcade-btn-steel w-full py-2.5 text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
