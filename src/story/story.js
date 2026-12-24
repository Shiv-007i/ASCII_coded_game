import { createGuide } from './guide.js';
import { Life } from './life.js';
import { TALE } from './tale.js';
import { roadLines } from '../world/terrain.js';
import * as THREE from 'three';
import { B } from '../buttons.js';
import { clamp, lerp, smooth } from '../kit.js';
import { surface, U } from '../surface.js';
import { Brawl } from './brawl.js';
import { Folk, FOLK } from './folk.js';
import { Samurai } from '../samurai.js';
import { Spectacle } from './spectacle.js';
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

const CHAPTERS = TALE;
const DAWN = { uSun: c('#ffc98a', 2.7), uSky: c('#a9b4dc', 0.62), uBounce: c('#d09a80', 0.4), uFog: c('#f6b48c', 0.72), uZenith: c('#6d8fc9', 0.7), uRim: c('#ffe6c0', 1.5) };
const DAY = { uSun: c('#fff0d8', 2.1), uSky: c('#b8d0f2', 0.62), uBounce: c('#b8b08a', 0.42), uFog: c('#cfe0ee', 0.8), uZenith: c('#5a92d8', 0.9), uRim: c('#ffffff', 1.1) };
const RED = { uSun: c('#ff6a3a', 2.4), uSky: c('#6a3f62', 0.42), uBounce: c('#8a2f1e', 0.4), uFog: c('#c2452a', 0.55), uZenith: c('#3a1f4a', 0.5), uRim: c('#ffb27a', 1.6) };
// The lights go out, and what is left is grey.
const INK = { ...DAWN, ...Object.fromEntries(Object.keys(NIGHT).map((k) => [k, NIGHT[k].clone().lerp(DAWN[k], 0.35)])) }, ASH = Object.fromEntries(Object.keys(NIGHT).map((k) => { const c = DAY[k].clone().lerp(NIGHT[k], 0.45), g = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.r = c.r * 0.25 + g * 0.68; c.g = c.g * 0.25 + g * 0.74; c.b = c.b * 0.25 + g * 0.84; return [k, c]; }));
const MOODS = { ink: INK, ash: ASH, winter: WINTER, night: NIGHT, dawn: DAWN, day: DAY, red: RED }, SUNSET = U.uSunDir.value.clone();

// For the map: x, z, width, depth, turn.
const HOUSES = [[-9, 38.5, 8, 9, 0], [-9, 50.3, 8, 8, 0], [-9, 62.3, 8, 8, 0], [9, 54.4, 5, 7, 0], [11, 66.5, 6, 8, 0], [17, 40, 13, 12, 0], [1, 77, 10, 2.4, 0], [-10, 28, 8, 7, 0], [11.5, 27.5, 8, 7, 0], [19, 54.5, 7, 8, 0], [-8.3, 71, 6, 5, 0], [8.2, 73, 4, 3, 0], [15.5, 92, 8, 7, 0], [-13, 90, 5, 5, 0.7], [-6, 107, 5, 5, 0], [-45, 11, 7, 6, 0], [25, 13, 7, 9, 0], [28, -29, 5, 5, 0], [-24, 28, 6, 6, 0], [-24, -44, 5, 5, 0.7], [0, -9, 34, 34, 0.78], [0, -58, 15, 12, 0], [55, -26, 8, 8, 0]];

export class Story {
  bright = 0; // 1: broad daylight, the letters no longer have to give light
  data = { done: [], eye: false }; marks = []; truth = 0; #flight = null; #clear = 0;
  folk = new Map(); near = []; zones = []; clock = 0; free = false; winter = 0; night = 0; mist = 0; #timers = []; #held = 0; #shot = null; #last = null; #blend = 0; #said = -9; #watch = []; #act = ''; #lead = null;

  // world: everything main.js already has.
  constructor(world) {
    Object.assign(this, world); const { player, samurai, scene, curtain, fx, solid, input } = this;
    this.talk = createTalk(document.getElementById('story'), { onTick: (name) => { const f = this.folk.get(name); if (f) f.talking = 0.22; for (const b of this.cast) if (b.face ? b.face.who === name : name === 'Kage' ? b === this.samurai : b.outfit.name === name) b.talking = 0.22; this.voice = [name, 0.22]; } });
    this.trunks = [...player.trunks]; player.trunks = this.trunks;
    this.brawl = new Brawl({ player, camera: this.camera, fx, solid, trunks: this.trunks, overlay: curtain.overlay, scene, talk: this.talk, buzz: (p) => input.phone?.buzz(0, p) });
    // He plays through this, so a press can mean "talk" here and "cut" there.
    player.input = { who: (i) => input.who(i), read: () => this.#read() };
    this.tell({ mode: 'story' }); input.addEventListener('phone', () => setTimeout(() => this.tell({ mode: 'story' }), 200));
    const layer = document.createElement('div'); layer.id = 'guide'; document.body.append(layer); this.life = new Life(this, layer);
    this.guide = createGuide(layer, { land: { roads: roadLines, houses: HOUSES, water: [{ x: -24, z: 10, rx: 8.5, rz: 13 }], trees: this.trees.map((t) => [t.x, t.z]) } }); this.#keys(); this.#trail();
    // Every goal is shown under the map, not in a corner of its own.
    this.talk.goal = (text) => this.quest(text);
    this.props = new THREE.Group(); scene.add(this.props); this.snow = snowfall(); curtain.overlay.add(this.snow); this.show = new Spectacle(scene, curtain.overlay); this.#signs();
  }
  tell(data) { this.input.phone?.tell(0, data); this.input.phone?.tell(1, data); }

  async play() {
    let at = null; try { at = localStorage.getItem(SAVE); Object.assign(this.data, JSON.parse(localStorage.getItem(`${SAVE}-data`) ?? '{}')); } catch { /* not remembered */ }
    this.player.frozen = true; this.ink(0.62); await this.talk.fade('#000', 0.5);
    if (at && at !== 'road' && CHAPTERS.some(([id]) => id === at) && await this.talk.choose(['Go on where you stopped', 'Begin again']) === 1) { at = null; this.data = { done: [], eye: false }; }
    for (const [id, scene, title] of CHAPTERS.slice(Math.max(0, CHAPTERS.findIndex(([n]) => n === at)))) { this.title = title; this.keep(id); this.reset(); await scene(this); }
    try { localStorage.removeItem(SAVE); } catch { /* nothing there */ } this.leave();
  }

  keep(id) { try { if (id) localStorage.setItem(SAVE, id); localStorage.setItem(`${SAVE}-data`, JSON.stringify(this.data)); } catch { /* not remembered */ } }
  // Every scene begins on a clean stage.
  reset() { const s = this.show; for (const k of ['letters', 'stars', 'rain', 'embers', 'fireflies', 'petals', 'rays']) s[k] = 0; this.rumble = 0; this.curtain.mono = 0; this.curtain.shafts = 0.55; this.mood = null; this.bright = 0; this.sun(0); this.brawl.lights = null; this.marks = []; this.near = []; this.zones = []; this.edges = null; this.ghost = this.tail = this.standing = null; this.base = 3; this.seeing = false; this.rival.group.visible = false; for (const f of this.fires ?? []) f.remove(); this.fires = []; this.ink(0.62);
    const { done } = this.data, b = this.brawl; b.most = done.includes('O-Kiku') ? 210 : 180; b.sharp = done.includes('Tetsu') ? 1.25 : 1; b.patient = done.includes('Iwao') ? 0.36 : 0.26; b.steady = done.includes('Daigo'); this.samurai.group.visible = true; this.#lead = null; }

  // ---- what a scene can ask for ----
  quest(text = '', hint) { this.goalNow = text || this.goalNow; this.guide.quest({ title: text ? this.title : '', step: text, hint: text ? hint ?? (this.marks.length > 1 ? 'Tab: next place   V: show the way' : this.marks.length ? 'V: show the way' : '') : '' }); }
  festival(on) { this.feast.group.visible = on; if (on && !this.feastOn) { this.feastOn = this.feast.lights.map((l) => ({ ...l, d: 0 })); this.lamps.push(...this.feastOn); } if (!on && this.feastOn) { for (const l of this.feastOn) this.lamps.splice(this.lamps.indexOf(l), 1); this.feastOn = null; } }
  // k 0..1: how many lights have gone out; how far ten years have come over the houses.
  dim(k) { U.uOut.value = k; }
  ruin(k) { U.uRuin.value = k; }
  wait(seconds) { return new Promise((done) => this.#timers.push({ at: this.clock + seconds, done })); }
  until(test) { return new Promise((done) => this.#watch.push({ test, done })); }
  // Paper lanterns that really give light. strength: how much each of them warms the people around it.
  glow(list, strength = 0.5) {
    const g = this.show.lanternGlow(list), own = list.map(([x, y, z]) => ({ x, y, z, d: 0, strength, story: true })); this.lamps.push(...own); this.fires.push({ remove: () => { g.remove(); for (const l of own) this.lamps.splice(this.lamps.indexOf(l), 1); } });
    return { mesh: g.mesh, light: (i, on) => { g.light(i, on); own[i].strength = on ? strength : 0; }, move: (i, x, y, z) => { g.move(i, x, y, z); Object.assign(own[i], { x, y, z }); } };
  }
  burn(list) { this.sound()?.place.flameUp(); const f = this.show.flames(list), own = list.filter((_, i) => i % 3 === 0).map(([x, y, z, k]) => ({ x, y: y + 1, z, d: 0, strength: 0.32 * k, story: true })); this.lamps.push(...own); this.fires.push({ remove: () => { f.remove(); for (const l of own) this.lamps.splice(this.lamps.indexOf(l), 1); } }); return f; }
  // An enemy from the wardrobe: bodies are kept and dressed again, because sewing new clothes takes a moment.
  enemy(look, opts) {
    const rack = ((this.rack ??= new Map()).get(look.name) ?? this.rack.set(look.name, []).get(look.name)); let body = rack.find((b) => !this.brawl.foes.some((f) => f.body === b));
    if (!body) { body = new Samurai(opts.x, opts.z, look); rack.push(body); this.scene.add(body.group); this.curtain.overlay.add(body.arc); }
    body.sword.ready = false; body.suffer('wary'); body.resting = false; body.own.uHit.value = 0; body.root.scale.setScalar(1); body.position.y = this.solid.floor(opts.x, opts.z, this.samurai.position.y + 3, true); return this.brawl.add({ look, ...opts, body });
  }
  // The hammer on the beat: a ring closes, press when it meets the other. Goes on until n blows were good.
  beats(n) {
    const box = document.createElement('div'), ring = document.createElement('i'), core = document.createElement('b'), root = document.getElementById('story'); box.className = 'talk-beat'; box.append(ring, core); root.append(box); const period = 60 / 70 * 1.0; let good = 0, last = -1; this.talk.prompt('Press F when the rings meet', 'F'); const from = this.clock + 0.6;
    return new Promise((done) => { this.onPress = () => { const t = (this.clock - from) / period, off = Math.abs(t - Math.round(t)) * period, k = Math.round(t); if (k === last) return; last = k; const hit = off < 0.17; box.classList.remove('is-hit', 'is-miss'); void box.offsetWidth; box.classList.add(hit ? 'is-hit' : 'is-miss'); if (hit) { good++; this.sound()?.anvil(0); this.input.phone?.buzz(0, 30); core.textContent = good; } if (good >= n) { this.onPress = null; this.onBeat = null; box.remove(); this.talk.prompt(''); done(); } };
      this.onBeat = () => { const t = ((this.clock - from) / period % 1 + 1) % 1; ring.style.transform = `scale(${1 + (1 - t) * 1.9})`; ring.style.opacity = 0.25 + t * 0.75; }; });
  }
  async samuraiBows() { const s = this.samurai; this.cut({ eye: [s.position.x + Math.sin(s.yaw + 1.1) * 3.4, s.position.y + 1.3, s.position.z + Math.cos(s.yaw + 1.1) * 3.4], look: [s.position.x, s.position.y + 1.1, s.position.z], fov: 38 }); await this.over(0.8, (k) => { s.bow = k; }); await this.wait(1.1); await this.over(0.8, (k) => { s.bow = 1 - k; }); }
  // Many things at once, each with its own pace.
  over(seconds, f) { const from = this.clock; return this.until(() => { const k = clamp((this.clock - from) / seconds); f(k); return k >= 1; }); }
  music(name) { this.theme = name; const s = this.sound(); if (s) s.theme = name; }
  // Puts somebody on the stage, or takes a new place.
  base = 3; standing = null; // base: how high up the scene plays. standing: a fighter who is only there, without a fight
  person(name, x, z, yaw = 0, pose = 'stand') {
    let f = this.folk.get(name); if (!f) { f = new Folk(name, x, z, yaw); f.block = { x, z, r: 0.12 }; this.folk.set(name, f); this.scene.add(f.group); this.trunks.push(f.block); }
    f.stop(); f.free = false; f.led = false; f.going = null; f.own.uFade.value = 0; f.position.set(x, this.solid.floor(x, z, this.base, true), z); f.yaw = yaw; f.pose = pose; f.gaze = null; return f;
  }
  gone(name) { const f = this.folk.get(name); this.scene.remove(f.group); this.trunks.splice(this.trunks.indexOf(f.block), 1); this.folk.delete(name); }
  clearPeople() { for (const name of [...this.folk.keys()]) this.gone(name); this.#lead = null; }
  hero(x, z, yaw) { const s = this.samurai; s.position.set(x, this.solid.floor(x, z, this.base + 1, true), z); s.yaw = yaw; s.speed = 0; s.resting = false; if (s.hurt || (s.sword.move && !this.brawl.fighting)) s.suffer('wary'); s.settle(); this.player.reset(); // whoever lay on the ground gets up
    this.player.yaw = yaw; this.player.pitch = 0.08; this.#shot = null; this.#blend = 0; }
  // He may walk again. goal: the quiet line in the corner.
  go(goal = '') { this.talk.goal(goal); this.free = true; this.player.frozen = false; this.cut(null); this.samurai.gaze = null; }
  hold() { this.free = false; if (this.truth && !this.seeing) this.see(false); this.player.frozen = true; this.#prompt(''); this.talk.goal(''); }
  #mark(x, z) { if (!this.marks.length) this.marks = [[x, this.solid.floor(x, z, this.base + 4, true) + 2.6, z]]; }
  async reach(x, z, r = 2, goal) { this.go(goal); this.#mark(x, z); await this.until(() => Math.hypot(this.samurai.position.x - x, this.samurai.position.z - z) < r); this.marks = []; }
  // Something to press at: ends when it was pressed.
  async use(x, z, label, { r = 2, goal, y = 1 } = {}) { this.go(goal); const spot = { x, z, r, label }; this.near.push(spot); if (r < 6) this.#mark(x, z); await new Promise((done) => { spot.done = done; }); this.near.splice(this.near.indexOf(spot), 1); this.marks = []; this.hold(); }
  // Somebody stays close behind him.
  follow(name) { this.tail = name; }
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
  async note(text) { this.hold(); this.sound()?.place.page(); await this.talk.say('', `(${text})`, { quiet: true }); }

  // ---- camera ----
  // A flight: eyes and looks are lists of points, the camera glides along both. Ends when it has arrived.
  fly(eyes, looks, seconds, { fov = 42, to = fov, ease = true, hold = false } = {}) {
    const line = (p) => (p.length > 1 ? new THREE.CatmullRomCurve3(p.map((q) => V(...q)), false, 'centripetal') : { getPoint: () => V(...p[0]) }); this.hold();
    return new Promise((done) => { this.#shot = { t: 0, fov, path: line(eyes), aim: line(looks), seconds, to, ease, wait: hold, done, drift: [0, 0, 0], eye: V(...eyes[0]), look: V(...looks[0]) }; });
  }
  // Two people in one picture, from the side.
  two(a, b, { far = 3.2, high = 1.45, side = 1, fov = 36, drift = 0.04 } = {}) { const m = a.clone().add(b).multiplyScalar(0.5), d = V(b.x - a.x, 0, b.z - a.z).normalize(), p = V(d.z, 0, -d.x).multiplyScalar(side); this.cut({ eye: [m.x + p.x * far, m.y + high, m.z + p.z * far], look: [m.x, m.y + high - 0.12, m.z], fov, drift: [d.x * drift, 0, d.z * drift] }); }
  // shot: { eye, look, fov, drift: [x, y, z] metres per second } or null for his own camera.
  cut(shot) { if (!shot) { if (this.#shot) { this.#last = [this.camera.position.clone(), this.camera.quaternion.clone(), this.camera.fov]; this.#blend = 1; } this.#shot = null; return; } this.#shot = { fov: 38, drift: [0, 0, 0], ...shot, t: 0, eye: V(...shot.eye), look: V(...shot.look) }; }
  // Whoever speaks is seen over the other one's shoulder, always from the same side, as in a film.
  #frame(name, { close = 1, side, low = 0 } = {}) {
    const f = this.folk.get(name), other = name === 'Kage' ? this.folk.get(this.partner) : null, a = f ? f.eyes : this.samurai.position.clone().add(V(0, this.samurai.resting ? 1.05 : 1.5, 0)), b = f ? this.samurai.position.clone().add(V(0, this.samurai.resting ? 1.05 : 1.5, 0)) : other?.eyes ?? a.clone().add(V(Math.sin(this.samurai.yaw), 0, Math.cos(this.samurai.yaw)));
    const key = `${name}${close}${this.partner}`; if (this.#shot?.key === key) return;
    const turned = f ? f.yaw : this.samurai.yaw, front = V(Math.sin(turned), 0, Math.cos(turned)), d = V(b.x - a.x, 0, b.z - a.z), gap = d.length() || 1; d.divideScalar(gap); if (d.dot(front) < 0.25) d.addScaledVector(front, 1.4).normalize(); // he looks elsewhere: go round to his face
    const p = V(d.z, 0, -d.x), far = Math.min((f && f.look.kind === 'child' ? 1.75 : 2.05) * close, 6); const s = side ?? (p.dot(front) >= 0 ? 1 : -1); let best = null;
    for (const q of [s, -s]) for (const turn of [0.42, 0.75, 1.15]) { // the first angle from which nothing is in the way
      const way = d.clone().multiplyScalar(Math.cos(turn)).addScaledVector(p, q * Math.sin(turn)), room = this.solid.cast(a.x, a.y, a.z, way, far + 0.5, true); if (room > far + 0.3) { best = way; break; } if (!best) best = way; if (room > far + 0.3) break; }
    const eye = a.clone().addScaledVector(best, far); eye.y += low - 0.06; const look = a.clone(); look.y -= 0.13; look.addScaledVector(V(best.z, 0, -best.x), -0.16);
    this.cut({ eye: eye.toArray(), look: look.toArray(), fov: 34, drift: best.clone().multiplyScalar(-0.03).toArray() }); this.#shot.key = key;
  }
  film(real) { // whoever stands right in front of the lens steps out of the picture
    this.#roll(real); if (this.wasClose) { this.samurai.group.visible = true; this.wasClose = false; } if (!this.#shot || this.ghost) return; const c = this.camera.position, h = this.samurai; const at = this.#shot.look, lx = at.x - c.x, lz = at.z - c.z, far = Math.hypot(lx, lz), close = (p) => { const x = p.x - c.x, z = p.z - c.z, d = Math.hypot(x, z); return Math.abs(p.y + 1.2 - c.y) < 1.7 && (d < 0.95 || (d < 2.4 && d < far - 0.35 && (x * lx + z * lz) / (d * far) > 0.86)); };
    this.wasClose = close(h.position) && h.group.visible; if (this.wasClose) h.group.visible = false; for (const f of this.folk.values()) if (Math.hypot(f.position.x - c.x, f.position.z - c.z) < 0.95 && Math.abs(f.position.y + 1.2 - c.y) < 1.7) f.group.visible = false;
  }
  #roll(real) {
    const cam = this.camera; this.lens ??= new THREE.Vector3(); this.lens.copy(this.#shot?.path ? this.#shot.path.getPoint(clamp(this.#shot.t / this.#shot.seconds)) : this.#shot?.eye ?? cam.position); U.uStill.value = this.#shot ? 1 : 0; this.snow.visible = this.winter > 0.02 || this.truth > 0;
    if (this.#shot?.path) { const s = this.#shot; s.t += real; const q = clamp(s.t / s.seconds), k = s.ease ? q * q * (3 - 2 * q) : q; cam.position.copy(s.path.getPoint(k)); cam.position.y = Math.max(cam.position.y, this.solid.floor(cam.position.x, cam.position.z, cam.position.y + 1) + 0.25); s.look.copy(s.aim.getPoint(k)); cam.lookAt(s.look); if (this.rumble) cam.position.y += Math.sin(this.clock * 47) * 0.05 * this.rumble; cam.fov = lerp(s.fov, s.to, k); cam.updateProjectionMatrix(); if (q >= 1 && s.done) { s.done(); s.done = null; } return; }
    if (this.#shot) { const s = this.#shot; s.t += real; const eye = s.eye.clone().addScaledVector(V(...s.drift), Math.min(s.t, 12)), n = this.clock; cam.position.copy(eye).add(V(Math.sin(n * 0.7) * 0.006, Math.sin(n * 0.9) * 0.006 + (this.rumble ?? 0) * Math.sin(n * 47) * 0.04, 0)); cam.lookAt(s.look); cam.fov = s.fov; cam.updateProjectionMatrix(); return; }
    if (!this.#shot && this.rumble) { cam.position.y += Math.sin(this.clock * 47) * 0.05 * this.rumble; cam.position.x += Math.sin(this.clock * 39) * 0.04 * this.rumble; }
    if (this.#blend > 0) { this.#blend = Math.max(0, this.#blend - real / 0.9); const k = smooth(0, 1, this.#blend); cam.position.lerp(this.#last[0], k); cam.quaternion.slerp(this.#last[1], k); cam.fov = lerp(cam.fov, this.#last[2], k); cam.updateProjectionMatrix(); }
  }

  // How much of the world is writing: less indoors and when faces matter.
  ink(share) { this.words ??= this.curtain.text; this.curtain.text = this.words * share; }
  // ---- light and weather ----
  // The colour of the hour: name of a mood and how much of it. Lies over the evening until the scene ends.
  tint(name, share = 1) { this.mood = name && share > 0 ? [MOODS[name], share] : null; this.weather(this.winter, this.night); }
  // 0: where the sun stands in the endless evening. Below 0 it sinks. 'east': it rises there, k from 0 to 1.
  sun(k, east = false) { const d = U.uSunDir.value; if (east) d.set(1, lerp(-0.12, 0.3, k), lerp(-0.36, -0.28, k)).normalize(); else d.copy(SUNSET).setY(SUNSET.y + k * 0.42).normalize(); this.show?.rayFrom.copy(d); }
  // The Clear Eye: the curtain lifts, and one sees what is really there.
  see(on) { if (on === !!this.truth) return; this.truth = on ? 1 : 0; U.uTruth.value = this.truth; U.uLantern.value = on ? 0 : 0.62; this.sound()?.on(on ? 'uncurtain' : 'curtain'); if (on) this.sound()?.place.heart(); for (const f of this.folk.values()) f.unseen = on; this.kept ??= this.curtain.text; this.curtain.text = on ? 0.02 : this.kept; if (!on) this.kept = undefined; this.weather(this.winter, this.night); this.curtain.pulse(this.samurai.position.x, this.samurai.position.z, 1); }
  // Small signs in the air where something waits: [x, y, z].
  #signs() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)); this.sign = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime; varying float vFar; void main(){ vec4 e = viewMatrix * vec4(position + vec3(0., sin(uTime * 1.7 + position.x) * .08, 0.), 1.); vFar = -e.z; gl_Position = projectionMatrix * e; gl_PointSize = clamp(260. / max(vFar, 1.), 13., 34.); }',
    fragmentShader: 'uniform float uTime; varying float vFar; void main(){ vec2 q = abs(gl_PointCoord - .5); float d = q.x + q.y, core = smoothstep(.2, .16, d), ring = smoothstep(.04, .0, abs(d - .3)) * .8, halo = exp(-d * 7.) * .5; gl_FragColor = vec4(vec3(1., .46, .2) * (core * 1.4 + ring + halo) * (.75 + .25 * sin(uTime * 3.)) * smoothstep(2.2, 4.5, vFar), 1.); }' })); this.sign.frustumCulled = false; this.curtain.overlay.add(this.sign); }
  weather(winter, night = 0) {
    this.winter = winter; this.night = night; this.dusk ??= this.curtain.dusk; this.curtain.dusk = lerp(lerp(this.dusk, 0.3, winter), 0.06, this.bright); U.uWinter.value = Math.max(winter, this.truth);
    for (const k of KEYS) { U[k].value.copy(EVENING[k]).lerp(WINTER[k], Math.max(winter, this.truth)).lerp(NIGHT[k], this.truth ? 0.3 : night); if (this.mood && !this.truth) U[k].value.lerp(this.mood[0][k], this.mood[1]); }
    U.uFogDensity.value = lerp(lerp(0.0062, 0.026, winter), 0.007, night) + this.mist * 0.06; this.grass.group.visible = Math.max(winter, this.truth) < 0.6;
  }

  // ---- every frame ----
  get cast() { const list = [this.samurai, ...this.brawl.foes.map((f) => f.body)]; if (this.standing && !list.includes(this.standing)) list.push(this.standing); return list; }
  #prompt(label) { if (label === this.#act) return; this.#act = label; this.talk.prompt(label, 'F'); this.tell({ act: label }); }
  #read() {
    const r = this.input.read(0), now = r.bits | r.taps, fresh = (now & ~this.#held) | r.taps; this.#held = r.bits;
    const p = this.samurai.position, spot = this.near.find((n) => Math.hypot(n.x - p.x, n.z - p.z) < n.r); this.#prompt(spot?.label ?? '');
    let mute = this.brawl.awake.length ? 0 : B.square | B.triangle | B.circle; // nobody draws a sword in the street
    // Hold △: the Clear Eye.
    if (this.data.eye && this.free && !this.brawl.awake.length) this.see(!!(now & B.triangle));
    if (spot) { mute |= B.cross; if (fresh & (B.cross | B.square)) spot.done(); }
    return { ...r, bits: r.bits & ~mute, taps: r.taps & ~mute };
  }
  before(real) { // before the effects take the sword events away
    this.clock += real; const s = this.sound(); if (s && s.theme !== this.theme) s.theme = this.theme;
    if (this.player.frozen) { const r = this.input.read(0), fresh = (r.bits & ~this.#held) | r.taps; this.#held = r.bits; if (fresh & 255 && this.talk.busy) this.talk.steer(fresh & 255); else if (fresh & (B.cross | B.square)) this.onPress?.(); }
    this.onBeat?.();
    this.brawl.think(real); this.show.update(real, this.clock, this.camera); for (const f of this.fires ?? []) f.tick?.(real);
    { const p = this.sign.geometry.attributes.position; this.sign.visible = this.free && this.marks.length > 0; if (this.sign.visible) { this.marks.slice(0, 8).forEach((m, i) => p.setXYZ(i, ...m)); p.needsUpdate = true; this.sign.geometry.setDrawRange(0, Math.min(8, this.marks.length)); } }
    for (const t of this.#timers.filter((q) => q.at <= this.clock)) { this.#timers.splice(this.#timers.indexOf(t), 1); t.done(); }
    for (const w of this.#watch.filter((q) => q.test())) { this.#watch.splice(this.#watch.indexOf(w), 1); w.done(); }
    if (this.winter > 0 || this.mist > 0 || this.melting) { const z = this.samurai.position.z; if (this.melting) { this.mist = smooth(100, 93, z) * smooth(84, 91, z); this.weather(smooth(89, 97, z)); if (z < 83) { this.melting = false; this.mist = 0; this.weather(0); } } }
  }
  after(dt, real) {
    this.brawl.move(dt, real); this.#fence(); const hero = this.samurai.position, l = this.#lead;
    if (l) { const far = l.f.position.distanceTo(hero); if (!l.f.walking) { if (!l.points.length) { this.#lead = null; l.done(); } else if (far < 6.5) l.f.walk([l.points.shift()], l.speed); else l.f.gaze = hero; } }
    if (this.tail) { const f = this.folk.get(this.tail); if (!f) this.tail = null; else if (!f.walking && f.position.distanceTo(hero) > 2.8) f.walk([[hero.x - Math.sin(this.samurai.yaw) * 1.3, hero.z - Math.cos(this.samurai.yaw) * 1.3]], 4.4); }
    if (this.ghost) { const g = this.folk.get(this.ghost), h = this.samurai; h.group.visible = false; g.puppet(h.position, h.yaw, h.speed); } // the player is somebody else for a while
    if (this.voice) this.voice[1] -= dt; for (const b of this.cast) b.face?.live?.(dt, this.clock, this.voice?.[0] === b.face.who ? Math.max(0, this.voice[1]) : 0);
    const eye = this.#shot ? this.lens ?? this.camera.position : this.camera.position, floor = (x, z, from) => this.solid.floor(x, z, from, true);
    this.life.update(dt); this.feast.update?.(this.clock); this.#lead_(dt, hero);
    for (const f of this.folk.values()) { f.update(dt, this.clock, floor, eye); f.block.x = f.position.x; f.block.z = f.position.z; if (f.struck && f.position.distanceTo(hero) < 22) this.sound()?.anvil(f.position.distanceTo(hero)); this.#hear(f, f.position.distanceTo(eye)); if (this.free && !f.walking && f !== l?.f && f.position.distanceTo(hero) < 4) f.gaze = hero; }
  }
  // Feet, cloth, tea, broom and paper of people nearby.
  #hear(f, far) {
    const s = this.sound()?.place; if (!s || far > 16 || !f.group.visible) return; const near = 1 - far / 16;
    if (f.trod) { s.geta(f.trod === 1, near * 0.8); f.trod = 0; }
    if (f.pose !== f.heard) { const first = f.heard === undefined; f.heard = f.pose; if (first) return; if (f.pose === 'pour') { s.pour(); this.wait(1.8).then(() => s.cup()); } else if (f.pose === 'write' || f.pose === 'hold') s.paper(); else s.cloth(near); }
    if (f.pose === 'sweep') { const n = Math.floor(this.clock * 1.3 / Math.PI); if (n !== f.stroke) { f.stroke = n; if (near > 0.3) s.broom(); } }
  }
  // The map, the marker with its distance, and the trail of light.
  #keys() { addEventListener('keydown', (e) => { if (!this.free || e.repeat) return; if (e.code === 'Tab' && this.marks.length > 1) { e.preventDefault(); this.pick = ((this.pick ?? 0) + 1) % this.marks.length; this.guide.pulse(); this.sound()?.on('mark'); } if (e.code === 'KeyV' && this.marks.length) { this.way = 6; this.guide.pulse(); this.sound()?.chime(0.9); } }); }
  #lead_(dt, hero) {
    const m = this.marks, on = this.free && !this.brawl.fighting, cam = this.camera; if (this.pick >= m.length) this.pick = 0; const main = m.length > 1 ? this.pick ?? m.reduce((a, q, i) => (Math.hypot(q[0] - hero.x, q[2] - hero.z) < Math.hypot(m[a][0] - hero.x, m[a][2] - hero.z) ? i : a), 0) : 0;
    this.guide.show(this.free || this.brawl.fighting); this.guide.targets(this.free ? m.map(([x, y, z, label], i) => ({ x, y, z, label: label ?? '', main: i === main })) : []); this.sign.visible &&= !on;
    this.guide.people([...this.folk.entries()].filter(([, f]) => f.group.visible && !f.unseen && f.position.distanceTo(hero) < 40).map(([name, f]) => ({ x: f.position.x, z: f.position.z, name, talk: this.near.some((q) => Math.hypot(q.x - f.position.x, q.z - f.position.z) < 0.6) })));
    cam.getWorldDirection(this.#dir); this.guide.update(dt, { x: hero.x, z: hero.z, yaw: Math.atan2(this.#dir.x, this.#dir.z), body: this.samurai.yaw, camera: cam, width: innerWidth, height: innerHeight });
    this.player.held.delete('lens'); this.way = Math.max(0, (this.way ?? 0) - dt); this.path.visible = on && this.way > 0 && !!m[main]; if (this.path.visible) { const p = this.#route(hero, m[main]), a = this.path.geometry.attributes.position; let left = 0, k = 1, n = 0; const at = p[0].slice(); for (; n < 48 && k < p.length; n++) { a.setXYZ(n, at[0], this.solid.floor(at[0], at[1], hero.y + 3, true) + 0.45, at[1]); left = 1.1; while (left > 0 && k < p.length) { const dx = p[k][0] - at[0], dz = p[k][1] - at[1], d = Math.hypot(dx, dz); if (d <= left) { at[0] = p[k][0]; at[1] = p[k][1]; left -= d; k++; } else { at[0] += dx / d * left; at[1] += dz / d * left; left = 0; } } } a.needsUpdate = true; this.path.geometry.setDrawRange(0, n); this.path.material.uniforms.uOn.value = Math.min(1, this.way, (6 - this.way) * 3); }
  }
  #dir = new THREE.Vector3();
  // Along the roads, the way a person would go: from the nearest road corner to the one nearest to the target.
  #route(from, to) {
    if (!this.net) { const n = roadLines.flatMap((l) => { const o = []; for (let i = 0; i < l.length - 1; i++) { const [a, b] = [l[i], l[i + 1]], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let q = 0; q < k; q++) o.push([a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k]); } o.push(l.at(-1)); return o; }); this.net = n.map((p) => ({ p, next: n.flatMap((q, j) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d > 0 && d < 5.4 ? [[j, d]] : []; }) })); }
    const near = (x, z) => this.net.reduce((b, q, i) => { const d = Math.hypot(q.p[0] - x, q.p[1] - z); return d < b[1] ? [i, d] : b; }, [0, 1e9]), [a, da] = near(from.x, from.z), [b, db] = near(to[0], to[2]), straight = Math.hypot(to[0] - from.x, to[2] - from.z); if (straight < da + db + 4) return [[from.x, from.z], [to[0], to[2]]];
    const cost = new Map([[a, 0]]), back = new Map(), open = [a]; while (open.length) { open.sort((p, q) => cost.get(p) - cost.get(q)); const c = open.shift(); if (c === b) break; for (const [j, d] of this.net[c].next) { const v = cost.get(c) + d; if (v < (cost.get(j) ?? 1e9)) { if (!cost.has(j)) open.push(j); cost.set(j, v); back.set(j, c); } } }
    const road = []; for (let c = b; c !== undefined; c = back.get(c)) road.unshift(this.net[c].p); return [[from.x, from.z], ...road, [to[0], to[2]]];
  }
  #trail() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(144), 3)); this.path = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uOn: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime; varying float vA; void main(){ float i = float(gl_VertexID); vec4 e = viewMatrix * vec4(position + vec3(sin(uTime * 2. + i) * .08, sin(uTime * 2.6 + i * .7) * .12, 0.), 1.); vA = .35 + .65 * pow(.5 + .5 * sin(i * .55 - uTime * 7.), 3.); gl_Position = projectionMatrix * e; gl_PointSize = clamp(330. / max(-e.z, 1.), 8., 44.) * (.6 + vA * .6); }',
    fragmentShader: 'uniform float uOn; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .62, .26) * (exp(-d * d * 4.) * 1.2 + smoothstep(.4, .1, d) * 1.6) * vA * uOn, 1.); }' })); this.path.frustumCulled = false; this.path.visible = false; this.curtain.overlay.add(this.path); }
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
