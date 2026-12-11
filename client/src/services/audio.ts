export type SoundEffect =
  | 'click'
  | 'jump'
  | 'land'
  | 'grab'
  | 'throw'
  | 'slip'
  | 'bounce'
  | 'switch'
  | 'collect'
  | 'door_open'
  | 'disaster'
  | 'bonk'
  | 'vase_break'
  | 'checkpoint'
  | 'respawn'
  | 'victory'
  | 'game_over';

export type MusicMood = 'none' | 'menu' | 'adventure' | 'chaos';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicVol = 0.45;
  private sfxVol = 0.75;
  private userMuted = false;
  private platformMuted = false;
  private adMuted = false;
  private backgroundMuted = false;
  private currentMood: MusicMood = 'none';
  private musicTimer: number | null = null;
  private stepIdx = 0;
  private lastPlayedAt = new Map<SoundEffect, number>();
  private visibilityBound = false;

  private bindVisibilityMute(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    const syncVisibility = () => {
      const hidden = document.hidden;
      this.backgroundMuted = hidden;
      this.applyVolumes();
    };
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('blur', () => {
      if (document.hidden) {
        this.backgroundMuted = true;
        this.applyVolumes();
      }
    });
    window.addEventListener('focus', () => {
      this.backgroundMuted = document.hidden;
      this.applyVolumes();
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.bindVisibilityMute();
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);
      this.compressor.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended' && !this.backgroundMuted) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    this.applyVolumes();
  }

  public setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    this.applyVolumes();
  }

  public setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyVolumes();
  }

  public setPlatformMuted(muted: boolean): void {
    this.platformMuted = muted;
    this.applyVolumes();
  }

  public setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyVolumes();
  }

  public isEffectivelyMuted(): boolean {
    return this.userMuted || this.platformMuted || this.adMuted || this.backgroundMuted;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const muted = this.isEffectivelyMuted();
    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(muted ? 0 : this.musicVol * 0.22, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(muted ? 0 : this.sfxVol * 0.42, now, 0.02);
  }

  public startMusic(mood: MusicMood): void {
    if (this.currentMood === mood && this.musicTimer !== null) return;
    this.currentMood = mood;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (mood === 'none') return;

    this.stepIdx = 0;
    const tempoMs = mood === 'chaos' ? 190 : mood === 'adventure' ? 240 : 300;
    this.musicTimer = window.setInterval(() => {
      if (this.isEffectivelyMuted() || !this.ctx || this.ctx.state !== 'running') return;
      this.playMusicNote(mood);
    }, tempoMs);
  }

  private playMusicNote(mood: MusicMood): void {
    if (!this.ctx || !this.musicGain) return;
    const menuNotes = [261.6, 329.6, 392.0, 523.3, 392.0, 329.6, 293.7, 349.2];
    const advNotes = [392.0, 440.0, 493.9, 587.3, 523.3, 493.9, 440.0, 392.0, 329.6, 392.0, 440.0, 523.3];
    const chaosNotes = [523.3, 622.3, 587.3, 698.5, 659.3, 784.0, 622.3, 523.3];

    const pool = mood === 'chaos' ? chaosNotes : mood === 'adventure' ? advNotes : menuNotes;
    const freq = pool[this.stepIdx % pool.length];
    const bassFreq = freq * 0.5;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = mood === 'chaos' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.35, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.2);

    if (this.stepIdx % 2 === 0) {
      const bass = this.ctx.createOscillator();
      const benv = this.ctx.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(bassFreq, now);
      benv.gain.setValueAtTime(0.001, now);
      benv.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
      benv.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      bass.connect(benv);
      benv.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.24);
    }
    this.stepIdx++;
  }

  public play(sfx: SoundEffect): void {
    if (this.isEffectivelyMuted()) return;
    const perfNow = performance.now();
    const cooldownMs = sfx === 'land' || sfx === 'bonk' ? 140 : sfx === 'click' ? 40 : 65;
    const prev = this.lastPlayedAt.get(sfx) ?? 0;
    if (perfNow - prev < cooldownMs) return;
    this.lastPlayedAt.set(sfx, perfNow);

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    switch (sfx) {
      case 'click':
        this.tone(ctx, 640, 880, 0.07, 'sine', 0.35, now);
        break;
      case 'jump':
        this.tone(ctx, 240, 560, 0.16, 'sine', 0.55, now);
        break;
      case 'land':
        this.tone(ctx, 160, 75, 0.1, 'triangle', 0.45, now);
        break;
      case 'grab':
        this.tone(ctx, 360, 540, 0.09, 'triangle', 0.45, now);
        break;
      case 'throw':
        this.tone(ctx, 480, 210, 0.14, 'sawtooth', 0.25, now);
        break;
      case 'slip':
        this.tone(ctx, 720, 280, 0.28, 'sine', 0.5, now);
        this.tone(ctx, 290, 680, 0.2, 'sine', 0.4, now + 0.14);
        break;
      case 'bounce':
        this.tone(ctx, 200, 740, 0.22, 'sine', 0.6, now);
        break;
      case 'switch':
        this.tone(ctx, 440, 660, 0.1, 'square', 0.25, now);
        this.tone(ctx, 660, 880, 0.12, 'triangle', 0.35, now + 0.08);
        break;
      case 'collect':
        this.tone(ctx, 587.3, 880, 0.12, 'sine', 0.45, now);
        this.tone(ctx, 880, 1174.7, 0.16, 'sine', 0.45, now + 0.08);
        break;
      case 'door_open':
        this.tone(ctx, 220, 440, 0.28, 'triangle', 0.4, now);
        break;
      case 'disaster':
        this.tone(ctx, 500, 320, 0.14, 'sawtooth', 0.3, now);
        this.tone(ctx, 320, 540, 0.16, 'sawtooth', 0.3, now + 0.12);
        break;
      case 'bonk':
        this.tone(ctx, 220, 90, 0.18, 'square', 0.4, now);
        break;
      case 'vase_break':
        this.tone(ctx, 980, 280, 0.22, 'sawtooth', 0.45, now);
        this.tone(ctx, 740, 190, 0.25, 'square', 0.35, now + 0.05);
        break;
      case 'checkpoint':
        this.tone(ctx, 523.3, 659.3, 0.1, 'triangle', 0.42, now);
        this.tone(ctx, 659.3, 1046.5, 0.16, 'sine', 0.48, now + 0.08);
        break;
      case 'respawn':
        this.tone(ctx, 440, 280, 0.14, 'triangle', 0.38, now);
        this.tone(ctx, 290, 520, 0.18, 'sine', 0.42, now + 0.12);
        break;
      case 'victory':
        [523.3, 659.3, 784.0, 1046.5].forEach((f, idx) => {
          this.tone(ctx, f, f * 1.02, 0.18, 'triangle', 0.45, now + idx * 0.1);
        });
        break;
      case 'game_over':
        [392.0, 369.9, 349.2, 293.7].forEach((f, idx) => {
          this.tone(ctx, f, f * 0.94, 0.22, 'sawtooth', 0.32, now + idx * 0.14);
        });
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    fStart: number,
    fEnd: number,
    dur: number,
    type: OscillatorType,
    amp: number,
    startAt: number
  ): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, startAt);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), startAt + dur);
    env.gain.setValueAtTime(0.001, startAt);
    env.gain.exponentialRampToValueAtTime(amp, startAt + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(startAt);
    osc.stop(startAt + dur + 0.02);
  }
}

export const soundEngine = new SoundEngine();
