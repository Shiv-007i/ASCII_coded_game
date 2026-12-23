import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';
import { clamp, lerp, smooth } from './kit.js';
import { EDGE, height, POND, pondDistance } from './world/terrain.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// Which move a click means: [direction held, single click, double click].
const CALLS = { up: ['thrust', 'skyfall'], left: ['gustLeft', 'stormLeft'], right: ['gustRight', 'stormRight'], down: ['retreat', 'moonflip'] };
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', KeyV: 'lens', KeyQ: 'coil',
};
const WALK = 2.2, RUN = 6, JUMP = 6.1, RISE = 15, FALL = 25; // falls faster than he rises, so jumps feel firm
const STEP = 0.36, GRACE = 0.12;                             // climbs steps this high; forgives late or early jumps

// Every wall, floor, step and stone as real triangles.
export class Solid {
  #tree = new Octree(); #ray = new THREE.Ray();
  constructor(geometries) {
    const group = new THREE.Group();
    for (const g of geometries) group.add(new THREE.Mesh(g));
    this.#tree.fromGraphNode(group);
  }
  cast(x, y, z, dir, far) {
    this.#ray.origin.set(x, y, z); this.#ray.direction.copy(dir);
    const hit = this.#tree.rayIntersect(this.#ray);
    return hit && hit.distance < far ? hit.distance : Infinity;
  }
  push(capsule) { return this.#tree.capsuleIntersect(capsule); }
  // Highest thing to stand on at x, z that is not above `from`.
  floor(x, z, from) { return Math.max(height(x, z), from - this.cast(x, from, z, DOWN, 30)); }
}
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);

// Free third-person camera: the mouse orbits anywhere, movement follows the camera, the body follows the movement.
export class Player {
  held = new Set();
  yaw = Math.PI; pitch = 0.1; zoom = 4.3; indoor = 0;
  #idleLook = 9; #dist = 13; #pivot = new THREE.Vector3(); #lastYaw = Math.PI; #fov = 40; #shake = 0; #kick = 0;
  #vy = 0; #grounded = true; #air = 0; #wantJump = 9;
  #aim = null; #lastCall = ''; #sinceCall = 9;
  #body = new Capsule(new THREE.Vector3(), new THREE.Vector3(), 0.28);
  #ray = new THREE.Vector3();

  // trunks: [{x, z, r}], round and endless upwards, cheaper than triangles.
  constructor(canvas, camera, samurai, solid, trunks) {
    Object.assign(this, { canvas, camera, samurai, solid, trunks });
    this.#pivot.copy(samurai.position); this.#pivot.y += 1.4;
    addEventListener('keydown', (e) => {
      // A focused control in the panel keeps its own keys.
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#ui')) return;
      if (e.code === 'KeyF' && !e.repeat) this.attack();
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
    addEventListener('pointerup', (e) => { if (e.button === 2) samurai.release(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    let dragging = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (document.pointerLockElement === canvas) { if (e.button === 0) this.attack(); else if (e.button === 2) samurai.coil(); return; }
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

  // Direction keys at the moment of the click choose the move. Two quick clicks choose its big sister.
  attack() {
    const s = this.samurai, held = this.held;
    if (!this.#grounded) { if (this.#air > 0.1) s.attack('comet'); return; }
    const way = held.has('left') ? 'left' : held.has('right') ? 'right' : held.has('down') ? 'down' : held.has('up') ? 'up' : '';
    const twice = way && way === this.#lastCall && this.#sinceCall < 0.32;
    this.#lastCall = twice ? '' : way; this.#sinceCall = 0;
    if (!way) { this.#aim = null; return s.attack(); }
    this.#aim = this.yaw;
    s.attack(twice ? CALLS[way][1] : way === 'up' && s.speed > 4 ? 'sweep' : CALLS[way][0], twice);
  }

  look(dx, dy) { this.yaw = wrap(this.yaw - dx); this.pitch = clamp(this.pitch + dy, -0.42, 1.25); this.#idleLook = 0; }

  // real: seconds on the clock. dt: seconds in the world, which effects may slow down.
  update(dt, real, fx) {
    this.#sinceCall += real;
    this.#move(dt);
    this.#film(real, fx);
  }

  #move(dt) {
    const { samurai: s, held } = this, pos = s.position;
    // Where the keys point, seen from the camera.
    const x = held.has('left') - held.has('right'), z = held.has('up') - held.has('down');
    let want = 0, dir = s.yaw;
    if (x || z) { want = held.has('run') ? RUN : WALK; dir = this.yaw + Math.atan2(x, z); s.resting = false; }
    // Past the last grass the path quietly turns him home. No wall.
    const r = Math.hypot(pos.x, pos.z), out = smooth(EDGE - 26, EDGE - 6, r);
    if (want && out > 0) {
      const home = Math.atan2(-pos.x, -pos.z), away = wrap(home - dir);
      dir += away * out * smooth(0.9, 1.6, Math.abs(away));
    }
    const wade = pondDistance(pos.x, pos.z) < 1.1 ? clamp(POND.level - pos.y, 0, 1) : 0;
    want *= 1 - 0.55 * smooth(0.1, 0.7, wade);
    if (s.attacking) want = s.sword.move === 'coil' ? 0 : Math.min(want, 1.4);
    if (s.attacking && this.#aim !== null) { want = 0; dir = this.#aim; } // called moves face where the camera looks
    else if (!s.attacking) this.#aim = null;
    if (s.resting) want = 0;
    // Weight: he turns along an arc, slows into sharp turns and steers less in the air.
    const diff = wrap(dir - s.yaw), running = smooth(2.6, 5.5, s.speed), hold = this.#grounded ? 1 : 0.35;
    want *= Math.max(0.22, Math.cos(clamp(Math.abs(diff), 0, 2.4) / 1.75));
    s.speed += clamp(want - s.speed, -13 * hold * dt, (want > 3 ? 8 : 6.5) * hold * dt);
    const turn = s.attacking && this.#aim !== null ? clamp(diff * 16, -14, 14) : want ? clamp(diff * lerp(9.5, 6.8, running), -8, 8) * hold : 0;
    s.turn = lerp(s.turn, turn, ease(14, dt));
    s.yaw = wrap(s.yaw + s.turn * dt);

    this.#air = this.#grounded ? 0 : this.#air + dt; this.#wantJump += dt;
    if (this.#wantJump < 0.14 && this.#air < GRACE && !s.attacking) {
      this.#vy = JUMP * (1 - 0.4 * smooth(0.2, 0.8, wade)); this.#grounded = false; this.#air = this.#wantJump = 1; s.resting = false;
    }
    const steps = Math.max(1, Math.ceil(dt * Math.max(s.sword.move === 'comet' ? 24 : 0, s.speed + Math.abs(s.lunge) + Math.abs(s.slide), Math.abs(this.#vy)) / 0.12)), h = dt / steps, body = this.#body;
    for (let i = 0; i < steps; i++) {
      const go = (s.speed + s.lunge) * h, side = s.slide * h, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
      pos.x += sn * go + cs * side; pos.z += cs * go - sn * side;
      if (s.sword.move === 'comet' && !this.#grounded) this.#vy = s.sword.t < 0.2 ? 1.2 : -24;
      if (!this.#grounded) { this.#vy = Math.max(this.#vy - (this.#vy > 0 ? RISE : FALL) * h, -22); pos.y += this.#vy * h; }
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
      const from = pos.y + STEP + 0.04;
      let floor = this.solid.floor(pos.x, pos.z, from);
      for (let a = 0; a < 4; a++) floor = Math.max(floor, this.solid.floor(pos.x + Math.sin(a * 1.571) * 0.15, pos.z + Math.cos(a * 1.571) * 0.15, from));
      if (this.#grounded) {
        if (pos.y - floor > 0.45) { this.#grounded = false; this.#vy = 0; }
        else pos.y = lerp(pos.y, floor, ease(22, h));
      } else if (this.#vy <= 0 && pos.y <= floor) {
        pos.y = floor; this.#grounded = true;
        const force = clamp((-this.#vy - 2) / 9); s.land(force); this.#kick = force; this.#vy = 0;
      }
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
    const roof = this.solid.cast(pos.x, pos.y + 1.6, pos.z, UP, 6.5) < 6.5 && this.solid.cast(pos.x + Math.sin(s.yaw + 2.4) * 0.8, pos.y + 1.6, pos.z + Math.cos(s.yaw + 2.4) * 0.8, UP, 6.5) < 6.5;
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
      for (const o of [-0.4, 0, 0.4]) room = Math.max(room, this.solid.cast(p.x - fz * o, p.y, p.z + fx * o, this.#ray, 12));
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
    cam.rotateZ(roll);
    this.#fov = lerp(this.#fov, 46 + running * 11 + this.indoor * 9 + mood.rush * 26 - mood.dim * 9, ease(mood.rush > 0.3 ? 14 : 3.2, dt));
    if (Math.abs(cam.fov - this.#fov) > 0.005) { cam.fov = this.#fov; cam.updateProjectionMatrix(); }
  }
}
