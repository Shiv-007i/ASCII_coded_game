// Finale sound effects: pure Web Audio, no samples, no allocations beyond each gesture's short-lived nodes.
const FROST = [587.33, 622.25, 783.99, 880, 932.33, 1174.66, 1244.51, 1567.98, 1760, 1864.66, 2349.32]; // D Eb G A Bb
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export class FinaleSound {
  #savedMusic = null;

  constructor(sound) {
    this.sound = sound;
    const ctx = sound?.ctx;
    if (!ctx) return;
    const len = Math.ceil(ctx.sampleRate * 2.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 918273;
    for (let i = 0; i < len; i++) d[i] = (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
    this.curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = i / 511.5 - 1;
      this.curve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2);
    }
  }

  #ctx() {
    const c = this.sound?.ctx;
    return c && c.state !== 'closed' ? c : null;
  }

  #bus(ctx, wet = 0) {
    const out = ctx.createGain(), s = wet ? ctx.createGain() : null;
    if (this.sound.sounds) out.connect(this.sound.sounds);
    if (s && this.sound.room) { s.gain.value = wet; out.connect(s).connect(this.sound.room); }
    const done = () => { try { out.disconnect(); if (s) s.disconnect(); } catch {} };
    return { out, done };
  }

  #noise(ctx, to, t, dur, type, f0, f1, q, peak, { attack = 0.004, pan = 0, cut = false } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = pan ? ctx.createStereoPanner() : null;
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    if (cut) g.gain.linearRampToValueAtTime(0.0001, t + dur);
    else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(to); } else g.connect(to);
    s.start(t, rand(0, 1.5)); s.stop(t + dur + 0.02);
    return s;
  }

  #tone(ctx, to, t, dur, f0, f1, peak, { type = 'sine', attack = 0.003, pan = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = pan ? ctx.createStereoPanner() : null;
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(to); } else g.connect(to);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }

  silence() {
    const ctx = this.#ctx(), g = this.sound?.music?.gain;
    if (!ctx || !g) return;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    const cur = g.value;
    if (this.#savedMusic === null) this.#savedMusic = cur;
    g.setValueAtTime(cur, t);
    g.linearRampToValueAtTime(this.#savedMusic * 0.12, t + 0.04);
  }

  release() {
    const ctx = this.#ctx(), g = this.sound?.music?.gain;
    if (!ctx || !g || this.#savedMusic === null) return;
    const t = ctx.currentTime, target = this.#savedMusic;
    this.#savedMusic = null;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(target, t + 0.9);
  }

  gather(seconds = 1.6) {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const dur = clamp(Number(seconds) || 1.6, 0.25, 8), t = ctx.currentTime, { out, done } = this.#bus(ctx, 0.18);
    // Reversed swell cut dead at the end.
    const swell = this.#noise(ctx, out, t, dur, 'bandpass', 200, 5000, 1.3, 0.34, { attack: dur - 0.004, cut: true });
    // Deep falling sine drone.
    this.#tone(ctx, out, t, dur, 90, 38, 0.28, { attack: dur * 0.72 });
    // Two soft heartbeats.
    const b1 = t + dur * 0.26, b2 = t + dur * 0.56;
    for (const [bt, amp, f] of [[b1, 0.22, 68], [b1 + 0.11, 0.12, 56], [b2, 0.24, 72], [b2 + 0.11, 0.13, 58]]) {
      if (bt + 0.14 < t + dur) this.#tone(ctx, out, bt, 0.15, f, 32, amp, { attack: 0.014 });
    }
    swell.onended = done;
  }

  slice(i = 0) {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const idx = Math.max(0, Number(i) || 0), t = ctx.currentTime, { out, done } = this.#bus(ctx, 0.26);
    const pan = (idx % 2 ? 1 : -1) * clamp(0.45 + (idx % 3) * 0.12, 0.4, 0.8), lift = 1 + Math.min(idx, 20) * 0.028;
    this.#noise(ctx, out, t, rand(0.04, 0.09), 'bandpass', 2000 * lift, 9000 * lift, 1.6, 0.26, { attack: 0.006, pan });
    const base = 2200 * lift * rand(0.95, 1.08), count = 3 + (idx % 3); let last = null;
    for (let k = 0; k < count; k++) {
      const f = clamp(base * [1, 1.47, 1.93, 2.51, 3.04][k], 2200, 7000);
      last = this.#tone(ctx, out, t + 0.004, 0.25 / (1 + k * 0.22), f, f * rand(0.985, 1.01), 0.05 / (1 + k * 0.35), { attack: 0.002, pan });
    }
    last.onended = done;
  }

  crack() {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const t = ctx.currentTime, n = 5 + Math.floor(Math.random() * 5), { out, done } = this.#bus(ctx, 0.22);
    let maxEnd = 0, last = null;
    for (let k = 0; k < n; k++) {
      const at = t + rand(0, 0.32), dur = rand(0.015, 0.045), f = rand(2800, 9200), pan = rand(-0.7, 0.7);
      this.#noise(ctx, out, at, dur * 0.65, 'highpass', f * 0.8, f, 2.8, rand(0.08, 0.16), { attack: 0.001, pan });
      const s = this.#tone(ctx, out, at, dur, f, f * rand(0.86, 0.96), rand(0.04, 0.09), { attack: 0.001, pan });
      if (at + dur > maxEnd) { maxEnd = at + dur; last = s; }
    }
    last.onended = done;
  }

  shatter() {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const t = ctx.currentTime, { out, done } = this.#bus(ctx, 0.32);
    // Sub drop from 150 to 28 Hz.
    this.#tone(ctx, out, t, 1.1, 150, 28, 0.32, { attack: 0.006 });
    // Distorted body hit.
    const drive = ctx.createWaveShaper(), dGain = ctx.createGain();
    drive.curve = this.curve; drive.oversample = '2x'; dGain.gain.value = 0.28; drive.connect(dGain).connect(out);
    this.#tone(ctx, drive, t, 0.32, 180, 48, 0.72, { type: 'triangle', attack: 0.003 });
    this.#noise(ctx, drive, t, 0.2, 'bandpass', 1400, 320, 0.9, 0.55, { attack: 0.002 });
    // Wash of noise into room reverb.
    const wash = ctx.createGain();
    if (this.sound.room) wash.connect(this.sound.room);
    const tail = this.#noise(ctx, wash, t, 1.6, 'bandpass', 4200, 900, 0.6, 0.28, { attack: 0.015 });
    // 60 to 90 glass shards, denser at the start, falling pitch, wide stereo.
    const shards = 60 + Math.floor(Math.random() * 31);
    for (let k = 0; k < shards; k++) {
      const at = t + Math.random() ** 2.2 * 1.4, dur = rand(0.03, 0.14), f = rand(1800, 9000);
      this.#tone(ctx, out, at, dur, f, f * rand(0.68, 0.92), rand(0.009, 0.022), { attack: 0.001, pan: rand(-0.95, 0.95) });
    }
    tail.onended = () => { try { drive.disconnect(); dGain.disconnect(); wash.disconnect(); } catch {} done(); };
  }

  ember() {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const t = ctx.currentTime, dur = 1.4, { out, done } = this.#bus(ctx, 0.2);
    const roar = this.#noise(ctx, out, t, dur, 'lowpass', 140, 420, 0.9, 0.34, { attack: 0.12 });
    this.#noise(ctx, out, t, dur, 'bandpass', 620, 280, 0.7, 0.16, { attack: 0.08 });
    for (let k = 0; k < 28; k++) {
      const at = t + rand(0.02, dur - 0.05), pan = rand(-0.85, 0.85);
      this.#noise(ctx, out, at, rand(0.01, 0.03), 'bandpass', rand(2400, 6800), rand(1800, 4200), 3.2, rand(0.04, 0.11), { attack: 0.001, pan });
    }
    roar.onended = done;
  }

  frost() {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const t = ctx.currentTime, dur = 1.4, { out, done } = this.#bus(ctx, 0.78);
    // Cold airy noise sweeping upward.
    const air = this.#noise(ctx, out, t, dur, 'bandpass', 1800, 6500, 1.4, 0.1, { attack: 0.28 });
    // Rising glassy arpeggio in D Eb G A Bb.
    let last = air;
    FROST.forEach((f, i) => {
      const at = t + i * 0.095, pan = Math.sin(i * 1.1) * 0.65, len = Math.max(0.28, dur - i * 0.075);
      last = this.#tone(ctx, out, at, len, f, f * 1.003, 0.055, { attack: 0.005, pan });
      this.#tone(ctx, out, at, len * 0.6, f * 2.008, f * 2.012, 0.022, { attack: 0.003, pan });
    });
    last.onended = done;
  }

  drip(power = 0.7) {
    const ctx = this.#ctx(); if (!ctx || !this.noise) return;
    const p = clamp(Number(power) || 0, 0, 1); if (p < 0.005) return;
    const t = ctx.currentTime, { out, done } = this.#bus(ctx, 0.35), pan = rand(-0.35, 0.35);
    this.#tone(ctx, out, t, 0.095, 500 + rand(0, 140), 1300 + rand(0, 100), 0.18 * p, { attack: 0.003, pan });
    const echo = this.#tone(ctx, out, t + rand(0.055, 0.085), 0.075, 680 + rand(0, 120), 1400, 0.085 * p, { attack: 0.003, pan: -pan * 0.5 });
    this.#noise(ctx, out, t + 0.006, 0.045, 'bandpass', 2200, 3800, 1.8, 0.07 * p, { attack: 0.003, pan });
    echo.onended = done;
  }
}
