import React from 'react';
import { getFighterById } from '../data/fighters';
import { getSpriteUrl } from '../engine/spriteLoader';
import type { PlayerProfile } from '../services/storage';

interface TopHudProps {
  profile: PlayerProfile;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenLocker: () => void;
  onOpenDex: () => void;
  onOpenStore: () => void;
}

export const TopHud: React.FC<TopHudProps> = ({
  profile,
  soundOn,
  onToggleSound,
  onOpenLocker,
  onOpenDex,
  onOpenStore
}) => {
  const fighter = getFighterById(profile.fighterId);

  return (
    <header className="paper-card rounded-xl px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-11 h-11 rounded-lg border-2 border-stone-950 overflow-hidden flex items-center justify-center shrink-0"
            style={{ backgroundColor: fighter.shirt }}
          >
            <img
              src={getSpriteUrl(fighter.id, 'idle')}
              alt={fighter.name}
              className="w-11 h-11 object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-black tracking-tight leading-none">BRAIN SLAP!</h1>
              {profile.adFree && (
                <span className="text-[11px] font-black px-1.5 py-0.5 rounded bg-yellow-300 border border-stone-950 leading-none">
                  VIP
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-stone-700 flex items-center gap-2 mt-1 flex-wrap">
              <span>🪙 {profile.coins}</span>
              <span>•</span>
              <span>🥊 {profile.wins} K.O.s</span>
              {profile.dailyStreak > 0 && (
                <>
                  <span>•</span>
                  <span>🔥 {profile.dailyStreak}d</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          className="sketch-btn bg-white text-stone-950 text-xs font-black px-2.5 py-1.5 rounded-lg shrink-0"
          title="Toggle sound effects"
          aria-label="Toggle sound effects"
        >
          {soundOn ? '🔊' : '🔇'}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onOpenLocker}
          className="sketch-btn bg-white text-stone-950 text-xs font-black py-1.5 px-2 rounded-lg"
        >
          ✏️ Locker
        </button>
        <button
          type="button"
          onClick={onOpenDex}
          className="sketch-btn bg-white text-stone-950 text-xs font-black py-1.5 px-2 rounded-lg"
        >
          📖 Dex ({profile.discoveredWords.length})
        </button>
        <button
          type="button"
          onClick={onOpenStore}
          className={`sketch-btn text-xs font-black py-1.5 px-2 rounded-lg ${
            profile.adFree ? 'highlighter-cyan' : 'highlighter-yellow'
          }`}
        >
          {profile.adFree ? '⭐ Ad-Free' : '🚫 No Ads'}
        </button>
      </div>
    </header>
  );
};
