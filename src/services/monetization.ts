/**
 * Ethical Free-to-Play Monetization Layer.
 *
 * Production Google Play wiring:
 * - Swap simulateRewardedAd() with `@capacitor-community/admob` AdMob.showRewardVideoAd()
 * - Swap purchaseAdFreePass() with RevenueCat (`@revenuecat/purchases-capacitor`) or Google Play Billing
 *
 * Design principles:
 * - NEVER show ads mid-round or interrupt typing!
 * - Rewarded ads are 100% player-initiated (2x Match Coins, Category Reroll).
 * - Ad-Free Pass removes all interstitials permanently and makes perks instant.
 */

export interface AdResult {
  completed: boolean;
  wasInstant: boolean;
}

export function runRewardedAction(
  adFree: boolean,
  onProgress: (pct: number) => void
): Promise<AdResult> {
  if (adFree) {
    onProgress(100);
    return Promise.resolve({ completed: true, wasInstant: true });
  }
  return new Promise((resolve) => {
    let pct = 0;
    const iv = window.setInterval(() => {
      pct += 12;
      onProgress(Math.min(100, pct));
      if (pct >= 100) {
        window.clearInterval(iv);
        resolve({ completed: true, wasInstant: false });
      }
    }, 170);
  });
}

/** Only show a post-match interstitial every 3rd match for free users, never on Match 1. */
export function shouldShowPostMatchInterstitial(adFree: boolean, matchesPlayed: number): boolean {
  if (adFree) return false;
  return matchesPlayed >= 2 && matchesPlayed % 3 === 0;
}
