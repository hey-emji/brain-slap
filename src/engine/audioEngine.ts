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

  private noiseBurst(dur: number, filterFreq: number, vol: number, delay = 0): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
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
    osc.frequency.setValueAtTime(f1, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur + 0.02);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  pop(): void {
    this.tone(480, 760, 0.05, 'triangle', 0.08);
  }

  tick(): void {
    this.tone(950, 480, 0.04, 'triangle', 0.07);
  }

  pat(): void {
    this.noiseBurst(0.05, 1600, 0.14);
    this.tone(240, 170, 0.05, 'sine', 0.07);
  }

  smack(): void {
    this.noiseBurst(0.14, 1300, 0.48);
    this.tone(190, 55, 0.15, 'triangle', 0.24);
  }

  heavySmack(): void {
    this.noiseBurst(0.22, 1100, 0.65);
    this.tone(150, 38, 0.25, 'sawtooth', 0.26);
  }

  ultCharge(): void {
    this.tone(110, 32, 0.45, 'sawtooth', 0.26, 0);
    this.tone(240, 960, 0.55, 'triangle', 0.14, 0.15);
  }

  whoosh(): void {
    this.noiseBurst(0.11, 750, 0.24, 0);
    this.tone(360, 140, 0.1, 'triangle', 0.08, 0);
  }

  paperFlip(): void {
    this.noiseBurst(0.06, 2800, 0.14, 0);
  }

  ultImpact(): void {
    this.noiseBurst(0.38, 900, 0.85, 0);
    this.tone(125, 24, 0.48, 'sawtooth', 0.34, 0);
    this.tone(72, 20, 0.55, 'sine', 0.36, 0.02);
    // Subtle crowd cheer roar tail
    this.noiseBurst(0.75, 1650, 0.22, 0.12);
  }

  highFive(): void {
    this.noiseBurst(0.12, 2200, 0.45);
    this.tone(320, 620, 0.14, 'triangle', 0.14);
  }

  koBell(): void {
    [660, 880, 1320].forEach((f, i) => this.tone(f, f * 0.99, 0.35, 'triangle', 0.12, i * 0.1));
    this.noiseBurst(0.65, 1900, 0.18, 0.08);
  }
}

export const audioEngine = new AudioEngine();
