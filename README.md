# ✋ BRAIN SLAP!

**BRAIN SLAP!** is a Sketchbook Ink & Neon Marker rare-answer trivia slap fighter built with **React + TypeScript + Tailwind CSS + Capacitor + Supabase**—ready for both **Android (Google Play)** and **Web**.

> **Core Hook:** The rarer your valid answer, the heavier your slap! Drop a Common word (`DOG`) for a pathetic *pat*—or drop a **Mythic (89+)** word (`OKAPI`, `YUZU`, `THEREMIN`, `SYZYGY`, `NUCKELAVEE`) to trigger a full-screen Tekken/MK-style **MYTHIC ULTIMATE SLAP K.O.!!**

---

## 5 Word Rarity Tiers
| Tier | Score Range | Slap Impact |
| :--- | :---: | :--- |
| **1. Common** | `10 – 29` | Awkward limp-wrist pat (rival mocks you!) |
| **2. Uncommon** | `30 – 52` | Crisp cyan smack |
| **3. Rare** | `53 – 72` | Heavy smack + flying dizzy stars |
| **4. Epic** | `73 – 88` | Blazing orange/crimson Super Slap + heavy hitstop |
| **5. Mythic** | `89 – 99` | Full-screen Tekken/MK Speedline Cut-In + custom Finisher! |

---

## How to Install on Your Android Phone (No Android Studio Needed!)

`npm run build` compiles the web app into `dist/`. To turn it into an installable **Android `.apk`**:

### Easiest Way (Automatic via GitHub Actions)
1. Push this repository to GitHub.
2. Open the **Actions** tab on GitHub → click the latest **Build Android APK** run (powered by `.github/workflows/build-android-apk.yml`).
3. Download **`brain-slap-android-apk`** (`app-debug.apk`), transfer it to your Android phone, and tap to install!

### Local Way (Android Studio / Google Play `.aab`)
```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android   # Build signed .aab for Google Play Console
```

---

## Enabling Live 2-Phone Multiplayer & Crowd Rarity (Free Supabase Tier)

Out of the box, Brain Slap works 100% offline (Quick Duel, Daily Gauntlet, and Synced Friend Codes). To turn on **Live 2-Phone Realtime Rooms** and **Dynamic Crowd-Sourced Rarity**:

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
3. Copy `.env.example` to `.env` and paste your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (also add them as GitHub Repository Secrets if using the GitHub Actions APK builder).
4. Rebuild (`npm run build`)—the **🌐 2-Phone Duel** button will automatically switch to **Realtime Ready**!
