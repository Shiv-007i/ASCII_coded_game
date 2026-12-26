// The players. Every instrument is worked out from how the real one moves: strings that lose their high notes first,
// a hammer in felt, ten people bowing not quite together, air breaking on the edge of a bamboo flute.
// render*(): plain numbers in, plain samples out, so they can be tested without a sound card.
const TAU = Math.PI * 2, hz = (n) => 440 * 2 ** ((n - 69) / 12);
const dice = (seed) => { let s = seed % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
// A bell-shaped boost at f, as wood and skin give it.
function resonance(d, sr, f, gain, q) {
  const A = 10 ** (gain / 40), w = TAU * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A, b0 = (1 + al * A) / a0, b1 = -2 * c / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
}
const lowpass = (d, sr, f) => { const k = 1 - Math.exp(-TAU * f / sr); let y = 0; for (let i = 0; i < d.length; i++) d[i] = y += (d[i] - y) * k; };
function finish(channels, peak = 0.9, loops = false) { // same loudness for all, no click at the end
  let top = 1e-9, mean = 0; for (const d of channels) { for (const v of d) mean += v; mean /= d.length; for (let i = 0; i < d.length; i++) { d[i] -= mean; top = Math.max(top, Math.abs(d[i])); } mean = 0; }
  for (const d of channels) { const n = loops ? 0 : Math.min(2000, d.length >> 2); for (let i = 0; i < d.length; i++) d[i] *= peak / top * (i >= d.length - n ? (d.length - i) / n : 1); } return channels;
}
// One plucked string, tuned to a fraction of a sample. bright 0..1, ring: seconds until it is silent, pick: where the nail meets it.
function pluck(sr, f, seconds, { bright = 0.5, ring = 4, pick = 0.13, seed = 1, buzz = 0 }) {
  const n = Math.ceil(seconds * sr), out = new Float32Array(n), r = dice(seed), damp = 0.5 - bright * 0.38, period = sr / f - damp, whole = Math.floor(period - 0.1), part = period - whole, ap = (1 - part) / (1 + part), loss = 10 ** (-3 / (f * ring));
  const line = new Float32Array(whole), soft = 0.25 + bright * 0.7; let lp = 0; for (let i = 0; i < whole; i++) line[i] = lp += ((r() * 2 - 1) - lp) * soft; const gap = Math.max(1, Math.round(whole * pick)), copy = line.slice(); for (let i = 0; i < whole; i++) line[i] = copy[i] - copy[(i - gap + whole) % whole] * 0.9;
  let was = 0, x1 = 0, y1 = 0, at = 0; for (let i = 0; i < n; i++) { const v = line[at]; out[i] = v; const d = v * (1 - damp) + was * damp; was = v; let x = d * loss; if (buzz) x = x > 0 ? x / (1 + buzz * x * Math.exp(-i / sr * 5)) : x; const y = ap * (x - y1) + x1; x1 = x; y1 = y; line[at] = y; at = (at + 1) % whole; }
  return out;
}
const mix = (...all) => { const n = Math.max(...all.map(([d]) => d.length)), o = new Float32Array(n); for (const [d, g, late = 0] of all) for (let i = 0; i < d.length && i + late < n; i++) o[i + late] += d[i] * g; return o; };
const burst = (sr, seconds, fall, f, seed) => { const d = new Float32Array(Math.ceil(seconds * sr)), r = dice(seed); for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * Math.exp(-i / sr * fall); lowpass(d, sr, f); return d; };
export const INSTRUMENTS = {
  // Silk strings on a long box of paulownia. Two ways of swinging at once, so the tone breathes.
  koto(sr, note) { const f = hz(note), ring = 5.5 * (220 / f) ** 0.45; const side = (s) => { const d = mix([pluck(sr, f * 2 ** (s * 0.5 / 1200), Math.min(5, ring), { bright: 0.62, ring, seed: note * 7 + s + 5 }), 1], [pluck(sr, f * 2 ** (-s * 1.3 / 1200), Math.min(5, ring), { bright: 0.4, ring: ring * 0.7, pick: 0.21, seed: note * 11 + s + 9 }), 0.5], [burst(sr, 0.02, 320, 5200, note + s + 3), 0.5]); resonance(d, sr, 196, 5, 2); resonance(d, sr, 430, 3.5, 2.4); resonance(d, sr, 1250, 2, 1.6); lowpass(d, sr, 6800); return d; }; return finish([side(-1), side(1)]); },
  // Skin instead of wood, a big plectrum, and a string that rattles a little.
  shamisen(sr, note) { const f = hz(note), d = mix([pluck(sr, f, 1.3, { bright: 0.82, ring: 1.15, pick: 0.08, seed: note * 13, buzz: 0.5 }), 1], [burst(sr, 0.09, 60, 900, note + 1), 0.9]); resonance(d, sr, 560, 6, 1.8); resonance(d, sr, 2100, 4, 1.4); return finish([d, d.slice()]); },
  // A section of ten. Each has a place, a pitch and a trembling hand of his own. Loops without a seam.
  strings(sr, note) {
    const f = hz(note), n = Math.ceil(sr * 4), over = Math.ceil(sr * 1.2), ch = [new Float32Array(n + over), new Float32Array(n + over)], r = dice(note * 23 + 5);
    for (let v = 0; v < 10; v++) { const cents = (r() + r() + r() - 1.5) * 13, rate = 4.7 + r() * 1.5, deep = (3 + r() * 6) / 1200 * Math.LN2, start = r() * TAU, pan = v / 9, l = Math.cos(pan * Math.PI / 2), g = Math.sin(pan * Math.PI / 2), base = f * 2 ** (cents / 1200) / sr, swell = 0.12 + r() * 0.2, at = r() * TAU; let p = r();
      for (let i = 0; i < n + over; i++) { const t = i / sr, step = base * (1 + deep * Math.sin(TAU * rate * t + start)); p += step; if (p >= 1) p -= 1; let s = 2 * p - 1; if (p < step) { const q = p / step; s -= q + q - q * q - 1; } else if (p > 1 - step) { const q = (p - 1) / step; s -= q * q + q + q + 1; } s *= 1 + swell * Math.sin(t * 1.9 + at); ch[0][i] += s * l; ch[1][i] += s * g; } }
    const done = ch.map((d) => { lowpass(d, sr, 2600); lowpass(d, sr, 5200); resonance(d, sr, 290, 3, 1.4); resonance(d, sr, 1150, 2.5, 1.2); const o = d.slice(0, n); for (let i = 0; i < over; i++) { const k = i / over; o[i] = d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k); } return o; });
    let top = 0; for (const d of done) for (const v of d) top = Math.max(top, Math.abs(v)); for (const d of done) for (let i = 0; i < n; i++) d[i] *= 0.8 / top; return done; },
  // A low string through an amplifier that is far too loud: this drives a fight.
  growl(sr, note) { const f = hz(note), n = Math.ceil(sr * 0.75), ch = [new Float32Array(n), new Float32Array(n)]; ch.forEach((d, c) => { let a = 0.13 + c * 0.4, b = 0.6, e = 0.3; for (let i = 0; i < n; i++) { const t = i / sr; a += f / sr * (c ? 1.004 : 0.997); b += f / sr * (c ? 0.994 : 1.005); e += f * 0.5 / sr; const raw = (a % 1 - 0.5) + (b % 1 - 0.5) + ((e % 1) < 0.5 ? 0.35 : -0.35); d[i] = Math.tanh(raw * (5 * Math.exp(-t * 5) + 1.6)) * Math.exp(-t * 4.2) * Math.min(1, t * 900); } resonance(d, sr, 720, 5, 1.1); resonance(d, sr, 2300, 4, 1.4); lowpass(d, sr, 5200); lowpass(d, sr, 7000); }); return finish(ch); },
  // Fight drums, short and hard: 0 kick, 1 snare with a taiko's skin, 2 closed metal, 3 crash, 4 to 6 toms from low to high.
  kit(sr, k) {
    const r = dice(k * 77 + 13), n = Math.ceil(sr * [0.24, 0.3, 0.07, 1.7, 0.42, 0.36, 0.3][k]), ch = [new Float32Array(n), new Float32Array(n)]; let ph = 0, last = [0, 0];
    for (let i = 0; i < n; i++) { const t = i / sr, w = [r() * 2 - 1, r() * 2 - 1], high = w.map((v, c) => { const h = v - last[c]; last[c] = v; return h; });
      if (k === 0) { ph += TAU * (54 + 210 * Math.exp(-t * 58)) / sr; const v = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 15) + w[0] * Math.exp(-t * 420) * 0.7; ch[0][i] = ch[1][i] = v; }
      else if (k === 1) { ph += TAU * (196 + 120 * Math.exp(-t * 60)) / sr; for (const c of [0, 1]) ch[c][i] = Math.tanh((Math.sin(ph) * 0.8 + Math.sin(ph * 1.59) * 0.4) * Math.exp(-t * 21) + (w[c] * 0.55 + high[c] * 0.5) * (Math.exp(-t * 17) + 0.6 * Math.exp(-t * 90))); }
      else if (k === 2) for (const c of [0, 1]) ch[c][i] = (high[c] + 0.35 * Math.sin(TAU * 8300 * t) * Math.sin(TAU * 5270 * t)) * Math.exp(-t * 75);
      else if (k === 3) for (const c of [0, 1]) ch[c][i] = (high[c] * 0.8 + w[c] * 0.25 * Math.exp(-t * 9)) * (Math.exp(-t * 3) + Math.exp(-t * 30));
      else { const f = [82, 118, 164][k - 4]; ph += TAU * f * (1 + 0.55 * Math.exp(-t * 30)) / sr; ch[0][i] = ch[1][i] = Math.tanh((Math.sin(ph) + 0.45 * Math.sin(ph * 1.594)) * 1.7) * Math.exp(-t * (11 + k)) + w[0] * Math.exp(-t * 160) * 0.5; } }
    return finish(ch);
  },
  // Sixteen singers on one open vowel: throats that buzz, shaped by the mouth. Loops without a seam.
  choir(sr, note) {
    const f = hz(note), n = Math.ceil(sr * 4), over = Math.ceil(sr * 1.2), r = dice(note * 37 + 11), ch = [new Float32Array(n + over), new Float32Array(n + over)];
    for (let v = 0; v < 16; v++) { const cents = (r() + r() + r() - 1.5) * 20, rate = 4.4 + r() * 1.6, deep = (5 + r() * 12) / 1200 * Math.LN2, start = r() * TAU, pan = v / 15, l = Math.cos(pan * Math.PI / 2), g = Math.sin(pan * Math.PI / 2), base = f * 2 ** (cents / 1200) / sr; let p = r(); for (let i = 0; i < n + over; i++) { p += base * (1 + deep * Math.sin(TAU * rate * i / sr + start)); p -= Math.floor(p); const s = Math.max(0, 1 - p * 2.6) ** 2 - 0.13; ch[0][i] += s * l; ch[1][i] += s * g; } }
    const mouth = note >= 60 ? [[850, 1, 7], [1220, 0.6, 9], [2810, 0.3, 12]] : [[690, 1, 7], [1090, 0.55, 9], [2480, 0.24, 12]];
    return finish(ch.map((d) => { const o = new Float32Array(n + over); for (let i = 0; i < d.length; i++) o[i] = d[i] * 0.16; for (const [at, level, q] of mouth) { const w = TAU * at / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, b1 = -2 * Math.cos(w) / a0, b2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < d.length; i++) { const y = al / a0 * (d[i] - x2) - b1 * y1 - b2 * y2; x2 = x1; x1 = d[i]; y2 = y1; y1 = y; o[i] += y * level; } }
      const e = o.slice(0, n); for (let i = 0; i < over; i++) { const k = i / over; e[i] = o[i] * Math.sqrt(k) + o[n + i] * Math.sqrt(1 - k); } return e; }), 0.8, true);
  },
  // Drums: a skin is a plate of modes, and the wood around it answers. note 0 the great one, 1 middle, 2 small and tight, 3 the rim.
  drum(sr, k) { const [f, long, tight, stick] = [[52, 2.4, 1, 0.5], [84, 1.3, 1.4, 0.6], [236, 0.3, 2.6, 0.9], [720, 0.11, 5, 1.2]][k], n = Math.ceil(sr * long), d = new Float32Array(n), r = dice(k * 31 + 3); [[1, 1, 2.1], [1.594, 0.55, 4.2], [2.136, 0.36, 6], [2.296, 0.26, 7], [2.653, 0.2, 9], [2.918, 0.16, 11], [3.5, 0.1, 14]].forEach(([m, level, fall]) => { let ph = r() * 0.3; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * f * m * (1 + 0.32 * Math.exp(-t * 26)) / sr; d[i] += Math.sin(ph) * level * Math.exp(-t * fall * tight * (1.6 / long) ** 0.5); } }); const hit = burst(sr, 0.06, 90 * tight ** 0.4, 1800 + k * 1500, k + 71), air = burst(sr, Math.min(0.5, long), 14 * tight, 420 + k * 500, k + 91); for (let i = 0; i < n; i++) d[i] += (hit[i] ?? 0) * stick * 1.6 + (air[i] ?? 0) * 0.7; for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * 0.9); return finish([d, d.slice()], 0.95); },
};
// A room of wood and stone: a few early answers, then a tail whose high end dies first.
export function renderRoom(sr, seconds = 3.2) {
  return [0, 1].map((c) => { const n = Math.ceil(sr * seconds), d = new Float32Array(n), r = dice(501 + c * 77), bands = [[260, 1.0, 2.5], [1700, 0.62, 3.3], [6500, 0.3, 6.2]].map(([f, level, fall]) => { const b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = r() * 2 - 1; lowpass(b, sr, f); lowpass(b, sr, f * 1.5); let e = 0; for (const v of b) e += v * v; const k = level / Math.sqrt(e / n); for (let i = 0; i < n; i++) d[i] += b[i] * k * Math.exp(-i / sr * fall) * (1 - Math.exp(-i / sr * 45)); return b; }); void bands;
    for (const [ms, g] of [[11, 0.8], [17.3, -0.62], [23.9, 0.55], [31.7, -0.44], [43.1, 0.36], [58.3, 0.28]]) { const at = Math.round((ms + c * 2.7) / 1000 * sr); for (let i = 0; i < 40; i++) d[at + i] += g * 5 * Math.exp(-i / 9) * (r() * 0.5 + 0.75); } let e = 0; for (const v of d) e += v * v; const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= k; return d; });
}

export class Orchestra {
  #shelf = new Map(); #asked = new Set();
  // out: dry, room: where the hall listens
  constructor(ctx, out, room) { this.ctx = ctx; this.out = out; this.room = room; this.wave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.34, 0.2, 0.07, 0.05, 0.02, 0.012])); const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = n.getChannelData(0), r = dice(99); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; this.breath = n;
    try { this.workers = Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency ?? 4) - 2)) }, () => { const w = new Worker(new URL('./orchestra-worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => this.#keep(data.key, data.ch); return w; }); } catch { this.workers = null; /* then it is made here */ } }
  #keep(key, ch) { const b = this.ctx.createBuffer(ch.length, ch[0].length, this.ctx.sampleRate); ch.forEach((d, i) => b.copyToChannel(d, i)); this.#shelf.set(key, b); this.onkeep?.(key, b); }
  // Asks for a sound; it is there a moment later. A player whose note is not ready yet stays silent for that note.
  ask(name, ...args) { const key = name + args; if (this.#asked.has(key)) return this.#shelf.get(key); this.#asked.add(key); if (this.workers) this.workers[this.#asked.size % this.workers.length].postMessage({ key, name, args, sr: this.ctx.sampleRate }); else this.#keep(key, name === 'room' ? renderRoom(this.ctx.sampleRate) : (INSTRUMENTS[name] ?? FOLEY[name])(this.ctx.sampleRate, ...args)); return this.#shelf.get(key); }
  // Notes are worked out when first needed; neighbours share one, a tone or less away.
  sample(name, note) {
    const fixed = name === 'drum' || name === 'kit', base = fixed ? note : Math.round(note / 2) * 2, b = this.ask(name, base);
    return [b, fixed ? 1 : 2 ** ((note - base) / 12)];
  }
  #to(node, pan, send, to) { const { ctx } = this; let n = node; if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; } n.connect(to ?? this.out); if (send) { const w = ctx.createGain(); w.gain.value = send; n.connect(w).connect(this.room); } }
  // Struck and plucked things. v 0..1: how hard; softer is also darker.
  strike(name, note, t, v, { pan = 0, send = 0.3, to, long, bend = 0, dark = 1 } = {}) {
    const { ctx } = this, [b, rate] = this.sample(name, note); if (!b) return; const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); s.buffer = b; s.playbackRate.setValueAtTime(rate * 2 ** (bend / 12), t); if (bend) s.playbackRate.exponentialRampToValueAtTime(rate, t + 0.09);
    f.type = 'lowpass'; f.Q.value = 0.2; f.frequency.value = Math.min(18000, (900 + 9500 * v ** 1.3) * dark); g.gain.setValueAtTime(v ** 1.35, t); if (long) { g.gain.setValueAtTime(v ** 1.35, t + long); g.gain.setTargetAtTime(0, t + long, 0.12); }
    s.connect(f).connect(g); this.#to(g, pan, send, to); s.start(t); if (long) s.stop(t + long + 1);
  }
  // One of several takes of a hand, a foot or a blade.
  foley(name, t, v, { takes = 5, kind, rate = 1, pan = 0, send = 0.15, to } = {}) { const take = this.last = ((this.last ?? 0) + 1 + Math.floor(Math.random() * (takes - 1))) % takes, b = kind ? this.ask(name, take, kind) : this.ask(name, take); if (!b) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = v * (0.88 + Math.random() * 0.24); s.connect(g); this.#to(g, pan, send, to); s.start(t); }
  // Bowed together. swell: where in the note it is loudest.
  bow(note, t, seconds, v, { pan = 0, send = 0.5, to, attack = 0.7, open = 2200, swell = 0.5, who = 'strings', fall = 0.32 } = {}) {
    const { ctx } = this, [b, rate] = this.sample(who, note); if (!b) return; const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), end = t + seconds; s.buffer = b; s.loop = true; s.playbackRate.value = rate; f.type = 'lowpass'; f.Q.value = 0.1; f.frequency.setValueAtTime(open * 0.4, t); f.frequency.linearRampToValueAtTime(open, t + Math.max(attack, seconds * swell)); f.frequency.linearRampToValueAtTime(open * 0.5, end + 0.8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.8, t + attack); g.gain.linearRampToValueAtTime(v, t + Math.max(attack + 0.01, seconds * swell)); g.gain.linearRampToValueAtTime(v * 0.75, Math.max(end, t + attack + 0.02)); g.gain.setTargetAtTime(0, Math.max(end, t + attack + 0.02), fall); s.connect(f).connect(g); this.#to(g, pan, send, to); s.start(t, (note * 0.37) % 3); s.stop(end + attack + fall * 6);
  }
  // Bamboo flute: comes from a little below, blooms, begins to tremble late, and lets the air be heard. from: the note before, to slide out of.
  blow(note, t, seconds, v, { from = null, pan = 0.1, send = 0.55, to } = {}) {
    const { ctx } = this, f = hz(note), o = ctx.createOscillator(), g = ctx.createGain(), tone = ctx.createBiquadFilter(), sway = ctx.createOscillator(), deep = ctx.createGain(), beat = ctx.createGain(), air = ctx.createBufferSource(), lip = ctx.createBiquadFilter(), edge = ctx.createBiquadFilter(), ag = ctx.createGain(), all = ctx.createGain(), end = t + seconds;
    o.setPeriodicWave(this.wave); const start = from !== null && Math.abs(from - note) < 5 ? hz(from) : f * 0.955; o.frequency.setValueAtTime(start, t); o.frequency.exponentialRampToValueAtTime(f * 1.004, t + 0.11); o.frequency.exponentialRampToValueAtTime(f, t + 0.24); if (seconds > 1.2) o.frequency.setTargetAtTime(f * 0.985, end - 0.12, 0.12);
    sway.frequency.setValueAtTime(3.9, t); sway.frequency.linearRampToValueAtTime(5.3, end); deep.gain.setValueAtTime(0, t + Math.min(0.45, seconds * 0.5)); deep.gain.linearRampToValueAtTime(f * 0.011, end); beat.gain.setValueAtTime(0, t + 0.3); beat.gain.linearRampToValueAtTime(v * 0.16, end); sway.connect(deep).connect(o.frequency); sway.connect(beat).connect(g.gain);
    tone.type = 'lowpass'; tone.Q.value = 0.4; tone.frequency.setValueAtTime(f * 1.6, t); tone.frequency.linearRampToValueAtTime(f * 4.2, t + Math.min(0.5, seconds * 0.5)); tone.frequency.linearRampToValueAtTime(f * 2, end + 0.2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.7, t + 0.09); g.gain.linearRampToValueAtTime(v, t + Math.max(0.14, seconds * 0.45)); g.gain.linearRampToValueAtTime(v * 0.55, Math.max(end, t + 0.2)); g.gain.setTargetAtTime(0, Math.max(end, t + 0.2), 0.09);
    air.buffer = this.breath; air.loop = true; lip.type = 'bandpass'; lip.frequency.value = f * 2.02; lip.Q.value = 5; edge.type = 'highshelf'; edge.frequency.value = 3000; edge.gain.value = -9; ag.gain.setValueAtTime(0, t); ag.gain.linearRampToValueAtTime(v * 1.5, t + 0.035); ag.gain.setTargetAtTime(v * 0.42, t + 0.05, 0.08); ag.gain.setTargetAtTime(0, end, 0.07);
    o.connect(tone).connect(g).connect(all); air.connect(lip).connect(edge).connect(ag).connect(all); this.#to(all, pan, send, to); for (const n of [o, sway]) { n.start(t); n.stop(end + 0.8); } air.start(t, (t * 0.71) % 1.3); air.stop(end + 0.8);
  }
}

// Hands, feet and steel: each sound exists in several takes, because nobody steps twice the same way.
export const FOLEY = {
  // Two blades meeting: many modes that do not belong together, each with its own life, and the hard bite at the start.
  clash(sr, take) { const r = dice(take * 97 + 11), n = Math.ceil(sr * 1.6), ch = [new Float32Array(n), new Float32Array(n)]; for (let m = 0; m < 26; m++) { const f = 780 * (1 + m * 0.41 + r() * 0.3) * (0.92 + take * 0.035), level = (0.35 + r() * 0.65) / (1 + m * 0.09), fall = 3.2 + m * 0.55 + r() * 5, split = 1 + (r() - 0.5) * 0.0035; if (f > 13000) break; for (const [c, d] of ch.entries()) { const w = TAU * f * (c ? split : 1) / sr, ph = r() * TAU; for (let i = 0; i < n; i++) d[i] += Math.sin(w * i + ph) * level * Math.exp(-i / sr * fall); } } for (const d of ch) { const bite = burst(sr, 0.03, 170, 11000, take + 5), body = burst(sr, 0.12, 45, 500, take + 9); for (let i = 0; i < body.length; i++) d[i] += (bite[i] ?? 0) * 7 + body[i] * 3; } return finish(ch, 0.9); },
  // A cut that lands: cloth gives, then weight.
  hit(sr, take) { const r = dice(take * 41 + 3), n = Math.ceil(sr * 0.5), d = new Float32Array(n); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (62 + 90 * Math.exp(-t * 38) + take * 4) / sr; d[i] = Math.sin(ph) * Math.exp(-t * 13) * 1.1; } const slap = burst(sr, 0.09, 55, 2600, take + 17), rip = burst(sr, 0.16, 22, 7000, take + 31); for (let i = 0; i < rip.length; i++) d[i] += (slap[i] ?? 0) * 3.2 + rip[i] * 0.5 * (0.4 + 0.6 * r()); for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * 1.2); return finish([d, d.slice()]); },
  // A foot: heel, a hundred grains giving way, toe. kind: how the ground is made.
  step(sr, take, kind = 'dirt') { const K = { dirt: [130, 60, 2300, 0.16, 0.8], grass: [90, 90, 4200, 0.2, 0.35], snow: [70, 170, 3300, 0.26, 0.5], wood: [150, 10, 1500, 0.1, 1.7], stone: [170, 26, 3600, 0.09, 1.1] }[kind], r = dice(take * 53 + kind.length * 7 + 1), n = Math.ceil(sr * 0.42), d = new Float32Array(n); const heel = burst(sr, 0.05, 80, K[0] * 3.2, take + 3), toe = burst(sr, 0.05, 95, K[0] * 4.5, take + 8), late = Math.floor(sr * (0.075 + r() * 0.03)); for (let i = 0; i < heel.length; i++) { d[i] += heel[i] * 5 * K[4]; d[i + late] += toe[i] * 2.6 * K[4]; }
    for (let g = 0; g < K[1]; g++) { const at = Math.floor((r() ** 1.5 * K[3] + (r() < 0.35 ? 0.08 : 0)) * sr), long = Math.floor(sr * (0.0008 + r() * 0.004)), level = r() ** 2 * 0.9; for (let i = 0; i < long * 4 && at + i < n; i++) d[at + i] += (r() * 2 - 1) * level * Math.exp(-i / long); } if (kind === 'wood') { for (const [f, l] of [[182, 0.8], [331, 0.45], [612, 0.2]]) for (let i = 0; i < n; i++) d[i] += Math.sin(TAU * f * (1 + take * 0.02) * i / sr) * l * Math.exp(-i / sr * 32) * 0.5; } lowpass(d, sr, K[2] * 1.6); return finish([d], 0.8); },
};
