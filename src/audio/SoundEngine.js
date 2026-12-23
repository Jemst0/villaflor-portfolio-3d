/**
 * Procedural Web Audio API synthesizer for Villaflor Studio 3D.
 * Zero external audio files. Initializes lazily after first user gesture.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;

    this.engineOsc = null;
    this.engineHarmOsc = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.driftSource = null;
    this.driftGain = null;

    this.noiseBuffer = null;
    this.lastImpactTime = 0;
    this.lastBoostTime = 0;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.initialized = true;

      // Dual-oscillator engine synth: triangle fundamental + filtered sawtooth harmonic
      this.engineOsc = this.ctx.createOscillator();
      this.engineHarmOsc = this.ctx.createOscillator();
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineGain = this.ctx.createGain();
      const harmGain = this.ctx.createGain();

      this.engineOsc.type = 'triangle';
      this.engineOsc.frequency.value = 52;

      this.engineHarmOsc.type = 'sawtooth';
      this.engineHarmOsc.frequency.value = 104;
      harmGain.gain.value = 0.35;

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 180;
      this.engineFilter.Q.value = 2.2;

      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.engineHarmOsc.connect(harmGain);
      harmGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineOsc.start();
      this.engineHarmOsc.start();

      // Pre-generated 2-second white noise buffer for drift screech & landing thump
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous filtered-noise drift loop
      this.driftSource = this.ctx.createBufferSource();
      this.driftSource.buffer = this.noiseBuffer;
      this.driftSource.loop = true;

      const driftFilter = this.ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1100;
      driftFilter.Q.value = 1.8;

      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;

      this.driftSource.connect(driftFilter);
      driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.ctx.destination);
      this.driftSource.start();
    } catch {
      this.ctx = null;
      this.initialized = false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.driftGain) this.driftGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateEngine(speed, boosting = false) {
    if (!this.initialized || !this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || this.ctx.state !== 'running') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const clamped = Math.min(speed, 32);
    const ratio = clamped / 32;
    const fundamental = 52 + clamped * 4.0 + (boosting ? 26 : 0);
    const cutoff = Math.min(950, 180 + ratio * 580 + (boosting ? 220 : 0));
    const gain = clamped > 0.4 ? Math.min(0.055, 0.014 + ratio * 0.036 + (boosting ? 0.008 : 0)) : 0.008;

    this.engineOsc.frequency.setTargetAtTime(fundamental, now, 0.07);
    this.engineHarmOsc?.frequency.setTargetAtTime(fundamental * 2, now, 0.07);
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(gain, now, 0.09);
  }

  updateDrift(intensity = 0) {
    if (!this.initialized || !this.ctx || !this.driftGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || this.ctx.state !== 'running' || intensity < 0.05) {
      this.driftGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const vol = Math.min(0.065, intensity * 0.065);
    this.driftGain.gain.setTargetAtTime(vol, now, 0.05);
  }

  playHorn() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  playImpact(intensity = 0.5) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpactTime < 0.085) return;
    this.lastImpactTime = now;

    const vol = Math.min(0.14, 0.02 + intensity * 0.09);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140 + Math.random() * 65, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playLanding(intensity = 0.5) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const level = Math.min(1, Math.max(0.15, intensity));

    // Deep suspension thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.13 * level, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    // Short lowpassed noise thump
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.06 * level, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.12);
    }
  }

  playChime() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);

      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.25);
    });
  }

  playBoost() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastBoostTime < 0.7) return;
    this.lastBoostTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playBoostPad() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.28);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);

    // Bright chime accent
    const chime = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(784, now + 0.06);
    chime.frequency.exponentialRampToValueAtTime(1174.66, now + 0.24);
    cGain.gain.setValueAtTime(0.001, now + 0.06);
    cGain.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    chime.connect(cGain);
    cGain.connect(this.ctx.destination);
    chime.start(now + 0.06);
    chime.stop(now + 0.32);
  }

  playPaintSplash() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [
      { start: 0, f0: 440, f1: 880 },
      { start: 0.075, f0: 554.37, f1: 1108.73 },
    ].forEach((chirp) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(chirp.f0, now + chirp.start);
      osc.frequency.exponentialRampToValueAtTime(chirp.f1, now + chirp.start + 0.09);

      gain.gain.setValueAtTime(0.001, now + chirp.start);
      gain.gain.exponentialRampToValueAtTime(0.075, now + chirp.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + chirp.start + 0.12);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + chirp.start);
      osc.stop(now + chirp.start + 0.14);
    });
  }

  playCheckpoint(stepIndex = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
    const freq = scale[Math.abs(stepIndex) % scale.length];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playGoalFanfare() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  playMuseumEnter() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Warm shimmering ascending major-9th chord chime (C5, E5, G5, B5, D6)
    [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.92);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.96);
    });
  }
}
