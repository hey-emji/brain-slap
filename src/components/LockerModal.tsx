import React from 'react';
import { FIGHTERS, ULTIMATES, type UltimateId } from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { getSpriteUrl } from '../engine/spriteLoader';
import type { PlayerProfile } from '../services/storage';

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
      audioEngine.paperFlip();
      onUpdateProfile((prev) => ({ ...prev, ultId: id }));
    } else if (profile.coins >= price) {
      audioEngine.koBell();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedUlts: [...prev.ownedUlts, id],
        ultId: id
      }));
    } else {
      audioEngine.pat();
    }
  };

  const handleSelectFighter = (id: string, price: number) => {
    if (profile.ownedFighters.includes(id)) {
      audioEngine.paperFlip();
      onUpdateProfile((prev) => ({ ...prev, fighterId: id }));
    } else if (profile.coins >= price) {
      audioEngine.koBell();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedFighters: [...prev.ownedFighters, id],
        fighterId: id
      }));
    } else {
      audioEngine.pat();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-hud rounded-2xl max-w-sm w-full p-4 space-y-4 max-h-[88dvh] overflow-y-auto slam-in">
        <div className="flex items-center justify-between gap-2">
          <h2 className="anime-title text-xl text-white">🥋 Fighter Roster</h2>
          <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/50">
            🪙 {profile.coins}
          </span>
        </div>

        {/* Fighters Grid */}
        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            HD Anime Fighters (Cosmetic Only)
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
                  className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 transition cursor-pointer ${
                    equipped
                      ? 'bg-amber-400/20 border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                      : 'bg-slate-900/80 border-white/15 hover:border-white/35'
                  }`}
                >
                  <img
                    src={getSpriteUrl(f.id, 'idle')}
                    alt={f.name}
                    className="w-16 h-16 object-contain"
                  />
                  <div className="text-[11px] font-black text-white leading-tight">{f.name}</div>
                  <div
                    className={`text-[10px] font-black uppercase ${
                      equipped ? 'text-amber-300' : owned ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {equipped ? 'ACTIVE' : owned ? 'SELECT' : `🪙 ${f.price}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mythic Ultimates */}
        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            Mythic Ultimates (Triggered at 89+ PWR)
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
                  className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-2 transition cursor-pointer ${
                    equipped
                      ? 'bg-amber-400/20 border-amber-400'
                      : 'bg-slate-900/80 border-white/15 hover:border-white/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white">{u.name}</div>
                    <div className="text-[11px] text-slate-400 leading-snug">{u.desc}</div>
                  </div>
                  <span
                    className={`text-[11px] font-black shrink-0 ${
                      equipped ? 'text-amber-300' : owned ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {equipped ? 'ON' : owned ? 'EQUIP' : `🪙 ${u.price}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="anime-btn-gold w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider"
        >
          Done
        </button>
      </div>
    </div>
  );
};
