import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';
import { B, RECENTER, RUN as RUN_BUTTON } from './buttons.js';
import { Combos } from './combos.js';
import { clamp, lerp, smooth } from './kit.js';
import { EDGE, height, POND, pondDistance } from './world/terrain.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

const KEYS = { ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', KeyV: 'lens', KeyQ: 'coil' };
const WALK = 2.2, RUN = 6, TUMBLE = 6.4, STALK = 1.5, JUMP = 6.1, RISE = 15, FALL = 25; // falls faster than he rises, so jumps feel firm
const STEP = 0.36, GRACE = 0.12;                             // climbs steps this high; forgives late or early jumps

// Every wall, floor, step and stone as real triangles.
export class Solid {
  #trees = []; #ray = new THREE.Ray(); #body = new Capsule(); #moved = new THREE.Vector3();
  constructor(geometries) { if (geometries) this.add(geometries); }
  add(geometries) {
    if (!geometries.length) return this;
    const group = new THREE.Group();
    for (const g of geometries) group.add(new THREE.Mesh(g));
    const tree = new Octree(); tree.trianglesPerLeaf = 24; tree.maxLevel = 9; // half the loading time, no difference while playing
    this.#trees.push(tree.fromGraphNode(group)); return this;
  }
  // built: only what builders marked as solid: walls, floors, roofs. The camera and the villagers go by that; a crate or a sign does not concern them.
  cast(x, y, z, dir, far, built = false) {
    this.#ray.origin.set(x, y, z); this.#ray.direction.copy(dir);
    let near = Infinity;
    for (const tree of built ? this.#trees.slice(0, 1) : this.#trees) { const hit = tree.rayIntersect(this.#ray); if (hit && hit.distance < Math.min(far, near)) near = hit.distance; }
    return near;
  }
  // Which way out, and how far; false when nothing touches.
  push(capsule) {
    const body = this.#body.copy(capsule), way = this.#moved.set(0, 0, 0); let any = false;
    for (const tree of this.#trees) { const hit = tree.capsuleIntersect(body); if (hit) { any = true; hit.normal.multiplyScalar(hit.depth); way.add(hit.normal); body.translate(hit.normal); } }
    const depth = way.length(); return any && { normal: depth ? way.clone().divideScalar(depth) : new THREE.Vector3(), depth };
  }
  // Highest thing to stand on at x, z that is not above `from`.
  floor(x, z, from, built) { return Math.max(height(x, z), from - this.cast(x, from, z, DOWN, 30, built)); }
}
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);

// Free third-person camera: the mouse orbits anywhere, movement follows the camera, the body follows the movement.
export class Player {
  held = new Set();
  yaw = Math.PI; pitch = 0.1; zoom = 4.3; indoor = 0;
  stage = 1; waiting = null;                                // stage: 1 on the front page, 0 in the game. waiting: told when a pad button is pressed there
  #idleLook = 9; #dist = 13; #pivot = new THREE.Vector3(); #lastYaw = Math.PI; #fov = 40; #shake = 0; #kick = 0;
  #vy = 0; #grounded = true; #air = 0; #wantJump = 9;
  combos = new Combos(); log = [];                         // log: what was pressed, for the display
  #aim = null; #now = 0; #before = 0; #walk = null; #clock = 0; #taps = {}; #dash = false; #guardAt = -9; #hopAt = 0; #rollTo = 0; #sinceRoll = 9;
  #body = new Capsule(new THREE.Vector3(), new THREE.Vector3(), 0.28);
  #ray = new THREE.Vector3(); #core = new Capsule(new THREE.Vector3(), new THREE.Vector3(), 0.2); #safe = new THREE.Vector3(Infinity, 0, 0);

  // In a duel: foe is the other samurai, side tells on which side of the screen he stands (1: right), frozen: may not act.
  // view: how far the player has turned the fight camera.
  foe = null; side = 1; frozen = false; view = [0, 0]; #low = false; #called = 0; #calledLast = 0; #shield = -1; #shieldLow = false;

  // canvas: null for the second player, who has no mouse and no camera.
  // trunks: [{x, z, r}], round and endless upwards, cheaper than triangles.
  constructor(canvas, camera, samurai, solid, trunks, input) {
    Object.assign(this, { canvas, camera, samurai, solid, trunks, input });
    this.#pivot.copy(samurai.position); this.#pivot.y += 1.4;
    if (!canvas) return;
    addEventListener('keydown', (e) => {
      // A focused control in the panel keeps its own keys.
      if (this.foe && !this.input.who?.(0).keys) return; // the keyboard is playing the other one
      if (this.frozen || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#ui')) return;
      if (e.code === 'KeyR' && !e.repeat) samurai.toggleRest();
      const k = KEYS[e.code];
      if (!k) return;
      e.preventDefault(); this.held.add(k);
      if (k === 'jump' && !e.repeat) this.#wantJump = 0;
      if (k === 'coil' && !e.repeat) samurai.coil();
    });
    addEventListener('keyup', (e) => {
      this.held.delete(KEYS[e.code]);
      if (e.code === 'KeyQ') samurai.release();
      if (KEYS[e.code] === 'jump' && this.#vy > 2.4) this.#vy *= 0.55; // a short tap is a small hop
    });
    addEventListener('blur', () => { this.held.clear(); samurai.release(); });
    let dragging = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (document.pointerLockElement === canvas) return; // a locked mouse is a pad: see input.js
      dragging = true; canvas.setPointerCapture(e.pointerId);
      // Locking can be refused (for example inside a frame); dragging still works then.
      if (e.pointerType === 'mouse') canvas.requestPointerLock?.()?.catch?.(() => {});
    });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { dragging = false; });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas && !dragging) return;
      // Some browsers send one huge jump when the pointer locks.
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      this.look(e.movementX * 0.0025, e.movementY * 0.0021);
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0011), 2.4, 9); }, { passive: false });
  }

  // The eight buttons. Cross: roll, or jump when standing still. Circle: guard while held, parry when tapped.
  #buttons(real) {
    const s = this.samurai, { bits, look, walk, drag, taps, call = bits } = this.#toward(this.input.read()), t = (this.#clock += real), fresh = (bits & ~this.#now) | taps, gone = this.#now & ~bits;
    this.#before = this.#now; this.#now = bits; this.#walk = walk;
    if (this.foe) { this.view[0] += look[0] * real * 1.6 + drag[0] * 2.2; this.view[1] += look[1] * real + drag[1] * 1.4; if (fresh & RECENTER) this.view = [0, 0, true]; }
    else { if (look[0] || look[1] || drag[0] || drag[1]) this.look(look[0] * real * 3.2 + drag[0] * 3.4, look[1] * real * 2.2 + drag[1] * 2.4); if (fresh & RECENTER) { this.yaw = s.yaw; this.pitch = 0.1; } }
    for (const way of [B.up, B.down, B.left, B.right]) if (call & way & ~this.#called) { this.combos.way(this.foe && way === B.up && this.#calledLast === B.down ? B.right : way, t); this.#calledLast = way; }
    this.#called = call & 15;
    for (const way of [B.up, B.down, B.left, B.right]) if (fresh & way) {
      if (!walk && t - (this.#taps[way] ?? -9) < 0.3) this.#dash = true; // twice and hold: run
      this.#taps[way] = t;
    }
    if (!(bits & 15) && !walk) this.#dash = false; else if (bits & RUN_BUTTON) this.#dash = true;
    if (fresh & 255) this.log.push(fresh & 255);
    for (const button of [B.circle, B.cross, B.square, B.triangle]) if (fresh & button) {
      const at = { air: !this.#grounded && this.#air > 0.05, roll: s.rolling || this.#sinceRoll < 0.25, guard: s.guarding, busy: s.sword.busy && !s.guarding };
      const hit = this.combos.press(button, call, t, at);
      if (hit) {
        this.#aim = this.#towards ?? (bits & 15 || this.foe ? this.yaw : null); // called moves face where the camera looks
        s.attack(hit.move, hit.urgent); this.combo = hit.combo; this.#hopAt = 0;
      } else if (button === B.circle) this.#guardAt = t;
      else if (button === B.cross) { if (bits & 15) this.#roll(bits); else this.#hopAt = t + 0.07; } // waits a moment: it may be half of a pair
    }
    if (this.#hopAt && t >= this.#hopAt) { this.#hopAt = 0; this.#wantJump = 0; }
    if (gone & (B.square | B.triangle) && s.sword.move === 'coil' && !this.held.has('coil')) s.release();
    // Blocked a cut without asking for it: the guard stays up for a moment.
    this.#shield -= real;
    if (this.#shield > 0) s.guard(true, this.#shieldLow);
    else if (this.#shield > -real) s.guard(!!(bits & B.circle), this.#low);
    else if (bits & B.circle) s.guard(true, this.foe ? this.#low : !!(bits & B.down));
    else if (gone & B.circle) { if (t - this.#guardAt < 0.18) s.parry(); else s.guard(false); }
  }
  shield(low, time) { this.#shield = time; this.#shieldLow = low; this.samurai.guard(true, low); }
  // What his body would do about a cut he did not see coming: as in Tekken, standing still or stepping back blocks high and middle
  // cuts, back and down together block low ones, and whoever walks forward or acts is open.
  get instinct() { const b = this.#now, s = this.samurai; return !this.foe || s.attacking || s.hurt || s.rolling || !this.#grounded || this.#dash || b & B.up || (this.#walk && this.#walk[1] < -0.3) ? null : (b & B.down || (this.#walk && this.#walk[1] > 0.3)) && this.#low ? 'low' : 'high'; }
  // In the story: the enemy he is dealing with. Cuts turn towards that one, the camera and the feet stay free.
  target = null;
  get #towards() { const t = this.target?.position, p = this.samurai.position; return t && Math.hypot(t.x - p.x, t.z - p.z) < 6 ? Math.atan2(t.x - p.x, t.z - p.z) : null; }
  get backing() { return !!(this.#now & B.down) || (!!this.#walk && this.#walk[1] > 0.3); }
  // Turns with the other while a cut is still on its way.
  track() { if (this.#aim !== null) this.#aim = this.#towards ?? this.yaw; }
  struck() { this.combos.reset(); this.#dash = false; this.#aim = null; this.#hopAt = 0; }

  // In a duel the screen decides: towards him is forward, away is back, up and down step around him.
  #toward(read) {
    if (!this.foe) return read;
    const { bits, walk, look, drag, taps } = read, f = this.side > 0, back = f ? B.left : B.right; this.#low = !!(bits & B.down);
    const turn = (b) => {
      let out = b & ~15;
      if (b & B.right) out |= f ? B.up : B.down; if (b & B.left) out |= f ? B.down : B.up;
      if (!(bits & (B.circle | back))) { if (b & B.up) out |= f ? B.left : B.right; if (b & B.down) out |= f ? B.right : B.left; }
      return out;
    };
    // Attacks are called with the same buttons on both sides: left or right is always the attack towards him, down is low or away,
    // up goes around him. Only walking depends on where he stands.
    const raw = bits | taps, call = (raw & ~15) | (raw & (B.left | B.right) ? B.up : 0) | (raw & B.down) | (raw & B.up ? B.left : 0);
    return { bits: turn(bits), taps: turn(taps), call, look, drag, walk: walk && [walk[1] * this.side, -walk[0] * this.side] };
  }
  reset() { this.#safe.x = Infinity; this.combos.reset(); this.#dash = false; this.#now = this.#before = 0; this.#walk = null; this.#aim = null; this.#hopAt = 0; this.#shield = -1; this.#vy = 0; this.#grounded = true; }
  #roll(bits) { if (this.samurai.roll()) { this.#rollTo = this.yaw + Math.atan2(!!(bits & B.left) - !!(bits & B.right), !!(bits & B.up) - !!(bits & B.down)); this.combos.reset(); } }

  scripted = false; director = null; // the opening may move him and the camera itself
  // Is there room for his body here?
  #fits(x, y, z) { const c = this.#core; c.start.set(x, y + STEP + 0.2, z); c.end.set(x, y + 1.5, z); const hit = this.solid.push(c); return !hit || hit.depth < 0.03; }
  // For whoever else moves him: a blow, a shove.
  keepFree() { this.#free(this.samurai.position); }
  // After every small step he must stand free. If not, he slides along the wall or stays where he last stood free, whatever pushed him.
  #free(pos) {
    const safe = this.#safe;
    if (this.#fits(pos.x, pos.y, pos.z)) { safe.copy(pos); return; }
    if (safe.distanceTo(pos) > 1.2) return; // he was set down somewhere else
    const { x, z } = pos;
    if (this.#fits(x, pos.y, safe.z)) pos.z = safe.z; else if (this.#fits(safe.x, pos.y, z)) pos.x = safe.x;
    else {
      pos.x = safe.x; pos.z = safe.z;
      if (!this.#fits(pos.x, pos.y, pos.z)) {
        // Falling onto an edge with his shoulders: he slips off to the free side. Something above his head: he does not rise.
        if (pos.y < safe.y) for (const r of [0.08, 0.16, 0.28]) for (let a = 0; a < 8; a++) { const nx = safe.x + Math.sin(a * 0.785) * r, nz = safe.z + Math.cos(a * 0.785) * r; if (this.#fits(nx, pos.y, nz)) { pos.x = nx; pos.z = nz; safe.copy(pos); return; } }
        const held = pos.y < safe.y; pos.y = safe.y; this.#vy = Math.min(this.#vy, 0); return held; // no free side: he stands on what holds him
      }
    }
    safe.copy(pos);
  }
  begin() { this.stage = 0.999; this.#idleLook = 0; this.#grounded = true; this.#vy = 0; }

  look(dx, dy) { this.yaw = wrap(this.yaw - dx); this.pitch = clamp(this.pitch + dy, -0.42, 1.25); this.#idleLook = 0; }

  // real: seconds on the clock. dt: seconds in the world, which effects may slow down.
  update(dt, real, fx) {
    if (this.stage === 1) { if (this.input.read().bits) this.waiting?.(); } // the front page: only listens for a start
    else if (this.frozen) { this.#now = this.#toward(this.input.read()).bits; this.#walk = null; // what he presses now is forgotten, or it would all fire at "Fight"
      if (this.samurai.guarding) this.samurai.guard(false); }
    else this.#buttons(real);
    this.#sinceRoll = this.samurai.rolling ? 0 : this.#sinceRoll + dt;
    if (!this.scripted) this.#move(dt); // the opening moves him by itself
    if (!this.foe) this.#film(real, fx); // a duel has its own camera
  }

  #move(dt) {
    const { samurai: s, held } = this, pos = s.position;
    if (this.foe) this.yaw = Math.atan2(this.foe.position.x - pos.x, this.foe.position.z - pos.z);
    // Where the keys point, seen from the camera.
    const b = this.#now, w = this.#walk; // a stick gives any angle and any speed, the pad only eight
    const x = w ? -w[0] : !!(b & B.left) - !!(b & B.right), z = w ? -w[1] : !!(b & B.up) - !!(b & B.down);
    let want = 0, dir = s.yaw;
    if (x || z) { want = w ? lerp(WALK * 0.5, RUN, smooth(0.15, 1, Math.hypot(...w))) : held.has('run') || this.#dash ? RUN : WALK; dir = this.yaw + Math.atan2(x, z); s.resting = false; }
    // Past the last grass the path quietly turns him home. No wall.
    const r = Math.hypot(pos.x, pos.z), out = smooth(EDGE - 26, EDGE - 6, r);
    if (want && out > 0) {
      const home = Math.atan2(-pos.x, -pos.z), away = wrap(home - dir);
      dir += away * out * smooth(0.9, 1.6, Math.abs(away));
    }
    const wade = pondDistance(pos.x, pos.z) < 1.1 ? clamp(POND.level - pos.y, 0, 1) : 0;
    want *= 1 - 0.55 * smooth(0.1, 0.7, wade);
    if (s.attacking) want = s.sword.move === 'coil' ? 0 : Math.min(want, 1.4);
    // In a duel he never turns his back: only a dash forward is a real run.
    const lock = this.foe && !s.attacking && !s.rolling && !(this.#dash && b & B.up);
    const stalk = !s.hurt && (s.guarding || (lock && this.#grounded)) && (x || z); // on guard he keeps facing the same way and steps in any direction
    if (lock) { want = 0; dir = this.yaw; }
    else if (s.guarding || (this.foe && s.attacking)) { want = 0; dir = (!s.hurt && this.#aim) || s.yaw; }
    else if (s.attacking && this.#aim !== null) { want = 0; dir = this.#aim; } // called moves face where the camera looks
    else if (!s.attacking) this.#aim = null;
    if (s.resting) want = 0;
    if (s.rolling) { dir = this.#rollTo; want = TUMBLE; s.speed = Math.max(s.speed, TUMBLE * 0.8); }
    // Weight: he turns along an arc, slows into sharp turns and steers less in the air.
    const diff = wrap(dir - s.yaw), running = smooth(2.6, 5.5, s.speed), hold = this.#grounded ? 1 : 0.35;
    if (!s.rolling) want *= Math.max(0.22, Math.cos(clamp(Math.abs(diff), 0, 2.4) / 1.75));
    s.speed += clamp(want - s.speed, -13 * hold * dt, (this.foe ? 24 : want > 3 ? 8 : 6.5) * hold * dt);
    const turn = s.rolling || lock || (s.attacking && !s.guarding && this.#aim !== null) ? clamp(diff * 16, -14, 14) : want ? clamp(diff * lerp(9.5, 6.8, running), -8, 8) * hold : 0;
    s.turn = lerp(s.turn, turn, ease(14, dt));
    s.yaw = wrap(s.yaw + s.turn * dt);

    this.#air = this.#grounded ? 0 : this.#air + dt; this.#wantJump += dt;
    if (this.#wantJump < 0.14 && this.#air < GRACE && (!s.attacking || s.guarding) && !s.rolling) {
      this.#vy = JUMP * (1 - 0.4 * smooth(0.2, 0.8, wade)); this.#grounded = false; this.#air = this.#wantJump = 1; s.resting = false;
    }
    const pace_ = !stalk ? 0 : s.guarding ? STALK : this.#dash ? 5 : z < 0 ? 2.7 : 3.3, size = Math.hypot(x, z) || 1; s.drift.set(pace_ * x / size, 0, pace_ * z / size);
    const steps = Math.max(1, Math.ceil(dt * Math.max(s.sword.move === 'comet' ? 24 : 0, s.speed + Math.abs(s.lunge) + Math.abs(s.slide), Math.abs(this.#vy)) / 0.12)), h = dt / steps, body = this.#body;
    for (let i = 0; i < steps; i++) {
      const [bx, by, bz] = [pos.x, pos.y, pos.z], go = (s.speed + s.lunge) * h, side = s.slide * h, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
      pos.x += sn * go + cs * side; pos.z += cs * go - sn * side;
      if (stalk) { const a = this.yaw + Math.atan2(x, z); pos.x += Math.sin(a) * pace_ * h; pos.z += Math.cos(a) * pace_ * h; }
      if (s.sword.move === 'comet' && !this.#grounded) this.#vy = s.sword.t < 0.2 ? 1.2 : -24;
      if (!this.#grounded) { this.#vy = Math.max(this.#vy - (this.#vy > 0 ? RISE : FALL) * h, -22); pos.y = Math.max(pos.y + this.#vy * h, height(pos.x, pos.z) - 0.02); }
      // The body floats above step height; feet are placed by looking down. So stairs feel like slopes.
      body.start.set(pos.x, pos.y + STEP + 0.28, pos.z); body.end.set(pos.x, pos.y + 1.45, pos.z);
      const hit = this.solid.push(body);
      if (hit) {
        pos.x += hit.normal.x * hit.depth; pos.z += hit.normal.z * hit.depth;
        if (hit.normal.y < -0.4 && this.#vy > 0) this.#vy = 0;
      }
      for (const c of this.trunks) {
        const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), R = c.r + 0.3;
        if (d < R) { const k = R / (d || 1); pos.x = c.x + (dx || R) * k; pos.z = c.z + dz * k; }
      }
      const held = this.#free(pos);
      const from = pos.y + STEP + 0.04;
      let floor = this.solid.floor(pos.x, pos.z, from);
      for (let a = 0; a < 4; a++) floor = Math.max(floor, this.solid.floor(pos.x + Math.sin(a * 1.571) * 0.15, pos.z + Math.cos(a * 1.571) * 0.15, from));
      if (held) floor = Math.max(floor, pos.y);
      if (this.#grounded) {
        if (pos.y - floor > 0.45) { this.#grounded = false; this.#vy = 0; }
        else pos.y = Math.max(lerp(pos.y, floor, ease(22, h)), height(pos.x, pos.z) - 0.03); // up a steep bank the feet stay on top
      } else if (this.#vy <= 0 && pos.y <= floor) {
        pos.y = floor; this.#grounded = true;
        const force = clamp((-this.#vy - 2) / 9); s.land(force); this.#kick = force; this.#vy = 0;
      }
      // The ground rises and something hangs low: he stays down, and where even that is too tight he does not go on. The way back is always free.
      if (this.#grounded && pos.y > by && !this.#fits(pos.x, pos.y, pos.z)) { if (floor - by < 0.12 && this.#fits(pos.x, by, pos.z)) pos.y = by; else if (this.#fits(bx, by, bz)) pos.set(bx, by, bz); this.#safe.copy(pos); }
      s.floor = floor;
    }
    const far = Math.hypot(pos.x, pos.z);
    if (far > EDGE) { pos.x *= EDGE / far; pos.z *= EDGE / far; }
    s.grounded = this.#grounded; s.vy = this.#vy;
  }

  #film(dt, mood) {
    const s = this.samurai, pos = s.position, running = smooth(2.6, 5.5, s.speed);
    // Leave the mouse alone for a moment and the camera swings back behind him.
    this.#idleLook += dt;
    const behind = wrap(s.yaw - this.yaw), follow = smooth(1.1, 2.6, this.#idleLook) * smooth(0.4, 3, s.speed);
    if (Math.abs(behind) < 2.5) this.yaw = wrap(this.yaw + behind * follow * ease(lerp(1.1, 2, running), dt));
    this.pitch = lerp(this.pitch, 0.1, follow * ease(0.5, dt));

    // Under a roof the camera comes closer and stays inside the walls.
    const roof = this.solid.cast(pos.x, pos.y + 1.6, pos.z, UP, 6.5, true) < 6.5 && this.solid.cast(pos.x + Math.sin(s.yaw + 2.4) * 0.8, pos.y + 1.6, pos.z + Math.cos(s.yaw + 2.4) * 0.8, UP, 6.5, true) < 6.5;
    this.indoor = lerp(this.indoor, roof ? 1 : 0, ease(3.5, dt));

    // The pivot trails him with weight, so he moves inside the frame.
    const p = this.#pivot, h = ease(lerp(11, 7.5, running), dt);
    p.x = lerp(p.x, pos.x, h); p.z = lerp(p.z, pos.z, h); p.y = lerp(p.y, pos.y + s.sword.body.hop * 0.62 - mood.dim * 0.25 + (s.resting ? 0.95 : 1.42), ease(s.grounded ? 7 : 4.5, dt));
    // In a fight the camera steps aside, so his back does not hide the blade.
    this.duel = lerp(this.duel ?? 0, s.attacking ? 1 : 0, ease(s.attacking ? 5 : 1.6, dt));
    let want = lerp(this.zoom * (1 + running * 0.16 + this.duel * 0.12 + s.sword.body.hop * 0.16 - mood.dim * 0.3), Math.min(this.zoom, 3.1), this.indoor);
    this.#shake += dt * (0.5 + s.speed * 1.3); this.#kick *= Math.exp(-dt * 7);
    const sway = 0.004 + running * 0.009, q = this.#shake;
    const yaw = this.yaw + Math.sin(q * 0.9) * sway, pitch = this.pitch + Math.sin(q * 1.3 + 1) * sway * 0.7;
    const cp = Math.cos(pitch), fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (this.indoor > 0.3) {
      // Three rays side by side: a wall stops all of them, a pillar only one, so pillars never jolt the camera.
      this.#ray.set(-fx * cp, Math.sin(pitch), -fz * cp);
      let room = 0;
      for (const o of [-0.4, 0, 0.4]) room = Math.max(room, this.solid.cast(p.x - fz * o, p.y, p.z + fx * o, this.#ray, 12, true));
      want = Math.min(want, Math.max(room - 0.3, 0.9));
    }
    this.#dist = lerp(this.#dist, want, ease(want < this.#dist && this.indoor > 0.3 ? 12 : this.#dist > 9 ? 0.9 : 2.4, dt));
    const cam = this.camera, shoulder = (0.42 + this.duel * 0.55) * smooth(8, 3, this.#dist) * (1 - this.indoor * 0.5);
    cam.position.set(p.x - fx * cp * this.#dist - fz * shoulder, p.y + Math.sin(pitch) * this.#dist - this.#kick * 0.1, p.z - fz * cp * this.#dist + fx * shoulder);
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.4, Math.hypot((cam.position.x - POND.x) / POND.rx, (cam.position.z - POND.z) / POND.rz) < 1.1 ? POND.level + 0.3 : -99);
    const jolt = mood.shake * 0.07, n = this.#shake * 9 + performance.now() * 0.05;
    cam.position.x += Math.sin(n * 1.7) * jolt; cam.position.y += Math.sin(n * 2.3 + 1) * jolt;
    const roll = clamp(wrap(yaw - this.#lastYaw) / Math.max(dt, 1e-3), -3, 3) * 0.006 * (1 + running); this.#lastYaw = yaw;
    cam.lookAt(p.x - fz * shoulder + fx * 4, p.y - Math.sin(pitch) * 4 + 0.12, p.z + fx * shoulder + fz * 4);
    cam.rotateZ(roll + mood.punch * 0.045); // every cut knocks the picture the way the blade went
    this.#fov = lerp(this.#fov, 46 + running * 11 + this.indoor * 9 + mood.rush * 26 - Math.abs(mood.punch) * 3.5 - mood.dim * 9, ease(mood.rush > 0.3 ? 14 : 3.2, dt));
    if (this.stage > 0) this.#cinema(dt);
    if (Math.abs(cam.fov - this.#fov) > 0.005) { cam.fov = this.#fov; cam.updateProjectionMatrix(); }
  }

  // While the opening plays, it holds the camera. Then the picture glides from there to its place behind him.
  #cinema(dt) {
    if (this.stage < 1) this.stage = Math.max(0, this.stage - dt / 1.3);
    const cam = this.camera, k = smooth(0, 1, this.stage), here = cam.position.clone(), turned = cam.quaternion.clone();
    if (this.stage === 1 && !this.director) return;
    if (this.stage === 1) { this.director(cam); this.last = [cam.position.clone(), cam.quaternion.clone()]; return; }
    // It circles around him: the straight way would lead right through his hat.
    const c = this.samurai.position, [from, looked] = this.last, a = Math.atan2(here.x - c.x, here.z - c.z), b = a + wrap(Math.atan2(from.x - c.x, from.z - c.z) - a) * k;
    const far = lerp(Math.hypot(here.x - c.x, here.z - c.z), Math.hypot(from.x - c.x, from.z - c.z), k);
    cam.position.set(c.x + Math.sin(b) * far, lerp(here.y, from.y, k), c.z + Math.cos(b) * far);
    cam.lookAt(c.x, c.y + 1.1, c.z); // keeps him in the picture on the way
    cam.quaternion.slerp(looked, smooth(0.75, 1, k)).slerp(turned, 1 - smooth(0, 0.35, k));
  }
}
