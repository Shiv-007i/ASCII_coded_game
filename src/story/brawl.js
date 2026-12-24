import * as THREE from 'three';
import { B } from '../buttons.js';
import { PLAN } from '../duel.js';
import { clamp, ID, Kit } from '../kit.js';
import { Player } from '../player.js';
import { HITS, judge } from '../rules.js';
import { Samurai } from '../samurai.js';
import { U } from '../surface.js';
import { LOOKS } from '../looks.js';
import { cloudCloth, waveCloth } from '../fabric.js';

// One against several. The enemies are the same bodies with the same moves as everybody else; their heads only press buttons.
// Who hits whom is decided by rules.js, exactly as in the duel.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A black lacquer beak and a hood of feathers.
function crowMask() {
  const k = new Kit(), id = ID.BODY, add = (g, color, pos, rot = [0, 0, 0], scale = 1, emissive = 0) => k.add(g, { color, id, pos, rot, scale, emissive });
  add(new THREE.SphereGeometry(0.114, 20, 14), '#15151d', [0, 0.1, 0.004], [0, 0, 0], [0.94, 1.16, 1]);
  add(new THREE.ConeGeometry(0.044, 0.2, 7), '#2b2b36', [0, 0.078, 0.185], [Math.PI / 2 + 0.24, 0, 0], [1, 1, 0.8]); add(new THREE.ConeGeometry(0.03, 0.13, 6), '#1a1a22', [0, 0.05, 0.155], [Math.PI / 2 + 0.1, 0, 0], [1, 1, 0.6]);
  for (const s of [-1, 1]) { add(new THREE.TorusGeometry(0.024, 0.006, 6, 16), '#b98b3a', [s * 0.046, 0.125, 0.101], [0, s * 0.42, 0]); add(new THREE.SphereGeometry(0.016, 10, 8), '#ffb52e', [s * 0.046, 0.125, 0.099], [0, 0, 0], [1, 1, 0.6], 1.5); }
  return k;
}
function crowHood() {
  const k = new Kit(), id = ID.BODY; k.add(new THREE.SphereGeometry(0.138, 18, 12, 0, 7, 0, 1.9), { color: '#101018', id, pos: [0, -0.03, -0.028], rot: [-0.35, 0, 0], scale: [1, 1.12, 1] });
  for (let i = 0; i < 15; i++) { const a = (i / 14 - 0.5) * 4.4, r = 0.15; k.add(new THREE.ConeGeometry(0.03, 0.17, 4), { color: i % 2 ? '#181824' : '#0c0c12', id, pos: [Math.sin(a) * r, -0.15 + (i % 3) * 0.015, -Math.cos(a) * r - 0.02], rot: [Math.PI - 0.5 * Math.cos(a), 0, 0.5 * Math.sin(a)], scale: [1, 1, 0.35] }); }
  return k;
}
// People made of loose letters: black cloth, no face, two holes full of light.
function noFace() {
  const k = new Kit(), id = ID.BODY; k.add(new THREE.SphereGeometry(0.116, 22, 16), { color: '#0c0b14', id, pos: [0, 0.1, 0], scale: [0.95, 1.2, 1] });
  for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.05, 0.01, 0.01), { color: '#e8e2ff', id, emissive: 2.2, pos: [s * 0.045, 0.125, 0.112], rot: [0, 0, s * 0.5] }); k.add(new THREE.BoxGeometry(0.009, 0.09, 0.01), { color: '#e8e2ff', id, emissive: 1.8, pos: [0, 0.055, 0.118] });
  return k;
}
function noHair() { const k = new Kit(); for (let i = 0; i < 12; i++) { const a = i * 0.524, r = 0.09; k.add(new THREE.ConeGeometry(0.022, 0.26, 4), { color: '#0c0b14', id: ID.BODY, pos: [Math.sin(a) * r, 0.08 + (i % 3) * 0.03, Math.cos(a) * r - 0.02], rot: [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9], scale: [1, 1, 0.4] }); } return k; }
const words = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.font = '700 30px "M PLUS 1 Code", serif'; g.textAlign = 'center'; for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(214,206,255,${0.25 + (i * 7 % 10) / 14})`; g.fillText('春雪影蓮玄菊大鉄波岩鴉灯鐘名'[i * 5 % 14], (i * 67) % 256, (i * 41) % 256 + 20); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const UNWRITTEN = { name: 'Unwritten', kanji: '無', aura: '#a48cff', mask: noFace, hat: false, helm: noHair, plain: true, robe: '#15131f', under: '#0c0b14', hakama: '#17152a', skin: '#0c0b14', red: '#3a2f6a', deep: '#2a2350', wrap: '#0c0b14', sock: '#0c0b14', cloak: '#0c0b14', saya: '#15131f', legs: words, sleeves: words };
export const CROW = { name: 'Crow', kanji: '鴉', aura: '#ffb52e', mask: crowMask, hat: false, helm: crowHood, plain: true, robe: '#1d1d28', under: '#6d2018', hakama: '#23232f', skin: '#8f6a50', red: '#6d2018', deep: '#4c140f', wrap: '#15151c', sock: '#2b2b33', cloak: '#15151c', saya: '#1a1a20', legs: waveCloth, sleeves: cloudCloth };

export class Brawl {
  foes = []; health = 180; most = 180; over = null; #later = []; #turn = 0; #bits = 0;
  constructor({ player, camera, fx, solid, trunks, overlay, scene, talk, buzz }) { Object.assign(this, { player, camera, fx, solid, trunks, overlay, scene, talk, buzz }); this.hero = { player, body: player.samurai, combo: 0, hurtFor: 0, push: V(), pull: null, hero: true }; }

  // team 'us': fights beside him. long: how much further his weapon reaches. big: how much larger he is.
  // iron: only every so many hits make him flinch; in between he simply goes on.
  // look: clothes. body: use this samurai instead of a new one. skill 0..1: how often and how well he attacks.
  add({ look = CROW, body, x, z, yaw = 0, health = 46, skill = 0.3, power = 0.6, wall = 0.3, iron = 1, name = look.name, team = 'them', long = 1, big = 1 }) {
    const own = !body; body ??= new Samurai(x, z, look); const read = { bits: 0, taps: 0, look: [0, 0], walk: null, drag: [0, 0] };
    const f = { body, name, health, most: health, skill, power, wall, iron, own, awake: false, combo: 0, hurtFor: 0, push: V(), pull: null, wait: 1, plan: [], read, blocks: false };
    f.player = new Player(null, this.camera, body, this.solid, this.trunks, { read: () => { const r = { ...read }; read.taps = 0; return r; }, who: () => ({ keys: false }) }); f.player.stage = 0; f.player.foe = this.hero.body; f.player.frozen = true;
    body.position.set(x, this.solid.floor(x, z, body.position.y + 2, true), z); body.yaw = yaw; body.settle(); body.gaze = this.hero.body.position; body.group.visible = true;
    if (own) { this.scene.add(body.group); this.overlay.add(body.arc); }
    f.team = team; f.long = long; f.big = big; if (big !== 1) body.root.scale.setScalar(big);
    this.foes.push(f); return f;
  }
  wake(f) { f.awake = true; f.player.frozen = false; f.body.sword.ready = true; if (!f.body.sword.move) f.body.sword.attack('unsheathe', true); f.wait = 1.1 + Math.random() * 0.5; }
  get standing() { return this.foes.filter((f) => f.health > 0); }
  get awake() { return this.standing.filter((f) => f.awake && f.team === 'them'); }
  get friends() { return this.standing.filter((f) => f.awake && f.team === 'us'); }
  get fighting() { return this.awake.length > 0 && !this.hero.down; }
  clear() { for (const f of this.foes) if (f.own) { this.scene.remove(f.body.group); this.overlay.remove(f.body.arc); f.body.group.traverse((o) => o.geometry?.dispose()); } else if (f.team === 'them') f.body.group.visible = false; this.foes = []; this.#later = []; this.player.target = null; U.uRival.value.y = -999; }
  heal() { this.health = this.most; this.hero.down = false; }

  // Before the effects take this frame's sword events away.
  think(real) {
    const h = this.hero.body.position; this.#turn -= real;
    if (!this.fighting && this.health > 0) this.health = Math.min(this.most, this.health + real * 14);
    // The one he is dealing with: the nearest, but he does not jump between two at every step.
    let best = null, near = 9; for (const f of this.awake) { const d = f.body.position.distanceTo(h) - (this.player.target === f.body ? 1 : 0); if (d < near) { near = d; best = f; } }
    this.player.target = best?.body ?? null; const seen = best ?? this.foes[0]; if (seen) U.uRival.value.copy(seen.body.position);
    // A friend looks for the nearest enemy, an enemy sometimes turns to the friend.
    for (const f of this.friends) { let near = 99; f.prey = null; for (const e of this.awake) { const d = e.body.position.distanceTo(f.body.position); if (d < near) { near = d; f.prey = e; } } this.#head(f, real); }
    for (const f of this.awake) { if (!f.prey || f.prey.health <= 0 || Math.random() < real * 0.15) f.prey = this.friends.length && Math.random() < 0.5 ? this.friends[0] : this.hero; this.#head(f, real); }
    for (const f of this.foes) { f.body.own.uHit.value *= Math.exp(-real * 16); f.warn = Math.max(0, (f.warn ?? 0) - real); f.body.glow(f.warn > 0 ? 1.4 * Math.sin(Math.min(1, f.warn / 0.45) * Math.PI) : f.aura ?? 0); }
    this.hero.body.own.uHit.value *= Math.exp(-real * 16);
    this.#strikes(real);
  }
  #head(f, real) {
    const prey = f.prey ?? (f.team === 'us' ? null : this.hero); if (!prey) { f.read.bits = 0; f.plan = []; f.idle?.(f); return; }
    if (f.player.foe !== prey.body) { f.player.foe = prey.body; f.body.gaze = prey.body.position; }
    const { read, body: s } = f, h = prey.body, p = s.position, q = h.position, far = Math.hypot(q.x - p.x, q.z - p.z); read.bits = 0; f.wait -= real;
    if (f.taken > 3 && f.iron === 1 && !s.hurt) { f.taken = 0; f.plan = [[0.3, B.left | B.cross]]; f.wait = 0.35; return; } // enough: he rolls out and comes back
    if (f.afraid && this.lights?.some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) < r + 0.8)) { read.bits = B.left; f.plan = []; return; } // light: he backs away
    if (f.think?.(f, far, real)) return;
    if (s.hurt || (f.team === 'them' && this.hero.down)) { f.plan = []; f.wait = Math.max(f.wait, 0.5); return; }
    // A plan is a list of [seconds, buttons]: pressed one after the other.
    if (f.plan.length) { const step = f.plan[0]; step[0] -= real; read.bits = step[1]; if (!step[2]) { step[2] = true; read.taps = step[1] & 240; } if (step[0] <= 0) f.plan.shift(); return; }
    if (f.iron > 1 && f.taken > (f.answered ?? 0) + 2) { f.answered = f.taken; f.wait = 0; } // hit her three times and she answers
    const mine = this.#turn <= 0 || this.turnOf === f, attack = f.wait <= 0 && mine;
    if (h.attacking && far < 2.8 && f.reads !== h.sword.move) { f.reads = h.sword.move; f.blocks = Math.random() < f.wall; if (Math.random() < f.skill * 0.35) { f.plan = [[0.28, B.left | B.cross]]; return; } } else if (!h.attacking) f.reads = null;
    if (f.gentle) { read.bits = B.circle | (far > 2.6 ? B.right : 0); return; }
    // Something in the way? Whoever gets nowhere goes around it, and tries the other side if that does not help.
    if (far > 3.6) { f.from ??= p.clone(); f.stuckFor = (f.stuckFor ?? 0) + real; if (f.stuckFor > 0.9) { if (f.from.distanceTo(p) < 0.7) { f.around = 1.5; f.side = f.side === B.up ? B.down : B.up; } f.from.copy(p); f.stuckFor = 0; } } else f.around = 0;
    if (f.around > 0) { f.around -= real; read.bits = f.side | (f.around < 0.5 ? B.right : 0); return; }
    if (far > (attack ? 2.35 * f.long : 3.6)) read.bits = B.right;
    else if (!attack && far < 2.6) read.bits = B.left;
    else if (!attack) { f.way ??= Math.random() < 0.5 ? B.up : B.down; if (Math.random() < real * 0.5) f.way = f.way === B.up ? B.down : B.up; read.bits = Math.sin(performance.now() * 0.0011 + p.x) > -0.2 ? f.way : 0; }
    else { // his turn. First a glint, so it can be seen coming
      const r = Math.random(), S = B.square, T = B.triangle, d = 0.09, gap = 0.27; this.#turn = 1.1 + Math.random() * (1.6 - f.skill); this.turnOf = null; f.warn = 0.45;
      f.plan = [[0.42 - f.skill * 0.16, 0], ...(r < 0.34 ? [[d, S]] : r < 0.58 ? [[d, T]] : r < 0.58 + f.skill * 0.25 ? [[d, S], [gap, 0], [d, S], [gap, 0], [d, T]] : r < 0.86 ? [[d, S], [gap, 0], [d, S]] : r < 0.93 ? [[d, B.right | S]] : [[d, B.down | T]])];
      f.wait = 1.7 + Math.random() * 1.5 - f.skill * 1.5;
    }
  }

  #strikes(real) {
    const all = [this.hero, ...this.friends, ...this.awake], blows = [];
    for (const a of all) {
      const w = a.body.sword, others = a.hero || a.team === 'us' ? this.awake : [this.hero, ...this.friends]; a.hurtFor = a.body.hurt ? 0.12 : a.hurtFor - real; if (a.hurtFor <= 0) a.combo = 0;
      const aimed = a.hero ? this.awake.find((f) => f.body === this.player.target) : a.prey ?? this.hero, plan = PLAN[w.move], p = a.body.position;
      if (plan && aimed && w.events.includes('start') && !a.body.hurt) { const q = aimed.body.position, miss = Math.hypot(q.x - p.x, q.z - p.z) - plan.far - 1.45; a.pull = miss < 1.5 ? { left: clamp(miss, -0.5, 1.5), time: Math.max(0.04, plan.when - 0.02), to: Math.atan2(q.x - p.x, q.z - p.z) } : null; }
      if (plan && w.t < plan.when * 0.7) a.player.track(); if (!plan || a.body.hurt) a.pull = null;
      for (const e of w.events) for (const b of others) {
        const from = p.clone();
        if (e === 'dash') this.#later.push({ in: 0.15, do: () => { const d = a.body.position.clone().sub(from), k = clamp(b.body.position.clone().sub(from).dot(d) / (d.lengthSq() || 1)); this.#hit(this.#test(a, b, 'flash', 'flash', from.clone().addScaledVector(d, k))); } });
        else if (e === 'moon') { const far = b.body.position.distanceTo(p), yaw = a.body.yaw; if (far < 16) this.#later.push({ in: far / 24, do: () => this.#hit(this.#test(a, b, 'moonflip', 'moon', from.clone().add(V(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(far)), 1.2)) }); }
        else if (HITS[w.move]?.at[e]) blows.push(this.#test(a, b, w.move, e));
      }
    }
    for (const b of blows) this.#hit(b);
    for (const l of this.#later) l.in -= real; const due = this.#later.filter((l) => l.in <= 0); this.#later = this.#later.filter((l) => l.in > 0); for (const l of due) l.do();
  }
  #test(a, b, move, moment, from = a.body.position, reach = HITS[move].reach * (a.long ?? 1)) {
    const p = b.body.position, far = Math.hypot(p.x - from.x, p.z - from.z), toward = Math.atan2(p.x - a.body.position.x, p.z - a.body.position.z); if (b.down || b.health <= 0) return null;
    if (far > reach || Math.abs(p.y - from.y) > 1.7 || (from === a.body.position && far > 0.5 && Math.abs(wrap(toward - a.body.yaw)) > (a.hero && this.steady && move === 'sweep' ? 3.2 : HITS[move].arc))) return null;
    const s = b.body, w = s.sword, held = w.move === 'guard' ? 'high' : w.move === 'guardLow' ? 'low' : null, instinct = held || b.hero || !b.blocks ? null : b.player.instinct;
    return { a, b, move, toward, verdict: judge(move, moment, { rolling: s.rolling, down: w.move === 'fall' || w.move === 'defeat', parrying: w.move === 'parry' && w.t < (b.hero ? this.patient ?? 0.26 : 0.2), guard: held === 'high' && b.hero && HITS[move].height === 'low' ? 'low' : held ?? instinct, auto: !held,
      facing: Math.abs(wrap(toward + Math.PI - s.yaw)) < 1.7, attacking: s.attacking && !s.hurt && !s.guarding, high: Math.max(w.body.hop, p.y - s.floor), combo: b.combo }) }; // one guard is enough here: he has more than one enemy to watch
  }
  #hit(blow) {
    if (!blow || blow.verdict.result === 'miss') return; const { a, b, toward, verdict } = blow, { fx } = this, s = b.body, away = V(Math.sin(toward), 0, Math.cos(toward)), across = V(away.z, 0, -away.x), at = s.position.clone().lerp(a.body.position, 0.3); at.y += 1.25;
    if (verdict.result === 'parry') { a.body.suffer('reel'); a.player.struck(); fx.clash(at, across, true); fx.heard.push(['parry']); this.buzz?.(30); this.parried = (this.parried ?? 0) + 1; return; }
    if (verdict.result === 'block') { b.push.addScaledVector(away, verdict.heavy ? 4 : 2); a.push.addScaledVector(away, -1.2); if (verdict.broken) { s.suffer('reel'); b.player.struck(); } fx.clash(at, across, verdict.heavy); fx.heard.push(['clash']); if (b.hero) { this.buzz?.(20); this.blocked = (this.blocked ?? 0) + 1; } return; }
    const { heavy, counter } = verdict, damage = verdict.damage * (a.hero ? this.sharp ?? 1 : 1), left = (b.team === 'us' ? b.health : b.hero ? (this.health = Math.max(this.mercy ? 1 : 0, this.health - damage * a.power)) : (b.health = Math.max(b.floor ?? 0, b.health - damage)));
    b.combo++; b.taken = (b.taken ?? 0) + 1; const firm = !b.hero && left > 0 && !heavy && b.taken % b.iron !== 0; b.hurtFor = 0.12; s.own.uHit.value = 0.55; b.push.addScaledVector(away, heavy ? 3.4 : firm ? 0.5 : 1.2); if (!firm) { s.speed = 0; b.player.struck(); b.pull = null; s.yaw = wrap(toward + Math.PI); }
    fx.wound(at, across, heavy || counter); fx.heard.push([heavy ? 'crush' : 'wound']); this.buzz?.(b.hero ? (heavy ? [60, 30, 90] : 45) : 18);
    if (firm) { b.combo = 0; return; }
    b.struck?.(b, heavy);
    if (left <= 0) { s.suffer('defeat'); if (b.hero) b.down = true; else { b.player.frozen = true; fx.finish(); fx.heard.push(['ko']); } } else s.suffer(heavy ? 'fall' : counter ? 'reel' : b.combo % 2 ? 'flinchA' : 'flinchB');
  }

  // The enemies move, then nobody stands inside anybody.
  move(dt, real) {
    for (const f of this.foes) f.player.update(dt, real, this.fx);
    const all = [this.hero, ...this.foes];
    for (const m of all) {
      if (m.pull) { const k = Math.min(1, dt / m.pull.time), go = m.pull.left * k; m.body.position.x += Math.sin(m.pull.to) * go; m.body.position.z += Math.cos(m.pull.to) * go; m.pull.left -= go; m.pull.time -= dt; if (m.pull.time <= 0) m.pull = null; }
      m.body.position.addScaledVector(m.push, dt); m.push.multiplyScalar(Math.exp(-dt * 7));
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const p = all[i].body, q = all[j].body; if ([p, q].some((s) => s.rolling || ['flash', 'defeat', 'phantom'].includes(s.sword.move))) continue;
      const dx = q.position.x - p.position.x, dz = q.position.z - p.position.z, d = Math.hypot(dx, dz) || 0.01; if (d < 0.95) { const k = (0.95 - d) / 2 / d; p.position.x -= dx * k; p.position.z -= dz * k; q.position.x += dx * k; q.position.z += dz * k; }
    }
    for (const m of all) m.player.keepFree(); // no blow and no crowd presses anybody into a wall
    // One picture of the state of things.
    this.talk.foes(this.awake.filter((f) => !f.small).map((f) => ({ name: f.name, share: f.health / f.most }))); this.talk.life(this.player.frozen ? null : this.fighting || this.health < this.most - 1 ? this.health / this.most : null);
  }
}
