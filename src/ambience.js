// Living ambience for a melancholy Japanese ghost village at dusk. Pure Web Audio API, no samples.
const EPS = 1e-4;
const PENT_HI = [1174.66, 1396.91, 1567.98, 1760.0, 2093.0, 2349.32]; // D minor pentatonic (D6–D7)
const SONG = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23]; // D4 minor pentatonic phrase
const clamp = (v, lo = 0, hi = 1) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
const safeF = (v) => Number.isFinite(v) ? Math.max(20, Math.min(20000, v)) : 220;
const safeG = (v) => Number.isFinite(v) ? Math.max(EPS, v) : EPS;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const distGain = (d, max) => Number.isFinite(d) ? clamp(1 - d / max) ** 2 : 0;

export class Ambience {
  #beds = null; #bedCount = 0; #slots = []; #t = 0; #prevWind = 0; #leafEnv = 0.5; #leafWait = 1;
  #timers = {};

  constructor(ctx, out, room, noise) {
    this.ctx = ctx; this.out = out; this.room = room; this.noise = noise;
    this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(out);
    this.wet = ctx.createGain(); this.wet.gain.value = 0; this.wet.connect(room);
    this.fx = ctx.createGain(); this.fx.gain.value = 1; this.fx.connect(out);
    this.fxWet = ctx.createGain(); this.fxWet.gain.value = 1; this.fxWet.connect(room);
    this.#timers = {
      mill: 1.9, furin: rand(6, 14), owl: rand(14, 34), crows: rand(28, 65),
      creak: rand(9, 22), shutter: rand(14, 34), spout: rand(14, 30), temple: rand(22, 50),
      song: rand(35, 70), whisper: rand(5, 11), breath: rand(16, 38), frogs: rand(8, 20),
    };
  }

  #running() { return this.ctx && this.ctx.state === 'running'; }
  #prune(now) { this.#slots = this.#slots.filter((s) => s[1] > now); }
  #can(t, need = 1, max = 24) {
    let n = this.#bedCount;
    for (const [s, e] of this.#slots) if (s <= t && e > t) n++;
    return n + need <= max;
  }
  #track(s, e) { this.#slots.push([s, e]); }
  #wire(node, pan, send, bus, wet) {
    let head = node;
    if (pan) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); head.connect(p); head = p; }
    head.connect(bus);
    let w = null;
    if (send > 0) { w = this.ctx.createGain(); w.gain.value = send; head.connect(w).connect(wet); }
    return () => { try { node.disconnect(); head.disconnect(); if (w) w.disconnect(); } catch {} };
  }

  #air(t, dur, vol, type, f0, f1, { q = 1, pan = 0, send = 0.25, peak = 0.35, bus = this.bus, wet = this.wet, lfo = 0, lfoDepth = 0 } = {}) {
    const { ctx } = this, d = Math.max(0.03, dur), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    const t1 = t + Math.max(0.004, d * peak), t2 = t + d;
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = Math.max(0.2, q);
    f.frequency.setValueAtTime(safeF(f0), t); f.frequency.exponentialRampToValueAtTime(safeF(f1), t2);
    g.gain.setValueAtTime(EPS, t); g.gain.exponentialRampToValueAtTime(safeG(vol), t1); g.gain.exponentialRampToValueAtTime(EPS, t2);
    let mod = null, mg = null;
    if (lfo > 0 && lfoDepth > 0) { mod = ctx.createOscillator(); mg = ctx.createGain(); mod.frequency.value = Number.isFinite(lfo) ? Math.max(0.1, lfo) : 6; mg.gain.value = lfoDepth; mod.connect(mg).connect(f.frequency); mod.start(t); mod.stop(t2 + 0.02); this.#track(t, t2 + 0.02); }
    s.connect(f).connect(g);
    const drop = this.#wire(g, pan, send, bus, wet);
    s.onended = () => { drop(); try { s.disconnect(); f.disconnect(); if (mod) { mod.disconnect(); mg.disconnect(); } } catch {} };
    s.start(t, rand(0, 1.4)); s.stop(t2 + 0.02); this.#track(t, t2 + 0.02);
  }

  #tone(t, dur, vol, f0, f1 = f0, { type = 'sine', atk = 0.01, pan = 0, send = 0.35, bus = this.bus, wet = this.wet, q = 1, bp = 0, lp = 0, vib = 0, vibDepth = 0 } = {}) {
    const { ctx } = this, d = Math.max(0.03, dur), o = ctx.createOscillator(), g = ctx.createGain();
    const t1 = t + Math.max(0.003, Math.min(atk, d * 0.6)), t2 = t + d;
    o.type = type; o.frequency.setValueAtTime(safeF(f0), t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(safeF(f1), t2);
    g.gain.setValueAtTime(EPS, t); g.gain.exponentialRampToValueAtTime(safeG(vol), t1); g.gain.exponentialRampToValueAtTime(EPS, t2);
    let tail = o, flt = null, mod = null, mg = null;
    if (bp || lp) { flt = ctx.createBiquadFilter(); flt.type = bp ? 'bandpass' : 'lowpass'; flt.frequency.value = safeF(bp || lp); flt.Q.value = Math.max(0.3, q); o.connect(flt); tail = flt; }
    if (vib > 0 && vibDepth > 0) { mod = ctx.createOscillator(); mg = ctx.createGain(); mod.frequency.value = vib; mg.gain.value = vibDepth; mod.connect(mg).connect(o.frequency); mod.start(t); mod.stop(t2 + 0.02); this.#track(t, t2 + 0.02); }
    tail.connect(g);
    const drop = this.#wire(g, pan, send, bus, wet);
    o.onended = () => { drop(); try { o.disconnect(); if (flt) flt.disconnect(); if (mod) { mod.disconnect(); mg.disconnect(); } } catch {} };
    o.start(t); o.stop(t2 + 0.02); this.#track(t, t2 + 0.02);
  }

  #wood(t, dur, vol, f0, f1, pan = 0, send = 0.25, bus = this.bus, wet = this.wet, q = 3.2) {
    this.#tone(t, dur, vol, f0, f1, { type: 'triangle', atk: 0.003, pan, send, bus, wet });
    this.#air(t, Math.min(0.08, dur * 0.6), vol * 0.75, 'bandpass', f0 * 1.9, f0 * 0.85, { q, peak: 0.12, pan, send: send * 0.6, bus, wet });
  }

  #startBeds() {
    if (this.#beds) return;
    const { ctx } = this;
    // Evening bell-crickets (suzumushi): 3 detuned AM high sines
    const crickets = ctx.createGain(); crickets.gain.value = 0; crickets.connect(this.bus);
    const cWet = ctx.createGain(); cWet.gain.value = 0.28; crickets.connect(cWet).connect(this.wet);
    const voices = [[4220, 24.3, -0.68, 0.36], [4395, 26.8, 0.18, 0.32], [4578, 29.1, 0.72, 0.28]].map(([freq, rate, pan, lv]) => {
      const o = ctx.createOscillator(), l = ctx.createOscillator(), am = ctx.createGain(), d = ctx.createGain(), v = ctx.createGain(), p = ctx.createStereoPanner();
      o.frequency.value = freq; l.frequency.value = rate; am.gain.value = 0.5; d.gain.value = 0.5; v.gain.value = lv; p.pan.value = pan;
      l.connect(d).connect(am.gain); o.connect(am).connect(v).connect(p).connect(crickets);
      o.start(); l.start(); return { o, l, v, base: lv };
    });
    // Low air tone of the empty valley (D2, swells & sinks over 20 s)
    const valley = ctx.createGain(); valley.gain.value = 0; valley.connect(this.bus);
    const vWet = ctx.createGain(); vWet.gain.value = 0.45; valley.connect(vWet).connect(this.wet);
    const vOsc = ctx.createOscillator(); vOsc.frequency.value = 73.42; vOsc.connect(valley); vOsc.start();
    // Bamboo leaves (filtered noise with slow random envelope following wind)
    const leavesG = ctx.createGain(), leavesF = ctx.createBiquadFilter(), leavesS = ctx.createBufferSource();
    leavesS.buffer = this.noise; leavesS.loop = true; leavesF.type = 'bandpass'; leavesF.frequency.value = 2600; leavesF.Q.value = 0.85; leavesG.gain.value = 0;
    leavesS.connect(leavesF).connect(leavesG).connect(this.bus);
    const lWet = ctx.createGain(); lWet.gain.value = 0.2; leavesG.connect(lWet).connect(this.wet); leavesS.start(0, rand(0, 1.4));
    // Water mill rolling wash
    const millG = ctx.createGain(), millF = ctx.createBiquadFilter(), millP = ctx.createStereoPanner(), millS = ctx.createBufferSource();
    millS.buffer = this.noise; millS.loop = true; millF.type = 'bandpass'; millF.frequency.value = 480; millF.Q.value = 0.7; millG.gain.value = 0;
    millS.connect(millF).connect(millG).connect(millP).connect(this.bus);
    const mWet = ctx.createGain(); mWet.gain.value = 0.25; millP.connect(mWet).connect(this.wet); millS.start(0, rand(0, 1.4));
    this.#bedCount = 9;
    this.#beds = { crickets, voices, valley, vOsc, leavesG, leavesF, millG, millF, millP };
  }

  update(dt, state = {}) {
    if (!this.#running()) return;
    if (!this.#beds) this.#startBeds();
    const { ctx } = this, now = ctx.currentTime, step = clamp(dt, 0, 0.25);
    this.#t += step; this.#prune(now);
    const x = Number.isFinite(state.x) ? state.x : 0, z = Number.isFinite(state.z) ? state.z : 0;
    const wind = clamp(state.wind), night = clamp(state.night), winter = clamp(state.winter);
    const indoor = clamp(state.indoor), sad = clamp(state.sad), street = clamp(state.street), truth = clamp(state.truth);
    const water = Number.isFinite(state.water) ? state.water : 999, mill = Number.isFinite(state.mill) ? state.mill : 999;
    const fight = !!state.fight, talking = !!state.talking;
    const ease = (p, v, tc = 0.35) => p.setTargetAtTime(Number.isFinite(v) ? Math.max(0, v) : 0, now, tc);

    // Master ducking & startup fade-in: 15% during fight, 55% during talking
    const target = fight ? 0.15 : talking ? 0.55 : 1;
    ease(this.bus.gain, target, 0.45); ease(this.wet.gain, target, 0.45);

    // Beds
    const { crickets, voices, valley, leavesG, leavesF, millG, millF, millP } = this.#beds;
    const bugLv = (0.004 + night * 0.011) * (1 - winter) * (1 - truth) * (1 - indoor * 0.72);
    ease(crickets.gain, bugLv, 0.7);
    voices.forEach((v, i) => ease(v.v.gain, v.base * (0.65 + 0.35 * Math.sin(this.#t * (0.17 + i * 0.09) + i * 2.1)), 0.4));

    const swell = 0.5 + 0.5 * Math.sin(this.#t * (Math.PI / 10));
    const valleyLv = (0.007 + 0.016 * swell * (0.7 + 0.3 * Math.sin(this.#t * 0.11))) * (0.75 + sad * 0.35 + truth * 0.25) * (1 - indoor * 0.3);
    ease(valley.gain, valleyLv, 0.5);

    if ((this.#leafWait -= step) <= 0) { this.#leafWait = rand(1.1, 3.2); this.#leafEnv = rand(0.32, 1); }
    ease(leavesG.gain, wind * wind * 0.048 * this.#leafEnv * (1 - indoor * 0.78), 0.8);
    ease(leavesF.frequency, 1800 + wind * 2400 + this.#leafEnv * 650, 0.9);

    const mDist = distGain(mill, 36) * (1 - indoor * 0.5);
    const mPan = clamp(Math.sin(x * 0.07 + z * 0.05), -0.7, 0.7);
    ease(millG.gain, mDist * 0.052, 0.3);
    ease(millF.frequency, 360 + mDist * 300, 0.4);
    millP.pan.setTargetAtTime(mPan, now, 0.25);

    // Mill wooden knock every 1.9 s
    if ((this.#timers.mill -= step) <= 0) {
      this.#timers.mill = 1.9;
      if (mDist > 0.005 && this.#can(now, 2)) this.#wood(now, 0.22, mDist * 0.055, 220 + rand(-18, 18), 96, mPan, 0.35, this.bus, this.wet, 2.2);
    }

    // Wind chimes (furin) when wind rises
    const windRise = wind - this.#prevWind; this.#prevWind = wind;
    if (windRise > 0.025 && wind > 0.2 && this.#timers.furin > 3.5) this.#timers.furin = rand(1.2, 3.2);
    if ((this.#timers.furin -= step) <= 0) {
      this.#timers.furin = wind > 0.45 ? rand(9, 20) : rand(18, 34);
      if (wind > 0.22 && this.#can(now, 3)) this.#furin(now, wind, 1 - indoor * 0.65);
    }

    // Far owl at night
    if ((this.#timers.owl -= step) <= 0) {
      this.#timers.owl = rand(28, 62);
      if (night > 0.35 && this.#can(now, 2)) this.#owl(now, 1 - indoor * 0.55);
    }

    // Crows (seldom)
    if ((this.#timers.crows -= step) <= 0) {
      this.#timers.crows = rand(48, 96);
      if (night < 0.78 && this.#can(now, 2)) this.#crows(now, 1 - indoor * 0.6);
    }

    // Creaking wood near the street
    if ((this.#timers.creak -= step) <= 0) {
      this.#timers.creak = rand(14, 30);
      if ((street > 0.25 || indoor > 0.2) && this.#can(now, 2)) this.#creak(now, Math.max(street, indoor));
    }

    // Wooden shutter knocking twice
    if ((this.#timers.shutter -= step) <= 0) {
      this.#timers.shutter = rand(22, 48);
      if ((street > 0.25 || indoor > 0.15) && wind > 0.12 && this.#can(now, 2)) this.#shutter(now, wind);
    }

    // Bamboo water spout (shishi-odoshi): every 14 to 30 s near water
    if ((this.#timers.spout -= step) <= 0) {
      this.#timers.spout = rand(14, 30);
      const wd = distGain(water, 30) * (1 - indoor * 0.6);
      if (wd > 0.01 && this.#can(now, 3)) this.#spout(now, wd);
    }

    // Distant temple block pattern
    if ((this.#timers.temple -= step) <= 0) {
      this.#timers.temple = rand(36, 74);
      if (this.#can(now, 2)) this.#temple(now, 1 - indoor * 0.45);
    }

    // Very faint children's song (only when street > .5, sad > .2 or night > .4, at most every 70 s)
    if ((this.#timers.song -= step) <= 0) {
      if (street > 0.5 && (sad > 0.2 || night > 0.4) && this.#can(now, 2)) {
        this.#timers.song = rand(70, 125);
        this.#song(now, 1 - indoor * 0.35);
      } else {
        this.#timers.song = rand(8, 18);
      }
    }

    // Whisper when truth is 1
    if ((this.#timers.whisper -= step) <= 0) {
      this.#timers.whisper = rand(8, 18);
      if (truth >= 0.99 && this.#can(now, 1)) this.#whisper(now);
    }

    // Single deep breath of wind through a house
    if ((this.#timers.breath -= step) <= 0) {
      this.#timers.breath = rand(24, 54);
      if ((wind > 0.08 || indoor > 0.1) && this.#can(now, 1)) this.#breath(now, Math.max(wind, indoor * 0.5));
    }

    // A frog or two near water
    if ((this.#timers.frogs -= step) <= 0) {
      this.#timers.frogs = rand(10, 26);
      const wd = distGain(water, 24) * (1 - winter) * (1 - truth) * (1 - indoor * 0.65);
      if (wd > 0.01 && winter < 0.6 && truth < 0.8 && this.#can(now, 2)) this.#frogs(now, wd);
    }
  }

  // ---- random ambient events ----
  #furin(t, wind, scale) {
    const count = 2 + ((Math.random() * 4) | 0), pan = rand(-0.85, 0.85), base = 0.018 * (0.6 + wind * 0.6) * scale;
    let at = t + rand(0.01, 0.08);
    for (let i = 0; i < count; i++) {
      if (!this.#can(at, 3)) break;
      const f = pick(PENT_HI), d = rand(1.1, 2.0), v = base * rand(0.65, 1.1);
      this.#tone(at, d, v, f, f * 0.998, { atk: 0.002, pan, send: 0.82 });
      this.#tone(at, d * 0.65, v * 0.36, f * 2.71, f * 2.7, { atk: 0.002, pan, send: 0.85 });
      this.#air(at, 0.03, v * 0.9, 'highpass', 5200, 4200, { q: 1.2, peak: 0.15, pan, send: 0.4 });
      at += rand(0.16, 0.52);
    }
  }

  #owl(t, scale) {
    const pan = Math.random() < 0.5 ? rand(-0.9, -0.45) : rand(0.45, 0.9), v = 0.024 * scale;
    this.#tone(t, 0.62, v, 392, 368, { atk: 0.12, pan, send: 0.88 });
    this.#air(t, 0.55, v * 0.35, 'bandpass', 780, 660, { q: 4, peak: 0.25, pan, send: 0.7 });
    this.#tone(t + 0.92, 0.88, v * 0.86, 360, 312, { atk: 0.15, pan, send: 0.9 });
    this.#air(t + 0.92, 0.8, v * 0.3, 'bandpass', 720, 580, { q: 4, peak: 0.28, pan, send: 0.75 });
  }

  #crows(t, scale) {
    const pan = rand(-0.85, 0.85), v = 0.02 * scale;
    let at = t;
    for (let i = 0; i < 3; i++) {
      const f = rand(520, 610), d = rand(0.24, 0.34);
      this.#tone(at, d, v * rand(0.8, 1.1), f, f * 0.68, { type: 'sawtooth', atk: 0.025, bp: 1050 - i * 40, q: 2.1, pan, send: 0.78 });
      this.#air(at, d * 0.9, v * 0.75, 'bandpass', 1550, 920, { q: 2.4, peak: 0.22, pan, send: 0.72 });
      at += d + rand(0.18, 0.34);
    }
  }

  #creak(t, scale) {
    const pan = rand(-0.8, 0.8), d = rand(0.65, 1.5), f0 = rand(120, 210), v = 0.014 * clamp(scale);
    this.#tone(t, d, v, f0, f0 * rand(0.68, 1.38), { type: 'sawtooth', atk: d * 0.28, bp: f0 * 3.1, q: 5.5, pan, send: 0.55, vib: rand(14, 24), vibDepth: f0 * 0.08 });
    this.#air(t, d * 0.85, v * 0.45, 'bandpass', 720, 460, { q: 4.5, peak: 0.3, pan, send: 0.45 });
  }

  #shutter(t, wind) {
    const pan = rand(-0.8, 0.8), v = 0.032 * (0.55 + wind * 0.55);
    this.#wood(t, 0.16, v, 195 + rand(-20, 20), 82, pan, 0.48, this.bus, this.wet, 2.1);
    this.#wood(t + rand(0.17, 0.27), 0.14, v * 0.72, 225 + rand(-20, 20), 92, pan, 0.5, this.bus, this.wet, 2.3);
  }

  #spout(t, wd) {
    const pan = rand(-0.75, 0.75), v = 0.045 * wd;
    this.#wood(t, 0.26, v, 515 + rand(-18, 18), 445, pan, 0.65, this.bus, this.wet, 5.2);
    this.#tone(t, 0.34, v * 0.45, 1080 + rand(-30, 30), 1020, { atk: 0.002, pan, send: 0.72 });
    this.#wood(t + 0.135, 0.12, v * 0.32, 560, 490, pan, 0.55, this.bus, this.wet, 5);
  }

  #temple(t, scale) {
    const pan = rand(-0.85, 0.85), n = 3 + ((Math.random() * 3) | 0), v = 0.017 * scale, gap = rand(0.72, 0.98);
    let at = t;
    for (let i = 0; i < n; i++) {
      this.#wood(at, 0.22, v * (i === n - 1 ? 0.78 : 1), 430 + (i % 2 ? 18 : -10), 340, pan, 0.9, this.bus, this.wet, 4.4);
      at += gap * (1 + i * 0.08);
    }
  }

  #song(t, scale) {
    const pan = rand(-0.75, 0.75), n = 5 + ((Math.random() * 4) | 0), v = 0.0075 * scale;
    let at = t, idx = (Math.random() * 3) | 0;
    for (let i = 0; i < n; i++) {
      const f = SONG[(idx + i) % SONG.length], d = rand(0.58, 1.15);
      // Soft closed-mouth formant hum
      this.#tone(at, d, v * 0.9, f * 0.985, f, { type: 'triangle', atk: 0.16, bp: 360, q: 3.4, pan, send: 0.92, vib: 4.3, vibDepth: f * 0.012 });
      this.#tone(at, d, v * 0.45, f, f, { type: 'sawtooth', atk: 0.18, bp: 820, q: 4.8, pan, send: 0.95, vib: 4.3, vibDepth: f * 0.012 });
      at += d * rand(0.88, 1.08);
    }
  }

  #whisper(t) {
    const pan = rand(-0.8, 0.8), n = 3 + ((Math.random() * 3) | 0);
    let at = t;
    for (let i = 0; i < n; i++) {
      const d = rand(0.14, 0.28), f0 = rand(950, 2600), f1 = rand(650, 2100);
      this.#air(at, d, rand(0.012, 0.022), 'bandpass', f0, f1, { q: rand(3.5, 6), peak: 0.3, pan, send: 0.8 });
      at += d + rand(0.06, 0.16);
    }
  }

  #breath(t, amt) {
    const d = rand(3.8, 5.8), pan = rand(-0.5, 0.5), v = 0.028 * (0.45 + amt * 0.55);
    this.#air(t, d, v, 'bandpass', 180, 460, { q: 1.5, peak: 0.42, pan, send: 0.72 });
    this.#air(t + d * 0.36, d * 0.72, v * 0.7, 'bandpass', 420, 150, { q: 1.3, peak: 0.18, pan: -pan * 0.5, send: 0.78 });
  }

  #frogs(t, wd) {
    const count = Math.random() < 0.55 ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const at = t + k * rand(0.4, 0.95), pan = k ? rand(0.35, 0.85) : rand(-0.85, -0.35);
      const bursts = 2 + ((Math.random() * 2) | 0), base = rand(185, 255);
      for (let i = 0; i < bursts; i++) {
        this.#tone(at + i * 0.24, 0.14, 0.016 * wd, base, base * 0.92, { type: 'sawtooth', atk: 0.02, bp: 490 + k * 70, q: 3.2, pan, send: 0.65, vib: 26, vibDepth: 28 });
      }
    }
  }
}
