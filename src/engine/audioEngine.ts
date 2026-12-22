export type LobbyEmoteSfx = 'chalk' | 'taunt' | 'combo' | 'victory' | 'stretch';

class AudioEngine {
  public enabled = true;
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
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

  private noiseBurst(
    dur: number,
    filterFreq: number,
    vol: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.2
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.75);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterFreq, t0);
    filt.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
  }

  private tone(
    f1: number,
    f2: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.12,
    delay = 0
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f1), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur + 0.02);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  // ===== CUSTOM ARCADE MENU & UI SFX =====

  /** Crisp Japanese arcade microswitch click + metallic shimmer */
  pop(): void {
    this.noiseBurst(0.024, 3800, 0.14, 0, 'highpass', 1.0);
    this.tone(720, 1180, 0.045, 'triangle', 0.085, 0);
    this.tone(1440, 1620, 0.035, 'sine', 0.045, 0.015);
  }

  /** Heavy arcade confirm chord when launching a match or equipping */
  confirm(): void {
    this.noiseBurst(0.035, 3200, 0.18, 0, 'bandpass', 1.4);
    this.tone(523.25, 523.25, 0.09, 'triangle', 0.11, 0);
    this.tone(783.99, 783.99, 0.11, 'triangle', 0.11, 0.045);
    this.tone(1046.5, 1174.66, 0.16, 'sine', 0.09, 0.09);
  }

  /** Mechanical downward snap when closing / backing out */
  back(): void {
    this.noiseBurst(0.022, 2200, 0.1, 0, 'bandpass', 1.2);
    this.tone(640, 310, 0.06, 'triangle', 0.08, 0);
  }

  paperFlip(): void {
    this.noiseBurst(0.055, 2900, 0.14, 0, 'bandpass', 1.5);
    this.tone(420, 620, 0.04, 'triangle', 0.06, 0);
  }

  // ===== ARENA INTRO, COUNTDOWN & CHALK RITUAL SFX =====

  /** Deep Taiko drum + brassy arcade nameplate slam for Fighter 1 / Fighter 2 intro */
  introSlam(pitchMul = 1): void {
    this.tone(125 * pitchMul, 36 * pitchMul, 0.34, 'sine', 0.34, 0);
    this.tone(210 * pitchMul, 85 * pitchMul, 0.24, 'sawtooth', 0.14, 0);
    this.noiseBurst(0.16, 1400 * pitchMul, 0.32, 0, 'bandpass', 0.9);
    this.tone(440 * pitchMul, 466 * pitchMul, 0.28, 'sawtooth', 0.07, 0.03);
  }

  /** Championship Round Bell / Fight Start Sting */
  roundGong(): void {
    const freqs = [587.33, 880, 1174.66, 1760];
    freqs.forEach((f, idx) => {
      this.tone(f, f * 0.992, 0.52, idx % 2 === 0 ? 'triangle' : 'sine', 0.1 - idx * 0.015, 0);
    });
    this.tone(130, 48, 0.32, 'sine', 0.25, 0);
    this.noiseBurst(0.28, 2200, 0.16, 0.02, 'highpass', 0.8);
  }

  /** Dry powder rustle when dipping hand into the chalk bowl */
  chalkDip(): void {
    this.noiseBurst(0.16, 3600, 0.16, 0, 'highpass', 0.9);
    this.noiseBurst(0.12, 1800, 0.11, 0.04, 'bandpass', 1.2);
  }

  /** Iconic Power-Slap chalk cloud clap before measuring up! */
  chalkClap(): void {
    this.noiseBurst(0.085, 2400, 0.44, 0, 'bandpass', 1.1);
    this.noiseBurst(0.2, 4200, 0.24, 0.02, 'highpass', 0.8);
    this.tone(310, 120, 0.08, 'triangle', 0.18, 0);
  }

  /** Hydraulic pneumatic hiss + low mechanical rumble as the center podium retracts into the floor */
  podiumCollapse(): void {
    this.noiseBurst(0.36, 2600, 0.2, 0, 'highpass', 0.8);
    this.tone(110, 44, 0.4, 'sawtooth', 0.16, 0);
    this.tone(68, 32, 0.42, 'sine', 0.22, 0.02);
  }

  /** Brisk dry skin-on-skin palm rub sound when preparing slapping hands */
  handRub(): void {
    this.noiseBurst(0.11, 2200, 0.16, 0, 'bandpass', 1.6);
    this.noiseBurst(0.11, 2600, 0.16, 0.15, 'bandpass', 1.6);
    this.noiseBurst(0.11, 2300, 0.15, 0.3, 'bandpass', 1.6);
  }

  /** Crisp realistic knuckle-popping snaps! */
  knucklePop(): void {
    this.noiseBurst(0.026, 4100, 0.32, 0.06, 'highpass', 1.8);
    this.tone(240, 110, 0.04, 'triangle', 0.14, 0.06);
    this.noiseBurst(0.026, 3800, 0.3, 0.22, 'highpass', 1.8);
    this.tone(220, 95, 0.04, 'triangle', 0.14, 0.22);
    this.noiseBurst(0.03, 4400, 0.34, 0.38, 'highpass', 1.8);
  }

  /** Grounded sneaker step thump on the wooden arena floor */
  footstep(): void {
    this.tone(105, 48, 0.065, 'sine', 0.14, 0);
    this.noiseBurst(0.04, 720, 0.09, 0, 'lowpass', 1.0);
  }

  /** Escalating broadcast countdown tick (urgent double-pulse + heartbeat at <= 3s!) */
  tick(secondsLeft = 3): void {
    if (secondsLeft <= 3) {
      const pitch = 1 + (4 - secondsLeft) * 0.14;
      // Heartbeat sub-thump
      this.tone(92, 42, 0.14, 'sine', 0.26, 0);
      // Urgent broadcast double-beep
      this.tone(880 * pitch, 820 * pitch, 0.065, 'square', 0.085, 0);
      this.tone(1174 * pitch, 1046 * pitch, 0.075, 'triangle', 0.095, 0.12);
    } else {
      this.tone(760, 560, 0.045, 'triangle', 0.065, 0);
    }
  }

  // ===== LOBBY PERSONALITY EMOTE SFX =====

  emote(kind: LobbyEmoteSfx): void {
    if (kind === 'chalk') {
      this.chalkDip();
      window.setTimeout(() => this.chalkClap(), 260);
    } else if (kind === 'taunt') {
      this.whoosh();
      this.tone(340, 540, 0.11, 'triangle', 0.1, 0.12);
    } else if (kind === 'combo') {
      this.whoosh();
      window.setTimeout(() => this.smack(), 190);
      window.setTimeout(() => this.whoosh(), 360);
      window.setTimeout(() => this.heavySmack(), 520);
    } else if (kind === 'victory') {
      [659.25, 880, 1318.5].forEach((f, i) =>
        this.tone(f, f * 1.02, 0.16, 'triangle', 0.09, i * 0.07)
      );
    } else {
      // Warm-up neck/knuckle crack
      this.noiseBurst(0.035, 3400, 0.25, 0.14, 'highpass', 1.6);
      this.noiseBurst(0.035, 3100, 0.22, 0.34, 'highpass', 1.6);
      this.tone(190, 120, 0.08, 'sine', 0.12, 0.14);
    }
  }

  // ===== 5-TIER SLAP IMPACTS =====

  whoosh(): void {
    this.noiseBurst(0.14, 920, 0.28, 0, 'bandpass', 0.8);
    this.tone(420, 130, 0.12, 'triangle', 0.09, 0);
  }

  pat(): void {
    this.noiseBurst(0.055, 1950, 0.18, 0, 'bandpass', 1.4);
    this.tone(250, 165, 0.055, 'sine', 0.09, 0);
  }

  smack(): void {
    this.noiseBurst(0.045, 3400, 0.42, 0, 'highpass', 0.9);
    this.noiseBurst(0.15, 1350, 0.52, 0, 'bandpass', 1.1);
    this.tone(195, 52, 0.16, 'triangle', 0.26, 0);
  }

  heavySmack(): void {
    this.noiseBurst(0.055, 3800, 0.58, 0, 'highpass', 0.8);
    this.noiseBurst(0.24, 1100, 0.7, 0, 'bandpass', 1.0);
    this.tone(160, 36, 0.27, 'sawtooth', 0.28, 0);
    this.tone(95, 28, 0.3, 'sine', 0.28, 0.01);
  }

  ultCharge(): void {
    this.tone(95, 32, 0.48, 'sawtooth', 0.24, 0);
    this.tone(240, 1080, 0.58, 'triangle', 0.15, 0.12);
    this.noiseBurst(0.45, 2200, 0.14, 0.1, 'bandpass', 1.8);
  }

  ultImpact(): void {
    // Razor slap crack + meaty shock + sub drop + anime shimmer + stadium roar!
    this.noiseBurst(0.065, 4200, 0.78, 0, 'highpass', 0.7);
    this.noiseBurst(0.42, 920, 0.88, 0, 'bandpass', 0.9);
    this.tone(132, 22, 0.52, 'sawtooth', 0.36, 0);
    this.tone(76, 18, 0.6, 'sine', 0.4, 0.02);
    this.tone(1480, 740, 0.26, 'triangle', 0.1, 0.02);
    this.noiseBurst(0.85, 1680, 0.26, 0.12, 'bandpass', 0.8);
  }

  highFive(): void {
    this.noiseBurst(0.13, 2350, 0.48, 0, 'bandpass', 1.1);
    this.tone(360, 680, 0.14, 'triangle', 0.15, 0);
  }

  koBell(): void {
    [659.25, 880, 1318.5, 1760].forEach((f, i) =>
      this.tone(f, f * 0.99, 0.42, 'triangle', 0.13, i * 0.09)
    );
    this.noiseBurst(0.75, 1850, 0.22, 0.08, 'bandpass', 0.8);
  }
}

export const audioEngine = new AudioEngine();
