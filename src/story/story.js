import * as THREE from 'three';
import { B } from '../buttons.js';
import { clamp, lerp, smooth } from '../kit.js';
import { surface, U } from '../surface.js';
import { Brawl } from './brawl.js';
import { Folk, FOLK } from './folk.js';
import { part1 } from './part1.js';
import { createTalk } from './talk.js';

// Runs the story: who is there, what they say, where the camera stands, how far he may walk, and what is remembered.
// The scenes themselves are plain async functions in part1.js; everything they can ask for is a method here.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), SAVE = 'kage-story';
const KAGE = { color: '#ff7a4d', kanji: '影' };

// ---- light: evening, winter behind the mist, and the night the mountain brings ----
const KEYS = ['uSun', 'uSky', 'uBounce', 'uFog', 'uZenith', 'uRim'], c = (hex, k) => { const q = new THREE.Color(hex); return V(q.r * k, q.g * k, q.b * k); };
const EVENING = Object.fromEntries(KEYS.map((k) => [k, U[k].value.clone()]));
const WINTER = { uSun: c('#e8dcd6', 1.7), uSky: c('#b9c8ee', 1.15), uBounce: c('#a9b6da', 0.7), uFog: c('#c3cbe0', 0.95), uZenith: c('#8492b4', 0.85), uRim: c('#e6eeff', 1.2) };
const NIGHT = { uSun: c('#4a5fa8', 0.55), uSky: c('#3a4a86', 0.34), uBounce: c('#2b2f5a', 0.25), uFog: c('#1c2347', 0.5), uZenith: c('#0d1330', 0.5), uRim: c('#8fb4ff', 1.1) };

// Flakes close to the lens, drawn over the finished picture.
function snowfall() {
  const n = 900, at = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uEye: U.uEye, uWinter: U.uWinter }, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `uniform float uTime, uWinter; uniform vec3 uEye; varying float vA; void main(){ vec3 s = position, box = vec3(18., 9., 18.), p = s * box; p.y -= uTime * (.9 + s.x * .8); p.x += uTime * 1.1 + sin(uTime * (1. + s.z) + s.y * 40.) * .35; p.z += uTime * .5; p = uEye + mod(p - uEye, box) - box * .5; vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z; vA = uWinter * smoothstep(.5, 1.4, d) * smoothstep(11., 5., d) * (.35 + .6 * s.y); gl_Position = projectionMatrix * e; gl_PointSize = clamp((14. + 16. * s.z) / max(d, .3), 1.5, 20.); }`,
    fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.93, .96, 1.), vA * smoothstep(1., .25, r)); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}

export class Story {
  folk = new Map(); near = []; zones = []; clock = 0; free = false; winter = 0; night = 0; mist = 0; #timers = []; #held = 0; #shot = null; #last = null; #blend = 0; #said = -9; #watch = []; #act = ''; #lead = null;

  // world: everything main.js already has.
  constructor(world) {
    Object.assign(this, world); const { player, samurai, scene, curtain, fx, solid, input } = this;
    this.talk = createTalk(document.getElementById('story'), { onTick: (name) => { this.sound()?.word(name); const f = this.folk.get(name); if (f) f.talking = 0.22; } });
    this.trunks = [...player.trunks]; player.trunks = this.trunks;
    this.brawl = new Brawl({ player, camera: this.camera, fx, solid, trunks: this.trunks, overlay: curtain.overlay, scene, talk: this.talk, buzz: (p) => input.phone?.buzz(0, p) });
    // He plays through this, so a press can mean "talk" here and "cut" there.
    player.input = { who: (i) => input.who(i), read: () => this.#read() };
    this.tell({ mode: 'story' }); input.addEventListener('phone', () => setTimeout(() => this.tell({ mode: 'story' }), 200));
    this.props = new THREE.Group(); scene.add(this.props); this.snow = snowfall(); curtain.overlay.add(this.snow);
  }
  tell(data) { this.input.phone?.tell(0, data); this.input.phone?.tell(1, data); }

  async play() {
    let at = null; try { at = localStorage.getItem(SAVE); } catch { /* not remembered */ }
    this.player.frozen = true; this.ink(0.62); await this.talk.fade('#000', 0.5);
    if (at && at !== 'road' && part1.some(([id]) => id === at) && await this.talk.choose(['Go on where you stopped', 'Begin again']) === 1) at = null;
    for (const [id, scene] of part1.slice(Math.max(0, part1.findIndex(([n]) => n === at)))) { try { localStorage.setItem(SAVE, id); } catch { /* not remembered */ } await scene(this); }
    try { localStorage.removeItem(SAVE); } catch { /* nothing there */ } this.leave();
  }

  // ---- what a scene can ask for ----
  wait(seconds) { return new Promise((done) => this.#timers.push({ at: this.clock + seconds, done })); }
  until(test) { return new Promise((done) => this.#watch.push({ test, done })); }
  music(name) { this.theme = name; const s = this.sound(); if (s) s.theme = name; }
  // Puts somebody on the stage, or takes a new place.
  person(name, x, z, yaw = 0, pose = 'stand') {
    let f = this.folk.get(name); if (!f) { f = new Folk(name, x, z, yaw); f.block = { x, z, r: 0.12 }; this.folk.set(name, f); this.scene.add(f.group); this.trunks.push(f.block); }
    f.stop(); f.free = false; f.position.set(x, this.solid.floor(x, z, 3), z); f.yaw = yaw; f.pose = pose; f.gaze = null; return f;
  }
  gone(name) { const f = this.folk.get(name); this.scene.remove(f.group); this.trunks.splice(this.trunks.indexOf(f.block), 1); this.folk.delete(name); }
  clearPeople() { for (const name of [...this.folk.keys()]) this.gone(name); this.#lead = null; }
  hero(x, z, yaw) { const s = this.samurai; s.position.set(x, this.solid.floor(x, z, 4), z); s.yaw = yaw; s.speed = 0; s.resting = false; if (s.hurt) s.suffer('wary'); s.settle(); this.player.reset(); // whoever lay on the ground gets up
    this.player.yaw = yaw; this.player.pitch = 0.08; this.#shot = null; this.#blend = 0; }
  // He may walk again. goal: the quiet line in the corner.
  go(goal = '') { this.talk.goal(goal); this.free = true; this.player.frozen = false; this.cut(null); this.samurai.gaze = null; }
  hold() { this.free = false; this.player.frozen = true; this.#prompt(''); this.talk.goal(''); }
  async reach(x, z, r = 2, goal) { this.go(goal); await this.until(() => Math.hypot(this.samurai.position.x - x, this.samurai.position.z - z) < r); }
  // Something to press at: ends when it was pressed.
  async use(x, z, label, { r = 2, goal, y = 1 } = {}) { this.go(goal); const spot = { x, z, r, label }; this.near.push(spot); await new Promise((done) => { spot.done = done; }); this.near.splice(this.near.indexOf(spot), 1); this.hold(); }
  // Somebody walks ahead and waits when he falls behind.
  lead(name, points, speed = 1.9) { return new Promise((done) => { this.#lead = { f: this.folk.get(name), points: points.map((p) => [...p]), speed, done }; }); }

  async say(name, text, opts = {}) {
    this.talk.murmur(''); const f = this.folk.get(name), who = name === 'Kage' ? KAGE : f ? f.look : FOLK[name] ?? {}; this.hold();
    if (!opts.still) this.#frame(name, opts);
    for (const other of this.folk.values()) if (other !== f && other.position.distanceTo(this.samurai.position) < 6 && !other.walking) other.gaze = f?.position ?? this.samurai.position;
    if (f) { f.gaze = opts.to ? this.folk.get(opts.to)?.position ?? this.samurai.position : this.samurai.position; this.samurai.gaze = f.position; this.partner = name; U.uRival.value.copy(f.position); }
    await this.talk.say(opts.as ?? name, text, { color: who.color ?? '#9ec8ff', kanji: who.kanji ?? '' });
  }
  async choose(options) { this.hold(); return this.talk.choose(options); }
  async note(text) { this.hold(); await this.talk.say('', `(${text})`, { quiet: true }); }

  // ---- camera ----
  // shot: { eye, look, fov, drift: [x, y, z] metres per second } or null for his own camera.
  cut(shot) { if (!shot) { if (this.#shot) { this.#last = [this.camera.position.clone(), this.camera.quaternion.clone(), this.camera.fov]; this.#blend = 1; } this.#shot = null; return; } this.#shot = { fov: 38, drift: [0, 0, 0], ...shot, t: 0, eye: V(...shot.eye), look: V(...shot.look) }; }
  // Whoever speaks is seen over the other one's shoulder, always from the same side, as in a film.
  #frame(name, { close = 1, side, low = 0 } = {}) {
    const f = this.folk.get(name), other = name === 'Kage' ? this.folk.get(this.partner) : null, a = f ? f.eyes : this.samurai.position.clone().add(V(0, this.samurai.resting ? 1.05 : 1.5, 0)), b = f ? this.samurai.position.clone().add(V(0, this.samurai.resting ? 1.05 : 1.5, 0)) : other?.eyes ?? a.clone().add(V(Math.sin(this.samurai.yaw), 0, Math.cos(this.samurai.yaw)));
    const key = `${name}${close}${this.partner}`; if (this.#shot?.key === key) return;
    const turned = f ? f.yaw : this.samurai.yaw, front = V(Math.sin(turned), 0, Math.cos(turned)), d = V(b.x - a.x, 0, b.z - a.z), gap = d.length() || 1; d.divideScalar(gap); if (d.dot(front) < 0.25) d.addScaledVector(front, 1.4).normalize(); // he looks elsewhere: go round to his face
    const p = V(d.z, 0, -d.x), far = Math.min((f && f.look.kind === 'child' ? 1.75 : 2.05) * close, 6); const s = side ?? (p.dot(front) >= 0 ? 1 : -1); let best = null;
    for (const q of [s, -s]) for (const turn of [0.42, 0.75, 1.15]) { // the first angle from which nothing is in the way
      const way = d.clone().multiplyScalar(Math.cos(turn)).addScaledVector(p, q * Math.sin(turn)), room = this.solid.cast(a.x, a.y, a.z, way, far + 0.5); if (room > far + 0.3) { best = way; break; } if (!best) best = way; if (room > far + 0.3) break; }
    const eye = a.clone().addScaledVector(best, far); eye.y += low - 0.06; const look = a.clone(); look.y -= 0.13; look.addScaledVector(V(best.z, 0, -best.x), -0.16);
    this.cut({ eye: eye.toArray(), look: look.toArray(), fov: 34, drift: best.clone().multiplyScalar(-0.03).toArray() }); this.#shot.key = key;
  }
  film(real) {
    const cam = this.camera; U.uStill.value = this.#shot ? 1 : 0; this.snow.visible = this.winter > 0.02;
    if (this.#shot) { const s = this.#shot; s.t += real; const eye = s.eye.clone().addScaledVector(V(...s.drift), Math.min(s.t, 12)), n = this.clock; cam.position.copy(eye).add(V(Math.sin(n * 0.7) * 0.006, Math.sin(n * 0.9) * 0.006 + (this.rumble ?? 0) * Math.sin(n * 47) * 0.04, 0)); cam.lookAt(s.look); cam.fov = s.fov; cam.updateProjectionMatrix(); return; }
    if (this.rumble) { cam.position.y += Math.sin(this.clock * 47) * 0.05 * this.rumble; cam.position.x += Math.sin(this.clock * 39) * 0.04 * this.rumble; }
    if (this.#blend > 0) { this.#blend = Math.max(0, this.#blend - real / 0.9); const k = smooth(0, 1, this.#blend); cam.position.lerp(this.#last[0], k); cam.quaternion.slerp(this.#last[1], k); cam.fov = lerp(cam.fov, this.#last[2], k); cam.updateProjectionMatrix(); }
  }

  // How much of the world is writing: less indoors and when faces matter.
  ink(share) { this.words ??= this.curtain.text; this.curtain.text = this.words * share; }
  // ---- light and weather ----
  weather(winter, night = 0) {
    this.winter = winter; this.night = night; this.dusk ??= this.curtain.dusk; this.curtain.dusk = lerp(this.dusk, 0.3, winter); U.uWinter.value = winter;
    for (const k of KEYS) U[k].value.copy(EVENING[k]).lerp(WINTER[k], winter).lerp(NIGHT[k], night);
    U.uFogDensity.value = lerp(lerp(0.0062, 0.026, winter), 0.007, night) + this.mist * 0.06; this.grass.group.visible = winter < 0.6;
  }

  // ---- every frame ----
  get cast() { return [this.samurai, ...this.brawl.foes.map((f) => f.body)]; }
  #prompt(label) { if (label === this.#act) return; this.#act = label; this.talk.prompt(label); this.tell({ act: label }); }
  #read() {
    const r = this.input.read(0), now = r.bits | r.taps, fresh = (now & ~this.#held) | r.taps; this.#held = r.bits;
    const p = this.samurai.position, spot = this.near.find((n) => Math.hypot(n.x - p.x, n.z - p.z) < n.r); this.#prompt(spot?.label ?? '');
    let mute = this.brawl.awake.length ? 0 : B.square | B.triangle | B.circle; // nobody draws a sword in the street
    if (spot) { mute |= B.cross; if (fresh & (B.cross | B.square)) spot.done(); }
    return { ...r, bits: r.bits & ~mute, taps: r.taps & ~mute };
  }
  before(real) { // before the effects take the sword events away
    this.clock += real; const s = this.sound(); if (s && s.theme !== this.theme) s.theme = this.theme;
    if (this.player.frozen) { const r = this.input.read(0), fresh = (r.bits & ~this.#held) | r.taps; this.#held = r.bits; if (fresh & 255 && this.talk.busy) this.talk.steer(fresh & 255); }
    this.brawl.think(real);
    for (const t of this.#timers.filter((q) => q.at <= this.clock)) { this.#timers.splice(this.#timers.indexOf(t), 1); t.done(); }
    for (const w of this.#watch.filter((q) => q.test())) { this.#watch.splice(this.#watch.indexOf(w), 1); w.done(); }
    if (this.winter > 0 || this.mist > 0 || this.melting) { const z = this.samurai.position.z; if (this.melting) { this.mist = smooth(100, 93, z) * smooth(84, 91, z); this.weather(smooth(89, 97, z)); if (z < 83) { this.melting = false; this.mist = 0; this.weather(0); } } }
  }
  after(dt, real) {
    this.brawl.move(dt, real); this.#fence(); const hero = this.samurai.position, l = this.#lead;
    if (l) { const far = l.f.position.distanceTo(hero); if (!l.f.walking) { if (!l.points.length) { this.#lead = null; l.done(); } else if (far < 6.5) l.f.walk([l.points.shift()], l.speed); else l.f.gaze = hero; } }
    const eye = this.camera.position, floor = (x, z, from) => this.solid.floor(x, z, from);
    for (const f of this.folk.values()) { f.update(dt, this.clock, floor, eye); f.block.x = f.position.x; f.block.z = f.position.z; if (f.struck && f.position.distanceTo(hero) < 22) this.sound()?.anvil(f.position.distanceTo(hero)); if (this.free && !f.walking && f !== l?.f && f.position.distanceTo(hero) < 4) f.gaze = hero; }
  }
  // How far he may go: inside any of these capsules. Before he touches the edge he says why himself.
  #fence() {
    if (!this.zones.length) return; const p = this.samurai.position; let best = Infinity, at = null;
    for (const [ax, az, bx, bz, r] of this.zones) { const dx = bx - ax, dz = bz - az, t = clamp(((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)), x = ax + dx * t, z = az + dz * t, d = Math.hypot(p.x - x, p.z - z) - r; if (d < best) { best = d; at = [x, z, r]; } }
    if (best > -0.5 && this.clock - this.#said > 7 && this.free) { this.#said = this.clock; const lines = this.brawl.awake.length ? ['Not now. Finish this first.'] : this.edges ?? ['I can\'t leave the village. Not by myself. Not yet.']; this.talk.murmur(lines[Math.floor(this.clock) % lines.length]); }
    if (best > 0) { const k = at[2] / (at[2] + best); p.x = at[0] + (p.x - at[0]) * k; p.z = at[1] + (p.z - at[1]) * k; }
  }
  prop(kit, x, y, z, rot = 0) { const m = new THREE.Mesh(kit.build(), surface); m.position.set(x, y, z); m.rotation.y = rot; this.props.add(m); return m; }
  dropProps() { for (const m of [...this.props.children]) { m.geometry.dispose(); this.props.remove(m); } }
}
