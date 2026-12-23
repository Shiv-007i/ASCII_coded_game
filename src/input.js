import { PhoneHost } from '../kit/host.js';
import { B, STICK_WALKS } from './buttons.js';

// Phone, PS or Xbox pad, keyboard and mouse, all as the same eight buttons.
const KEYS = {
  KeyW: B.up, ArrowUp: B.up, KeyS: B.down, ArrowDown: B.down, KeyA: B.left, ArrowLeft: B.left, KeyD: B.right, ArrowRight: B.right,
  KeyJ: B.square, KeyI: B.triangle, KeyK: B.cross, KeyL: B.circle, KeyF: B.square,
};
// The standard gamepad layout: both PS and Xbox pads arrive like this.
const PAD = [[0, B.cross], [1, B.circle], [2, B.square], [3, B.triangle], [12, B.up], [13, B.down], [14, B.left], [15, B.right]];

export class Input extends EventTarget {
  phone = null; #keys = 0; #mouse = 0; #tapped = 0;

  constructor(canvas) {
    super();
    const free = (e) => !(e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#ui')); // a focused control in the panel keeps its own keys
    addEventListener('keydown', (e) => { const b = KEYS[e.code]; if (b && free(e)) { e.preventDefault(); if (!e.repeat) this.#down('keys', b); } });
    addEventListener('keyup', (e) => { this.#keys &= ~(KEYS[e.code] ?? 0); });
    addEventListener('pointerdown', (e) => { if (document.pointerLockElement === canvas) this.#down('mouse', [B.square, 0, B.triangle][e.button] ?? 0); });
    addEventListener('pointerup', (e) => { this.#mouse &= ~([B.square, 0, B.triangle][e.button] ?? 0); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => { this.#keys = this.#mouse = 0; });
  }

  // tapped keeps presses that were shorter than one frame.
  #down(from, bit) { if (from === 'keys') this.#keys |= bit; else this.#mouse |= bit; this.#tapped |= bit; }

  // The phone needs the little server from `npm start`. On a plain website it quietly stays away.
  async connectPhone() {
    let links;
    try { links = await (await fetch('/api/join')).json(); } catch { return null; }
    if (!Array.isArray(links) || !links.length) return null;
    this.phone = new PhoneHost({ players: 1 });
    this.phone.addEventListener('join', () => { this.phone.buzz(0, 60); this.dispatchEvent(new CustomEvent('phone', { detail: true })); });
    this.phone.addEventListener('leave', () => this.dispatchEvent(new CustomEvent('phone', { detail: false })));
    return links;
  }

  read() {
    let bits = this.#keys | this.#mouse | this.#tapped | 0, look = [0, 0], walk = null;
    const phone = this.phone?.input(0);
    if (phone) {
      bits |= phone.buttons & 255;
      if (Math.hypot(phone.x, phone.y) > 0.12) { if (phone.buttons & STICK_WALKS) walk = [phone.x, phone.y]; else look = [phone.x, phone.y]; }
    }
    this.#tapped = 0;
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected || pad.mapping !== 'standard') continue;
      for (const [i, b] of PAD) if (pad.buttons[i]?.pressed) bits |= b;
      const [x, y, rx = 0, ry = 0] = pad.axes;
      if (Math.hypot(x, y) > 0.2) walk = [x, y];
      if (x < -0.45) bits |= B.left; if (x > 0.45) bits |= B.right; if (y < -0.45) bits |= B.up; if (y > 0.45) bits |= B.down;
      if (Math.hypot(rx, ry) > 0.18) look = [rx, ry];
    }
    // A tilted stick also counts as a direction, so it can call moves.
    if (walk) bits |= (walk[0] < -0.5 && B.left) | (walk[0] > 0.5 && B.right) | (walk[1] < -0.5 && B.up) | (walk[1] > 0.5 && B.down);
    return { bits, look, walk };
  }
}
