const MUTE_STORAGE_KEY = 'gartic_ai_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playHintPop();
    }
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /** Subtle ticking sound for final 10 seconds */
  public playTick(urgent = false): void {
    this.playTone(urgent ? 880 : 620, 0.055, 'triangle', urgent ? 0.065 : 0.035);
  }

  /** Crisp ascending green ding for a correct guess */
  public playCorrectDing(): void {
    this.playTone(587.33, 0.14, 'sine', 0.1, 0);
    this.playTone(880, 0.22, 'sine', 0.11, 0.08);
    this.playTone(1174.66, 0.28, 'triangle', 0.09, 0.16);
  }

  /** Friendly yellow double-blip for a close guess */
  public playCloseBlip(): void {
    this.playTone(440, 0.09, 'triangle', 0.08, 0);
    this.playTone(523.25, 0.11, 'triangle', 0.08, 0.085);
  }

  /** Soft wooden pop when revealing a hint letter */
  public playHintPop(): void {
    this.playTone(720, 0.07, 'sine', 0.06, 0);
  }

  /** Round end buzzer */
  public playRoundEndBuzzer(): void {
    this.playTone(311.13, 0.18, 'sawtooth', 0.06, 0);
    this.playTone(233.08, 0.34, 'sawtooth', 0.06, 0.16);
  }

  /** Joyful victory podium fanfare */
  public playVictoryFanfare(): void {
    const notes = [
      { f: 523.25, d: 0.14, t: 0 },
      { f: 659.25, d: 0.14, t: 0.12 },
      { f: 783.99, d: 0.16, t: 0.24 },
      { f: 1046.5, d: 0.42, t: 0.38 },
      { f: 783.99, d: 0.14, t: 0.56 },
      { f: 1046.5, d: 0.55, t: 0.7 },
    ];
    for (const n of notes) {
      this.playTone(n.f, n.d, 'triangle', 0.09, n.t);
    }
  }
}

export const soundEngine = new SoundEngine();
