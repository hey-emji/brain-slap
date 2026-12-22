import React, { useEffect, useRef, useState } from 'react';
import { getFighterById, getUltimateById } from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { generateFriendCode, getTodayDateSeed } from '../engine/answerValidator';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import {
  isSupabaseConfigured,
  joinLiveRoom,
  type LiveRoomHandle,
  type RoomPeer
} from '../services/multiplayer';
import type { PlayerProfile } from '../services/storage';
import { LobbyHero3D } from './LobbyHero3D';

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
  const [slapPulse, setSlapPulse] = useState(0);
  const [heroQuip, setHeroQuip] = useState('');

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

  // Intercept Android Back button when Room modal is open
  useEffect(() => {
    backInterceptorRef.current = () => {
      if (showRoomModal) {
        audioEngine.pop();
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
      if (!handedOffRef.current && handleRef.current) {
        handleRef.current.leave();
      }
    };
  }, []);

  const handleHeroTap = () => {
    audioEngine.whoosh();
    setSlapPulse((n) => n + 1);
    const quips = [
      'Bring your rarest words!',
      'Ready for a Mythic K.O.!',
      'Chalk up — step to the table!',
      'Common answers? Easy win.'
    ];
    setHeroQuip(quips[Math.floor(Math.random() * quips.length)]);
    window.setTimeout(() => audioEngine.smack(), 320);
    window.setTimeout(() => setHeroQuip(''), 1800);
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
      audioEngine.pop();
    }
  };

  const handleLaunchLiveMatch = () => {
    if (!handleRef.current || !localPeerRef.current) return;
    const opp = peersRef.current.find((p) => p.playerId !== localPeerRef.current!.playerId);
    if (!opp) return;
    const matchSeed = `${handleRef.current.roomCode}-${Date.now().toString(36).slice(-4)}`;
    handleRef.current.sendStartMatch(matchSeed);
    handedOffRef.current = true;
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
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-slate-950/90 via-slate-950/45 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent pointer-events-none" />

      {/* TOP BROADCAST HUD BAR */}
      <header className="relative z-20 px-3.5 pt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenLocker}
          className="glass-hud rounded-2xl px-3 py-1.5 flex items-center gap-2.5 cursor-pointer hover:border-amber-400/60 transition"
        >
          <div
            className="w-9 h-9 rounded-xl border-2 border-amber-400 flex items-center justify-center font-black text-sm text-white shrink-0 shadow-inner"
            style={{ background: `linear-gradient(135deg, ${fighter.badgeBg}, #0f172a)` }}
          >
            {fighter.name.slice(0, 2)}
          </div>
          <div className="text-left leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black tracking-wide text-white">{fighter.name}</span>
              {profile.adFree && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                  VIP
                </span>
              )}
            </div>
            <div className="text-[11px] font-bold text-amber-300 mt-0.5">
              🏆 {profile.wins} K.O.s {profile.dailyStreak > 0 ? `• 🔥${profile.dailyStreak}` : ''}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenStore}
            className="glass-hud rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-black text-amber-300 cursor-pointer hover:border-amber-400/60"
          >
            <span>🪙</span>
            <span className="tabular-nums">{profile.coins}</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            className="glass-hud w-9 h-9 rounded-full flex items-center justify-center text-sm cursor-pointer hover:border-amber-400/60"
            aria-label="Toggle Sound"
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        </div>
      </header>

      {/* CENTER STAGE: TITLE + LIVE 3D ANIME VRM FIGHTER + SIDE ACTION RAIL */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-between px-3.5 py-1">
        {/* Championship Title Banner */}
        <div className="text-center mt-0.5 pointer-events-none">
          <div className="inline-block skew-plate px-3.5 py-0.5 rounded-md bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-500 border border-white/70 shadow-lg">
            <span className="unskew block text-[10px] font-black tracking-[0.2em] text-slate-950 uppercase">
              3D Slap Championship
            </span>
          </div>
          <h1 className="anime-title text-4xl text-white mt-1 leading-none">
            BRAIN <span className="text-amber-400">SLAP!</span>
          </h1>
        </div>

        {/* Right Floating Action Rail */}
        <div className="absolute right-3 top-20 flex flex-col gap-2 z-30">
          <button
            type="button"
            onClick={onOpenLocker}
            className="glass-hud w-13 py-2 rounded-xl flex flex-col items-center gap-0.5 text-white hover:border-amber-400 cursor-pointer transition"
          >
            <span className="text-base leading-none">🥋</span>
            <span className="text-[9px] font-black uppercase tracking-wider">3D Roster</span>
          </button>
          <button
            type="button"
            onClick={onOpenDex}
            className="glass-hud w-13 py-2 rounded-xl flex flex-col items-center gap-0.5 text-white hover:border-cyan-400 cursor-pointer transition"
          >
            <span className="text-base leading-none">📖</span>
            <span className="text-[9px] font-black uppercase tracking-wider">
              Dex {profile.discoveredWords.length}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenStore}
            className="glass-hud w-13 py-2 rounded-xl flex flex-col items-center gap-0.5 text-amber-300 hover:border-amber-400 cursor-pointer transition"
          >
            <span className="text-base leading-none">{profile.adFree ? '⭐' : '🚫'}</span>
            <span className="text-[9px] font-black uppercase tracking-wider">
              {profile.adFree ? 'VIP' : 'No Ads'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onStartDuel({ mode: 'demo' })}
            className="glass-hud w-13 py-2 rounded-xl flex flex-col items-center gap-0.5 text-rose-300 hover:border-rose-400 cursor-pointer transition"
          >
            <span className="text-base leading-none">⚡</span>
            <span className="text-[9px] font-black uppercase tracking-wider">Ult Demo</span>
          </button>
        </div>

        {/* Live 60fps 3D Cel-Shaded Anime Hero */}
        <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-end">
          {heroQuip && (
            <div className="absolute top-2 z-30 slam-in px-3.5 py-1.5 rounded-xl bg-slate-950/90 border border-amber-400 text-xs font-extrabold text-white shadow-lg pointer-events-none">
              &ldquo;{heroQuip}&rdquo;
            </div>
          )}

          <div className="w-full flex-1 min-h-0">
            <LobbyHero3D fighter={fighter} slapPulse={slapPulse} onTap={handleHeroTap} />
          </div>

          <div className="glass-hud rounded-full px-3.5 py-1 mb-1 text-[10px] font-bold text-slate-200 flex items-center gap-1.5 pointer-events-none">
            <span className="text-amber-400">⚡ MYTHIC ULT:</span>
            <span className="text-white font-black uppercase">{ult.name}</span>
          </div>
        </div>
      </div>

      {/* BOTTOM PLAY DOCK */}
      <footer className="relative z-20 px-4 pb-4 space-y-2">
        <button
          type="button"
          onClick={() => onStartDuel({ mode: 'quick' })}
          className="anime-btn-gold w-full py-3.5 rounded-2xl flex items-center justify-center gap-2.5"
        >
          <span className="text-xl">⚡</span>
          <span className="text-lg font-black italic tracking-wide uppercase">
            STEP TO THE SLAP TABLE
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onStartDuel({ mode: 'daily', seed: todaySeed })}
            className="anime-btn-dark py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wide"
          >
            <span>🔥</span>
            <span>Daily {dailyDone ? '✓' : 'Gauntlet'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              setShowRoomModal(true);
            }}
            className="anime-btn-cyan py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wide"
          >
            <span>🌐</span>
            <span>2-Phone Duel</span>
          </button>
        </div>
      </footer>

      {/* 2-PHONE LIVE ROOM / FRIEND CODE MODAL */}
      {showRoomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-hud rounded-2xl max-w-sm w-full p-5 space-y-4 slam-in max-h-[90%] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="anime-title text-xl text-white">🌐 2-Phone Duel</h2>
              <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                {supabaseReady ? 'Realtime Live' : 'Synced Seed'}
              </span>
            </div>

            {liveHandle ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between bg-slate-900/90 p-3 rounded-xl border border-amber-400/40">
                  <span className="text-slate-300">
                    ROOM CODE:{' '}
                    <strong className="font-mono text-base text-amber-300 tracking-widest">
                      {liveHandle.roomCode}
                    </strong>
                  </span>
                  <span className="font-black text-emerald-400">{liveStatus}</span>
                </div>

                <div className="space-y-1.5">
                  {livePeers.map((peer) => (
                    <div
                      key={peer.playerId}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 font-bold"
                    >
                      <span>
                        {peer.name}
                        {peer.playerId === localPeerRef.current?.playerId ? ' (YOU)' : ''}
                      </span>
                      <span className="text-[10px] font-black text-amber-300 uppercase">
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
                      className="anime-btn-gold w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider"
                    >
                      ⚡ START LIVE 1v1 DUEL!!
                    </button>
                  ) : (
                    <div className="text-center font-bold text-slate-300 py-1">
                      Waiting for Host to launch...
                    </div>
                  )
                ) : (
                  <div className="text-center font-semibold text-slate-300 py-1">
                    Tell your friend to enter code <strong className="text-amber-300">{liveHandle.roomCode}</strong>!
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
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
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">YOUR TAG</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value.toUpperCase())}
                      className="w-full text-xs font-black px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">ROOM CODE</label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        maxLength={8}
                        value={friendCode}
                        onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                        className="w-full font-mono uppercase text-xs font-black px-2.5 py-2 rounded-xl bg-slate-900 border border-white/20 text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.pop();
                          setFriendCode(generateFriendCode());
                        }}
                        className="anime-btn-dark px-2.5 rounded-xl text-xs"
                        title="Random code"
                      >
                        🎲
                      </button>
                    </div>
                  </div>
                </div>

                {supabaseReady ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(true)}
                      className="anime-btn-gold py-2.5 rounded-xl text-xs font-black uppercase"
                    >
                      Host Room
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(false)}
                      className="anime-btn-cyan py-2.5 rounded-xl text-xs font-black uppercase"
                    >
                      Join {friendCode}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        onStartDuel({
                          mode: 'friend',
                          seed: friendCode.trim().toUpperCase() || generateFriendCode()
                        })
                      }
                      className="anime-btn-gold w-full py-3 rounded-xl text-xs font-black uppercase tracking-wider"
                    >
                      🤝 Start Synced Seed Duel ({friendCode})
                    </button>
                    <p className="text-[11px] text-slate-400 leading-snug text-center">
                      Both phones get the exact same prompts &amp; twists. Add free Supabase keys in GitHub Secrets for live sync!
                    </p>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowRoomModal(false)}
              className="anime-btn-dark w-full py-2.5 rounded-xl text-xs font-black uppercase"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
