import React from 'react';
import type { PlayerProfile } from '../services/storage';

interface DiscoveryDexModalProps {
  profile: PlayerProfile;
  onClose: () => void;
}

export const DiscoveryDexModal: React.FC<DiscoveryDexModalProps> = ({ profile, onClose }) => {
  const sorted = profile.discoveredWords.slice().sort((a, b) => b.power - a.power);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="paper-card rounded-xl max-w-sm w-full p-4 space-y-3 max-h-[85vh] overflow-y-auto pop-slam">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black">📖 Rare &amp; Mythic Dex</h2>
          <span className="text-xs font-black px-2 py-0.5 rounded bg-yellow-300 border-2 border-stone-950">
            {sorted.length} Found
          </span>
        </div>
        <p className="text-xs font-bold text-stone-600">
          Every <strong>Rare (53+)</strong>, <strong>Epic (73+)</strong>, and <strong>Mythic (89+)</strong> word you slap with gets logged in your permanent notebook!
        </p>

        {sorted.length === 0 ? (
          <div className="rounded-lg p-5 text-center border-2 border-dashed border-stone-400 text-xs font-bold text-stone-600">
            No Rare, Epic, or Mythic slaps logged yet! Try dropping words like <strong>OKAPI</strong>,{' '}
            <strong>YUZU</strong>, <strong>THEREMIN</strong>, or <strong>SYZYGY</strong> in a duel.
          </div>
        ) : (
          <div className="space-y-1.5">
            {sorted.map((entry) => (
              <div
                key={`${entry.categoryTitle}-${entry.word}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border-2 border-stone-900 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-black truncate">{entry.word}</div>
                  <div className="text-[11px] font-bold text-stone-500">{entry.categoryTitle}</div>
                </div>
                <span
                  className={`font-black px-2 py-0.5 rounded border border-stone-950 shrink-0 ${
                    entry.tier === 'MYTHIC'
                      ? 'bg-yellow-300 text-stone-950'
                      : entry.tier === 'EPIC'
                      ? 'bg-orange-400 text-stone-950'
                      : 'bg-cyan-200 text-stone-950'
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
          className="sketch-btn highlighter-yellow w-full py-2.5 rounded-lg text-xs font-black"
        >
          CLOSE DEX
        </button>
      </div>
    </div>
  );
};
