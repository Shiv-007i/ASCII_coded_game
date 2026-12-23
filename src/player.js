import * as THREE from 'three';
import { clamp, lerp, smooth } from './kit.js';
import { EDGE, height } from './world/terrain.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'lens',
};

// Free third-person camera: the mouse orbits anywhere, movement follows the camera, the body follows the movement.
export class Player {
  held = new Set();
  yaw = Math.PI; pitch = 0.13; zoom = 4.4;
  #idleLook = 9; #dist = 15; #pivot = new THREE.Vector3(); #lastYaw = 0; #fov = 40; #shake = 0;

  constructor(canvas, camera, samurai, colliders) {
    Object.assign(this, { canvas, camera, samurai, colliders });
    this.#pivot.copy(samurai.position); this.#pivot.y += 1.4;
    addEventListener('keydown', (e) => {
      const k = KEYS[e.code];
      // A focused control in the panel keeps its own keys.
      if (!k || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#ui')) return;
      e.preventDefault(); this.held.add(k);
    });
    addEventListener('keyup', (e) => this.held.delete(KEYS[e.code]));
    addEventListener('blur', () => this.held.clear());
    let dragging = false;
    canvas.addEventListener('pointerdown', (e) => {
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

  look(dx, dy) { this.yaw = wrap(this.yaw - dx); this.pitch = clamp(this.pitch + dy, -0.42, 1.25); this.#idleLook = 0; }

  update(dt, time) {
    const { samurai: s, held } = this, pos = s.position;
    // Where the keys point, seen from the camera.
    const x = held.has('left') - held.has('right'), z = held.has('up') - held.has('down');
    let want = 0, dir = s.yaw;
    if (x || z) { want = held.has('run') ? 5.9 : 2.1; dir = this.yaw + Math.atan2(x, z); }
    // Past the last grass the path quietly curves home. No wall.
    const r = Math.hypot(pos.x, pos.z), out = smooth(EDGE - 26, EDGE, r);
    if (want && out > 0) {
      const home = Math.atan2(-pos.x, -pos.z);
      const away = smooth(1.2, 2.2, Math.abs(wrap(home - dir)));
      const side = Math.sign(wrap(home - dir)) || 1;
      dir += side * away * out * 2.1; want *= 1 - 0.45 * out * away;
    }
    // Weight: he turns along an arc and slows into sharp turns.
    const diff = wrap(dir - s.yaw), running = smooth(2.5, 5.5, s.speed);
    want *= Math.max(0.22, Math.cos(clamp(Math.abs(diff), 0, 2.4) / 1.75));
    s.speed += clamp(want - s.speed, -13 * dt, (want > 3 ? 7.5 : 6) * dt);
    const step = want ? clamp(diff * lerp(9, 6.5, running), -8, 8) : 0;
    s.turn = lerp(s.turn, step, ease(14, dt));
    s.yaw = wrap(s.yaw + s.turn * dt);
    pos.x += Math.sin(s.yaw) * s.speed * dt; pos.z += Math.cos(s.yaw) * s.speed * dt;
    for (const c of this.colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), R = c.r + 0.32;
      if (d < R) { const k = R / (d || 1); pos.x = c.x + (dx || R) * k; pos.z = c.z + dz * k; }
    }
    const far = Math.hypot(pos.x, pos.z);
    if (far > EDGE) { pos.x *= EDGE / far; pos.z *= EDGE / far; }
    pos.y = lerp(pos.y, height(pos.x, pos.z), ease(18, dt));

    // Leave the mouse alone for a moment and the camera swings back behind him.
    this.#idleLook += dt;
    const behind = wrap(s.yaw - this.yaw), follow = smooth(1.1, 2.6, this.#idleLook) * smooth(0.4, 3, s.speed);
    if (Math.abs(behind) < 2.5) this.yaw = wrap(this.yaw + behind * follow * ease(lerp(1.1, 2, running), dt));
    this.pitch = lerp(this.pitch, 0.13, follow * ease(0.5, dt));

    // The pivot trails him with weight, so he moves inside the frame.
    const p = this.#pivot, h = ease(lerp(11, 7.5, running), dt);
    p.x = lerp(p.x, pos.x, h); p.z = lerp(p.z, pos.z, h); p.y = lerp(p.y, pos.y + 1.42, ease(7, dt));
    this.#dist = lerp(this.#dist, this.zoom * (1 + running * 0.16), ease(this.#dist > 10 ? 0.9 : 2.4, dt));
    this.#shake += dt * (0.5 + s.speed * 1.3);
    const sway = 0.004 + running * 0.009, q = this.#shake;
    const yaw = this.yaw + Math.sin(q * 0.9) * sway, pitch = this.pitch + Math.sin(q * 1.3 + 1) * sway * 0.7;
    const cam = this.camera, cp = Math.cos(pitch), shoulder = 0.42 * smooth(8, 3, this.#dist);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    cam.position.set(p.x - fx * cp * this.#dist - fz * shoulder, p.y + Math.sin(pitch) * this.#dist, p.z - fz * cp * this.#dist + fx * shoulder);
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.45);
    const roll = clamp(wrap(yaw - this.#lastYaw) / Math.max(dt, 1e-3), -3, 3) * 0.006 * (1 + running); this.#lastYaw = yaw;
    cam.up.set(0, 1, 0);
    cam.lookAt(p.x - fz * shoulder + fx * 4, p.y - Math.sin(pitch) * 4 + 0.12, p.z + fx * shoulder + fz * 4);
    cam.rotateZ(roll);
    this.#fov = lerp(this.#fov, 46 + running * 11, ease(2.6, dt));
    if (Math.abs(cam.fov - this.#fov) > 0.005) { cam.fov = this.#fov; cam.updateProjectionMatrix(); }
  }
}
