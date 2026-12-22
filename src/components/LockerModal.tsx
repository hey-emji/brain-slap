import React, { useState } from 'react';
import {
  FIGHTERS,
  ULTIMATES,
  getFighterById,
  getUltimateById,
  type FighterSkin,
  type UltimateId,
} from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { voiceEngine } from '../engine/voiceEngine';
import type { PlayerProfile } from '../services/storage';
import { BoltIcon, CoinIcon, RosterIcon, SoundOnIcon } from './GameIcons';

interface LockerModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onClose: () => void;
}

const FIGHTER_STATS: Record<string, { power: number; speed: number; style: string }> = {
  ryo:           { power: 86, speed: 80, style: 'Heavy Forehand' },
  kira:          { power: 78, speed: 95, style: 'Lightning Backhand' },
  akira:         { power: 90, speed: 84, style: 'Spinning Tornado' },
  ryo_blaze:     { power: 92, speed: 86, style: 'Frost Counter-Slap' },
  kira_nova:     { power: 84, speed: 98, style: 'Starlight Flurry' },
  akira_crimson: { power: 98, speed: 90, style: 'Crimson Overdrive' },
};

export const LockerModal: React.FC<LockerModalProps> = ({
  profile,
  onUpdateProfile,
  onClose
}) => {
  const [previewId, setPreviewId] = useState<string>(profile.fighterId);
  const previewFighter: FighterSkin = getFighterById(previewId);
  const equippedUlt = getUltimateById(profile.ultId);
  const stats = FIGHTER_STATS[previewFighter.id] ?? FIGHTER_STATS.ryo;

  const isPreviewOwned = profile.ownedFighters.includes(previewFighter.id);
  const isPreviewEquipped = profile.fighterId === previewFighter.id;

  const handleSelectUlt = (id: UltimateId, price: number) => {
    if (profile.ownedUlts.includes(id)) {
      audioEngine.pop();
      voiceEngine.speakUltimate(previewFighter, id);
      onUpdateProfile((prev) => ({ ...prev, ultId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      voiceEngine.speakUltimate(previewFighter, id);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedUlts: [...prev.ownedUlts, id],
        ultId: id
      }));
    } else {
      audioEngine.back();
    }
  };

  const handleInspectFighter = (f: FighterSkin) => {
    audioEngine.pop();
    setPreviewId(f.id);
    voiceEngine.speakIntro(f);
    // If already owned, equip immediately on tap for snappy UX
    if (profile.ownedFighters.includes(f.id)) {
      onUpdateProfile((prev) => ({ ...prev, fighterId: f.id }));
    }
  };

  const handleUnlockOrEquipPreview = () => {
    if (isPreviewOwned) {
      audioEngine.confirm();
      onUpdateProfile((prev) => ({ ...prev, fighterId: previewFighter.id }));
    } else if (profile.coins >= previewFighter.price) {
      audioEngine.confirm();
      voiceEngine.speakIntro(previewFighter);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - previewFighter.price,
        ownedFighters: [...prev.ownedFighters, previewFighter.id],
        fighterId: previewFighter.id
      }));
    } else {
      audioEngine.back();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-3.5">
      <div className="broadcast-plate chamfer-md max-w-sm w-full p-4 space-y-3.5 max-h-[90dvh] overflow-y-auto slam-in">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RosterIcon className="w-5 h-5 text-amber-400" />
            <h2 className="anime-title text-xl text-white">Fighters &amp; Profiles</h2>
          </div>
          <span className="broadcast-plate chamfer-sm px-2.5 py-1 text-xs font-bold text-amber-300 border-amber-400/50 inline-flex items-center gap-1">
            <CoinIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="tabular-nums">{profile.coins}</span>
          </span>
        </div>

        {/* CHARACTER PROFILE PREVIEW CARD (Moved clutter from Home into here!) */}
        <div className="bg-slate-950/90 border-2 border-amber-400/45 chamfer-sm p-3 space-y-2.5">
          <div className="flex items-center gap-3">
            <div
              className="w-20 h-20 chamfer-sm overflow-hidden border-2 shrink-0"
              style={{ borderColor: previewFighter.accent }}
            >
              <img
                src={previewFighter.portraitUrl}
                alt={previewFighter.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <div className="font-display italic text-lg text-white leading-none truncate">
                  {previewFighter.name}
                </div>
                <button
                  type="button"
                  onClick={() => voiceEngine.speakIntro(previewFighter)}
                  className="px-2 py-0.5 bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer hover:bg-cyan-500/30"
                  title="Play Voice Line"
                >
                  <SoundOnIcon className="w-3 h-3" />
                  <span>Voice</span>
                </button>
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: previewFighter.accent }}>
                {previewFighter.title} · {stats.style}
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                &ldquo;{previewFighter.tagline}&rdquo;
              </p>

              {/* Compact Power / Speed bars */}
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div>
                  <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
                    <span>Power</span>
                    <span className="text-amber-300">{stats.power}</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 overflow-hidden mt-0.5">
                    <div className="h-full bg-amber-400" style={{ width: `${stats.power}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
                    <span>Speed</span>
                    <span className="text-cyan-300">{stats.speed}</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 overflow-hidden mt-0.5">
                    <div className="h-full bg-cyan-400" style={{ width: `${stats.speed}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300 inline-flex items-center gap-1 min-w-0 truncate">
              <BoltIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-amber-300 shrink-0">Finisher:</span>
              <span className="text-white truncate">{equippedUlt.name}</span>
            </div>

            {!isPreviewEquipped && (
              <button
                type="button"
                onClick={handleUnlockOrEquipPreview}
                className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                  isPreviewOwned
                    ? 'arcade-btn-volt'
                    : profile.coins >= previewFighter.price
                    ? 'arcade-btn-strike'
                    : 'bg-slate-800 text-slate-400 border border-white/15'
                }`}
              >
                {isPreviewOwned ? (
                  'EQUIP'
                ) : (
                  <>
                    <CoinIcon className="w-3 h-3" />
                    <span>BUY {previewFighter.price}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Fighters Grid */}
        <div className="grid grid-cols-3 gap-2">
          {FIGHTERS.map((f) => {
            const owned = profile.ownedFighters.includes(f.id);
            const equipped = profile.fighterId === f.id;
            const inspecting = previewId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => handleInspectFighter(f)}
                className={`p-1.5 chamfer-sm border-2 text-center flex flex-col items-center gap-1 transition cursor-pointer ${
                  inspecting
                    ? 'bg-amber-400/20 border-amber-400 shadow-[0_0_14px_rgba(255,196,0,0.3)]'
                    : 'bg-slate-950/85 border-white/15 hover:border-white/40'
                }`}
              >
                <div
                  className="w-full aspect-square chamfer-sm overflow-hidden border"
                  style={{ borderColor: inspecting ? '#ffc400' : `${f.accent}66` }}
                >
                  <img
                    src={f.portraitUrl}
                    alt={f.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="font-display italic text-[11px] text-white leading-tight mt-0.5">
                  {f.name}
                </div>
                <div
                  className={`text-[9px] font-bold uppercase tracking-wider inline-flex items-center gap-0.5 ${
                    equipped ? 'text-amber-300' : owned ? 'text-cyan-300' : 'text-rose-400'
                  }`}
                >
                  {equipped ? 'ACTIVE' : owned ? 'OWNED' : <><CoinIcon className="w-2.5 h-2.5" />{f.price}</>}
                </div>
              </button>
            );
          })}
        </div>

        {/* Special K.O. Finishers */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 inline-flex items-center gap-1">
            <BoltIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Special K.O. Finishers</span>
          </div>
          <div className="space-y-1.5">
            {ULTIMATES.map((u) => {
              const owned = profile.ownedUlts.includes(u.id);
              const equipped = profile.ultId === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleSelectUlt(u.id, u.price)}
                  className={`w-full text-left p-2.5 chamfer-sm border-2 flex items-center justify-between gap-2 transition cursor-pointer ${
                    equipped
                      ? 'bg-amber-400/18 border-amber-400'
                      : 'bg-slate-950/85 border-white/15 hover:border-white/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-xs text-white">{u.name}</div>
                    <div className="text-[11px] text-slate-400 leading-snug">{u.desc}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-0.5 ${
                      equipped ? 'text-amber-300' : owned ? 'text-cyan-300' : 'text-rose-400'
                    }`}
                  >
                    {equipped ? 'ON' : owned ? 'EQUIP' : <><CoinIcon className="w-3 h-3" />{u.price}</>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.back();
            onClose();
          }}
          className="arcade-btn-strike w-full py-2.5 text-xs"
        >
          Done
        </button>
      </div>
    </div>
  );
};
