import type { FighterPersonality, FighterSkin, UltimateId } from '../data/fighters';
import { audioEngine } from './audioEngine';

export type GruntKind = 'kiai' | 'ult' | 'hurt' | 'smug' | 'dizzy' | 'ko' | 'chalk';
export type ReactionType = 'brush' | 'taunt' | 'stung' | 'dizzy' | 'stagger' | 'ko';

export type VoiceClipKey =
  | 'intro'
  | 'prep'
  | 'slap_light'
  | 'slap_heavy'
  | 'ult_giga'
  | 'ult_flurry'
  | 'ult_eraser'
  | 'ult_meteor'
  | 'react_brush'
  | 'react_taunt'
  | 'react_stung'
  | 'react_dizzy'
  | 'react_stagger'
  | 'react_ko';

export const REACTION_DISPLAY_LINES: Record<FighterPersonality, Record<ReactionType, string>> = {
  ryo: {
    brush: 'Was that a breeze?',
    taunt: 'Hit harder! Not even close!',
    stung: 'Ow! Hey, watch the face!',
    dizzy: 'Whoa, everything is spinning!',
    stagger: 'No way! What power!',
    ko: 'Impossible! What a slap!',
  },
  kira: {
    brush: 'Hehe, that tickled!',
    taunt: 'Is that all? Hit harder!',
    stung: 'Ouch! Hey, that stings!',
    dizzy: "Whoa, I'm seeing stars!",
    stagger: 'No way! That was huge!',
    ko: "No way! I'm out!",
  },
  akira: {
    brush: 'Barely felt it.',
    taunt: 'Not even close! My turn!',
    stung: 'Ugh! Watch the face!',
    dizzy: 'Whoa, hold on—my head!',
    stagger: 'Gah! How strong is that?!',
    ko: 'Impossible! Down for the count!',
  },
};

function getVariantRate(fighter: FighterSkin): number {
  if (fighter.id === 'ryo_blaze') return 0.94;
  if (fighter.id === 'kira_nova') return 1.07;
  if (fighter.id === 'akira_crimson') return 0.95;
  return 1.0;
}

/**
 * Android-native Voiceover Engine powered by pre-bundled neural MP3 clips decoded into
 * Web Audio AudioBuffers (100% offline, works on every Android WebView without broken
 * window.speechSynthesis!), layered with zero-latency formant vocal grunts.
 */
class VoiceEngine {
  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private readonly bufferCache = new Map<string, Promise<AudioBuffer | null>>();

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        this.ensureAudio();
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  private ensureAudio(): AudioContext | null {
    if (!audioEngine.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private loadClip(personality: FighterPersonality, key: VoiceClipKey): Promise<AudioBuffer | null> {
    const url = `/assets/voices/${personality}/${key}.mp3`;
    const existing = this.bufferCache.get(url);
    if (existing) return existing;

    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then(async (ab) => {
        if (!ab) return null;
        const ctx = this.ensureAudio();
        if (!ctx) return null;
        return ctx.decodeAudioData(ab.slice(0));
      })
      .catch(() => null);

    this.bufferCache.set(url, p);
    return p;
  }

  public preloadFighter(fighter: FighterSkin): void {
    const keys: VoiceClipKey[] = [
      'intro',
      'prep',
      'slap_light',
      'slap_heavy',
      'react_brush',
      'react_taunt',
      'react_stung',
      'react_dizzy',
      'react_stagger',
      'react_ko',
    ];
    for (const k of keys) {
      void this.loadClip(fighter.personality, k);
    }
  }

  public stop(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }
  }

  public playClip(
    fighter: FighterSkin,
    key: VoiceClipKey,
    opts?: { interrupt?: boolean; volume?: number }
  ): void {
    if (!audioEngine.enabled) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;

    void this.loadClip(fighter.personality, key).then((buf) => {
      if (!buf || !audioEngine.enabled) return;
      const c = this.ensureAudio();
      if (!c) return;
      if (opts?.interrupt !== false) {
        this.stop();
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = getVariantRate(fighter);

      const gain = c.createGain();
      gain.gain.value = opts?.volume ?? 1.15;

      src.connect(gain);
      gain.connect(c.destination);
      src.onended = () => {
        if (this.activeSource === src) this.activeSource = null;
      };
      this.activeSource = src;
      src.start(0);
    });
  }

  /** Instant formant vocal accent grunt (great for multi-hit flurries & immediate impact punch) */
  public playGrunt(kind: GruntKind, fighter: FighterSkin): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isFem = fighter.voiceGender === 'female';
    const baseF0 = (isFem ? 245 : 132) * (0.7 + fighter.voicePitch * 0.3);

    const configs: Record<
      GruntKind,
      { dur: number; f0Start: number; f0End: number; f1: number; f2: number; vol: number }
    > = {
      kiai:  { dur: 0.14, f0Start: baseF0 * 1.35, f0End: baseF0 * 0.92, f1: 760, f2: 1450, vol: 0.16 },
      ult:   { dur: 0.28, f0Start: baseF0 * 1.5,  f0End: baseF0 * 1.1,  f1: 820, f2: 1580, vol: 0.18 },
      hurt:  { dur: 0.18, f0Start: baseF0 * 1.22, f0End: baseF0 * 0.65, f1: 580, f2: 1120, vol: 0.18 },
      smug:  { dur: 0.11, f0Start: baseF0 * 1.05, f0End: baseF0 * 0.88, f1: 520, f2: 1700, vol: 0.12 },
      dizzy: { dur: 0.24, f0Start: baseF0 * 1.15, f0End: baseF0 * 0.72, f1: 480, f2: 1020, vol: 0.14 },
      ko:    { dur: 0.36, f0Start: baseF0 * 1.4,  f0End: baseF0 * 0.5,  f1: 700, f2: 1180, vol: 0.18 },
      chalk: { dur: 0.09, f0Start: baseF0 * 0.95, f0End: baseF0 * 0.78, f1: 450, f2: 1080, vol: 0.1 },
    };

    const cfg = configs[kind];
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(cfg.f0Start, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, cfg.f0End), now + cfg.dur);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(isFem ? cfg.f1 * 1.15 : cfg.f1, now);
    f1.Q.value = 4.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(cfg.vol, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

    osc.connect(f1);
    f1.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + cfg.dur + 0.02);
  }

  public speakIntro(fighter: FighterSkin): void {
    this.playClip(fighter, 'intro', { interrupt: true, volume: 1.2 });
  }

  public speakPrep(fighter: FighterSkin): void {
    this.playClip(fighter, 'prep', { interrupt: true, volume: 1.15 });
  }

  public speakSlap(fighter: FighterSkin, isHeavy: boolean): void {
    this.playClip(fighter, isHeavy ? 'slap_heavy' : 'slap_light', { interrupt: true, volume: 1.25 });
  }

  public speakUltimate(fighter: FighterSkin, ultId: UltimateId): void {
    const map: Record<UltimateId, VoiceClipKey> = {
      giga: 'ult_giga',
      flurry: 'ult_flurry',
      eraser: 'ult_eraser',
      meteor: 'ult_meteor',
    };
    this.playClip(fighter, map[ultId], { interrupt: true, volume: 1.3 });
  }

  public speakReaction(fighter: FighterSkin, reaction: ReactionType): string {
    const map: Record<ReactionType, VoiceClipKey> = {
      brush: 'react_brush',
      taunt: 'react_taunt',
      stung: 'react_stung',
      dizzy: 'react_dizzy',
      stagger: 'react_stagger',
      ko: 'react_ko',
    };
    this.playClip(fighter, map[reaction], { interrupt: true, volume: 1.25 });
    return REACTION_DISPLAY_LINES[fighter.personality][reaction];
  }

  public speakEmote(fighter: FighterSkin, kind: 'chalk' | 'taunt' | 'combo' | 'victory' | 'stretch'): void {
    const map: Record<typeof kind, VoiceClipKey> = {
      chalk: 'prep',
      taunt: 'intro',
      combo: 'slap_heavy',
      victory: 'react_brush',
      stretch: 'prep',
    };
    this.playClip(fighter, map[kind], { interrupt: true, volume: 1.15 });
  }
}

export const voiceEngine = new VoiceEngine();
