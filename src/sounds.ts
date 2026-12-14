export type SoundKind = 'click' | 'door' | 'spring' | 'engine' | 'horn' | 'splash' | 'siren' | 'win';
export type EngineVoice = 'electric' | 'v6' | 'v8';

/** Optional, gentle, synthesized Web Audio feedback with continuous driving engine hum. */
export class Sounds {
  private context: AudioContext | null = null;
  private enabled = false;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private lastSplashTime = 0;

  get isEnabled(): boolean {
    return this.enabled;
  }

  async toggle(): Promise<boolean> {
    this.enabled = !this.enabled;
    if (this.enabled) {
      try {
        this.context ??= new AudioContext();
        await this.context.resume();
      } catch {
        this.enabled = false;
      }
    } else {
      this.stopEngine();
    }
    return this.enabled;
  }

  play(kind: SoundKind): void {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;

    if (kind === 'horn') {
      // Friendly dual-tone car horn (F4 + A4)
      for (const freq of [349.2, 440]) {
        const osc = this.context.createOscillator();
        const gain = this.context.createGain();
        osc.type = 'sawtooth';
        const filter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1100;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.025, now + 0.015);
        gain.gain.setValueAtTime(0.025, now + 0.24);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
        osc.connect(filter).connect(gain).connect(this.context.destination);
        osc.start(now);
        osc.stop(now + 0.34);
        osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect(); };
      }
      return;
    }

    if (kind === 'splash') {
      if (now - this.lastSplashTime < 0.35) return;
      this.lastSplashTime = now;
      const sampleRate = this.context.sampleRate;
      const length = Math.floor(sampleRate * 0.26);
      const buffer = this.context.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      const filter = this.context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900, now);
      filter.Q.value = 1.1;
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      source.connect(filter).connect(gain).connect(this.context.destination);
      source.start(now);
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      return;
    }

    if (kind === 'siren') {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.linearRampToValueAtTime(940, now + 0.22);
      osc.frequency.linearRampToValueAtTime(620, now + 0.44);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.03, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      osc.connect(gain).connect(this.context.destination);
      osc.start(now);
      osc.stop(now + 0.48);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      return;
    }

    if (kind === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        if (!this.context) return;
        const start = now + idx * 0.09;
        const osc = this.context.createOscillator();
        const gain = this.context.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.04, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.connect(gain).connect(this.context.destination);
        osc.start(start);
        osc.stop(start + 0.24);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      });
      return;
    }

    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const duration = kind === 'engine' ? 0.9 : kind === 'spring' ? 0.23 : 0.10;
    oscillator.type = kind === 'engine' ? 'sawtooth' : kind === 'door' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(kind === 'engine' ? 55 : kind === 'spring' ? 280 : kind === 'door' ? 120 : 640, now);
    oscillator.frequency.exponentialRampToValueAtTime(kind === 'engine' ? 140 : kind === 'spring' ? 120 : 70, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === 'engine' ? 0.02 : 0.035, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  /** Smoothly modulate engine pitch and volume during free-drive. Auto-silences when idle. */
  setEngine(speedRatio: number, throttle: number, voice: EngineVoice = 'v6'): void {
    if (!this.enabled || !this.context || (speedRatio < 0.02 && Math.abs(throttle) < 0.05)) {
      if (this.engineGain && this.context) {
        this.engineGain.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.08);
      }
      return;
    }
    const now = this.context.currentTime;
    if (!this.engineOsc || !this.engineGain || !this.engineSub) {
      const osc = this.context.createOscillator();
      const sub = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      osc.type = voice === 'electric' ? 'sine' : 'sawtooth';
      sub.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.value = voice === 'v8' ? 320 : 260;
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain).connect(this.context.destination);
      osc.start(now);
      sub.start(now);
      this.engineOsc = osc;
      this.engineSub = sub;
      this.engineGain = gain;
    }
    const base = voice === 'electric' ? 140 : voice === 'v8' ? 46 : 62;
    const span = voice === 'electric' ? 260 : voice === 'v8' ? 95 : 115;
    const freq = base + Math.min(1, speedRatio) * span + Math.abs(throttle) * 22;
    this.engineOsc.type = voice === 'electric' ? 'sine' : 'sawtooth';
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq * 0.5, now, 0.05);
    const vol = voice === 'electric' ? 0.012 : voice === 'v8' ? 0.024 : 0.018;
    this.engineGain.gain.setTargetAtTime(vol * (0.45 + 0.55 * Math.min(1, speedRatio + Math.abs(throttle) * 0.4)), now, 0.06);
  }

  stopEngine(): void {
    try {
      this.engineOsc?.stop();
      this.engineSub?.stop();
    } catch {
      // ignore already stopped
    }
    this.engineOsc?.disconnect();
    this.engineSub?.disconnect();
    this.engineGain?.disconnect();
    this.engineOsc = null;
    this.engineSub = null;
    this.engineGain = null;
  }

  dispose(): void {
    this.stopEngine();
    void this.context?.close();
    this.context = null;
  }
}
