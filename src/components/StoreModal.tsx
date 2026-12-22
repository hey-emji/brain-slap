import React, { useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { runRewardedAction } from '../services/monetization';
import type { PlayerProfile } from '../services/storage';
import { CoinIcon, CrownIcon } from './GameIcons';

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
      setStatusMsg(res.wasInstant ? 'VIP Instant Bonus: +60 Coins!' : 'Rewarded Boost Complete: +60 Coins!');
    }
  };

  const handleToggleAdFree = () => {
    audioEngine.confirm();
    onUpdateProfile((prev) => ({ ...prev, adFree: !prev.adFree }));
    setStatusMsg(
      !profile.adFree
        ? 'Ad-Free VIP Pass activated (Preview — ready for Play Billing).'
        : 'Switched back to Free Ad-Supported tier.'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="broadcast-plate chamfer-md max-w-sm w-full p-4 space-y-4 slam-in">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CrownIcon className="w-5 h-5 text-amber-400" />
            <h2 className="anime-title text-xl text-white">VIP &amp; Perks</h2>
          </div>
          <span className="broadcast-plate chamfer-sm px-2.5 py-1 text-xs font-bold text-amber-300 border-amber-400/50 inline-flex items-center gap-1">
            <CoinIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="tabular-nums">{profile.coins}</span>
          </span>
        </div>

        {/* One-Time Ad-Free Upgrade */}
        <div className="p-3.5 chamfer-sm bg-gradient-to-br from-amber-500/20 to-orange-600/15 border-2 border-amber-400/65 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display italic text-sm text-amber-300 uppercase">
              Ad-Free VIP Pass
            </span>
            <span className="text-xs font-bold px-2 py-0.5 bg-amber-400 text-slate-950">
              $3.99 ONCE
            </span>
          </div>
          <ul className="text-xs text-slate-200 space-y-1 list-disc pl-4">
            <li>Permanently removes all post-match interstitial ads</li>
            <li>Instant Category Rerolls &amp; 2x Coin boosts (zero wait)</li>
            <li>Gold <strong className="text-amber-300">VIP</strong> badge in the Hub</li>
          </ul>
          <button
            type="button"
            onClick={handleToggleAdFree}
            className={`w-full py-2.5 text-xs ${
              profile.adFree ? 'arcade-btn-steel' : 'arcade-btn-strike'
            }`}
          >
            {profile.adFree ? 'VIP ACTIVE (TAP TO TEST FREE)' : 'UNLOCK AD-FREE VIP (TEST)'}
          </button>
        </div>

        {/* Optional Rewarded Coin Boost */}
        <div className="p-3 chamfer-sm bg-slate-950/85 border border-white/15 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-white uppercase tracking-wider">Optional Coin Boost</span>
            <span className="text-cyan-300 inline-flex items-center gap-1">
              <CoinIcon className="w-3.5 h-3.5" />+60
            </span>
          </div>
          {adProgress !== null ? (
            <div className="space-y-1">
              <div className="h-2 bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${adProgress}%` }}
                />
              </div>
              <div className="text-[11px] font-bold text-center text-slate-400">
                Playing optional rewarded boost...
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleRewardedCoins()}
              className="arcade-btn-volt w-full py-2.5 text-xs"
            >
              {profile.adFree ? 'CLAIM INSTANT VIP COINS (+60)' : 'WATCH SHORT AD (+60 COINS)'}
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="text-xs font-bold text-center text-emerald-300 bg-emerald-500/15 border border-emerald-400/40 p-2">
            {statusMsg}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            audioEngine.back();
            onClose();
          }}
          className="arcade-btn-steel w-full py-2.5 text-xs"
        >
          Close
        </button>
      </div>
    </div>
  );
};
