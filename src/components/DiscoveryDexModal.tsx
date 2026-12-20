import React from 'react';
import type { PlayerProfile } from '../services/storage';

interface DiscoveryDexModalProps {
  profile: PlayerProfile;
  onClose: () => void;
}

export const DiscoveryDexModal: React.FC<DiscoveryDexModalProps> = ({ profile, onClose }) => {
  const sorted = profile.discoveredWords.slice().sort((a, b) => b.power - a.power);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-hud rounded-2xl max-w-sm w-full p-4 space-y-3.5 max-h-[85dvh] overflow-y-auto slam-in">
        <div className="flex items-center justify-between gap-2">
          <h2 className="anime-title text-xl text-white">📖 Rare Word Dex</h2>
          <span className="text-xs font-black px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-400/50">
            {sorted.length} Found
          </span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Every <strong className="text-sky-300">Rare (53+)</strong>,{' '}
          <strong className="text-orange-300">Epic (73+)</strong>, and{' '}
          <strong className="text-amber-300">Mythic (89+)</strong> word you land in battle is archived here.
        </p>

        {sorted.length === 0 ? (
          <div className="rounded-xl p-5 text-center border border-dashed border-white/20 bg-slate-900/60 text-xs text-slate-300">
            No high-tier slaps archived yet! Try words like{' '}
            <strong className="text-amber-300">OKAPI</strong>,{' '}
            <strong className="text-amber-300">YUZU</strong>,{' '}
            <strong className="text-amber-300">THEREMIN</strong>, or{' '}
            <strong className="text-amber-300">SYZYGY</strong>!
          </div>
        ) : (
          <div className="space-y-1.5">
            {sorted.map((entry) => (
              <div
                key={`${entry.categoryTitle}-${entry.word}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/85 border border-white/15 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-black text-white truncate">{entry.word}</div>
                  <div className="text-[11px] text-slate-400">{entry.categoryTitle}</div>
                </div>
                <span
                  className={`font-black px-2 py-0.5 rounded-lg text-[11px] shrink-0 ${
                    entry.tier === 'MYTHIC'
                      ? 'bg-amber-400 text-slate-950'
                      : entry.tier === 'EPIC'
                      ? 'bg-rose-500 text-white'
                      : 'bg-sky-400 text-slate-950'
                  }`}
                >
                  {entry.tier} {entry.power}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="anime-btn-gold w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider"
        >
          Close Dex
        </button>
      </div>
    </div>
  );
};
