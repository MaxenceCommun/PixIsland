// Lightweight Cozy Chiptune Web Audio Engine (no external assets required)
class CozyAudioEngine {
  private ctx: AudioContext | null = null;
  public sfxEnabled = true;
  public musicEnabled = false;
  private musicTimer: number | null = null;
  private noteStep = 0;

  // Gentle cozy pentatonic island melody (Hz)
  private readonly melody = [
    523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 523.25, 392.0,
    440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 392.0, 0,
    523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25,
    440.0, 587.33, 659.25, 523.25, 392.0, 440.0, 523.25, 0,
  ];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.08,
    delay = 0,
    slideTo?: number
  ): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    }

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public click(): void {
    this.playTone(540, 0.06, 'triangle', 0.05, 0, 620);
  }

  public place(): void {
    this.playTone(320, 0.08, 'triangle', 0.08, 0, 460);
    this.playTone(520, 0.07, 'sine', 0.06, 0.05);
  }

  public coin(): void {
    this.playTone(880, 0.09, 'square', 0.04, 0);
    this.playTone(1174.66, 0.16, 'square', 0.04, 0.07);
  }

  public pet(): void {
    this.playTone(587.33, 0.09, 'sine', 0.07, 0);
    this.playTone(783.99, 0.1, 'sine', 0.07, 0.08);
    this.playTone(1046.5, 0.16, 'triangle', 0.06, 0.16);
  }

  public attack(): void {
    this.playTone(260, 0.11, 'square', 0.06, 0, 110);
  }

  public heal(): void {
    this.playTone(440, 0.1, 'sine', 0.07, 0);
    this.playTone(554.37, 0.1, 'sine', 0.07, 0.08);
    this.playTone(659.25, 0.18, 'sine', 0.07, 0.16);
  }

  public capture(): void {
    this.playTone(523.25, 0.1, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.1, 'triangle', 0.08, 0.1);
    this.playTone(783.99, 0.12, 'triangle', 0.08, 0.2);
    this.playTone(1046.5, 0.28, 'triangle', 0.09, 0.32);
  }

  public victory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.58];
    notes.forEach((n, i) => this.playTone(n, i === notes.length - 1 ? 0.35 : 0.11, 'triangle', 0.08, times[i]));
  }

  public evolve(): void {
    const notes = [392, 440, 523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) =>
      this.playTone(n, i === notes.length - 1 ? 0.45 : 0.1, 'triangle', 0.08, i * 0.09)
    );
  }

  public invite(): void {
    this.playTone(659.25, 0.1, 'sine', 0.07, 0);
    this.playTone(880, 0.16, 'sine', 0.07, 0.11);
  }

  public trade(): void {
    this.playTone(523.25, 0.1, 'triangle', 0.07, 0);
    this.playTone(783.99, 0.12, 'triangle', 0.07, 0.1);
    this.playTone(659.25, 0.1, 'triangle', 0.07, 0.22);
    this.playTone(1046.5, 0.28, 'triangle', 0.08, 0.32);
  }

  public toggleSfx(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    if (this.sfxEnabled) this.click();
    return this.sfxEnabled;
  }

  public toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    if (this.musicEnabled) {
      this.ensureContext();
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
    return this.musicEnabled;
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const freq = this.melody[this.noteStep % this.melody.length];
      this.noteStep += 1;
      if (freq <= 0) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    }, 370);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new CozyAudioEngine();
