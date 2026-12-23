import * as THREE from 'three';
import { Aura } from './aura.js';
import { B } from './buttons.js';
import { clamp, lerp, smooth } from './kit.js';
import { LOOKS } from './looks.js';
import { HEALTH, HITS, judge, ROUND, WINS } from './rules.js';
import { U } from './surface.js';
import { PLACES } from './world/terrain.js';

// Two samurai, two phones, one arena: the lobby, the rounds, who hits whom, and the camera. The numbers are in rules.js.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EDGE = 14.5, APART = 0.85, START = 2.1; // metres: the rim of the arena, how close two bodies get, where they begin
const FIRE = LOOKS.map((l) => { const c = new THREE.Color(l.aura); return V(c.r, c.g, c.b).addScalar(0.05).multiplyScalar(0.55); });

export class Duel {
  on = false; state = 'off'; #t = 0; #time = ROUND; #round = 1; #side = V(0, 0, 1); #eye = V(); #look = V(); #fresh = true; #later = []; #held = [0, 0]; #missing = null;

  // players: two Player objects. ui: duel-ui.js. onLeave: back to the main menu.
  constructor({ players, camera, fx, input, ui, onLeave }) {
    Object.assign(this, { camera, fx, input, ui, onLeave });
    this.men = players.map((player, i) => ({ i, player, body: player.samurai, look: LOOKS[i], aura: new Aura(LOOKS[i].aura), health: HEALTH, wins: 0, combo: 0, hurtFor: 0, dealt: 0, push: V(), ready: false }));
    this.group = new THREE.Group(); this.group.add(...this.men.map((m) => m.aura.group));
    input.addEventListener('phone', ({ detail: { seat, on } }) => {
      if (on) this.paint(seat);
      if (!this.on) return;
      if (this.state === 'lobby') this.men[seat].ready = false;
      // A phone that drops out stops the fight, so nobody loses to bad Wi-Fi.
      else if (!on && ['ready', 'fight'].includes(this.state)) { this.#missing = seat; ui.banner('Paused', `${LOOKS[seat].name}'s phone is gone. Waiting for it.`, LOOKS[seat].aura); this.#freeze(true); }
      else if (on && seat === this.#missing) { this.#missing = null; ui.banner(''); this.#freeze(this.state !== 'fight'); }
    });
  }

  // Gives a phone its fighter's colour and name.
  paint(seat) { const { name, kanji, aura } = LOOKS[seat]; this.input.phone?.tell(seat, { fighter: { name, kanji, aura } }); }
  #freeze(on) { for (const m of this.men) m.player.frozen = on; }

  open(links) {
    this.on = true; this.state = 'lobby'; this.input.duel = true; this.#fresh = true;
    for (const m of this.men) { m.ready = false; m.wins = 0; m.body.group.visible = true; m.body.glow(1); m.body.sword.ready = true; m.player.foe = this.men[1 - m.i].body; }
    U.uHeroFire.value.copy(FIRE[0]); U.uRivalFire.value.copy(FIRE[1]);
    this.#place(); this.#freeze(true);
    this.ui.lobby({ qr: links?.[0]?.qr ?? null, link: links?.[0]?.link, fighters: LOOKS.map((l) => ({ name: l.name, kanji: l.kanji, title: l.title, color: l.aura })), onBack: () => this.close() });
  }

  close() {
    this.on = false; this.state = 'off'; this.input.duel = false; this.#later = []; this.#missing = null; this.ui.hide();
    for (const m of this.men) { m.player.foe = null; m.body.sword.ready = false; m.body.own.uHit.value = 0; m.body.glow(0); m.aura.update(m.body.position, 0); }
    this.men[1].body.group.visible = false; this.men[0].player.reset();
    U.uHeroFire.value.set(1, 0.62, 0.27).multiplyScalar(0.42); U.uRivalFire.value.set(0, 0, 0); U.uRival.value.y = -999;
    this.onLeave();
  }

  #place() {
    const { arena } = PLACES;
    for (const m of this.men) {
      const x = arena.x + (m.i ? START : -START), s = m.body;
      s.position.set(x, m.player.solid.floor(x, arena.z, arena.y + 3), arena.z); s.yaw = m.i ? -Math.PI / 2 : Math.PI / 2; s.speed = 0;
      m.player.reset(); s.settle(); s.suffer('wary'); s.grounded = true;
      Object.assign(m, { health: HEALTH, combo: 0, hurtFor: 0, dealt: 0 }); m.push.set(0, 0, 0);
    }
    this.#later = [];
  }

  #begin() { // a round
    this.#place(); this.#freeze(true); this.state = 'ready'; this.#t = 0; this.#time = ROUND;
    this.men.forEach((m) => { this.ui.health(m.i, 1); this.ui.wins(m.i, m.wins); }); this.ui.timer(ROUND);
    this.ui.banner(`Round ${this.#round}`); this.fx.heard.push(['round']);
  }
  #match() { this.#round = 1; for (const m of this.men) m.wins = 0; this.ui.hud({ fighters: LOOKS.map((l) => ({ name: l.name, kanji: l.kanji, color: l.aura })) }); this.#begin(); }

  // Before the effects take this frame's sword events away. real: seconds on the clock.
  update(real) {
    this.#t += real;
    const { state, men, ui } = this, t = this.#t;
    if (state === 'lobby' || state === 'over') this.#listen();
    if (state === 'lobby') {
      for (const m of men) {
        const own = this.input.who(m.i), here = own.phone !== null || own.pads.length || own.keys, device = own.phone !== null ? 'Phone' : own.pads.length ? 'Gamepad' : 'Keyboard';
        ui.slot(m.i, { ready: m.ready, status: !here ? 'Waiting for a phone' : m.ready ? 'Ready' : own.phone !== null || own.pads.length ? `${device} connected. Press ✕ when ready` : 'No phone yet. Or press K to use the keyboard' });
      }
      if (men.every((m) => m.ready)) this.#match();
      return;
    }
    if (this.#missing !== null) return;
    if (state === 'ready') {
      if (t > 1.3) { this.called = true; ui.banner('Fight'); this.fx.heard.push(['fight']); this.state = 'fight'; this.#freeze(false); this.#t = 0; }
      return;
    }
    if (state === 'fight') {
      if (this.called && t > 0.7) { this.called = false; ui.banner(''); }
      this.#time = Math.max(0, this.#time - real); ui.timer(Math.ceil(this.#time));
      this.#strikes(real);
      const [a, b] = men; if (a.health <= 0 || b.health <= 0 || this.#time === 0) this.#finish();
    }
    if (state === 'down' && t > 3.4) {
      const best = men.find((m) => m.wins >= WINS);
      if (best) { this.state = 'over'; this.#t = 0; ui.banner(''); ui.over({ name: best.look.name, color: best.look.aura, onRematch: () => this.#match(), onMenu: () => this.close() }); }
      else { this.#round++; this.#begin(); }
    }
  }

  // Both phones may press buttons here.
  #listen() {
    for (const m of this.men) {
      const { bits } = this.input.read(m.i), fresh = bits & ~this.#held[m.i]; this.#held[m.i] = bits;
      if (!fresh || this.#t < 0.4) continue;
      if (this.state === 'over') this.ui.steer(fresh);
      else if (fresh & (B.cross | B.square)) { m.ready = !m.ready; this.fx.heard.push(['pick']); }
    }
  }

  #strikes(real) {
    for (const a of this.men) {
      const b = this.men[1 - a.i], w = a.body.sword;
      a.hurtFor = a.body.hurt ? 0.12 : a.hurtFor - real; if (a.hurtFor <= 0) { a.combo = 0; b.dealt = 0; } // combo: hits he has taken in a row
      for (const e of w.events) {
        if (e === 'dash') { const from = a.body.position.clone(); this.#later.push({ in: 0.15, do: () => { const p = a.body.position, d = p.clone().sub(from), k = clamp(b.body.position.clone().sub(from).dot(d) / (d.lengthSq() || 1)); if (this.#hit(a, b, 'flash', 'flash', from.addScaledVector(d, k))) this.fx.on('click', a.body); else a.body.dashed = null; } }); }
        else if (e === 'moon') { // it flies: it lands when it gets there, if he is still there
          const from = a.body.position.clone(), yaw = a.body.yaw, far = from.distanceTo(b.body.position); if (far < 16) this.#later.push({ in: far / 24, do: () => { const p = from.clone().add(V(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(far)); this.#hit(a, b, 'moonflip', 'moon', p, 1.2); } });
        } else if (HITS[w.move]?.at[e]) this.#hit(a, b, w.move, e);
      }
    }
    for (const l of this.#later) l.in -= real;
    const due = this.#later.filter((l) => l.in <= 0); this.#later = this.#later.filter((l) => l.in > 0); for (const l of due) l.do();
  }

  // from: where the danger is, when it is not the attacker himself. Returns true when it was a real hit.
  #hit(a, b, move, moment, from = a.body.position, reach = HITS[move].reach) {
    const p = b.body.position, dx = p.x - from.x, dz = p.z - from.z, far = Math.hypot(dx, dz), toward = Math.atan2(p.x - a.body.position.x, p.z - a.body.position.z);
    if (far > reach || Math.abs(p.y - from.y) > 1.7 || (from === a.body.position && far > 0.5 && Math.abs(wrap(toward - a.body.yaw)) > HITS[move].arc)) return false;
    const s = b.body, w = s.sword, verdict = judge(move, moment, {
      rolling: s.rolling, down: w.move === 'fall' || w.move === 'defeat', parrying: w.move === 'parry' && w.t < 0.22, guard: w.move === 'guard' ? 'high' : w.move === 'guardLow' ? 'low' : null,
      facing: Math.abs(wrap(toward + Math.PI - s.yaw)) < 1.5, attacking: s.attacking && !s.hurt && !s.guarding, high: Math.max(w.body.hop, p.y - s.floor), combo: b.combo });
    const at = p.clone().lerp(a.body.position, 0.25).setY(p.y + (HITS[move].height === 'low' ? 0.45 : 1.25)), away = V(Math.sin(toward), 0, Math.cos(toward)), across = V(away.z, 0, -away.x);
    if (verdict.result === 'parry') { a.body.suffer('reel'); a.player.reset(); this.fx.clash(at); this.fx.heard.push(['clash']); this.input.phone?.buzz(b.i, 30); }
    if (verdict.result === 'block') {
      b.health = Math.max(1, b.health - verdict.chip); b.push.addScaledVector(away, verdict.heavy ? 4.5 : 2.2); a.push.addScaledVector(away, -1.2);
      this.fx.clash(at); this.fx.heard.push(['clash']); this.input.phone?.buzz(b.i, 20); this.ui.health(b.i, b.health / HEALTH);
    }
    if (verdict.result !== 'hit') return false;
    const { damage, heavy, counter } = verdict;
    b.health = Math.max(0, b.health - damage); b.combo++; a.dealt += damage; b.hurtFor = 0.12;
    s.yaw = wrap(toward + Math.PI); s.suffer(heavy ? 'fall' : counter ? 'reel' : b.combo % 2 ? 'flinchA' : 'flinchB'); s.speed = 0;
    { const { player } = b, air = !s.grounded; player.combos.reset(); if (!air) player.reset(); }
    b.push.addScaledVector(away, heavy ? 3 : 1.4); s.own.uHit.value = 0.55;
    this.fx.wound(at, across, heavy || counter); this.fx.heard.push([heavy ? 'crush' : 'wound']);
    this.ui.health(b.i, b.health / HEALTH); if (b.combo > 1) this.ui.combo(a.i, b.combo, a.dealt);
    this.input.phone?.buzz(b.i, heavy ? [60, 30, 90] : 45); this.input.phone?.buzz(a.i, 18);
    return true;
  }

  #finish() {
    const [a, b] = this.men, even = a.health === b.health, ko = a.health <= 0 || b.health <= 0, winner = even ? null : a.health > b.health ? a : b;
    this.state = 'down'; this.#t = 0; this.called = false; this.#later = []; this.#freeze(true);
    if (winner) { winner.wins++; this.ui.wins(winner.i, winner.wins); }
    for (const m of this.men) if (m.health <= 0) m.body.suffer('defeat');
    if (winner) setTimeout(() => { if (this.state === 'down' && !winner.body.hurt) winner.body.suffer('triumph'); }, 1100);
    this.fx.finish(); this.fx.heard.push(['ko']);
    this.ui.banner(ko ? (even ? 'Double K.O.' : 'K.O.') : 'Time', winner ? `${winner.look.name} takes the round` : 'Nobody takes the round', winner?.look.aura);
  }

  // After both have moved: bodies do not pass through each other, and nobody leaves the arena.
  settle(dt) {
    const [a, b] = this.men, p = a.body.position, q = b.body.position, { arena } = PLACES;
    for (const m of this.men) { m.body.position.addScaledVector(m.push, dt); m.push.multiplyScalar(Math.exp(-dt * 7)); m.body.own.uHit.value *= Math.exp(-dt * 16); }
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), free = [a, b].some((m) => m.body.rolling || m.body.sword.move === 'flash' || m.body.sword.move === 'defeat' || m.body.sword.move === 'phantom');
    if (d < APART && !free && Math.abs(q.y - p.y) < 1.4) { const k = (APART - d) / 2, nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0; p.x -= nx * k; p.z -= nz * k; q.x += nx * k; q.z += nz * k; }
    for (const { body: { position: r } } of this.men) { const x = r.x - arena.x, z = r.z - arena.z, far = Math.hypot(x, z); if (far > EDGE) { r.x = arena.x + x * EDGE / far; r.z = arena.z + z * EDGE / far; } }
    U.uRival.value.copy(q);
    for (const m of this.men) m.aura.update(m.body.position, this.state === 'lobby' ? 1 : m.health <= 0 ? 0 : m.health < HEALTH * 0.25 ? 1.7 : 1); // rage: only to be seen
  }

  // From the side, like a fighting game: both always in the picture, closer when they are close.
  film(real) {
    const [a, b] = this.men, p = a.body.position, q = b.body.position, cam = this.camera, { arena } = PLACES, d = V(q.x - p.x, 0, q.z - p.z), apart = d.length();
    if (apart > 0.2) { d.divideScalar(apart); const n = V(-d.z, 0, d.x); if (n.dot(this.#side) < 0) n.negate(); this.#side.lerp(n, this.#fresh ? 1 : 1 - Math.exp(-real * 5)).normalize(); }
    const last = this.state === 'down' ? smooth(0, 0.8, this.#t) : 0, hop = Math.max(a.body.sword.body.hop, b.body.sword.body.hop, p.y - a.body.floor, q.y - b.body.floor, 0);
    const wide = 2 * Math.tan(cam.fov * Math.PI / 360) * cam.aspect, far = Math.max(this.state === 'lobby' ? 4.6 : 3.9, (apart + 3.2) / wide, (hop + 2.6) / (wide / cam.aspect) ) * (1 - last * 0.18);
    const mid = V((p.x + q.x) / 2, Math.min(p.y, q.y) + 1.05 + hop * 0.3, (p.z + q.z) / 2), eye = mid.clone().addScaledVector(this.#side, far); eye.y += 0.25 + far * 0.05 - last * 0.35;
    const x = eye.x - arena.x, z = eye.z - arena.z, out = Math.hypot(x, z); if (out > 21) { eye.x = arena.x + x * 21 / out; eye.z = arena.z + z * 21 / out; }
    const k = this.#fresh ? 1 : 1 - Math.exp(-real * (this.#eye.distanceTo(mid) < far - 0.6 ? 13 : 7)); // out fast, in slowly
    this.#fresh = false; this.#eye.lerp(eye, k); this.#look.lerp(mid, k);
    const jolt = this.fx.shake * 0.05, n = performance.now() * 0.05; cam.position.copy(this.#eye); cam.position.x += Math.sin(n * 1.7) * jolt; cam.position.y += Math.sin(n * 2.3) * jolt;
    if (Math.abs(cam.fov - 42) > 0.01) { cam.fov = lerp(cam.fov, 42, k); cam.updateProjectionMatrix(); }
    cam.lookAt(this.#look); cam.rotateZ(this.fx.punch * 0.02);
    const right = V(1, 0, 0).applyQuaternion(cam.quaternion), s = d.dot(right) >= 0 ? 1 : -1; a.player.side = s; b.player.side = -s;
  }
}
