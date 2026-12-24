/**
 * Adaptive graphics profile manager implementing Section 1.12 of the master prompt.
 * Supports Low / Balanced (desktop default) / High / Cinematic with hysteresis downgrade
 * and localStorage persistence.
 */

const STORAGE_KEY = 'villaflor3d_quality';

export const QUALITY_PROFILES = {
  low: {
    key: 'low',
    label: 'Low',
    dprCap: 1.0,
    shadowEnabled: false,
    shadowMapSize: 512,
    groundTexSize: 1024,
    vegRatio: 0.45,
    drawDistance: 185,
    maxSkids: 36,
    particles: false,
    envIntensityScale: 0.75,
  },
  balanced: {
    key: 'balanced',
    label: 'Balanced',
    dprCap: 1.5,
    shadowEnabled: true,
    shadowMapSize: 1024,
    groundTexSize: 2048,
    vegRatio: 0.75,
    drawDistance: 280,
    maxSkids: 72,
    particles: true,
    envIntensityScale: 1.0,
  },
  high: {
    key: 'high',
    label: 'High',
    dprCap: 1.75,
    shadowEnabled: true,
    shadowMapSize: 2048,
    groundTexSize: 2048,
    vegRatio: 1.0,
    drawDistance: 400,
    maxSkids: 110,
    particles: true,
    envIntensityScale: 1.1,
  },
  cinematic: {
    key: 'cinematic',
    label: 'Cinematic',
    dprCap: 2.0,
    shadowEnabled: true,
    shadowMapSize: 2048,
    groundTexSize: 4096,
    vegRatio: 1.0,
    drawDistance: 520,
    maxSkids: 120,
    particles: true,
    envIntensityScale: 1.18,
  },
};

export const QUALITY_ORDER = ['low', 'balanced', 'high', 'cinematic'];

export class QualityManager {
  constructor() {
    this.manualLock = false;
    this.currentKey = 'balanced';
    this.frameSamples = [];
    this.slowDuration = 0;
    this.downgradeCooldown = 0;

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && QUALITY_PROFILES[saved]) {
        this.currentKey = saved;
        this.manualLock = true;
      } else {
        this.currentKey = this.detectDefaultProfile();
      }
    } catch {
      this.currentKey = this.detectDefaultProfile();
    }
  }

  detectDefaultProfile(glRendererString = '') {
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    const isNarrow = window.innerWidth < 768;
    const lowCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
    const isSoftware = /swiftshader|llvmpipe|software/i.test(glRendererString);
    if (isCoarse || isNarrow || lowCores || isSoftware) {
      return 'low';
    }
    return 'balanced';
  }

  getProfile() {
    return QUALITY_PROFILES[this.currentKey] || QUALITY_PROFILES.balanced;
  }

  setProfile(key, { manual = true } = {}) {
    if (!QUALITY_PROFILES[key]) return this.getProfile();
    this.currentKey = key;
    if (manual) {
      this.manualLock = true;
      try {
        localStorage.setItem(STORAGE_KEY, key);
      } catch {
        // ignore storage errors
      }
    }
    this.frameSamples.length = 0;
    this.slowDuration = 0;
    return this.getProfile();
  }

  /**
   * Checks rolling frame time with hysteresis so underpowered devices step down
   * smoothly instead of oscillating. Never overrides a user-locked manual choice.
   * Returns new profile object if stepped down, otherwise null.
   */
  recordFrame(dt) {
    if (this.downgradeCooldown > 0) {
      this.downgradeCooldown -= dt;
      return null;
    }
    if (this.manualLock) return null;

    const ms = dt * 1000;
    if (ms > 200) return null; // ignore tab switches / stalls
    this.frameSamples.push(ms);
    if (this.frameSamples.length > 45) this.frameSamples.shift();
    if (this.frameSamples.length < 30) return null;

    const avg = this.frameSamples.reduce((a, b) => a + b, 0) / this.frameSamples.length;
    if (avg > 48) {
      this.slowDuration += dt;
      if (this.slowDuration >= 9.0) {
        const idx = QUALITY_ORDER.indexOf(this.currentKey);
        if (idx > 0) {
          this.downgradeCooldown = 25;
          return this.setProfile(QUALITY_ORDER[idx - 1], { manual: false });
        }
      }
    } else {
      this.slowDuration = Math.max(0, this.slowDuration - dt * 2);
    }
    return null;
  }
}
