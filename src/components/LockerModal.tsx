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
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="paper-card rounded-xl max-w-sm w-full p-4 space-y-3.5 max-h-[88vh] overflow-y-auto pop-slam">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black">✏️ Doodle Locker</h2>
          <span className="text-xs font-black px-2 py-0.5 rounded bg-yellow-300 border-2 border-stone-950">
            🪙 {profile.coins}
          </span>
        </div>
        <p className="text-xs font-bold text-stone-600">
          100% cosmetic (zero pay-to-win). Earn coins from K.O. duels to unlock illustrated fighters &amp; Mythic Ultimates!
        </p>

        <div className="space-y-1.5">
          <div className="text-xs font-black uppercase text-stone-700">
            Mythic Ultimate Finishers (89+ PWR)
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
                  className={`sketch-btn w-full text-left p-2.5 rounded-lg flex items-center justify-between gap-2 ${
                    equipped ? 'highlighter-yellow' : 'bg-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black">{u.name}</div>
                    <div className="text-xs font-bold text-stone-600 leading-snug">{u.desc}</div>
                  </div>
                  <span className="text-xs font-black shrink-0">
                    {equipped ? 'ACTIVE' : owned ? 'EQUIP' : `🪙 ${u.price}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-black uppercase text-stone-700">Sketchbook Fighters</div>
          <div className="grid grid-cols-3 gap-2">
            {FIGHTERS.map((f) => {
              const owned = profile.ownedFighters.includes(f.id);
              const equipped = profile.fighterId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleSelectFighter(f.id, f.price)}
                  className={`sketch-btn p-2 rounded-lg text-center space-y-1 flex flex-col items-center ${
                    equipped ? 'highlighter-yellow' : 'bg-white'
                  }`}
                >
                  <img
                    src={getSpriteUrl(f.id, 'idle')}
                    alt={f.name}
                    className="w-14 h-14 object-contain"
                  />
                  <div className="text-xs font-black leading-tight">{f.name}</div>
                  <div
                    className={`text-xs font-black ${
                      owned ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {equipped ? 'ON' : owned ? 'WEAR' : `🪙 ${f.price}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="sketch-btn highlighter-yellow w-full py-2.5 rounded-lg text-xs font-black"
        >
          DONE
        </button>
      </div>
    </div>
  );
};
