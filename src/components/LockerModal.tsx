import React from 'react';
import { FIGHTERS, ULTIMATES, type UltimateId } from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { voiceEngine } from '../engine/voiceEngine';
import type { PlayerProfile } from '../services/storage';
import { BoltIcon, CoinIcon, RosterIcon } from './GameIcons';

interface LockerModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onClose: () => void;
}

export const LockerModal: React.FC<LockerModalProps> = ({
  profile,
  onUpdateProfile,
  onClose
}) => {
  const handleSelectUlt = (id: UltimateId, price: number) => {
    if (profile.ownedUlts.includes(id)) {
      audioEngine.pop();
      onUpdateProfile((prev) => ({ ...prev, ultId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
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

  const handleSelectFighter = (id: string, price: number) => {
    const picked = FIGHTERS.find((f) => f.id === id);
    if (profile.ownedFighters.includes(id)) {
      audioEngine.pop();
      if (picked) voiceEngine.speakIntro(picked);
      onUpdateProfile((prev) => ({ ...prev, fighterId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      if (picked) voiceEngine.speakIntro(picked);
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedFighters: [...prev.ownedFighters, id],
        fighterId: id
      }));
    } else {
      audioEngine.back();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="broadcast-plate chamfer-md max-w-sm w-full p-4 space-y-4 max-h-[88dvh] overflow-y-auto slam-in">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RosterIcon className="w-5 h-5 text-amber-400" />
            <h2 className="anime-title text-xl text-white">3D Fighter Roster</h2>
          </div>
          <span className="broadcast-plate chamfer-sm px-2.5 py-1 text-xs font-bold text-amber-300 border-amber-400/50 inline-flex items-center gap-1">
            <CoinIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="tabular-nums">{profile.coins}</span>
          </span>
        </div>

        {/* Fighters Grid */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
            Select Fighter (Unique Voice &amp; Stance)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FIGHTERS.map((f) => {
              const owned = profile.ownedFighters.includes(f.id);
              const equipped = profile.fighterId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleSelectFighter(f.id, f.price)}
                  className={`p-1.5 chamfer-sm border-2 text-center flex flex-col items-center gap-1 transition cursor-pointer ${
                    equipped
                      ? 'bg-amber-400/18 border-amber-400 shadow-[0_0_16px_rgba(255,196,0,0.3)]'
                      : 'bg-slate-950/85 border-white/15 hover:border-white/40'
                  }`}
                >
                  <div
                    className="w-full aspect-square chamfer-sm overflow-hidden border"
                    style={{ borderColor: equipped ? '#ffc400' : `${f.accent}66` }}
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
                    className={`text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-0.5 ${
                      equipped ? 'text-amber-300' : owned ? 'text-cyan-300' : 'text-rose-400'
                    }`}
                  >
                    {equipped ? 'ACTIVE' : owned ? 'SELECT' : <><CoinIcon className="w-3 h-3" />{f.price}</>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mythic Ultimates */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 inline-flex items-center gap-1">
            <BoltIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Mythic Ultimates (89+ PWR)</span>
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
