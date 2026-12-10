// ============================================================
// audio.js — 零素材程序化 WebAudio 音效引擎
// 懒加载 AudioContext（首次用户交互后激活），支持静音切换与防抖限频。
// ============================================================

const STORAGE_KEY = 'tc-audio';

class SoundEngine {
  constructor() {
    this._ctx = null;
    this._master = null;
    this._muted = false;
    this._lastPlay = new Map();
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === '0') this._muted = true;
    } catch { /* ignore storage errors */ }
  }

  get muted() { return this._muted; }

  setMuted(flag) {
    this._muted = !!flag;
    try { localStorage.setItem(STORAGE_KEY, this._muted ? '0' : '1'); } catch { /* ignore */ }
    if (this._master && this._ctx) {
      this._master.gain.setTargetAtTime(this._muted ? 0 : 0.22, this._ctx.currentTime, 0.02);
    }
    return this._muted;
  }

  toggle() {
    const next = !this._muted;
    this.setMuted(next);
    if (!next) {
      this.unlock();
      this.playSettle(true);
    }
    return this._muted;
  }

  unlock() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this._ctx) {
      try {
        this._ctx = new AC();
        this._master = this._ctx.createGain();
        this._master.gain.value = this._muted ? 0 : 0.22;
        this._master.connect(this._ctx.destination);
      } catch {
        return null;
      }
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    return this._ctx;
  }

  _ready(tag, cooldownMs = 350, force = false) {
    if (this._muted) return null;
    const ctx = this._ctx;
    if (!ctx || ctx.state !== 'running') return null;
    const now = performance.now();
    if (!force && now - (this._lastPlay.get(tag) || 0) < cooldownMs) return null;
    this._lastPlay.set(tag, now);
    return ctx;
  }

  _tone(ctx, freq, startOffset, dur, gainPeak, type = 'sine', endFreq = null) {
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.025, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this._master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(ctx, startOffset, dur, gainPeak, filterFreq = 420) {
    const t0 = ctx.currentTime + startOffset;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(filterFreq, t0);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreq * 0.25), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this._master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // 新聚落 / 城镇成长：柔和五声双音
  playSettle(force = false) {
    const ctx = this._ready('settle', 450, force);
    if (!ctx) return;
    this._tone(ctx, 523.25, 0, 0.26, 0.35, 'triangle');
    this._tone(ctx, 783.99, 0.11, 0.36, 0.32, 'sine');
  }

  // 时代跃升 / 恩赐 / 启迪：清亮三和弦微光
  playBless() {
    const ctx = this._ready('bless', 400);
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this._tone(ctx, f, i * 0.075, 0.42, 0.26 - i * 0.03, 'sine'));
  }

  // 灾害：低沉闷雷 / 地鸣
  playDisaster() {
    const ctx = this._ready('disaster', 500);
    if (!ctx) return;
    this._tone(ctx, 76, 0, 0.62, 0.48, 'sawtooth', 36);
    this._noise(ctx, 0.02, 0.55, 0.28, 300);
  }

  // 陨石天降：呼啸坠落 + 沉重撞击
  playMeteor() {
    const ctx = this._ready('meteor', 350);
    if (!ctx) return;
    this._tone(ctx, 560, 0, 0.22, 0.18, 'sine', 110);
    this._tone(ctx, 92, 0.16, 0.78, 0.62, 'triangle', 28);
    this._noise(ctx, 0.16, 0.72, 0.44, 640);
  }

  // 战争爆发 / 攻城：双记战鼓
  playWar() {
    const ctx = this._ready('war', 700);
    if (!ctx) return;
    this._tone(ctx, 118, 0, 0.28, 0.46, 'triangle', 54);
    this._tone(ctx, 96, 0.22, 0.38, 0.52, 'triangle', 46);
  }

  // 快照拍照：清脆快门声
  playShutter() {
    const ctx = this._ready('shutter', 200);
    if (!ctx) return;
    this._noise(ctx, 0, 0.055, 0.28, 2800);
    this._tone(ctx, 1400, 0.02, 0.04, 0.12, 'triangle', 700);
  }
}

export const sfx = new SoundEngine();
