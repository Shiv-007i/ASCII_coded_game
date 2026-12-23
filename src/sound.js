// All sound is made here, in code: no recordings, no samples.
// The music is original. It has two layers over one drone: a sparse calm layer (koto, bamboo flute, lots of silence)
// and a battle layer (taiko, shamisen, strings) that enters after a held breath and grows while he fights.

const SCALE = [0, 2, 3, 7, 8];                      // hirajoshi: the half steps give it its ache
const D = 146.83;
const tone = (degree, octave = 0) => D * 2 ** ((SCALE[((degree % 5) + 5) % 5] + 12 * (Math.floor(degree / 5) + octave)) / 12);
const STEP = 60 / 72 / 8;                           // one grid for both layers: 72 beats when calm is 144 in battle
const BAR = 32;

// Koto: [step, degree]. Eight bars; the fourth and eighth are mostly left empty.
const KOTO = [
  [[0, 0], [8, 5], [10, 7], [16, 8], [28, 7]], [[0, 4], [6, 6], [8, 7], [20, 5]],
  [[0, 3], [8, 5], [12, 6], [14, 5], [22, 3]], [[0, 0], [2, 5]],
  [[0, 2], [8, 7], [10, 8], [16, 10], [24, 8], [28, 7]], [[0, 4], [8, 8], [14, 7], [20, 6]],
  [[0, 3], [4, 5], [8, 6], [12, 8], [18, 6], [26, 5]], [[0, 0], [1, 5], [2, 7]]];
// Bamboo flute: [step, degree, length]. It answers the koto and then waits.
const FLUTE = [null, [[12, 8, 9], [22, 7, 9]], [[2, 6, 5], [8, 5, 18]], null, null, [[4, 10, 12], [18, 9, 3], [22, 8, 10]], [[4, 7, 6], [12, 6, 4], [17, 5, 15]], null];
// Battle. x is a deep stroke, o a lighter one, k the rim. Tension builds over four half bars, then breaks.
const TAIKO = ['x..o..x.o.x.k.k.', 'x..o..x.o.xoo.k.', 'x.kox.x.o.x.kkx.', 'x.x.x.xxo.oooxxx'];
const SHAMISEN = [[0, 5, null, 0, 3, null, 4, 3, 0, 5, null, 7, 6, 5, 3, 2], [0, 5, null, 0, 8, 7, null, 5, 4, 5, null, 4, 3, null, 2, 3]];
const LEAD = [[[0, 10, 12], [12, 8, 4]], [[0, 9, 6], [6, 8, 6], [12, 7, 4]], [[0, 8, 10], [10, 10, 6]], [[0, 11, 8], [8, 10, 8]]];

export class Sound {
  battle = 0; #next = 0; #step = 0; #pluck = new Map(); #wasCalm = true; #levels = { music: 0.6, sounds: 0.8 }; #nextCall = 6; #nextBell = 14;

  constructor(ctx = new AudioContext()) {
    this.ctx = ctx;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.2;
    limit.connect(gain(0.78, ctx.destination));
    this.master = gain(1, limit);
    this.music = gain(0.6, this.master); this.sounds = gain(0.8, this.master);
    this.calm = gain(1.7, this.music); this.war = gain(0, this.music);
    // A valley: long soft echo for the calm layer and the big blows.
    const room = ctx.createConvolver(); room.buffer = this.#make(3.2, (t, i, r) => r() * Math.exp(-t * 1.9) * Math.min(1, t * 60), 2);
    room.connect(this.master);
    this.echo = gain(0.32, room);
    this.calm.connect(this.echo); this.warEcho = gain(0.16, this.echo); this.war.connect(this.warEcho);
    this.far = gain(0.8, this.echo); this.far.connect(this.sounds);
    this.noise = this.#make(2, (t, i, r) => r());
    this.don = this.#drum(1.5, 62, 46, 0.9); this.do = this.#drum(0.9, 96, 74, 0.6);
    this.rim = this.#make(0.14, (t, i, r) => (r() * 0.5 + Math.sin(t * 5400) * 0.6 + Math.sin(t * 8300) * 0.3) * Math.exp(-t * 55));
    this.#ambience();
    this.#next = ctx.currentTime + 0.4;
  }

  // f(time, index, random -1..1) for every sample
  #make(seconds, f, channels = 1) {
    const { sampleRate } = this.ctx, b = this.ctx.createBuffer(channels, Math.ceil(seconds * sampleRate), sampleRate); let seed = 1234567;
    const r = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
    for (let c = 0; c < channels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = f(i / sampleRate, i, r); }
    return b;
  }
  #drum(seconds, from, to, skin) {
    let phase = 0; const dt = 1 / this.ctx.sampleRate;
    return this.#make(seconds, (t, i, r) => {
      phase += (to + (from * 1.9 - to) * Math.exp(-t * 26)) * dt * 6.283;
      return Math.tanh((Math.sin(phase) * Math.exp(-t * 4.2) + Math.sin(phase * 1.59) * 0.35 * Math.exp(-t * 9) + r() * skin * Math.exp(-t * 85)) * 1.6) * 0.85;
    });
  }
  // A plucked string (Karplus-Strong): a burst of noise going round a loop as long as one wave.
  #string(freq, hard) {
    const key = `${freq.toFixed(1)}${hard}`;
    if (!this.#pluck.has(key)) {
      const n = this.ctx.sampleRate / freq, loop = new Float32Array(Math.floor(n)); let last = 0;
      this.#pluck.set(key, this.#make(hard ? 0.7 : 3, (t, i, r) => {
        const at = i % loop.length;
        if (i < loop.length) { last = last * (hard ? 0.15 : 0.5) + r() * (hard ? 0.85 : 0.5); loop[at] = last; }
        const next = loop[(at + 1) % loop.length], out = loop[at];
        loop[at] = (out * 0.5 + next * 0.5) * (hard ? 0.986 : 0.9985);
        return (hard ? Math.tanh(out * 2.6) : out * 1.3) * Math.min(1, t * 900) * (hard ? Math.exp(-t * 5) : Math.exp(-t * 1.1));
      }));
    }
    return this.#pluck.get(key);
  }

  // ---- players ----
  #play(buffer, t, volume, to, rate = 1) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = volume; s.connect(g).connect(to); s.start(t); return s; }
  // Shaped noise: wind, cloth, blades. sweep: [from, to] filter frequency.
  #hiss(t, seconds, volume, [from, to], q = 1, to_ = this.sounds, type = 'bandpass') {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + seconds * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    s.connect(f).connect(g).connect(to_); s.start(t, (t * 0.37) % 1.5); s.stop(t + seconds + 0.02);
  }
  // Ringing metal: partials that do not fit together, like a real blade or bell.
  #ring(t, freq, seconds, volume, partials, to = this.sounds) {
    for (const [ratio, level] of partials) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), life = seconds / Math.sqrt(ratio);
      o.frequency.value = freq * ratio; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume * level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + life);
      o.connect(g).connect(to); o.start(t); o.stop(t + life + 0.05);
    }
  }
  #flute(t, freq, seconds, volume, to) {
    const { ctx } = this, out = ctx.createGain(), o = ctx.createOscillator(), o2 = ctx.createOscillator(), h = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'sine'; o2.type = 'triangle'; h.gain.value = 0.28;
    for (const x of [o, o2]) { x.frequency.setValueAtTime(freq * 0.945, t); x.frequency.exponentialRampToValueAtTime(freq, t + 0.14); } // slides up into the note
    sway.frequency.value = 5.1; depth.gain.setValueAtTime(0, t + 0.3); depth.gain.linearRampToValueAtTime(freq * 0.011, t + Math.min(seconds, 1.2));
    sway.connect(depth); depth.connect(o.frequency); depth.connect(o2.frequency);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(volume, t + 0.12); out.gain.setValueAtTime(volume, t + Math.max(0.13, seconds * 0.6)); out.gain.linearRampToValueAtTime(0.0001, t + seconds + 0.25);
    o.connect(out); o2.connect(h).connect(out); out.connect(to);
    for (const x of [o, o2, sway]) { x.start(t); x.stop(t + seconds + 0.3); }
    this.#hiss(t, 0.3, volume * 1.3, [freq * 2.2, freq * 1.6], 2, to); this.#hiss(t + 0.05, seconds, volume * 0.35, [freq * 2, freq * 2.02], 5, to);
  }
  #strings(t, freq, seconds, volume, bright, to, attack = 0.02) {
    const { ctx } = this, f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(bright, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, bright * 0.4), t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + attack); g.gain.setValueAtTime(volume, t + Math.max(attack, seconds * 0.5)); g.gain.linearRampToValueAtTime(0.0001, t + seconds);
    for (const cents of [-9, 0, 8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = cents; o.connect(f); o.start(t); o.stop(t + seconds + 0.02); }
    f.connect(g).connect(to);
  }

  // ---- the piece ----
  #compose(step, t) {
    const at = step % BAR, bar = Math.floor(step / BAR), eight = bar % 8;
    const war = this.battle;
    for (const [s, degree] of KOTO[eight]) if (s === at) {
      this.#play(this.#string(tone(degree), false), t, 0.42, this.calm);
      if (at === 0) this.#play(this.#string(tone(degree, -1), false), t + 0.03, 0.4, this.calm);
    }
    for (const [s, degree, length] of FLUTE[eight] ?? []) if (s === at && war < 0.4) this.#flute(t, tone(degree, 0), length * STEP, 0.13, this.calm);
    if (at === 0) { // the drone: root and fifth, always there, sinking now and then
      const low = [0, 0, 3, 0, 0, 4, 3, 0][eight];
      this.#strings(t, tone(low, -2), BAR * STEP * 1.08, 0.05, 420, this.music, 1.1); this.#strings(t, tone(low === 0 ? 3 : low, -1), BAR * STEP * 1.08, 0.022, 500, this.music, 1.6);
    }
    if (war < 0.03) return;
    const sixteen = step % 16, half = Math.floor(step / 16) % 4, hit = TAIKO[half][sixteen];
    if (hit === 'x') this.#play(this.don, t, 0.46, this.war); if (hit === 'o') this.#play(this.do, t, 0.38, this.war); if (hit === 'k') this.#play(this.rim, t, 0.55, this.war);
    if (war > 0.35 && sixteen % 2 === 0) this.#play(this.rim, t, sixteen % 4 ? 0.16 : 0.28, this.war, 1.5);
    const riff = SHAMISEN[half % 2][sixteen];
    if (riff !== null) this.#play(this.#string(tone(riff, 0), true), t, sixteen % 4 === 0 ? 0.95 : 0.7, this.war);
    if (war > 0.5) {
      if ([0, 6, 10].includes(sixteen)) this.#strings(t, tone([0, 0, 4, 3][half], -1), 0.24, 0.12, 2200, this.war);
      for (const [s, degree, length] of LEAD[half]) if (s === sixteen) { this.#strings(t, tone(degree, 0), length * STEP * 1.05, 0.1, 3400, this.war, 0.05); if (war > 0.8) this.#flute(t, tone(degree, 1), length * STEP, 0.09, this.war); }
    }
  }

  // Writes the music a little ahead of time. until: seconds on the audio clock.
  schedule(until) { while (this.#next < until) { this.#compose(this.#step++, this.#next); this.#next += STEP; } }

  // ---- the world ----
  #ambience() {
    const { ctx } = this, loop = (type, freq, q) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.sounds); s.start(); return { f, g }; };
    this.wind = loop('bandpass', 380, 0.7); this.leaves = loop('highpass', 3200, 0.3); this.water = loop('bandpass', 900, 1.4);
    // The other side of the curtain hums: a quiet chord of glass.
    this.spirit = ctx.createGain(); this.spirit.gain.value = 0; this.spirit.connect(this.music); this.spirit.connect(this.echo);
    for (const [d, o, v] of [[0, 1, 0.02], [3, 1, 0.016], [6, 1, 0.012], [8, 1, 0.008]]) {
      const a = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), m = ctx.createGain();
      a.frequency.value = tone(d, o); g.gain.value = v; l.frequency.value = 0.07 + d * 0.013; m.gain.value = v * 0.8; l.connect(m).connect(g.gain); a.connect(g).connect(this.spirit); a.start(); l.start();
    }
  }

  // Called every frame. wind 0..1, fight: is a blade out, spirit: curtain 0..1, near: distances to water and bell.
  update(dt, { wind, fight, spirit, water, bell, indoor }) {
    const { ctx } = this, now = ctx.currentTime;
    if (ctx.state !== 'running') return;
    const ease = (param, v, time = 0.25) => param.setTargetAtTime(v, now, time);
    ease(this.wind.g.gain, (0.02 + wind * 0.13) * (1 - indoor * 0.75)); ease(this.wind.f.frequency, 260 + wind * 420); ease(this.leaves.g.gain, wind * wind * 0.035 * (1 - indoor * 0.8));
    ease(this.water.g.gain, 0.05 * Math.max(0, 1 - water / 22) ** 2); ease(this.spirit.gain, spirit * (1 - this.battle * 0.5), 0.8);
    this.battle = Math.max(0, Math.min(1, this.battle + (fight ? dt / 3 : -dt / 9)));
    if (fight && this.#wasCalm && this.battle > 0) { // ma: one held breath, then the big drum
      this.#wasCalm = false; this.battle = Math.max(this.battle, 0.3);
      this.calm.gain.cancelScheduledValues(now); this.calm.gain.setTargetAtTime(0.05, now, 0.04);
      this.#play(this.don, now + 0.42, 0.8, this.war); this.#play(this.don, now + 0.42, 0.35, this.far, 0.7);
      this.war.gain.cancelScheduledValues(now); this.war.gain.setValueAtTime(0, now); this.war.gain.setTargetAtTime(0.85, now + 0.36, 0.03); this.hush = now + 0.9;
    }
    if (this.battle < 0.02) this.#wasCalm = true;
    if (now > (this.hush ?? 0)) { ease(this.calm.gain, 1.7 * (1 - this.battle * 0.75), 0.6); ease(this.war.gain, this.#wasCalm ? 0 : Math.min(1, this.battle * 1.6) * 0.85, 0.4); }
    this.#nextCall -= dt; this.#nextBell -= dt;
    if (this.#nextCall < 0 && !indoor) { this.#nextCall = 7 + Math.random() * 11; this.#cicada(now, 0.018 * (1 - this.battle * 0.8)); }
    if (this.#nextBell < 0) { this.#nextBell = 38 + Math.random() * 25; this.#ring(now, 98, 9, 0.16 * Math.max(0.12, 1 - bell / 90), [[1, 1], [2.02, 0.5], [2.71, 0.35], [4.1, 0.2], [5.4, 0.1]], this.far); }
    this.schedule(now + 0.35);
  }
  #cicada(t, volume) { // higurashi: a falling, fluttering cry at the end of the day
    const { ctx } = this, o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), m = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(3900, t); o.frequency.linearRampToValueAtTime(3300, t + 2.4); l.frequency.setValueAtTime(17, t); l.frequency.linearRampToValueAtTime(8, t + 2.4); m.gain.value = volume;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 2.4); m.gain.setValueAtTime(volume * 0.9, t); m.gain.linearRampToValueAtTime(0, t + 2.4);
    l.connect(m).connect(g.gain); o.connect(g).connect(this.far); o.start(t); l.start(t); o.stop(t + 2.5); l.stop(t + 2.5);
  }

  level(name, v) { this.#levels[name] = v; if (!this.muted) this[name].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  mute() { this.muted = !this.muted; for (const n of ['music', 'sounds']) this[n].gain.setTargetAtTime(this.muted ? 0 : this.#levels[n], this.ctx.currentTime, 0.05); return this.muted; }

  // ---- things that happen ----
  step(ground, force) {
    force *= 2.1;
    const t = this.ctx.currentTime + 0.001, r = 0.9 + Math.random() * 0.25;
    if (ground === 'wood') { this.#play(this.do, t, 0.2 * force, this.sounds, 2.1 * r); this.#hiss(t, 0.05, 0.08 * force, [900 * r, 500], 1.5); }
    else if (ground === 'water') { this.#hiss(t, 0.28, 0.22 * force, [1500 * r, 420], 0.8); this.#hiss(t + 0.05, 0.2, 0.1 * force, [2600, 900], 2); }
    else if (ground === 'grass') { this.#hiss(t, 0.13, 0.09 * force, [3400 * r, 1700], 0.7); this.#play(this.do, t, 0.05 * force, this.sounds, 1.2 * r); }
    else { this.#hiss(t, 0.08, 0.13 * force, [1300 * r, 480], 0.8); this.#play(this.do, t, 0.09 * force, this.sounds, 1.4 * r); }
  }
  on(event, move) {
    const t = this.ctx.currentTime + 0.001, r = 0.92 + Math.random() * 0.18, steel = [[1, 1], [1.51, 0.6], [2.27, 0.5], [3.41, 0.35], [4.83, 0.2]];
    const whoosh = (v, low = 500, high = 2600, s = 0.22) => this.#hiss(t, s, v, [low * r, high * r], 1.1);
    const boom = (v) => { this.#play(this.don, t, v, this.sounds, 0.62); this.#play(this.don, t, v * 0.6, this.far, 0.5); this.#hiss(t, 0.7, v * 0.5, [900, 70], 0.6, this.sounds, 'lowpass'); };
    if (event === 'start') {
      if (move === 'draw' || move === 'flash') { this.#hiss(t, 0.3, 0.6, [2400, 7800], 2.2); this.#ring(t + 0.05, 2150 * r, 1.3, 0.13, steel); }
      if (move === 'sheathe') this.#hiss(t + 0.72, 0.62, 0.2, [5200, 2300], 4);
      if (move === 'coil') { this.#strings(t, tone(0, -2), 2.4, 0.12, 300, this.sounds, 1.4); this.#ring(t + 0.45, 3300, 0.7, 0.03, steel); }
    }
    if (event === 'cut') { whoosh(1.1); this.#hiss(t, 0.12, 0.5, [6800, 2600], 1.4); this.#ring(t + 0.02, 1750 * r, 0.5, 0.05, steel); }
    if (event === 'pierce') whoosh(1, 1400, 5200, 0.16);
    if (event === 'leap') { whoosh(0.3, 240, 1100, 0.45); this.#play(this.do, t, 0.5, this.sounds, 0.8); }
    if (event === 'float') { this.#hiss(t, 0.5, 0.07, [700, 240], 2); }
    if (event === 'slam') boom(0.8); if (event === 'chop') boom(0.42);
    if (event === 'guard') { this.#ring(t, 2600 * r, 0.4, 0.05, steel); this.#hiss(t, 0.09, 0.2, [3000, 1400], 1.5); }
    if (event === 'parry') { this.#ring(t, 2350 * r, 1.5, 0.17, steel); this.#ring(t, 3170 * r, 0.8, 0.08, steel, this.far); this.#play(this.rim, t, 1.2, this.sounds, 1.2); this.#hiss(t, 0.1, 0.5, [8000, 3500], 1.2); }
    if (event === 'roll') { whoosh(0.5, 260, 900, 0.4); this.#hiss(t + 0.12, 0.3, 0.3, [1100, 420], 0.7); this.#play(this.do, t + 0.16, 0.28, this.sounds, 0.9); }
    if (event === 'quake') { boom(1); this.#play(this.don, t + 0.09, 0.7, this.far, 0.42); this.#ring(t, 1400, 1.6, 0.05, steel, this.far); for (let i = 0; i < 5; i++) this.#hiss(t + 0.12 + i * 0.07, 0.16, 0.08, [2200 * r, 600], 1.2); }
    if (event === 'ring') { boom(0.5); whoosh(0.3, 300, 3000, 0.5); }
    if (event === 'moon') { whoosh(0.8, 500, 4200, 0.8); this.#ring(t, tone(5, 2), 1.4, 0.09, [[1, 1], [1.5, 0.6], [2, 0.5], [3, 0.3]], this.far); }
    if (event === 'dash') { whoosh(1.4, 300, 5200, 0.34); this.#play(this.don, t, 0.5, this.sounds, 0.9); }
    if (event === 'click') { this.#ring(t, 2900, 0.3, 0.2, steel); this.#play(this.rim, t, 0.9, this.sounds, 0.8); }
    if (event === 'bloom') { for (let i = 0; i < 7; i++) { this.#hiss(t + i * 0.035, 0.12, 0.6, [7200, 2400], 1.4); this.#ring(t + i * 0.035, 1900 + i * 210, 0.8, 0.06, steel, this.far); } boom(0.5); }
    if (event === 'jump') { whoosh(0.1, 380, 900, 0.18); this.step('dirt', 0.7); }
    if (event === 'splash') this.step('water', 1.3);
    if (event === 'curtain') { [0, 3, 5, 8].forEach((d, i) => this.#ring(t + i * 0.09, tone(d, 1), 1.8, 0.12, [[1, 1], [2, 0.3], [3.01, 0.15]], this.far)); whoosh(0.12, 300, 2400, 0.8); }
    if (event === 'uncurtain') { [8, 5, 3, 0].forEach((d, i) => this.#ring(t + i * 0.08, tone(d, 1), 1.0, 0.08, [[1, 1], [2, 0.2]], this.far)); whoosh(0.1, 2400, 300, 0.7); }
  }
}
