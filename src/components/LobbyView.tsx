import React, { useEffect, useRef, useState } from 'react';
import { FIGHTERS, getFighterById, getUltimateById } from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { generateFriendCode, getTodayDateSeed } from '../engine/answerValidator';
import { drawSketchFighter, drawSketchPaper, drawSpeechBubble } from '../engine/sketchRenderer';
import {
  isSupabaseConfigured,
  joinLiveRoom,
  type LiveRoomHandle,
  type RoomPeer
} from '../services/multiplayer';
import type { PlayerProfile } from '../services/storage';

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
  onStartDuel: (opts: StartDuelOptions) => void;
}

const TABLE_POS = { x: 210, y: 185 };

const LOBBY_QUOTES = [
  'OKAPI hit me for 96!! 💀',
  'Never type DOG 😂',
  '1v1 at the table!',
  'THEREMIN = K.O.!! ⚡',
  'SYZYGY is 99 PWR 🤯',
  'Watch out for High-Fives!'
];

export const LobbyView: React.FC<LobbyViewProps> = ({ profile, onStartDuel }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef({ x: 112, y: 292, tx: 112, ty: 292, emote: '', emoteT: 0 });
  const rivalsRef = useRef([
    { name: 'Riku', fighter: FIGHTERS[1], x: 315, y: 145, tx: 315, ty: 145, chat: 'OKAPI hit me for 96!! 💀', t: 140 },
    { name: 'Zoe', fighter: FIGHTERS[2], x: 92, y: 150, tx: 92, ty: 150, chat: 'Never type DOG 😂', t: 210 },
    { name: 'Kenji', fighter: FIGHTERS[3], x: 312, y: 300, tx: 312, ty: 300, chat: '1v1 at the table!', t: 110 },
    { name: 'Mina', fighter: FIGHTERS[4], x: 210, y: 325, tx: 210, ty: 325, chat: '', t: 170 }
  ]);
  const onStartRef = useRef(onStartDuel);
  onStartRef.current = onStartDuel;

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const [friendCode, setFriendCode] = useState(() => generateFriendCode());
  const [playerName, setPlayerName] = useState('PLAYER');
  const [showRoomPanel, setShowRoomPanel] = useState(false);

  // Live 2-Phone Supabase Room state
  const [liveHandle, setLiveHandle] = useState<LiveRoomHandle | null>(null);
  const [livePeers, setLivePeers] = useState<RoomPeer[]>([]);
  const [liveStatus, setLiveStatus] = useState('');
  const localPeerRef = useRef<RoomPeer | null>(null);
  const peersRef = useRef<RoomPeer[]>([]);
  const handleRef = useRef<LiveRoomHandle | null>(null);
  const handedOffToArenaRef = useRef(false);

  const todaySeed = getTodayDateSeed();
  const dailyDone = profile.lastDailyDate === todaySeed;
  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    return () => {
      if (!handedOffToArenaRef.current && handleRef.current) {
        handleRef.current.leave();
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;
    let triggered = false;

    const render = () => {
      tick++;
      const w = canvas.width;
      const h = canvas.height;
      drawSketchPaper(ctx, w, h, false);

      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(TABLE_POS.x, TABLE_POS.y + 10, 114, 70, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(253, 224, 71, 0.48)';
      ctx.beginPath();
      ctx.ellipse(TABLE_POS.x, TABLE_POS.y + 14, 74, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e7d5b5';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(TABLE_POS.x - 52, TABLE_POS.y - 16, 104, 34, 4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(TABLE_POS.x - 42, TABLE_POS.y + 18);
      ctx.lineTo(TABLE_POS.x - 42, TABLE_POS.y + 42);
      ctx.moveTo(TABLE_POS.x + 42, TABLE_POS.y + 18);
      ctx.lineTo(TABLE_POS.x + 42, TABLE_POS.y + 42);
      ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.font = 'bold 11px "Comic Sans MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('→ SLAP TABLE ←', TABLE_POS.x, TABLE_POS.y + 5);

      const drawList: Array<{ y: number; draw: () => void }> = [];

      rivalsRef.current.forEach((r) => {
        r.t--;
        if (r.t <= 0) {
          r.t = 120 + Math.floor(Math.random() * 170);
          r.tx = 58 + Math.random() * 304;
          r.ty = 105 + Math.random() * 235;
          if (Math.hypot(r.tx - TABLE_POS.x, r.ty - TABLE_POS.y) < 88) r.ty = 320;
          r.chat =
            Math.random() < 0.6
              ? LOBBY_QUOTES[Math.floor(Math.random() * LOBBY_QUOTES.length)]
              : '';
        }
        const dx = r.tx - r.x;
        const dy = r.ty - r.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          r.x += (dx / dist) * 0.95;
          r.y += (dy / dist) * 0.95;
        }
        drawList.push({
          y: r.y,
          draw: () => {
            drawSketchFighter(ctx, {
              x: r.x,
              y: r.y,
              dir: dx >= 0 ? 1 : -1,
              fighter: r.fighter,
              scale: 0.6,
              tick
            });
            drawSpeechBubble(ctx, r.x, r.y - 54, r.chat);
          }
        });
      });

      const p = playerRef.current;
      const pdx = p.tx - p.x;
      const pdy = p.ty - p.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 3) {
        p.x += (pdx / pdist) * 3.1;
        p.y += (pdy / pdist) * 3.1;
      }
      if (p.emoteT > 0) p.emoteT--;
      else p.emote = '';

      if (!triggered && Math.hypot(p.x - TABLE_POS.x, p.y - TABLE_POS.y) < 46) {
        triggered = true;
        p.x = 112;
        p.y = 292;
        p.tx = 112;
        p.ty = 292;
        onStartRef.current({ mode: 'quick' });
        return;
      }

      const activeFighter = getFighterById(profileRef.current.fighterId);
      drawList.push({
        y: p.y,
        draw: () => {
          drawSketchFighter(ctx, {
            x: p.x,
            y: p.y,
            dir: pdx >= -1 ? 1 : -1,
            fighter: activeFighter,
            scale: 0.62,
            tick
          });
          ctx.fillStyle = '#141414';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('YOU', p.x, p.y + 52);
          drawSpeechBubble(ctx, p.x, p.y - 58, p.emote);
        }
      });

      drawList.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    playerRef.current.tx = Math.max(45, Math.min(375, x));
    playerRef.current.ty = Math.max(95, Math.min(340, y));
    audioEngine.pop();
  };

  const triggerEmote = (emoji: string) => {
    playerRef.current.emote = emoji;
    playerRef.current.emoteT = 110;
    audioEngine.pop();
  };

  const handleConnectLiveRoom = (isHost: boolean) => {
    const cleanCode = (isHost ? generateFriendCode() : friendCode).trim().toUpperCase();
    if (!cleanCode) return;
    setFriendCode(cleanCode);

    if (handleRef.current) {
      handleRef.current.leave();
    }

    const peer: RoomPeer = {
      playerId: `p-${Math.random().toString(36).slice(2, 8)}`,
      name: playerName.trim().toUpperCase() || 'PLAYER',
      fighterId: profile.fighterId,
      ultId: profile.ultId,
      isHost
    };
    localPeerRef.current = peer;
    setLiveStatus('Connecting...');

    const room = joinLiveRoom(cleanCode, peer, {
      onPeerUpdate: (peers) => {
        peersRef.current = peers;
        setLivePeers(peers);
      },
      onMatchStart: (seed) => {
        const opp = peersRef.current.find((p) => p.playerId !== peer.playerId);
        if (handleRef.current && opp) {
          handedOffToArenaRef.current = true;
          onStartRef.current({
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
      onStatusChange: (status) => {
        setLiveStatus(status === 'SUBSCRIBED' ? 'LIVE CONNECTED' : status);
      }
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
    handedOffToArenaRef.current = true;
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
    <section className="space-y-3">
      {/* Walkable Sketchbook Hangout Canvas */}
      <div className="relative rounded-xl overflow-hidden paper-card">
        <canvas
          ref={canvasRef}
          width={420}
          height={375}
          onPointerDown={handleCanvasTap}
          className="w-full h-auto block cursor-pointer"
        />
        <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 tape-strip px-3 py-1 rounded text-xs font-black whitespace-nowrap">
          Tap to doodle-walk • Hit the Slap Table to duel!
        </div>
      </div>

      {/* Mode Launcher & Emotes */}
      <div className="paper-card rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-stone-700">
            Lobby Emotes
          </span>
          <div className="flex gap-1.5">
            {['👋', '🤣', '🔥', '💀'].map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => triggerEmote(em)}
                className="sketch-btn bg-white text-sm px-2.5 py-1 rounded-lg"
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        {/* Primary Play CTA */}
        <button
          type="button"
          onClick={() => onStartDuel({ mode: 'quick' })}
          className="sketch-btn highlighter-yellow w-full py-3 rounded-xl font-black text-sm tracking-wide"
        >
          ✋ QUICK SLAP DUEL!! (150 HP K.O.)
        </button>

        {/* Daily Gauntlet + Live 2-Phone / Friend Code */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onStartDuel({ mode: 'daily', seed: todaySeed })}
            className="sketch-btn bg-white text-stone-950 py-2.5 px-2 rounded-xl text-xs font-black"
          >
            🔥 Daily Gauntlet {dailyDone ? '✓' : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              setShowRoomPanel((v) => !v);
            }}
            className="sketch-btn highlighter-cyan py-2.5 px-2 rounded-xl text-xs font-black"
          >
            🌐 2-Phone Duel
          </button>
        </div>

        {/* 2-Phone Multiplayer & Friend Seed Panel */}
        {showRoomPanel && (
          <div className="rounded-lg p-3 bg-yellow-50 border-2 border-stone-950 space-y-2.5 pop-slam">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase">🌐 2-Phone Multiplayer Room</span>
              <span className="text-[11px] font-black px-1.5 py-0.5 rounded bg-white border border-stone-900">
                {supabaseReady ? 'Realtime Ready' : 'Offline Seed Mode'}
              </span>
            </div>

            {liveHandle ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-white p-2 rounded-lg border-2 border-stone-950">
                  <span>
                    Room Code: <strong className="font-mono text-sm">{liveHandle.roomCode}</strong>
                  </span>
                  <span className="font-black text-emerald-700">{liveStatus}</span>
                </div>
                <div className="space-y-1">
                  {livePeers.map((peer) => (
                    <div
                      key={peer.playerId}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white border border-stone-900 font-bold"
                    >
                      <span>
                        {getFighterById(peer.fighterId).icon} {peer.name}
                        {peer.playerId === localPeerRef.current?.playerId ? ' (YOU)' : ''}
                      </span>
                      <span className="text-[11px] uppercase">{peer.isHost ? 'HOST' : 'GUEST'}</span>
                    </div>
                  ))}
                </div>
                {opponentInRoom ? (
                  localPeerRef.current?.isHost ? (
                    <button
                      type="button"
                      onClick={handleLaunchLiveMatch}
                      className="sketch-btn highlighter-yellow w-full py-2.5 rounded-lg font-black text-xs"
                    >
                      ⚡ START LIVE 1v1 SLAP DUEL!!
                    </button>
                  ) : (
                    <div className="text-center font-black text-stone-700 py-1">
                      Waiting for Host to start the duel...
                    </div>
                  )
                ) : (
                  <div className="text-center font-bold text-stone-600 py-1">
                    Share code <strong>{liveHandle.roomCode}</strong> with a friend to join!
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
                  className="w-full text-xs font-black underline text-stone-600 cursor-pointer"
                >
                  Leave Room
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={10}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value.toUpperCase())}
                    placeholder="Your Name"
                    className="w-28 text-xs font-black px-2 py-1.5 rounded-lg border-2 border-stone-950 bg-white"
                  />
                  <input
                    type="text"
                    maxLength={8}
                    value={friendCode}
                    onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                    placeholder="CODE"
                    className="flex-1 min-w-0 font-mono uppercase text-xs font-black px-2 py-1.5 rounded-lg border-2 border-stone-950 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      setFriendCode(generateFriendCode());
                    }}
                    className="sketch-btn bg-white text-xs font-black px-2.5 py-1.5 rounded-lg"
                    title="Random code"
                  >
                    🎲
                  </button>
                </div>

                {supabaseReady ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(true)}
                      className="sketch-btn highlighter-yellow py-2 rounded-lg text-xs font-black"
                    >
                      Host Live Room
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConnectLiveRoom(false)}
                      className="sketch-btn bg-white py-2 rounded-lg text-xs font-black"
                    >
                      Join {friendCode}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onStartDuel({
                          mode: 'friend',
                          seed: friendCode.trim().toUpperCase() || generateFriendCode()
                        })
                      }
                      className="sketch-btn highlighter-yellow w-full py-2 rounded-lg text-xs font-black"
                    >
                      🤝 Start Synced Seed Duel ({friendCode})
                    </button>
                    <p className="text-[11px] font-bold text-stone-600 leading-snug">
                      Tip: Add free Supabase keys in <code>.env</code> (see README) to unlock real-time 2-phone rooms &amp; crowd-sourced rarity!
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between text-xs font-bold text-stone-700 pt-0.5">
          <span>
            Active Ult:{' '}
            <strong className="text-stone-950">{getUltimateById(profile.ultId).name}</strong>
          </span>
          <button
            type="button"
            onClick={() => onStartDuel({ mode: 'demo' })}
            className="underline font-black text-red-600 cursor-pointer"
          >
            ▶ Preview Mythic Ult!
          </button>
        </div>
      </div>
    </section>
  );
};
