// All sound is made here, in code: no recordings, no samples. The music is original.
//
// Sound: every blow is four layers that start together: sub, body, detail, tail. A sharp whoosh runs ahead of it.
// Music: 140 beats a minute, felt at half that. A dark drone and a slow heart while he wanders; when the blade comes
// out, one held breath, then taiko, a deep gliding bass, distorted shamisen and voices.
const SCALE = [0, 1, 5, 7, 8];                       // miyako-bushi: the dark one
const D = 146.83, STEP = 60 / 140 / 4;               // sixteenth notes
const tone = (degree, octave = 0) => D * 2 ** ((SCALE[((degree % 5) + 5) % 5] + 12 * (Math.floor(degree / 5) + octave)) / 12);

// ---- the piece, in bars of sixteen steps ----
const ROOTS = [0, 0, 4, 1, 0, 0, 3, 1];
const KOTO = [[[0, 5], [3, 6], [6, 8]], [[4, 7]], [[0, 9], [3, 8], [6, 6], [12, 5]], [], [[0, 5], [3, 8], [6, 10]], [[2, 9], [8, 8]], [[0, 7], [6, 6], [10, 5]], []];
const FLUTE = { 1: [[8, 8, 7]], 3: [[0, 7, 4], [5, 6, 3], [9, 5, 7]], 5: [[8, 10, 7]], 7: [[0, 9, 3], [4, 8, 3], [8, 6, 8]] };
const DON = ['x.....x...x.....', 'x.....x...x..xx.', 'x..x..x...x.....', 'x.x...x.x.x.xxxx'];
const SUB = ['x.........x.....', 'x.........x..x..', 'x.....x...x.....', 'x.........x.x...'];
const HAT = ['..h...h...h...h.', '..h...h...h.hhh.', '..h...h...h...h.', '..h.hhhh..hhhhhh'];
const RIFF = [[0, null, 0, 1, null, 0, 3, null, 0, null, 4, 3, 1, null, 0, null], [0, null, 0, 1, null, 0, 5, null, 4, 3, null, 1, 3, 1, 0, null], [4, null, 4, 5, null, 4, 6, null, 5, null, 4, 3, 1, null, 3, null], [1, null, 1, 3, null, 1, 5, 4, 3, null, 1, 0, 1, 3, 4, 5]];
const LEAD = [[[0, 5, 6], [6, 6, 4], [10, 8, 6]], [[0, 7, 12]], [[0, 9, 6], [6, 8, 4], [10, 7, 6]], [[0, 6, 8], [8, 5, 8]]];

import { Ambience } from './ambience.js';
import { THEMES } from './themes.js';
const hz = (n) => 440 * 2 ** ((n - 69) / 12), BEAT = 8; // steps in one beat of the story's music

export class Sound {
  theme = null; #playing = null; #since = 0; // theme: a name from themes.js while the story runs
  battle = 0; #next = 0; #step = 0; #strings = new Map(); #calmNow = true; #levels = { music: 0.6, sounds: 0.8 }; #call = 9; #bell = 16;

  constructor(ctx = new AudioContext()) {
    this.ctx = ctx;
    const gain = (v, ...to) => { const g = ctx.createGain(); g.gain.value = v; for (const t of to) g.connect(t); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    // Everything ends in one gentle compressor and a soft ceiling, so it is loud without breaking.
    const top = gain(0.92, ctx.destination), soft = ctx.createWaveShaper(); soft.curve = this.#curve(1.15); soft.oversample = '2x'; soft.connect(top);
    const glue = ctx.createDynamicsCompressor(); Object.entries({ threshold: -16, ratio: 3.5, attack: 0.006, release: 0.16, knee: 8 }).forEach(([k, v]) => { glue[k].value = v; }); glue.connect(soft);
    this.master = gain(0.95, glue); this.music = gain(0.6, this.master); this.sounds = gain(0.8, this.master);
    // A hall of stone: dark, wide, long.
    const hall = ctx.createConvolver(); hall.buffer = this.#hall(3.8); const wet = filter('lowpass', 5200, 0.4, this.master); hall.connect(wet);
    this.room = gain(0.5, hall);
    // Echo that jumps from side to side, in time with the music.
    const left = ctx.createDelay(1), right = ctx.createDelay(1), back = gain(0.42), panL = ctx.createStereoPanner(), panR = ctx.createStereoPanner();
    left.delayTime.value = right.delayTime.value = STEP * 3; panL.pan.value = -0.75; panR.pan.value = 0.75;
    this.echo = ctx.createGain(); const thin = filter('highpass', 320, 0.5, left); this.echo.connect(thin); left.connect(panL).connect(this.master); left.connect(right); right.connect(panR).connect(this.master); right.connect(back).connect(left); left.connect(gain(0.25, this.room));
    this.calm = gain(1, this.music); this.war = gain(0, this.music);
    // Voices and bass step aside for every big drum.
    this.duck = gain(1, this.war); this.calm.connect(gain(0.4, this.room)); this.war.connect(gain(0.1, this.room));
    const amp = ctx.createWaveShaper(); amp.curve = this.#curve(7); amp.oversample = '2x'; this.amp = gain(1, amp); // the shamisen's amplifier
    const bite = filter('peaking', 1500, 0.9, gain(0.3, this.war)); bite.gain.value = 7; amp.connect(filter('lowpass', 5200, 0.6, bite)); amp.connect(gain(0.07, this.echo));
    this.noise = this.#make(2, (t, i, r) => r());
    this.don = this.#drum(1.5, 150, 47, 24, 2.4, 0.55); this.do = this.#drum(0.8, 210, 88, 34, 1.7, 0.45); this.sub = this.#make(1.7, (t) => Math.tanh(Math.sin(2 * Math.PI * (36.7 * t + 1.35 * (1 - Math.exp(-t * 30)))) * 1.9) * Math.exp(-t * 1.7) * Math.min(1, t * 400));
    this.snap = this.#make(0.34, (t, i, r) => (r() * Math.exp(-t * 19) * 0.75 + Math.sin(t * 2 * Math.PI * (185 + 90 * Math.exp(-t * 60))) * Math.exp(-t * 22) * 0.8) * Math.min(1, t * 2500));
    this.tick = this.#make(0.07, (t, i, r) => r() * Math.exp(-t * 95)); this.rim = this.#make(0.16, (t, i, r) => (Math.sin(t * 4900) + Math.sin(t * 7750) * 0.7 + r() * 0.7) * 0.45 * Math.exp(-t * 48));
    this.glass = this.#make(1.6, (t, i, r) => { let v = r() * Math.exp(-t * 16) * 0.8; for (let k = 0; k < 14; k++) { const at = (k * 0.071) ** 1.25, q = t - at; if (q > 0) v += Math.sin(q * 2 * Math.PI * (2100 + ((k * 1733) % 5200))) * Math.exp(-q * (16 + k)) * 0.16; } return Math.tanh(v); });
    this.#air(gain, filter); this.place = new Ambience(ctx, this.sounds, this.room, this.noise); // what the village itself does, and small things people do with their hands
    this.#next = ctx.currentTime + 0.3;
  }

  #curve(drive) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } return c; }
  #make(seconds, f) {
    const { sampleRate } = this.ctx, b = this.ctx.createBuffer(1, Math.ceil(seconds * sampleRate), sampleRate), d = b.getChannelData(0); let seed = 1234567;
    const r = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
    for (let i = 0; i < d.length; i++) d[i] = f(i / sampleRate, i, r);
    const fade = Math.min(400, d.length); for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade; // no click at the end
    return b;
  }
  #hall(seconds) {
    const { sampleRate } = this.ctx, b = this.ctx.createBuffer(2, Math.ceil(seconds * sampleRate), sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let seed = 777 + c * 991, low = 0; for (let i = 0; i < d.length; i++) { const t = i / sampleRate; seed = (seed * 16807) % 2147483647; const n = seed / 1073741823.5 - 1; low += (n - low) * (0.75 * Math.exp(-t * 1.1) + 0.06); d[i] = t < 0.018 ? 0 : low * Math.exp(-t * 1.75) * 0.9; } }
    return b;
  }
  // A big drum: the pitch falls fast, the skin slaps, the body rings on its own notes, all pushed a little too hard.
  #drum(seconds, from, to, fall, drive, skin) {
    let a = 0, low = 0; const dt = 2 * Math.PI / this.ctx.sampleRate;
    return this.#make(seconds, (t, i, r) => {
      a += (to + (from - to) * Math.exp(-t * fall)) * dt; low += (r() - low) * 0.32;
      return Math.tanh((Math.sin(a) * Math.exp(-t * 3.4) + Math.sin(a * 1.593) * 0.32 * Math.exp(-t * 8) + Math.sin(a * 2.136) * 0.2 * Math.exp(-t * 11) + low * skin * 2.4 * Math.exp(-t * 42) + r() * 0.3 * Math.exp(-t * 260)) * drive) * 0.8;
    });
  }
  // Plucked string (Karplus-Strong). hard: struck with a plectrum and short, else long and round.
  #string(freq, hard) {
    const key = freq.toFixed(1) + hard;
    if (!this.#strings.has(key)) {
      const loop = new Float32Array(Math.max(2, Math.round(this.ctx.sampleRate / freq))); let last = 0;
      this.#strings.set(key, this.#make(hard ? 0.6 : 3.4, (t, i, r) => {
        const at = i % loop.length; if (i < loop.length) { last = last * (hard ? 0.1 : 0.55) + r() * (hard ? 0.9 : 0.45); loop[at] = last; }
        const out = loop[at]; loop[at] = (out + loop[(at + 1) % loop.length]) * 0.5 * (hard ? 0.984 : 0.9988);
        return out * Math.min(1, t * 1500) * Math.exp(-t * (hard ? 5.5 : 0.9)) * 1.3;
      }));
    }
    return this.#strings.get(key);
  }

  // ---- players ----
  #play(buffer, t, volume, to, { rate = 1, pan = 0, send = 0 } = {}) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = volume; s.connect(g); let out = g;
    if (pan) { out = this.ctx.createStereoPanner(); out.pan.value = pan; g.connect(out); }
    out.connect(to); if (send) { const w = this.ctx.createGain(); w.gain.value = send; out.connect(w).connect(this.room); } s.start(t);
  }
  // Moving air. path: filter frequency over the length, [start, middle, end]. pan: [from, to].
  #whoosh(t, seconds, volume, path, { q = 1.2, pan = [0, 0], send = 0.12, type = 'bandpass', peak = 0.45, to = this.sounds } = {}) {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(path[0], t); f.frequency.exponentialRampToValueAtTime(path[1], t + seconds * peak); f.frequency.exponentialRampToValueAtTime(path[2], t + seconds);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + seconds * peak); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    p.pan.setValueAtTime(pan[0], t); p.pan.linearRampToValueAtTime(pan[1], t + seconds);
    s.connect(f).connect(g).connect(p).connect(to); if (send) { const w = ctx.createGain(); w.gain.value = send; p.connect(w).connect(this.room); }
    s.start(t, (t * 0.37) % 1.4); s.stop(t + seconds + 0.02);
  }
  // Steel: partials that do not belong together, beating slightly against each other.
  #steel(t, freq, seconds, volume, { send = 0.35, bend = 1, to = this.sounds } = {}) {
    [[1, 1], [1.006, 0.7], [1.73, 0.6], [2.41, 0.5], [3.62, 0.42], [5.19, 0.3], [7.1, 0.16]].forEach(([k, level], i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), life = seconds / (1 + i * 0.28); o.frequency.setValueAtTime(freq * k, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * k * bend, t + life);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume * level, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + life);
      o.connect(g).connect(to); if (send) { const w = this.ctx.createGain(); w.gain.value = send; g.connect(w).connect(this.room); } o.start(t); o.stop(t + life + 0.02);
    });
  }
  // A falling low note: weight.
  #drop(t, from, to, seconds, volume) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds * 0.7); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); o.connect(g).connect(this.sounds); o.start(t); o.stop(t + seconds + 0.02); }
  #flute(t, freq, seconds, volume, to) {
    const { ctx } = this, out = ctx.createGain(), tail = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain(); sway.frequency.value = 4.7; depth.gain.setValueAtTime(0, t + 0.25); depth.gain.linearRampToValueAtTime(freq * 0.016, t + Math.min(1.3, seconds)); sway.connect(depth);
    for (const [k, v, type] of [[1, 1, 'sine'], [2, 0.16, 'sine'], [3, 0.09, 'triangle']]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = v; o.frequency.setValueAtTime(freq * k * 0.93, t); o.frequency.exponentialRampToValueAtTime(freq * k, t + 0.16); depth.connect(o.frequency); o.connect(g).connect(out); o.start(t); o.stop(t + seconds + 0.35); }
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(volume, t + 0.13); out.gain.setValueAtTime(volume, t + Math.max(0.14, seconds * 0.55)); out.gain.exponentialRampToValueAtTime(0.0001, t + seconds + 0.3);
    out.connect(to); tail.gain.value = 0.55; out.connect(tail).connect(this.room); out.connect(this.echo); sway.start(t); sway.stop(t + seconds + 0.35);
    this.#whoosh(t, 0.24, volume * 1.5, [freq * 3, freq * 2, freq * 1.6], { q: 1.5, to, send: 0.3 }); this.#whoosh(t, seconds, volume * 0.45, [freq * 2, freq * 2.03, freq * 2], { q: 6, to, send: 0.2 });
  }
  // Voices: many slightly different saws through the shape of an open mouth.
  #voices(t, notes, seconds, volume, to, attack = 0.5) {
    const { ctx } = this, out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(volume, t + attack); out.gain.setValueAtTime(volume, t + Math.max(attack, seconds - 0.4)); out.gain.exponentialRampToValueAtTime(0.0001, t + seconds + 0.3);
    const mouth = [[620, 5, 1], [1050, 7, 0.55], [2500, 9, 0.16]].map(([f, q, v]) => { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v * 2.4; b.connect(g).connect(out); return b; });
    for (const f of notes) [-13, -5, 6, 14].forEach((cents, i) => { const o = ctx.createOscillator(), p = ctx.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents; p.pan.value = (i - 1.5) * 0.5; o.connect(p); for (const b of mouth) p.connect(b); o.start(t); o.stop(t + seconds + 0.35); });
    out.connect(to); const w = ctx.createGain(); w.gain.value = 0.5; out.connect(w).connect(this.room);
  }

  // Strings: slow bows, dark and wide.
  #pad(t, notes, seconds, volume) {
    const { ctx } = this, out = ctx.createGain(), soft = ctx.createBiquadFilter(), w = ctx.createGain(); soft.type = 'lowpass'; soft.Q.value = 0.3; soft.frequency.setValueAtTime(420, t); soft.frequency.linearRampToValueAtTime(1500, t + seconds * 0.45); soft.frequency.linearRampToValueAtTime(500, t + seconds + 0.8);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(volume, t + 0.9); out.gain.setValueAtTime(volume, t + seconds - 0.2); out.gain.linearRampToValueAtTime(0.0001, t + seconds + 1); w.gain.value = 0.55; soft.connect(out).connect(this.calm); out.connect(w).connect(this.room);
    notes.forEach((n, k) => [-7, 6].forEach((cents, i) => { const o = ctx.createOscillator(), p = ctx.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = cents + k * 1.5; p.pan.value = (i - 0.5) * 1.1 * (k ? 1 : 0.2); o.connect(p).connect(soft); o.start(t); o.stop(t + seconds + 1.05); }));
  }
  // One step of a piece from themes.js.
  #sing(step, t) {
    const T = THEMES[this.#playing], bar = Math.floor(step / (BEAT * 4)), at = (step % (BEAT * 4)) / BEAT, n = bar % 8, round = Math.floor(bar / 8), chord = T.chords[n], by = T.by[round % T.by.length], long = STEP * BEAT, to = T.loud ? this.music : this.calm;
    if (at === 0 && chord) this.#pad(t, chord, long * (T.chords[(n + 1) % 8] ? 4 : 8), T.pad);
    if (T.drum && (at === 0 || (at === 2.5 && bar % 2))) this.#play(this.don, t, T.drum * (at ? 0.55 : 1), to, { rate: 0.8, send: 0.35 });
    if (T.pluck && chord && Number.isInteger(at * 2)) { const k = T.pluck[at * 2]; if (k !== null) this.#play(this.#string(hz(chord[k % chord.length] + (k ? 12 : 12)), false), t, 0.085, this.calm, { pan: 0.35 - k * 0.22, send: 0.5 }); }
    for (const [b, note, beats] of T.tune[n]) if (b === at) {
      if (by === 'koto' || by === 'both') { this.#play(this.#string(hz(note), false), t, 0.3, to, { pan: -0.12, send: 0.45 }); if (beats >= 1.5) this.#play(this.#string(hz(note), false), t + 0.09, 0.07, this.echo); }
      if (by === 'flute' || by === 'both') this.#flute(t, hz(note), beats * long * 0.96, by === 'both' ? 0.06 : 0.075, to);
      if (by === 'voices') { this.#voices(t, [hz(note - 24), hz(note - 12)], beats * long, 0.07, to, 0.18); }
      if (by === 'bell') this.#steel(t, hz(note), 3.2, 0.035, { send: 0.9, to });
    }
  }

  // ---- the piece ----
  #compose(step, t) {
    const at = step % 16, bar = Math.floor(step / 16), four = bar % 4, eight = bar % 8, war = this.battle, story = this.theme !== undefined && this.story;
    if (story) { if (this.theme !== this.#playing) { this.#playing = this.theme; this.#since = step; } if (this.#playing && (war < 0.5 || THEMES[this.#playing].loud)) this.#sing(step - this.#since, t); if (war < 0.03) return; }
    if (at === 0 && !story) { // the ground everything stands on
      this.#voices(t, [tone(ROOTS[eight], -2), tone(ROOTS[eight] === 0 ? 3 : ROOTS[eight], -2)], 16 * STEP, 0.05, this.music, 0.7);
      if (eight === 0 || eight === 4) this.#play(this.sub, t, 0.3, this.calm, { rate: 1 });
    }
    // Wandering: a slow heart, a few drops of koto, a flute far away.
    if (war < 0.5 && !story) {
      if (bar % 2 === 0 && (at === 0 || at === 3)) this.#play(this.don, t, at ? 0.12 : 0.2, this.calm, { rate: 0.8, send: 0.3 });
      for (const [s, d] of KOTO[eight]) if (s === at) for (const p of [-0.3, 0.3]) { this.#play(this.#string(tone(d, 0), false), t + (p + 0.3) * 0.012, 0.3, this.calm, { pan: p, rate: 1 + p * 0.004, send: 0.35 }); this.#play(this.#string(tone(d, 0), false), t, 0.09, this.echo); }
      for (const [s, d, n] of FLUTE[eight] ?? []) if (s === at) this.#flute(t, tone(d, 0), n * STEP * 1.1, 0.085, this.calm);
    }
    if (war < 0.03) return;
    const hit = (pattern) => pattern[four][at] !== '.';
    if (hit(DON)) { this.#play(this.don, t, at === 0 ? 0.62 : 0.46, this.war, { send: 0.12 }); this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.3, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.2); }
    if (at === 8) { this.#play(this.snap, t, 0.62, this.war, { send: 0.3 }); this.#play(this.rim, t, 0.35, this.war, { pan: -0.2 }); }
    if (war > 0.35 && hit(HAT)) this.#play(this.tick, t, 0.2 + 0.1 * (at % 4 === 2), this.war, { pan: at % 8 < 4 ? 0.35 : -0.35, rate: 1.1 });
    if (hit(SUB)) this.#play(this.sub, t, 0.42, this.duck, { rate: tone(ROOTS[eight], -2) / 36.7 });
    const note = RIFF[four][at]; if (note !== null) this.#play(this.#string(tone(note, 0), true), t, at % 4 === 0 ? 1 : 0.72, this.amp);
    if (at === 0 && war > 0.4) this.#voices(t, [tone(ROOTS[eight], 0), tone(ROOTS[eight] + 3, 0), tone(ROOTS[eight] + 5, 0)], 7 * STEP, 0.06, this.duck, 0.05);
    if (war > 0.65 && bar % 8 >= 4) for (const [s, d, n] of LEAD[four]) if (s === at) this.#flute(t, tone(d, 1), n * STEP, 0.075, this.war);
    if (four === 3 && at === 8) this.#whoosh(t, 8 * STEP, 0.22, [400, 1800, 9000], { q: 0.8, peak: 0.96, to: this.war });
  }
  schedule(until) { while (this.#next < until) { this.#compose(this.#step++, this.#next); this.#next += STEP; } }

  // ---- the world ----
  #air(gain, filter) {
    const { ctx } = this, loop = (type, f, q) => { const s = ctx.createBufferSource(), g = gain(0, this.sounds), n = filter(type, f, q, g); s.buffer = this.noise; s.loop = true; s.connect(n); s.start(); return { g, f: n }; };
    this.wind = loop('bandpass', 320, 0.6); this.leaves = loop('highpass', 4200, 0.3); this.water = loop('bandpass', 760, 1.1); this.fire = loop('bandpass', 1500, 0.5);
    this.spirit = gain(0, this.music, this.room); // the other side of the curtain hums
    for (const [d, o, v] of [[0, 1, 0.022], [3, 1, 0.017], [6, 1, 0.012], [9, 1, 0.008]]) { const a = ctx.createOscillator(), l = ctx.createOscillator(), g = gain(v, this.spirit), m = gain(v * 0.8, g.gain); a.frequency.value = tone(d, o); l.frequency.value = 0.06 + d * 0.013; l.connect(m); a.connect(g); a.start(); l.start(); }
  }
  // Every frame. wind 0..1, fight: is a blade out, spirit: curtain 0..1, water, bell, fire: metres away.
  update(dt, { wind, fight, spirit, water, bell, fire, indoor }) {
    const { ctx } = this, now = ctx.currentTime; if (ctx.state !== 'running') return;
    const ease = (p, v, time = 0.25) => p.setTargetAtTime(v, now, time);
    ease(this.wind.g.gain, (0.03 + wind * 0.2) * (1 - indoor * 0.75)); ease(this.wind.f.frequency, 220 + wind * 460); ease(this.leaves.g.gain, wind * wind * 0.05 * (1 - indoor * 0.8));
    ease(this.water.g.gain, 0.08 * Math.max(0, 1 - water / 22) ** 2); ease(this.fire.g.gain, 0.045 * Math.max(0, 1 - fire / 12) ** 2 * (0.6 + 0.4 * Math.random()), 0.05); ease(this.spirit.gain, this.story ? 0 : spirit * (1 - this.battle * 0.6), 0.8);
    this.battle = Math.max(0, Math.min(1, this.battle + (fight ? dt / 2.5 : -dt / 9)));
    if (fight && this.#calmNow && this.battle > 0) { // one held breath, then everything
      this.#calmNow = false; this.battle = Math.max(this.battle, 0.4);
      for (const g of [this.calm.gain, this.war.gain]) g.cancelScheduledValues(now); this.calm.gain.setTargetAtTime(0.04, now, 0.03); this.war.gain.setValueAtTime(0, now); this.war.gain.setTargetAtTime(0.9, now + 0.38, 0.02);
      this.#whoosh(now, 0.42, 0.4, [300, 2200, 9500], { peak: 0.97, q: 0.8 }); this.#play(this.don, now + 0.42, 0.9, this.war, { rate: 0.7, send: 0.5 }); this.#play(this.sub, now + 0.42, 0.5, this.war); this.hush = now + 0.9;
    }
    if (this.battle < 0.02) this.#calmNow = true;
    if (now > (this.hush ?? 0)) { ease(this.calm.gain, 1 - this.battle * 0.8, 0.6); ease(this.war.gain, this.#calmNow ? 0 : Math.min(1, this.battle * 1.7) * 0.75, 0.4); }
    if ((this.#call -= dt) < 0) { this.#call = 9 + Math.random() * 14; if (!indoor && this.battle < 0.3) this.#cicada(now); }
    if ((this.#bell -= dt) < 0) { this.#bell = 40 + Math.random() * 25; const v = 0.2 * Math.max(0.15, 1 - bell / 90); this.#steel(now, 97, 8, v, { send: 0.9 }); this.#play(this.do, now, v, this.sounds, { rate: 0.7, send: 0.6 }); }
    this.schedule(now + 0.35);
  }
  #cicada(t) { // higurashi: a falling, fluttering cry at the end of the day
    const { ctx } = this, o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), m = ctx.createGain(), p = ctx.createStereoPanner(), v = 0.014; p.pan.value = Math.random() * 1.6 - 0.8; o.type = 'triangle';
    o.frequency.setValueAtTime(3900, t); o.frequency.linearRampToValueAtTime(3300, t + 2.4); l.frequency.setValueAtTime(17, t); l.frequency.linearRampToValueAtTime(8, t + 2.4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 2.4); m.gain.setValueAtTime(v, t); m.gain.linearRampToValueAtTime(0, t + 2.4);
    l.connect(m).connect(g.gain); o.connect(g).connect(p).connect(this.room); o.start(t); l.start(t); o.stop(t + 2.5); l.stop(t + 2.5);
  }

  // ---- the story ----
  // A word appears: a small soft drum, a different one for everybody.
  word(name) { const t = this.ctx.currentTime + 0.001; let n = 0; for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) % 97; this.#play(this.do, t, 0.075, this.sounds, { rate: 1.5 + n / 60 + Math.random() * 0.12, send: 0.12 }); }
  anvil(far) { const v = 0.09 * Math.max(0, 1 - far / 22) ** 2, t = this.ctx.currentTime + 0.001; if (v > 0.002) { this.#steel(t, 1320, 1.1, v, { send: 0.5 }); this.#play(this.rim, t, v * 3, this.sounds, { rate: 0.8, send: 0.2 }); } }
  // A small bell. high: 0 to 1.
  chime(high = 0.7) { const t = this.ctx.currentTime + 0.001; this.#steel(t, 1180 + high * 900, 3.4, 0.07, { send: 0.9 }); this.#steel(t + 0.02, 2360 + high * 1800, 1.8, 0.025, { send: 0.9 }); }
  // The great bell of Kasumi.
  toll(loud = 1) { const t = this.ctx.currentTime + 0.001; this.#steel(t, 97, 14, 0.42 * loud, { send: 1 }); this.#steel(t, 194.6, 9, 0.16 * loud, { send: 1 }); this.#steel(t, 49, 10, 0.3 * loud, { send: 0.7 }); this.#play(this.don, t, 0.9 * loud, this.sounds, { rate: 0.5, send: 0.9 }); }
  // Very far away, behind the mist: somebody laughs.
  laugh() { const t = this.ctx.currentTime + 0.05; [0, 0.17, 0.33, 0.48, 0.66].forEach((d, i) => { const { ctx } = this, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(430 - i * 24, t + d); o.frequency.linearRampToValueAtTime(330 - i * 20, t + d + 0.12); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.5; g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0.42, t + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.14); o.connect(f).connect(g).connect(this.room); o.start(t + d); o.stop(t + d + 0.16); }); }

  level(name, v) { this.#levels[name] = v; if (!this.muted) this[name].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  mute() { this.muted = !this.muted; this.master.gain.setTargetAtTime(this.muted ? 0 : 0.95, this.ctx.currentTime, 0.05); for (const n of ['music', 'sounds']) this[n].gain.setTargetAtTime(this.muted ? 0 : this.#levels[n], this.ctx.currentTime, 0.05); return this.muted; }

  // ---- footsteps ----
  // drum: the arena floor is one giant drum. Left and right foot strike different notes; running strikes harder.
  step(ground, force, left = false) {
    const t = this.ctx.currentTime + 0.001, r = 0.94 + Math.random() * 0.12, pan = left ? -0.12 : 0.12;
    // The upper notes are there for small speakers, which cannot play the deep one.
    if (ground === 'drum') { this.#play(this.don, t, 0.62 * force, this.sounds, { rate: left ? 0.92 : 1.12, pan, send: 0.3 }); this.#play(this.do, t, 0.36 * force, this.sounds, { rate: left ? 1 : 1.2, pan }); this.#play(this.snap, t, 0.1 * force, this.sounds, { rate: 0.55, pan }); return; }
    if (ground === 'wood') { this.#play(this.do, t, 0.34 * force, this.sounds, { rate: 1.9 * r, pan, send: 0.1 }); this.#play(this.rim, t, 0.06 * force, this.sounds, { rate: 0.5 * r, pan }); }
    else if (ground === 'water') { this.#whoosh(t, 0.3, 0.4 * force, [700, 1900 * r, 380], { q: 0.8, peak: 0.2 }); this.#whoosh(t + 0.06, 0.22, 0.2 * force, [2400, 3600, 1200], { q: 2, peak: 0.2 }); }
    else if (ground === 'grass') { this.#whoosh(t, 0.15, 0.2 * force, [2600, 4400 * r, 1900], { q: 0.7, peak: 0.25, send: 0 }); this.#play(this.do, t, 0.07 * force, this.sounds, { rate: 1.1 * r }); }
    else { this.#whoosh(t, 0.1, 0.24 * force, [900, 1500 * r, 420], { q: 0.8, peak: 0.15, send: 0 }); this.#play(this.do, t, 0.13 * force, this.sounds, { rate: 1.35 * r }); }
  }

  // ---- things that happen ----
  on(event, move) {
    const t = this.ctx.currentTime + 0.001, r = 0.93 + Math.random() * 0.15, side = Math.random() < 0.5 ? -1 : 1;
    const swing = (v, s = 0.2, hi = 3400) => { this.#whoosh(t, s, v, [260, hi * r, 520], { pan: [-0.6 * side, 0.6 * side], q: 0.9, peak: 0.42 }); this.#whoosh(t + s * 0.18, s * 0.6, v * 0.55, [3200, 9000, 4200], { pan: [-0.4 * side, 0.5 * side], q: 1.4 }); this.#drop(t, 130, 58, s * 1.2, v * 0.3); };
    const blow = (v, rate = 0.62) => { this.#drop(t, 95, 27, 1.1, v * 0.75); this.#play(this.don, t, v * 0.8, this.sounds, { rate, send: 0.5 }); this.#play(this.snap, t, v * 0.55, this.sounds, { rate: 0.6, send: 0.4 }); this.#whoosh(t, 0.9, v * 0.5, [2600, 700, 90], { type: 'lowpass', q: 0.5, peak: 0.03, send: 0.4 }); };
    if (event === 'start') {
      if (move === 'draw' || move === 'flash') { this.#whoosh(t, 0.26, 0.6, [1800, 5200, 9500], { q: 2.4, peak: 0.8, pan: [-0.5, 0.4] }); this.#steel(t + 0.1, 1720 * r, 1.5, 0.1, { bend: 1.02 }); }
      if (move === 'sheathe') this.#whoosh(t + 0.7, 0.72, 0.18, [6200, 4200, 2200], { q: 3.5, peak: 0.6 });
      if (move === 'coil') { this.#voices(t, [tone(0, -1), tone(1, -1)], 2.2, 0.16, this.sounds, 1.6); this.#steel(t + 0.45, 2900, 0.9, 0.05); }
      if (move === 'phantom') this.#voices(t, [tone(0, -1), tone(1, -1), tone(4, -1)], 1.1, 0.16, this.sounds, 0.25);
    }
    if (event === 'cut') { swing(0.95); this.#steel(t + 0.03, 1450 * r, 0.5, 0.05); }
    if (event === 'pierce') { swing(0.8, 0.13, 5600); }
    if (event === 'leap') { swing(0.7, 0.42, 1300); this.#play(this.do, t, 0.7, this.sounds, { rate: 0.75, send: 0.3 }); }
    if (event === 'float') this.#whoosh(t, 0.55, 0.16, [900, 420, 240], { q: 1.6 });
    if (event === 'chop') blow(0.5, 0.85); if (event === 'slam') blow(0.8);
    if (event === 'quake' || event === 'star') { blow(1.1, 0.5); this.#play(this.don, t + 0.075, 0.6, this.sounds, { rate: 0.42, send: 0.9 }); this.#steel(t, 610, 2.4, 0.08, { send: 0.8, bend: 0.94 }); for (let i = 0; i < 6; i++) this.#whoosh(t + 0.1 + i * 0.06, 0.15, 0.2, [1700 * r, 2600, 600], { q: 1, pan: [i % 2 ? 0.6 : -0.6, 0], peak: 0.1 }); }
    if (event === 'star') for (let i = 0; i < 6; i++) this.#steel(t + i * 0.03, tone([0, 3, 5, 6, 8, 10][i], 2), 1.6, 0.05, { send: 0.8 });
    if (event === 'mark') this.#play(this.do, t, 0.5, this.sounds, { rate: 1.25, send: 0.3 });
    if (event === 'ring') { blow(0.5, 0.8); swing(0.7, 0.5, 2400); }
    if (event === 'moon') { swing(0.8, 0.7, 5200); this.#steel(t, tone(5, 1), 1.7, 0.07, { send: 0.8 }); }
    if (event === 'dash') { swing(1.3, 0.3, 6800); this.#drop(t, 170, 40, 0.5, 0.5); this.#play(this.snap, t, 0.6, this.sounds, { rate: 0.8, send: 0.4 }); }
    if (event === 'click') { this.#play(this.rim, t, 0.9, this.sounds, { rate: 0.75, send: 0.4 }); this.#steel(t, 2600, 0.7, 0.09); }
    if (event === 'bloom') { blow(0.7, 0.7); for (let i = 0; i < 9; i++) { this.#whoosh(t + i * 0.034, 0.11, 0.55, [5000, 9500, 3600], { q: 1.3, pan: [i % 2 ? 0.8 : -0.8, i % 2 ? -0.4 : 0.4], peak: 0.2 }); this.#steel(t + i * 0.034, 1300 + i * 170, 0.9, 0.035); } }
    if (event === 'guard') { this.#steel(t, 2050 * r, 0.6, 0.07); this.#whoosh(t, 0.12, 0.4, [900, 3200, 1500], { peak: 0.3 }); }
    if (event === 'parry') { this.#steel(t, 1880 * r, 1.9, 0.24, { send: 0.6 }); this.#steel(t, 2690 * r, 0.9, 0.12); this.#play(this.rim, t, 1.3, this.sounds, { send: 0.4 }); this.#play(this.snap, t, 0.7, this.sounds, { rate: 1.2, send: 0.3 }); this.#drop(t, 120, 45, 0.5, 0.5); }
    if (event === 'roll') { this.#whoosh(t, 0.45, 0.6, [260, 1050, 300], { q: 0.8, pan: [-0.4 * side, 0.4 * side] }); this.#play(this.do, t + 0.15, 0.5, this.sounds, { rate: 0.8, send: 0.15 }); this.#play(this.do, t + 0.31, 0.3, this.sounds, { rate: 0.95 }); }
    if (event === 'jump') this.#whoosh(t, 0.2, 0.3, [320, 1100, 500], { q: 0.8 });
    if (event === 'curtain') { [0, 3, 5, 8, 10].forEach((d, i) => this.#steel(t + i * 0.08, tone(d, 1), 2.2, 0.05, { send: 0.9 })); this.#whoosh(t, 1, 0.3, [200, 1400, 6500], { peak: 0.7 }); this.#drop(t, 60, 40, 1.2, 0.3); }
    if (event === 'uncurtain') { [10, 8, 5, 3, 0].forEach((d, i) => this.#steel(t + i * 0.07, tone(d, 1), 1.2, 0.035, { send: 0.7 })); this.#whoosh(t, 0.8, 0.25, [5200, 1200, 220], { peak: 0.2 }); }
    // The duel.
    if (event === 'wound') { this.#play(this.snap, t, 0.8, this.sounds, { rate: 0.85 * r, send: 0.2 }); this.#drop(t, 150, 48, 0.3, 0.6); this.#whoosh(t, 0.16, 0.5, [5200, 2400, 700], { q: 0.9, peak: 0.08 }); }
    if (event === 'crush') { blow(0.9, 0.7); this.#whoosh(t, 0.2, 0.6, [6200, 2600, 500], { q: 0.9, peak: 0.08 }); }
    if (event === 'clash') { this.#steel(t, 2150 * r, 0.8, 0.13, { send: 0.4 }); this.#play(this.rim, t, 1, this.sounds, { rate: 0.9 * r, send: 0.2 }); }
    if (event === 'round') { this.#play(this.don, t, 1, this.sounds, { rate: 0.7, send: 0.6 }); this.#play(this.don, t + 0.16, 0.7, this.sounds, { rate: 0.85, send: 0.5 }); }
    if (event === 'draw') { this.#whoosh(t, 0.24, 0.7, [1800, 5200, 9500], { q: 2.6, peak: 0.85, pan: [-0.4, 0.3] }); this.#steel(t + 0.12, 1760 * r, 2.4, 0.13, { send: 0.7, bend: 1.02 }); }
    if (event === 'fight') { blow(0.8, 0.8); this.#steel(t, 1480, 2.2, 0.14, { send: 0.8 }); }
    if (event === 'ko') { blow(1.2, 0.45); this.#steel(t, 97, 6, 0.3, { send: 0.9 }); this.#voices(t, [tone(0, -1), tone(3, -1), tone(5, -1)], 2, 0.16, this.sounds, 0.1); }
    if (event === 'pick') { this.#play(this.rim, t, 0.7, this.sounds, { send: 0.3 }); this.#play(this.do, t, 0.4, this.sounds, { rate: 1.3 }); }
    // The opening, in five blows.
    if (event === 'plunge') { this.#drop(t, 48, 30, 1, 0.7); this.#whoosh(t, 0.98, 0.7, [180, 900, 5200], { q: 0.7, peak: 0.93 }); this.#voices(t, [tone(0, -1), tone(1, -1)], 0.85, 0.2, this.sounds, 0.6); }
    if (event === 'sunder') { swing(1.5, 0.26, 7800); blow(0.9, 0.6); this.#steel(t, 1240, 2.6, 0.2, { send: 0.9, bend: 0.97 }); }
    if (event === 'shadow') { this.#drop(t, 75, 26, 0.6, 0.7); for (const [q, v] of [[0.38, 0.5], [0.52, 0.8]]) { this.#play(this.rim, t + q, v, this.sounds, { rate: 1.6, send: 0.3 }); this.#whoosh(t + q, 0.08, v, [7000, 9800, 5200], { q: 3, peak: 0.1 }); } }
    if (event === 'shatter') { this.#play(this.glass, t, 1.7, this.sounds, { send: 0.6 }); this.#play(this.glass, t + 0.03, 0.6, this.sounds, { rate: 0.72, pan: -0.5, send: 0.5 }); blow(0.8, 0.8); }
    if (event === 'gather') { this.#whoosh(t, 0.68, 0.9, [600, 3000, 9000], { q: 0.8, peak: 0.96 }); this.#voices(t, [tone(0, 0), tone(3, 0), tone(5, 0)], 0.6, 0.16, this.sounds, 0.55); }
  }
}
