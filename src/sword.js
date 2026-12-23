import * as THREE from 'three';
import { ID, Kit, clamp, lerp } from './kit.js';
import { surface, U } from './surface.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BLADE = 0.8, SAYA = 0.84; // metres; the scabbard is a little longer than the blade
const GUARD = 0.06;                    // from the middle of the right hand to the guard
const bow = (s) => (0.25 - (0.5 - s) ** 2) * 0.16; // curve shared by blade and scabbard, so one fits the other

// ---- the motions ----
// Written from iaido basics: hips turn first, the scabbard pulls back as the blade leaves it, the foot lands with
// the cut, then stillness, a flick (chiburi) and a slow return without looking down (noto).
// Keys: t seconds, hand / dir / edge in body space (x to his left, y up, z forward), or `saya`: how far the blade is out.
// yaw, pitch: chest. drop: knees. two: left hand on the grip. pull: scabbard drawn back. lead: which foot is in front.
const k = (t, hand, dir, edge, body = {}) => ({ t, hand, dir, edge, ...body });
const s = (t, saya, body = {}) => ({ t, saya, ...body });
export const MOVES = {
  draw: { lead: -1, lunge: [0.24, 0.44, 3.2], free: 0.5, end: 0.8, reach: [0, 0.13], keys: [
    s(0.13, 0, { yaw: 0.42, drop: 0.07, pitch: 0.1 }),
    s(0.25, 0.4, { yaw: 0.4, drop: 0.09, pitch: 0.1, pull: 1 }),
    k(0.31, [0.02, 1.2, 0.46], [0.86, 0.02, 0.5], [-0.5, 0, 0.86], { yaw: 0.2, drop: 0.1, pitch: 0.1, pull: 1 }),
    k(0.36, [-0.2, 1.25, 0.52], [-0.05, 0.05, 1], [-1, 0, -0.05], { yaw: -0.1, drop: 0.12, pitch: 0.1, pull: 1 }),
    k(0.43, [-0.54, 1.29, 0.3], [-0.9, 0.1, 0.42], [-0.42, 0, -0.9], { yaw: -0.48, drop: 0.13, pitch: 0.08, pull: 0.8 }),
    k(0.8, [-0.58, 1.27, 0.22], [-0.95, 0.16, 0.24], [-0.24, 0, -0.95], { yaw: -0.52, drop: 0.12, pitch: 0.07, pull: 0.4 })] },
  slant: { lead: -1, lunge: [0.22, 0.42, 3], free: 0.46, end: 0.78, keys: [
    k(0.2, [-0.2, 1.66, 0.04], [-0.28, 0.72, -0.62], [0.1, 0.65, 0.75], { yaw: -0.5, drop: 0.03, pitch: -0.05, two: 1 }),
    k(0.28, [-0.06, 1.58, 0.38], [-0.14, 0.86, 0.5], [0.3, -0.45, 0.84], { yaw: -0.25, drop: 0.05, pitch: 0.04, two: 1 }),
    k(0.33, [0.08, 1.3, 0.5], [0.3, 0.05, 0.95], [0.55, -0.83, -0.1], { yaw: 0.12, drop: 0.09, pitch: 0.14, two: 1 }),
    k(0.4, [0.22, 1.04, 0.38], [0.68, -0.55, 0.48], [0.35, -0.6, -0.72], { yaw: 0.5, drop: 0.14, pitch: 0.2, two: 1 }),
    k(0.78, [0.24, 1.0, 0.35], [0.72, -0.58, 0.38], [0.3, -0.55, -0.78], { yaw: 0.54, drop: 0.13, pitch: 0.18, two: 1 })] },
  rising: { lead: 1, lunge: [0.2, 0.4, 2.8], free: 0.46, end: 0.78, keys: [
    k(0.17, [0.27, 1.02, 0.22], [0.62, -0.6, -0.5], [0.1, -0.64, 0.76], { yaw: 0.68, drop: 0.16, pitch: 0.2, two: 1 }),
    k(0.25, [0.14, 1.06, 0.47], [0.45, -0.5, 0.74], [-0.2, 0.75, 0.62], { yaw: 0.35, drop: 0.14, pitch: 0.12, two: 1 }),
    k(0.3, [-0.1, 1.34, 0.5], [-0.2, 0.42, 0.88], [-0.55, 0.75, -0.4], { yaw: -0.05, drop: 0.08, pitch: 0.02, two: 1 }),
    k(0.38, [-0.34, 1.64, 0.24], [-0.6, 0.78, 0.12], [-0.62, -0.35, -0.7], { yaw: -0.48, drop: 0.03, pitch: -0.06, two: 1 }),
    k(0.78, [-0.36, 1.64, 0.18], [-0.62, 0.78, 0.02], [-0.55, -0.4, -0.73], { yaw: -0.52, drop: 0.04, pitch: -0.05, two: 1 })] },
  overhead: { lead: -1, lunge: [0.3, 0.52, 3.8], free: 0.62, end: 1.15, keys: [
    k(0.3, [-0.05, 1.8, 0.02], [0, 0.5, -0.86], [0, 0.86, 0.5], { yaw: -0.08, drop: -0.01, pitch: -0.14, two: 1 }),
    k(0.38, [-0.05, 1.74, 0.34], [0, 0.96, 0.28], [0, -0.28, 0.96], { yaw: -0.04, drop: 0.04, pitch: 0.02, two: 1 }),
    k(0.43, [-0.04, 1.4, 0.5], [0, 0.12, 0.99], [0, -0.99, 0.12], { yaw: 0, drop: 0.13, pitch: 0.18, two: 1 }),
    k(0.5, [-0.03, 1.04, 0.42], [0, -0.38, 0.92], [0, -0.92, -0.38], { yaw: 0.03, drop: 0.23, pitch: 0.27, two: 1 }),
    k(1.15, [-0.03, 1.05, 0.4], [0, -0.32, 0.95], [0, -0.95, -0.32], { yaw: 0.03, drop: 0.21, pitch: 0.24, two: 1 })] },
  flick: { lead: -1, free: 0, end: 0.95, keys: [
    k(0.3, [-0.14, 1.42, 0.38], [0.1, 0.8, 0.6], [0, -0.6, 0.8], { yaw: 0.08, drop: 0.05 }),
    k(0.4, [-0.42, 1.2, 0.34], [-0.45, 0.0, 0.88], [-0.75, -0.55, -0.35], { yaw: -0.16, drop: 0.07 }),
    k(0.46, [-0.5, 1.04, 0.22], [-0.52, -0.62, 0.58], [-0.5, -0.45, -0.72], { yaw: -0.24, drop: 0.08 }),
    k(0.95, [-0.5, 1.03, 0.2], [-0.5, -0.66, 0.54], [-0.5, -0.4, -0.74], { yaw: -0.22, drop: 0.06 })] },
  sheathe: { lead: -1, free: 0, end: 2.0, reach: [2.0, 1.78], keys: [
    k(0.34, [-0.16, 1.22, 0.42], [0.55, 0.25, 0.78], [-0.3, 0.9, 0.0], { yaw: 0.1, drop: 0.05 }),
    k(0.58, [-0.06, 1.2, 0.5], [0.86, -0.1, 0.1], [0, 1, 0.1], { yaw: 0.22, drop: 0.05, pull: 0.8 }),
    s(0.8, 0.44, { yaw: 0.3, drop: 0.05, pull: 1 }),
    s(1.35, 0.13, { yaw: 0.32, drop: 0.06, pull: 0.45 }),
    s(1.55, 0.09, { yaw: 0.3, drop: 0.06, pull: 0.3 }),
    s(1.68, 0, { yaw: 0.26, drop: 0.04 }),
    s(2.0, 0, { yaw: 0.02, drop: 0 })] },
};
const FLOW = { draw: 'slant', slant: 'rising', rising: 'overhead', overhead: 'slant' };
const NUMBERS = ['yaw', 'pitch', 'drop', 'two', 'pull'];

export class Sword {
  move = null; t = 0; reach = 0; lunge = 0; lead = -1; out = 0;
  body = { yaw: 0, pitch: 0, drop: 0, two: 0, pull: 0 }; hips = 0;
  hand = V(); dir = V(0, -1, 0); edge = V(0, 0, 1);
  sayaMatrix = new THREE.Matrix4();
  #from = null; #queued = false; #last = null;

  // scabbard: the mesh worn on the hip. The sword always exists; when put away it simply sits inside.
  constructor(scabbard, root) {
    Object.assign(this, { scabbard, root });
    const kit = new Kit(), steel = { color: '#f3f4f6', id: ID.STEEL, solid: false };
    kit.add(bladeGeometry(), steel);
    kit.add(new THREE.CylinderGeometry(0.043, 0.043, 0.012, 20), { color: '#6b5334', id: ID.STEEL, pos: [0, GUARD, 0] });
    kit.add(new THREE.CylinderGeometry(0.018, 0.016, 0.03, 10), { color: '#c79a4a', id: ID.STEEL, pos: [0, GUARD + 0.02, 0] });
    for (let i = 0; i < 9; i++) kit.add(new THREE.CylinderGeometry(0.0175, 0.0175, 0.027, 8), { color: i % 2 ? '#d9d2c0' : '#2a2a33', id: ID.BODY, pos: [0, GUARD - 0.022 - i * 0.027, 0], scale: [0.85, 1, 1.15] });
    kit.add(new THREE.SphereGeometry(0.02, 8, 6), { color: '#8a6a3a', id: ID.STEEL, pos: [0, GUARD - 0.25, 0] });
    this.mesh = new THREE.Mesh(kit.build(), surface);
    this.mesh.frustumCulled = false; this.mesh.layers.enable(1);
    this.trail = new Trail();
  }

  get busy() { return this.move && this.move !== 'flick' && this.move !== 'sheathe'; }
  get drawn() { return this.move !== null; }

  // Pressed attack: starts at once, or flows on from the running cut.
  attack() {
    if (!this.move) return this.#start('draw');
    if (this.busy) { if (this.t > 0.18) this.#queued = true; return; }
    const inside = this.move === 'sheathe' && this.t > 0.7;
    this.#start(inside ? 'draw' : FLOW[this.#last] ?? 'slant');
  }

  #start(name) {
    const from = { t: 0, hand: this.hand.clone(), dir: this.dir.clone(), edge: this.edge.clone(), ...this.body };
    // The hand is already on the grip when a draw interrupts sheathing.
    this.reachFrom = this.reach;
    this.#from = this.move || name !== 'draw' ? from : null;
    this.move = name; this.t = 0; this.#queued = false; this.lead = MOVES[name].lead;
    if (this.busy) this.#last = name;
  }

  // Turns a key into real vectors. Scabbard keys follow the hip wherever it is right now.
  #solve(key) {
    if (key.saya === undefined) return { hand: V(...key.hand), dir: V(...key.dir).normalize(), edge: V(...key.edge) };
    const m = this.sayaMatrix, out = V(0, 0, 1).transformDirection(m);
    return { hand: V(0, 0, SAYA / 2 + GUARD + key.saya).applyMatrix4(m), dir: out.negate(), edge: V(0, 1, 0).transformDirection(m) };
  }

  // Smooth curve through the keys, with real timing: slow in, whip through, settle.
  #sample(t) {
    const keys = this.keys, n = keys.length;
    let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h), pre = keys[i - 1], post = keys[i + 2];
    const u2 = u * u, u3 = u2 * u, w = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
    const slope = (p, q, r, f) => (p && r ? (f(r) - f(p)) / (r.t - p.t) : 0) * h;
    const mix = (f) => w[0] * f(a) + w[1] * slope(pre, a, b, f) + w[2] * f(b) + w[3] * slope(a, b, post, f);
    const vec = (name) => V(mix((q) => q[name].x), mix((q) => q[name].y), mix((q) => q[name].z));
    const out = { hand: vec('hand'), dir: vec('dir').normalize(), edge: vec('edge') };
    for (const name of NUMBERS) out[name] = mix((q) => q[name] ?? 0);
    return out;
  }

  // Call after the hips are placed. sink: how much lower the hips are than when standing.
  update(dt, resting) {
    this.lunge = 0;
    this.sayaMatrix.copy(this.root.matrixWorld).invert().multiply(this.scabbard.matrixWorld);
    if (!this.move) {
      Object.assign(this, this.#solve({ saya: 0 }));
      this.reach = 0; this.hips = lerp(this.hips, 0, 1 - Math.exp(-dt * 10));
      for (const name of NUMBERS) this.body[name] = lerp(this.body[name], 0, 1 - Math.exp(-dt * 10));
      return;
    }
    this.t += dt;
    let m = MOVES[this.move];
    if (this.#queued && this.t >= m.free) { this.#start(FLOW[this.move]); m = MOVES[this.move]; }
    else if (this.t >= m.end) {
      if (this.busy) this.#start('flick');
      else if (this.move === 'flick') this.#start('sheathe');
      else { this.move = null; return this.update(0, resting); }
      m = MOVES[this.move];
    }
    this.keys = [this.#from ?? { t: 0, saya: 0 }, ...m.keys].map((key) => (key.saya === undefined && key.hand.isVector3 ? key : { ...key, ...this.#solve(key) }));
    const now = this.#sample(this.t);
    this.hand.copy(now.hand); this.dir.copy(now.dir); this.edge.copy(now.edge);
    for (const name of NUMBERS) this.body[name] = now[name];
    this.hips = this.#sample(Math.min(this.t + 0.055, m.end)).yaw; // hips arrive first, the blade last
    this.reach = 1;
    if (m.reach) {
      const [a, b] = m.reach, r = clamp((this.t - a) / (b - a));
      this.reach = Math.max(r * r * (3 - 2 * r), this.move === 'draw' && this.#from ? this.reachFrom : 0);
    }
    if (m.lunge) { const [a, b, v] = m.lunge; this.lunge = this.t > a && this.t < b ? Math.sin(Math.PI * (this.t - a) / (b - a)) * v : 0; }
  }

  // Puts the steel where the hand really ended up (arms have a limited reach).
  place(hand) {
    const y = this.dir, z = this.edge.addScaledVector(y, -this.edge.dot(y)).normalize(), x = V().crossVectors(y, z);
    this.mesh.position.copy(this.reach >= 1 ? hand : this.hand);
    this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
}

// A real katana section: thick spine, flat sides, one sharp edge, slanted point.
function bladeGeometry() {
  const N = 18, ring = [];
  for (let i = 0; i <= N; i++) {
    const q = i / N, y = GUARD + 0.012 + q * BLADE, tip = clamp((q - 0.93) / 0.07), c = bow(q);
    const w = lerp(0.034, 0.025, q), back = c - w * 0.45 + tip * w * 0.15, front = c + w * 0.55 - tip * tip * w * 0.7, th = lerp(0.0055, 0.004, q) * (1 - tip * 0.8);
    ring.push([[-th, y, back], [-th * 1.15, y, lerp(back, front, 0.35)], [0, y, front], [th * 1.15, y, lerp(back, front, 0.35)], [th, y, back]]);
  }
  const pos = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) {
    const a = ring[i][j], b = ring[i][(j + 1) % 5], c = ring[i + 1][j], d = ring[i + 1][(j + 1) % 5];
    pos.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// The scabbard, built along z with its mouth at +SAYA / 2.
export function scabbardGeometry(kit, length = SAYA, color = '#4a1614') {
  const N = 14;
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N, y0 = bow(a), y1 = bow(b);
    kit.add(new THREE.CylinderGeometry(0.021, 0.021, (length / N) * 1.04, 10), { color: i === N - 1 ? '#1b1512' : color, id: ID.BODY,
      pos: [0, (y0 + y1) / 2, ((a + b) / 2 - 0.5) * length], rot: [Math.PI / 2 - Math.atan2(y1 - y0, length / N), 0, 0], scale: [0.8, 1, 1.25] });
  }
  return kit;
}

// The light a fast blade leaves behind. Drawn over the text, as pure light.
class Trail {
  #past = []; #life = 0.15;
  constructor() {
    const max = 160, g = new THREE.BufferGeometry(), index = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 6), 3); this.fade = new THREE.BufferAttribute(new Float32Array(max * 4), 2);
    for (let i = 0; i < max - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', this.pos); g.setAttribute('aFade', this.fade); g.setIndex(index);
    this.max = max;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uDepth: U.uDepth, uScreen: U.uScreen }, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 aFade; varying vec2 vFade; void main(){ vFade = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uDepth; uniform vec2 uScreen; varying vec2 vFade;
        void main(){
          if (texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z - .00002) discard;
          float body = pow(vFade.y, 2.5) * .5, rim = smoothstep(.86, .97, vFade.y) * smoothstep(1., .985, vFade.y);
          gl_FragColor = vec4(mix(vec3(1., .82, .6), vec3(1.), rim) * (body + rim * .9) * vFade.x * vFade.x, 1.);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  update(dt, mesh, cutting) {
    const past = this.#past, tip = mesh.localToWorld(V(0, GUARD + BLADE, 0)), base = mesh.localToWorld(V(0, GUARD + BLADE * 0.35, 0));
    for (const p of past) p.age += dt;
    while (past.length && past.at(-1).age > this.#life) past.pop();
    const speed = this.was ? tip.distanceTo(this.was) / Math.max(dt, 1e-3) : 0; this.was = tip;
    if (cutting && speed > 5) past.unshift({ tip, base, age: 0 });
    this.mesh.visible = past.length > 1;
    if (!this.mesh.visible) return;
    // Few frames pass during a cut, so the arc between them is rounded in.
    const cm = (a, b, c, d, u) => V().set(...['x', 'y', 'z'].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u)));
    let n = 0; const steps = 8, at = (i) => past[clamp(i, 0, past.length - 1)];
    for (let i = 0; i < past.length - 1; i++) for (let j = 0; j < steps && n < this.max; j++, n++) {
      const u = j / steps, f = 1 - lerp(at(i).age, at(i + 1).age, u) / this.#life;
      const a = cm(at(i - 1).tip, at(i).tip, at(i + 1).tip, at(i + 2).tip, u), b = cm(at(i - 1).base, at(i).base, at(i + 1).base, at(i + 2).base, u);
      this.pos.setXYZ(n * 2, a.x, a.y, a.z); this.pos.setXYZ(n * 2 + 1, b.x, b.y, b.z);
      this.fade.setXY(n * 2, Math.max(f, 0), 1); this.fade.setXY(n * 2 + 1, Math.max(f, 0), 0);
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.pos.needsUpdate = this.fade.needsUpdate = true;
  }
}
