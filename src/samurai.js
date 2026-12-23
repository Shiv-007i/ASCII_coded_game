import * as THREE from 'three';
import { Kit, ID, clamp, lerp, smooth } from './kit.js';
import { surface } from './surface.js';
import { height } from './world/terrain.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const TAU = Math.PI * 2;
const C = { robe: '#39425f', under: '#8f8a80', hakama: '#4a4653', straw: '#c79d5c', skin: '#c08a68', red: '#e0170f', steel: '#c9cdd6', wrap: '#2c2a30', sock: '#d8d2c4' };

const mesh = (kit) => { const m = new THREE.Mesh(kit.build(), surface); m.frustumCulled = false; m.layers.enable(1); return m; };
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// A sheet of points held together by threads (verlet). Used for the cloak and the scarf tails.
class Cloth {
  constructor({ cols, rows, width, flare = 1, length, color, id, pin, drag = 0.985, lift = 1, gravity = 7 }) {
    Object.assign(this, { cols, rows, pin, drag, lift, gravity });
    const n = cols * rows;
    this.p = Array.from({ length: n }, () => V()); this.o = Array.from({ length: n }, () => V());
    this.links = [];
    const w = (r) => (width * lerp(1, flare, r / (rows - 1))) / (cols - 1), dy = length / (rows - 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c + 1 < cols) this.links.push([i, i + 1, w(r)]);
      if (r + 1 < rows) this.links.push([i, i + cols, dy]);
      if (r + 2 < rows) this.links.push([i, i + cols * 2, dy * 1.92]);
      if (c + 1 < cols && r + 1 < rows) this.links.push([i, i + cols + 1, Math.hypot(dy, w(r))], [i + 1, i + cols, Math.hypot(dy, w(r))]);
    }
    const g = new THREE.PlaneGeometry(1, 1, cols - 1, rows - 1);
    g.deleteAttribute('uv');
    const col = new THREE.Color(color), color3 = new Float32Array(n * 3), mat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col.toArray(color3, i * 3); mat[i * 3] = id; }
    g.setAttribute('color', new THREE.BufferAttribute(color3, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
    this.mesh = new THREE.Mesh(g, surface); this.mesh.frustumCulled = false; this.mesh.layers.enable(1);
    this.fresh = true; this.spare = 0;
  }

  update(dt, wind, balls, floor) {
    const { p, o, cols, rows } = this, H = 1 / 90, t = V(), d = V();
    if (this.fresh) {
      for (let i = 0; i < p.length; i++) { this.pin(i % cols, t); p[i].copy(t).y -= Math.floor(i / cols) * 0.08; o[i].copy(p[i]); }
      this.fresh = false;
    }
    this.spare = Math.min(this.spare + dt, 0.1);
    while (this.spare >= H) {
      this.spare -= H; this.age = (this.age ?? 0) + H;
      for (let i = cols; i < p.length; i++) {
        const r = Math.floor(i / cols) / (rows - 1);
        t.copy(p[i]);
        d.subVectors(p[i], o[i]).multiplyScalar(this.drag);
        const flap = Math.sin(this.age * 9 - r * 7 + (i % cols) * 0.5) * 0.35 + Math.sin(this.age * 5.3 - r * 4) * 0.3;
        d.addScaledVector(wind, H * H * this.lift * (0.6 + r * 0.6));
        d.x += -wind.z * flap * H * H * this.lift; d.z += wind.x * flap * H * H * this.lift;
        d.y += (flap * wind.length() * 0.5 * this.lift - this.gravity) * H * H;
        p[i].add(d); o[i].copy(t);
      }
      for (let c = 0; c < cols; c++) this.pin(c, p[c]);
      for (let k = 0; k < 4; k++) {
        for (const [a, b, len] of this.links) {
          d.subVectors(p[b], p[a]);
          const L = d.length() || 1e-6, fix = (L - len) / L;
          const wa = a < cols ? 0 : 1, wb = b < cols ? 0 : 1;
          if (wa + wb === 0) continue;
          p[a].addScaledVector(d, (fix * wa) / (wa + wb)); p[b].addScaledVector(d, (-fix * wb) / (wa + wb));
        }
        for (let i = cols; i < p.length; i++) {
          for (const b of balls) {
            d.subVectors(p[i], b.c); const L = d.length();
            if (L < b.r) p[i].addScaledVector(d, (b.r - L) / (L || 1));
          }
          if (p[i].y < floor + 0.04) p[i].y = floor + 0.04;
        }
      }
    }
    const pos = this.mesh.geometry.attributes.position;
    for (let i = 0; i < p.length; i++) pos.setXYZ(i, p[i].x, p[i].y, p[i].z);
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// Two bones from a to target: returns the joint between them, bent towards `pole`.
function joint(a, target, l1, l2, pole, out) {
  const d = V().subVectors(target, a);
  const L = clamp(d.length(), 0.05, (l1 + l2) * 0.999);
  d.normalize(); target.copy(a).addScaledVector(d, L);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, x).addScaledVector(side, y);
}

export class Samurai {
  group = new THREE.Group();
  yaw = Math.PI; speed = 0; turn = 0; phase = 0;

  constructor(x, z) {
    this.root = new THREE.Group();
    this.position = V(x, height(x, z), z);
    this.root.position.copy(this.position);
    const k = () => new Kit(), B = ID.BODY;

    // Limbs are built pointing up +Y from their joint, then laid between two joints each frame.
    this.thigh = [0, 1].map(() => mesh(k().add(lathe([[0.075, -0.05], [0.13, 0.02], [0.15, 0.25], [0.155, 0.5]]), { color: C.hakama, id: B })));
    this.shin = [0, 1].map(() => mesh(k().add(lathe([[0.14, -0.08], [0.15, 0], [0.165, 0.2], [0.178, 0.35], [0.165, 0.37], [0.045, 0.375]]), { color: C.hakama, id: B })
      .add(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 8), { color: C.sock, id: B, pos: [0, 0.41, 0] })));
    this.foot = [0, 1].map(() => mesh(k().add(new THREE.SphereGeometry(0.08, 10, 6), { color: C.sock, id: B, pos: [0, 0.02, 0.05], scale: [0.75, 0.65, 1.55] })
      .add(new THREE.BoxGeometry(0.12, 0.03, 0.28), { color: C.straw, id: B, pos: [0, -0.035, 0.05] })));
    this.upper = [0, 1].map(() => mesh(k().add(lathe([[0.02, -0.07], [0.095, -0.03], [0.1, 0.1], [0.115, 0.3]], 10), { color: C.robe, id: B })));
    this.fore = [0, 1].map(() => mesh(k().add(lathe([[0.09, -0.05], [0.115, 0.04], [0.15, 0.2], [0.14, 0.21]], 10), { color: C.robe, id: B })
      .add(new THREE.CylinderGeometry(0.032, 0.04, 0.12, 7), { color: C.wrap, id: B, pos: [0, 0.22, 0] })
      .add(new THREE.SphereGeometry(0.05, 8, 6), { color: C.skin, id: B, pos: [0, 0.29, 0] })));

    this.hips = mesh(k().add(lathe([[0.2, -0.2], [0.185, 0], [0.15, 0.12], [0.145, 0.16]]), { color: C.hakama, id: B, scale: [1.05, 1, 0.82] })
      .add(new THREE.CylinderGeometry(0.158, 0.165, 0.1, 14), { color: C.under, id: B, pos: [0, 0.1, 0], scale: [1.05, 1, 0.86] }));
    this.chest = mesh(k().add(lathe([[0.15, -0.02], [0.175, 0.12], [0.205, 0.28], [0.19, 0.38], [0.08, 0.45], [0.055, 0.5]]), { color: C.robe, id: B, scale: [1.08, 1, 0.76] })
      .add(new THREE.SphereGeometry(0.11, 10, 8), { color: C.robe, id: B, pos: [0.19, 0.34, 0], scale: [1.1, 0.8, 1] })
      .add(new THREE.SphereGeometry(0.11, 10, 8), { color: C.robe, id: B, pos: [-0.19, 0.34, 0], scale: [1.1, 0.8, 1] })
      .add(new THREE.TorusGeometry(0.098, 0.052, 8, 16), { color: C.red, id: ID.SCARF, pos: [0, 0.455, 0], rot: [Math.PI / 2 + 0.15, 0, 0], scale: [1.1, 1, 1.15] }));
    this.head = mesh(k().add(new THREE.SphereGeometry(0.105, 12, 10), { color: C.skin, id: B, pos: [0, 0.1, 0.01], scale: [0.9, 1.15, 1] })
      .add(new THREE.SphereGeometry(0.112, 12, 8), { color: '#15120f', id: B, pos: [0, 0.12, -0.015], scale: [0.95, 1.05, 1] })
      // The kasa: a wide shallow straw cone, the first thing you read at any size.
      .add(lathe([[0.0, 0.2], [0.13, 0.125], [0.3, 0.035], [0.46, -0.055], [0.445, -0.065], [0.0, 0.06]], 24), { color: (x, y, z) => new THREE.Color(C.straw).multiplyScalar(0.78 + 0.22 * Math.cos(Math.atan2(z, x) * 12)), id: B, pos: [0, 0.15, 0.01] }));
    // Two swords through the belt on the left, tips sweeping out behind.
    const sword = (kit, len, x, y, z, tilt) => {
      const g = k();
      for (let i = 0; i < 8; i++) { // gently curved scabbard
        const t = i / 7 - 0.5;
        g.add(new THREE.CylinderGeometry(0.025, 0.025, len / 7, 7), { color: '#5d1f1c', id: ID.STEEL, pos: [0, (0.25 - t * t) * 0.16, t * len], rot: [Math.PI / 2 + t * 0.6, 0, 0] });
      }
      g.add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 12), { color: C.steel, id: ID.STEEL, pos: [0, -0.012, len * 0.58], rot: [Math.PI / 2, 0, 0] });
      g.add(new THREE.CylinderGeometry(0.022, 0.026, 0.3, 7), { color: C.under, id: ID.STEEL, pos: [0, -0.045, len * 0.58 + 0.16], rot: [Math.PI / 2 + 0.16, 0, 0] });
      const m = mesh(g); m.position.set(x, y, z); m.rotation.set(-tilt, -0.32, 0); return m;
    };
    this.katana = sword(k, 0.92, 0.2, 0.12, -0.18, 0.42);
    this.short = sword(k, 0.55, 0.17, 0.09, 0.0, 0.25);
    this.hips.add(this.katana, this.short);

    this.root.add(this.hips, this.chest, this.head, ...this.thigh, ...this.shin, ...this.foot, ...this.upper, ...this.fore);
    const pinned = (local) => (c, out) => this.chest.localToWorld(local(c, out));
    this.cloak = new Cloth({ cols: 9, rows: 10, width: 0.62, flare: 1.75, length: 0.98, color: '#252b42', id: B, lift: 0.5, gravity: 9.5,
      pin: pinned((c, out) => { const a = lerp(-1.75, 1.75, c / 8); return out.set(Math.sin(a) * 0.25, 0.4 - Math.abs(a) * 0.015, -Math.cos(a) * 0.17); }) });
    this.tails = [0, 1].map((i) => new Cloth({ cols: 3, rows: 15, width: 0.17, flare: 1.35, length: i ? 1.35 : 1.75, color: C.red, id: ID.SCARF, lift: 1.55, gravity: 4.2, drag: 0.978,
      pin: pinned((c, out) => out.set(-0.05 + i * 0.1 + (c - 1) * 0.05, 0.47 + (c - 1) * 0.03, -0.135)) }));
    this.balls = [0.16, 0.24, 0.24, 0.2, 0.16].map((r) => ({ c: V(), r }));
    this.group.add(this.root, this.cloak.mesh, ...this.tails.map((t) => t.mesh));
  }

  #lay(m, a, b) {
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UP, V().subVectors(b, a).normalize());
  }

  // speed: metres per second along yaw. turn: radians per second. wind: world vector.
  update(dt, time, wind) {
    const v = this.speed, move = smooth(0.05, 1.3, v), run = smooth(2.6, 5.2, v);
    this.pace = lerp(this.pace ?? 0, v, 1 - Math.exp(-dt * 6));
    const push = clamp((v - this.pace) * 0.09, -0.16, 0.2);          // leans into starts, back into stops
    this.bank = lerp(this.bank ?? 0, clamp(this.turn * v * 0.022, -0.3, 0.3), 1 - Math.exp(-dt * 7));
    const stride = lerp(lerp(1.0, 1.45, smooth(0.4, 2, v)), 3.05, run), duty = lerp(0.62, 0.36, run);
    this.phase = (this.phase + (v / stride) * dt) % 1;
    const w = this.phase * TAU, breath = Math.sin(time * 1.5) * (1 - move);

    this.root.position.copy(this.position); this.root.rotation.y = this.yaw;
    this.root.updateMatrixWorld();
    const lean = 0.05 * move + run * 0.27 + push;
    const bob = move * (lerp(0.018, 0.05, run) * Math.cos(w * 2 + lerp(0.6, 2.2, run))) - lerp(0.025, 0.075, run) * move + breath * 0.004;
    const hip = V(Math.sin(w) * 0.022 * move * (1 - run * 0.5) - this.bank * 0.12, lerp(0.965, 0.93, run) + bob, -run * 0.03);
    const twist = Math.sin(w) * move * lerp(0.1, 0.2, run);
    this.hips.position.copy(hip); this.hips.rotation.set(lean * 0.35, twist, this.bank * 0.5 + Math.cos(w) * 0.03 * move, 'YXZ');

    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, p = (this.phase + i * 0.5) % 1, A = (stride * duty) / 2 * smooth(0, 0.9, v);
      const target = V(s * lerp(0.115, 0.06, run), 0, 0); let pitch = 0;
      if (p < duty) { // planted: moves back exactly as fast as the body moves forward
        const q = p / duty; target.z = lerp(A, -A, q); pitch = lerp(-0.28, 0, smooth(0, 0.2, q)) + smooth(0.6, 1, q) * lerp(0.55, 0.8, run);
        target.y = smooth(0.6, 1, q) * 0.06;
      } else {
        const q = (p - duty) / (1 - duty), e = q * q * (3 - 2 * q);
        target.z = lerp(-A, A, e); target.y = lerp(0.06, 0, q) + Math.sin(Math.PI * Math.pow(q, 0.8)) * lerp(0.09, 0.36, run);
        pitch = lerp(lerp(0.55, 0.95, run), -0.28, smooth(0.1, 0.9, q));
      }
      target.z = target.z * move + (1 - move) * s * 0.09 + run * 0.02; target.y *= move; pitch *= move;
      const world = this.root.localToWorld(target.clone());
      target.y += clamp(height(world.x, world.z) - this.position.y, -0.3, 0.35) + 0.085;
      const top = V(s * 0.085, -0.03, 0).applyEuler(this.hips.rotation).add(hip);
      const knee = joint(top, target, 0.45, 0.45, V(s * 0.16, 0, 1), V());
      this.#lay(this.thigh[i], top, knee); this.#lay(this.shin[i], knee, target);
      this.foot[i].position.copy(target); this.foot[i].rotation.set(pitch, s * 0.12, 0, 'YXZ');
    }

    const chest = V(0, 0.15, 0).applyEuler(this.hips.rotation).add(hip);
    this.chest.position.copy(chest);
    this.chest.rotation.set(lean + breath * 0.012, -twist * 1.25, this.bank * 0.9, 'YXZ');
    this.head.position.copy(V(0, 0.5, 0.012).applyEuler(this.chest.rotation).add(chest));
    this.look = lerp(this.look ?? 0, clamp(this.turn * 0.14, -0.6, 0.6), 1 - Math.exp(-dt * 6));
    this.head.rotation.set(0.06 + lean * 0.35 + breath * 0.01, this.look, this.bank * 0.3, 'YXZ');

    this.hips.updateMatrix();
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, swing = Math.sin(w) * move;
      const shoulder = V(s * 0.215, 0.34, 0).applyEuler(this.chest.rotation).add(chest);
      let hand;
      if (i === 0) hand = V(0.255, 0.27, 0.36).applyMatrix4(this.hips.matrix); // left hand rests on the sword
      else hand = V(-0.29 + run * 0.06, lerp(0.86, 1.02, run) + Math.abs(swing) * lerp(0.02, 0.1, run), 0.05 + swing * lerp(0.2, 0.36, run) + run * 0.08).add(V(0, bob, lean * 0.3));
      const elbow = joint(shoulder, hand, 0.29, 0.31, V(s * 0.75, -0.2, -1), V());
      this.#lay(this.upper[i], shoulder, elbow); this.#lay(this.fore[i], elbow, hand);
    }

    this.root.updateMatrixWorld(true);
    const at = (i, m, x, y, z) => m.localToWorld(this.balls[i].c.set(x, y, z));
    at(0, this.head, 0, 0.08, 0); at(1, this.chest, 0, 0.27, 0.05); at(2, this.hips, 0, 0.05, 0.03); at(3, this.thigh[0], 0, 0.36, 0); at(4, this.thigh[1], 0, 0.36, 0);
    this.balls[3].r = this.balls[4].r = 0.19;
    this.cloak.update(dt, wind, this.balls, this.position.y);
    for (const t of this.tails) t.update(dt, wind, this.balls, this.position.y);
  }
}
