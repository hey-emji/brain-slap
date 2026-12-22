import type { FighterPersonality, FighterSkin, UltimateId } from '../data/fighters';
import { audioEngine } from './audioEngine';

export type GruntKind = 'kiai' | 'ult' | 'hurt' | 'smug' | 'dizzy' | 'ko' | 'chalk';
export type ReactionType = 'brush' | 'taunt' | 'stung' | 'dizzy' | 'stagger' | 'ko';

const INTRO_LINES: Record<FighterPersonality, string[]> = {
  ryo: ['Step up to the table.', 'Show me your rarest word.', 'Time to settle this.'],
  kira: ['Hope you can keep up!', 'Fast wit, faster hands!', 'Ready to get outsmarted?'],
  akira: ["Don't blink. You'll miss it.", 'Zero mercy at this table.', 'Try to keep your chin up.'],
};

const CHALK_LINES: Record<FighterPersonality, string[]> = {
  ryo: ['Chalking up.', 'Brace yourself.'],
  kira: ['Powdered up!', 'Here it comes!'],
  akira: ['Hold still.', 'Watch closely.'],
};

const SLAP_LIGHT_LINES: Record<FighterPersonality, string[]> = {
  ryo: ['Take that!', 'Warm-up!'],
  kira: ['Too slow!', 'Gotcha!'],
  akira: ['Light work!', 'Wake up!'],
};

const SLAP_HEAVY_LINES: Record<FighterPersonality, string[]> = {
  ryo: ['Full power!', 'Feel the impact!'],
  kira: ['Lightning strike!', 'Spinning slap!'],
  akira: ['Out of my way!', 'Eat this!'],
};

const ULT_LINES: Record<UltimateId, string> = {
  giga: 'Solar Palm Overdrive!',
  flurry: 'Hundred Palm Meteor Rush!',
  eraser: 'Crimson Dimension Cut!',
  meteor: 'Skybreaker Impact!',
};

export const REACTION_LINES: Record<ReactionType, string[]> = {
  brush: ['Was that a breeze?', 'That tickled!', 'Barely felt it!'],
  taunt: ['Hit harder!', 'Not even close!', 'Is that all?'],
  stung: ['Ow! Hey!', 'Ugh, that stings!', 'Watch the face!'],
  dizzy: ['Whoa, spinning!', 'My head...!', 'Seeing stars...!'],
  stagger: ['No way...!', 'What power...!', 'Gah! Heavy!'],
  ko: ['Impossible...!', 'Down for the count...!', 'What a slap...!'],
};

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

class VoiceEngine {
  private ctx: AudioContext | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  private voicesLoaded = false;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices();
        this.voicesLoaded = this.voices.length > 0;
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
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

  /**
   * Zero-latency formant-filtered vocal kiai / grunt synthesizer so every strike, reaction,
   * and chuckle has instant anime vocal punch even before TTS warms up on Android.
   */
  public playGrunt(kind: GruntKind, fighter: FighterSkin): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isFem = fighter.voiceGender === 'female';
    const baseF0 = (isFem ? 245 : 132) * (0.7 + fighter.voicePitch * 0.3);

    const configs: Record<
      GruntKind,
      { dur: number; f0Start: number; f0End: number; f1: number; f2: number; vol: number; breath: number }
    > = {
      kiai:    { dur: 0.17, f0Start: baseF0 * 1.35, f0End: baseF0 * 0.92, f1: 760, f2: 1450, vol: 0.24, breath: 0.16 },
      ult:     { dur: 0.42, f0Start: baseF0 * 1.55, f0End: baseF0 * 1.12, f1: 840, f2: 1620, vol: 0.28, breath: 0.22 },
      hurt:    { dur: 0.22, f0Start: baseF0 * 1.25, f0End: baseF0 * 0.65, f1: 580, f2: 1120, vol: 0.25, breath: 0.18 },
      smug:    { dur: 0.13, f0Start: baseF0 * 1.05, f0End: baseF0 * 0.88, f1: 520, f2: 1700, vol: 0.17, breath: 0.14 },
      dizzy:   { dur: 0.34, f0Start: baseF0 * 1.15, f0End: baseF0 * 0.72, f1: 480, f2: 1020, vol: 0.2,  breath: 0.12 },
      ko:      { dur: 0.56, f0Start: baseF0 * 1.45, f0End: baseF0 * 0.48, f1: 720, f2: 1200, vol: 0.3,  breath: 0.24 },
      chalk:   { dur: 0.12, f0Start: baseF0 * 0.95, f0End: baseF0 * 0.78, f1: 450, f2: 1080, vol: 0.15, breath: 0.15 },
    };

    const cfg = configs[kind];

    // Glottal pulse source (sawtooth + slight triangle richness)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(cfg.f0Start, now);
    if (kind === 'dizzy') {
      osc.frequency.linearRampToValueAtTime(cfg.f0Start * 0.85, now + cfg.dur * 0.35);
      osc.frequency.linearRampToValueAtTime(cfg.f0Start * 1.02, now + cfg.dur * 0.65);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, cfg.f0End), now + cfg.dur);
    } else {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, cfg.f0End), now + cfg.dur);
    }

    // Two parallel vocal-tract formant resonators (F1 + F2)
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(isFem ? cfg.f1 * 1.15 : cfg.f1, now);
    f1.Q.value = 4.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(isFem ? cfg.f2 * 1.14 : cfg.f2, now);
    f2.Q.value = 5.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(cfg.vol, now + 0.022);
    env.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

    osc.connect(f1);
    osc.connect(f2);
    f1.connect(env);
    f2.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + cfg.dur + 0.03);

    // Aspirated vocal breath burst ("H" attack)
    const len = Math.max(1, Math.floor(ctx.sampleRate * Math.min(0.12, cfg.dur * 0.65)));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(isFem ? 2400 : 1750, now);
    nf.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(cfg.breath, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.12, cfg.dur * 0.65));
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
  }

  private pickVoice(gender: 'male' | 'female'): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    if (!this.voicesLoaded) {
      this.voices = window.speechSynthesis.getVoices();
      this.voicesLoaded = this.voices.length > 0;
    }
    const en = this.voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    if (en.length === 0) return this.voices[0] ?? null;

    const femHints = ['female', 'samantha', 'victoria', 'karen', 'zira', 'susan', 'aria', 'jenny', 'google us english'];
    const maleHints = ['male', 'alex', 'daniel', 'david', 'mark', 'guy', 'fred', 'google uk english male'];
    const hints = gender === 'female' ? femHints : maleHints;

    const matched = en.find((v) => hints.some((h) => v.name.toLowerCase().includes(h)));
    if (matched) return matched;
    return gender === 'female' ? en[0] : en[Math.min(1, en.length - 1)];
  }

  public speak(text: string, fighter: FighterSkin, opts?: { interrupt?: boolean; rateMul?: number }): void {
    if (!audioEngine.enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (opts?.interrupt !== false) {
        synth.cancel();
      }
      const utt = new SpeechSynthesisUtterance(text);
      const voice = this.pickVoice(fighter.voiceGender);
      if (voice) utt.voice = voice;
      utt.lang = 'en-US';
      utt.pitch = Math.max(0.5, Math.min(1.85, fighter.voicePitch));
      utt.rate = Math.max(0.85, Math.min(1.45, fighter.voiceRate * (opts?.rateMul ?? 1)));
      utt.volume = 0.92;
      synth.speak(utt);
    } catch {
      // Gracefully ignore platforms without Web Speech API
    }
  }

  public stop(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public speakIntro(fighter: FighterSkin): void {
    this.playGrunt('chalk', fighter);
    this.speak(pick(INTRO_LINES[fighter.personality]), fighter, { interrupt: true });
  }

  public speakChalk(fighter: FighterSkin): void {
    this.playGrunt('chalk', fighter);
    this.speak(pick(CHALK_LINES[fighter.personality]), fighter, { interrupt: true, rateMul: 1.06 });
  }

  public speakSlap(fighter: FighterSkin, isHeavy: boolean): void {
    this.playGrunt(isHeavy ? 'ult' : 'kiai', fighter);
    const pool = isHeavy ? SLAP_HEAVY_LINES[fighter.personality] : SLAP_LIGHT_LINES[fighter.personality];
    this.speak(pick(pool), fighter, { interrupt: true, rateMul: 1.12 });
  }

  public speakUltimate(fighter: FighterSkin, ultId: UltimateId): void {
    this.playGrunt('ult', fighter);
    this.speak(ULT_LINES[ultId], fighter, { interrupt: true, rateMul: 1.04 });
  }

  public speakReaction(fighter: FighterSkin, reaction: ReactionType): string {
    const line = pick(REACTION_LINES[reaction]);
    const gruntMap: Record<ReactionType, GruntKind> = {
      brush: 'smug',
      taunt: 'smug',
      stung: 'hurt',
      dizzy: 'dizzy',
      stagger: 'hurt',
      ko: 'ko',
    };
    this.playGrunt(gruntMap[reaction], fighter);
    this.speak(line, fighter, { interrupt: true, rateMul: reaction === 'ko' ? 0.92 : 1.08 });
    return line;
  }

  public speakEmote(fighter: FighterSkin, line: string, grunt: GruntKind = 'smug'): void {
    this.playGrunt(grunt, fighter);
    this.speak(line, fighter, { interrupt: true });
  }
}

export const voiceEngine = new VoiceEngine();
