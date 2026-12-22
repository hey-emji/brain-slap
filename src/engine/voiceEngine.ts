import { pickVoicePack, type VoicePackId } from '../data/avatar';
import type { FighterSkin, UltimateId } from '../data/fighters';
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

export type VoiceTarget = VoicePackId | FighterSkin;

function resolveVoiceId(target: VoiceTarget): VoicePackId {
  if (typeof target === 'string') return target;
  return (target.id as VoicePackId) ?? 'ryo';
}

export const REACTION_DISPLAY_LINES: Record<string, Record<ReactionType, string>> = {
  ryo: {
    brush: 'Weak form. Barely felt it.',
    taunt: 'Put your weight into it!',
    stung: 'Hmph... solid strike.',
    dizzy: 'Whoa... my balance is slipping!',
    stagger: 'Stronger than I expected!',
    ko: 'Well struck... you win this round.',
  },
  kira: {
    brush: 'Hehe, did that tickle?!',
    taunt: 'Hit way harder than that!',
    stung: 'Ow! Hey, no fair, that stings!',
    dizzy: 'Whoa! Stars everywhere!',
    stagger: 'Whoa, no way! That was huge!',
    ko: 'Nooo! Okay, you got me!',
  },
  akira: {
    brush: 'Seriously? Was that a breeze?',
    taunt: 'Hit me like you mean it!',
    stung: 'Ugh! Hey, watch the face!',
    dizzy: 'Whoa—why is the floor moving?!',
    stagger: 'Gah! Not bad at all!',
    ko: "Tch... next time you're mine!",
  },
  ryo_blaze: {
    brush: 'Predictable. Barely a scratch.',
    taunt: 'Maximum output? Try harder.',
    stung: 'Hmph. An unexpected variable.',
    dizzy: 'Miscalculated... equilibrium lost!',
    stagger: 'Fascinating... formidable force!',
    ko: 'Checkmate... brilliantly played.',
  },
  kira_nova: {
    brush: 'Darling, barely ruffled my hair!',
    taunt: 'Give the crowd a real show!',
    stung: 'Ouch! Watch the face!',
    dizzy: 'Whoa! Cue the spinning lights!',
    stagger: 'Oh my stars—what a plot twist!',
    ko: 'Exit stage left... what a finale!',
  },
  akira_crimson: {
    brush: 'Pathetic. Tickling the throne?',
    taunt: 'Strike with everything you have!',
    stung: 'How dare you scratch a champion!',
    dizzy: 'Impossible... my crown is spinning!',
    stagger: 'Gah! What monstrous power?!',
    ko: 'Unbelievable... the throne fell!',
  },
};

/**
 * Android-native Voiceover Engine backed by 84 personalized neural MP3 clips
 * across 6 distinct Voice Packs (public/assets/voices/<voiceId>/*.mp3).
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

  private loadClip(voiceId: string, key: VoiceClipKey): Promise<AudioBuffer | null> {
    const url = `/assets/voices/${voiceId}/${key}.mp3`;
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

  public preloadFighter(target: VoiceTarget): void {
    const voiceId = resolveVoiceId(target);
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
      void this.loadClip(voiceId, k);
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
    target: VoiceTarget,
    key: VoiceClipKey,
    opts?: { interrupt?: boolean; volume?: number }
  ): void {
    if (!audioEngine.enabled) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const voiceId = resolveVoiceId(target);

    void this.loadClip(voiceId, key).then((buf) => {
      if (!buf || !audioEngine.enabled) return;
      const c = this.ensureAudio();
      if (!c) return;
      if (opts?.interrupt !== false) {
        this.stop();
      }
      const src = c.createBufferSource();
      src.buffer = buf;

      const gain = c.createGain();
      gain.gain.value = opts?.volume ?? 1.2;

      src.connect(gain);
      gain.connect(c.destination);
      src.onended = () => {
        if (this.activeSource === src) this.activeSource = null;
      };
      this.activeSource = src;
      src.start(0);
    });
  }

  public playGrunt(kind: GruntKind, target: VoiceTarget): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vp = pickVoicePack(resolveVoiceId(target));
    const isFem = vp.gender === 'female';
    const baseF0 = (isFem ? 240 : 130) * (0.7 + vp.pitch * 0.3);

    const configs: Record<GruntKind, { dur: number; f0Start: number; f0End: number; f1: number; vol: number }> = {
      kiai:  { dur: 0.14, f0Start: baseF0 * 1.32, f0End: baseF0 * 0.92, f1: 760, vol: 0.14 },
      ult:   { dur: 0.25, f0Start: baseF0 * 1.48, f0End: baseF0 * 1.1,  f1: 820, vol: 0.16 },
      hurt:  { dur: 0.18, f0Start: baseF0 * 1.2,  f0End: baseF0 * 0.65, f1: 580, vol: 0.16 },
      smug:  { dur: 0.1,  f0Start: baseF0 * 1.04, f0End: baseF0 * 0.88, f1: 520, vol: 0.1 },
      dizzy: { dur: 0.22, f0Start: baseF0 * 1.14, f0End: baseF0 * 0.72, f1: 480, vol: 0.12 },
      ko:    { dur: 0.34, f0Start: baseF0 * 1.38, f0End: baseF0 * 0.5,  f1: 700, vol: 0.16 },
      chalk: { dur: 0.08, f0Start: baseF0 * 0.94, f0End: baseF0 * 0.78, f1: 450, vol: 0.09 },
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

  public speakIntro(target: VoiceTarget): void {
    this.playClip(target, 'intro', { interrupt: true, volume: 1.22 });
  }

  public speakPrep(target: VoiceTarget): void {
    this.playClip(target, 'prep', { interrupt: true, volume: 1.18 });
  }

  public speakSlap(target: VoiceTarget, isHeavy: boolean): void {
    this.playClip(target, isHeavy ? 'slap_heavy' : 'slap_light', { interrupt: true, volume: 1.25 });
  }

  public speakUltimate(target: VoiceTarget, ultId: UltimateId): void {
    const map: Record<UltimateId, VoiceClipKey> = {
      giga: 'ult_giga',
      flurry: 'ult_flurry',
      eraser: 'ult_eraser',
      meteor: 'ult_meteor',
    };
    this.playClip(target, map[ultId], { interrupt: true, volume: 1.3 });
  }

  public speakReaction(target: VoiceTarget, reaction: ReactionType): string {
    const map: Record<ReactionType, VoiceClipKey> = {
      brush: 'react_brush',
      taunt: 'react_taunt',
      stung: 'react_stung',
      dizzy: 'react_dizzy',
      stagger: 'react_stagger',
      ko: 'react_ko',
    };
    this.playClip(target, map[reaction], { interrupt: true, volume: 1.25 });
    const voiceId = resolveVoiceId(target);
    const lines = REACTION_DISPLAY_LINES[voiceId] ?? REACTION_DISPLAY_LINES.ryo;
    return lines[reaction];
  }

  public speakEmote(target: VoiceTarget, kind: 'chalk' | 'taunt' | 'combo' | 'victory' | 'stretch'): void {
    const map: Record<typeof kind, VoiceClipKey> = {
      chalk: 'prep',
      taunt: 'intro',
      combo: 'slap_heavy',
      victory: 'react_brush',
      stretch: 'react_taunt',
    };
    this.playClip(target, map[kind], { interrupt: true, volume: 1.2 });
  }
}

export const voiceEngine = new VoiceEngine();
