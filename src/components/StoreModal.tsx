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
        ? '⭐ Ad-Free VIP Pass activated (Test preview — ready for Play Billing)!'
        : 'Switched back to Free Ad-Supported tier.'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-hud rounded-2xl max-w-sm w-full p-4 space-y-4 slam-in">
        <div className="flex items-center justify-between gap-2">
          <h2 className="anime-title text-xl text-white">⭐ VIP &amp; Perks</h2>
          <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/50">
            🪙 {profile.coins}
          </span>
        </div>

        {/* One-Time Ad-Free Upgrade */}
        <div className="rounded-xl p-3.5 bg-gradient-to-br from-amber-500/20 to-orange-600/15 border border-amber-400/60 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-amber-300 uppercase">🚫 Ad-Free VIP Pass</span>
            <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950">
              $3.99 Once
            </span>
          </div>
          <ul className="text-xs text-slate-200 space-y-1 list-disc pl-4">
            <li>Permanently removes all post-match interstitial ads</li>
            <li>Instant Category Rerolls &amp; 2× Coin boosts (zero wait)</li>
            <li>Gold <strong className="text-amber-300">VIP</strong> badge in the Hub</li>
          </ul>
          <button
            type="button"
            onClick={handleToggleAdFree}
            className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider ${
              profile.adFree ? 'anime-btn-dark' : 'anime-btn-gold'
            }`}
          >
            {profile.adFree ? '✓ VIP ACTIVE (Tap to Test Free)' : 'UNLOCK AD-FREE VIP (TEST)'}
          </button>
        </div>

        {/* Optional Rewarded Coin Boost */}
        <div className="rounded-xl p-3 bg-slate-900/85 border border-white/15 space-y-2">
          <div className="flex items-center justify-between text-xs font-black">
            <span className="text-white">🎬 Optional Coin Boost</span>
            <span className="text-emerald-400">+🪙 60 Coins</span>
          </div>
          {adProgress !== null ? (
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${adProgress}%` }}
                />
              </div>
              <div className="text-[11px] font-bold text-center text-slate-400">
                Playing optional rewarded ad...
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleRewardedCoins()}
              className="anime-btn-dark w-full py-2.5 rounded-xl text-xs font-black uppercase"
            >
              {profile.adFree ? '⚡ Claim Instant VIP Coins (+60)' : '▶ Watch Short Ad (+60 Coins)'}
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="text-xs font-bold text-center text-emerald-300 bg-emerald-500/15 border border-emerald-400/40 rounded-xl p-2">
            {statusMsg}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="anime-btn-dark w-full py-2.5 rounded-xl text-xs font-black uppercase"
        >
          Close
        </button>
      </div>
    </div>
  );
};
