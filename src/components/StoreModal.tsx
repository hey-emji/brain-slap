import React, { useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { runRewardedAction } from '../services/monetization';
import type { PlayerProfile } from '../services/storage';

interface StoreModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onClose: () => void;
}

export const StoreModal: React.FC<StoreModalProps> = ({
  profile,
  onUpdateProfile,
  onClose
}) => {
  const [adProgress, setAdProgress] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const handleRewardedCoins = async () => {
    if (adProgress !== null) return;
    setStatusMsg('');
    setAdProgress(0);
    const res = await runRewardedAction(profile.adFree, (pct) => setAdProgress(pct));
    setAdProgress(null);
    if (res.completed) {
      audioEngine.koBell();
      onUpdateProfile((prev) => ({ ...prev, coins: prev.coins + 60 }));
      setStatusMsg(res.wasInstant ? '⚡ VIP Instant Bonus: +🪙 60!' : '🎉 Rewarded Ad Complete: +🪙 60!');
    }
  };

  const handleToggleAdFree = () => {
    audioEngine.koBell();
    onUpdateProfile((prev) => ({ ...prev, adFree: !prev.adFree }));
    setStatusMsg(
      !profile.adFree
        ? '⭐ Ad-Free VIP Pass activated (Prototype preview — wire to Google Play Billing in prod)!'
        : 'Returned to Free Ad-Supported tier.'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="paper-card rounded-xl max-w-sm w-full p-4 space-y-3.5 pop-slam">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black">⭐ Ad-Free &amp; Perks</h2>
          <span className="text-xs font-black px-2 py-0.5 rounded bg-yellow-300 border-2 border-stone-950">
            🪙 {profile.coins}
          </span>
        </div>

        {/* One-Time Ad-Free Upgrade Card */}
        <div className="rounded-xl p-3.5 bg-yellow-100 border-2 border-stone-950 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black">🚫 Ad-Free VIP Pass</span>
            <span className="text-xs font-black px-2 py-0.5 rounded bg-white border-2 border-stone-950">
              $3.99 One-Time
            </span>
          </div>
          <ul className="text-xs font-bold text-stone-700 space-y-1 list-disc pl-4">
            <li>Permanently removes all post-match interstitial ads</li>
            <li>Instant Category Rerolls &amp; 2× Coin boosts with zero video wait</li>
            <li>Gold <strong>VIP</strong> badge in Sketchbook Lobby</li>
          </ul>
          <button
            type="button"
            onClick={handleToggleAdFree}
            className={`sketch-btn w-full py-2.5 rounded-lg text-xs font-black ${
              profile.adFree ? 'bg-white text-stone-950' : 'highlighter-yellow'
            }`}
          >
            {profile.adFree ? '✓ VIP ACTIVE (Tap to Test Free Mode)' : 'UNLOCK AD-FREE VIP (TEST)'}
          </button>
        </div>

        {/* Ethical Rewarded Ad Coin Drop */}
        <div className="rounded-xl p-3 bg-white border-2 border-stone-950 space-y-2">
          <div className="flex items-center justify-between text-xs font-black">
            <span>🎬 Optional Coin Boost</span>
            <span className="text-emerald-700">+🪙 60 Coins</span>
          </div>
          {adProgress !== null ? (
            <div className="space-y-1">
              <div className="h-2.5 rounded-full bg-stone-200 border border-stone-950 overflow-hidden">
                <div
                  className="h-full bg-yellow-400 transition-all duration-150"
                  style={{ width: `${adProgress}%` }}
                />
              </div>
              <div className="text-xs font-bold text-center text-stone-600">
                Playing optional rewarded ad...
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleRewardedCoins()}
              className="sketch-btn bg-stone-100 w-full py-2 rounded-lg text-xs font-black"
            >
              {profile.adFree ? '⚡ Claim Instant VIP Coins (+60)' : '▶ Watch Short Ad for +60 Coins'}
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="text-xs font-black text-center text-emerald-800 bg-emerald-100 border-2 border-emerald-700 rounded-lg p-2">
            {statusMsg}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="sketch-btn bg-white w-full py-2.5 rounded-lg text-xs font-black"
        >
          CLOSE
        </button>
      </div>
    </div>
  );
};
