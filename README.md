# ✋ BRAIN SLAP!

**BRAIN SLAP!** is a Sketchbook Ink & Neon Marker rare-answer trivia slap fighter built with **React + TypeScript + Tailwind CSS + Capacitor**—ready for both **Google Play (Android)** and **Instant Web**.

> **Core Hook:** The rarer your valid answer, the heavier your slap! Drop a Common word (`DOG`) for a pathetic *pat*—or drop a Mythic word (`OKAPI`, `YUZU`, `THEREMIN`, `SYZYGY`) to trigger a full-screen Tekken/MK-style **MYTHIC ULTIMATE SLAP K.O.!!**

---

## Features Built
- **Concept H Sketchbook Art Engine (`src/engine/sketchRenderer.ts`):** Ruled paper textures, masking-tape banners, articulated hand-drawn slap rigs, highlighter motion smears, fighting-game hitstop freeze frames, cheek recoil, and flying glasses/hats.
- **4 Unlockable Mythic Ultimates:** *Golden Giga-Slap*, *100-Hand Doodle Rush*, *Red-Marker Eraser*, and *Origami Paper Meteor*.
- **12 Global Categories (~950+ Ranked Answers):** Animals, Fruits, Countries, Musical Instruments, Kitchen Items, Sports, Colors, Jobs, World Cities, Vehicles, Body Parts, and Space—with Levenshtein fuzzy typo tolerance.
- **3 Game Modes:** Quick 150 HP K.O. Duel, Date-Seeded **Daily Gauntlet** (with streak + spoiler-free share card), and **4-Letter Friend Duel Code** (zero-server deterministic matching).
- **Walkable Sketchbook Lobby, Doodle Locker & Rare/Mythic Discovery Dex.**
- **Ethical F2P Monetization Layer (`src/services/monetization.ts`):** Zero mid-round ads; optional rewarded 2× Coins & Category Rerolls + one-time **Ad-Free VIP Pass**.

---

## Quick Start (Web Dev)

```bash
npm install
npm run dev
```

Run tests and production build:
```bash
npm test
npm run build
```

---

## Packaging for Google Play Store (Android via Capacitor)

1. Build the web bundle & add the Android native project:
   ```bash
   npm run build
   npx cap add android
   npx cap sync android
   ```
2. Open in Android Studio to generate a signed Play Store `.aab`:
   ```bash
   npx cap open android
   ```
3. **Production Ads & In-App Purchases:**
   - Install `@capacitor-community/admob` and wire `runRewardedAction` in `src/services/monetization.ts` to `AdMob.showRewardVideoAd()`.
   - Install `@revenuecat/purchases-capacitor` (or Google Play Billing) to unlock the `adFree` flag on one-time purchase.
