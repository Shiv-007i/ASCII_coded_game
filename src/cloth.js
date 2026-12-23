import * as THREE from 'three';
import { clamp, lerp } from './kit.js';
import { makeSurface, surface } from './surface.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const H = 1 / 90; // fixed step, so cloth behaves the same at any frame rate
const t0 = V(), t1 = V(), t2 = V();

function sheetMesh(geometry, count, color, id, pattern) {
  const colors = new Float32Array(count * 3), mats = new Float32Array(count * 3), c = new THREE.Color();
  for (let i = 0; i < count; i++) { c.set(color).toArray(colors, i * 3); mats[i * 3] = id; }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  const mesh = new THREE.Mesh(geometry, pattern ? makeSurface(pattern) : surface);
  mesh.frustumCulled = false; mesh.layers.enable(2);
  return mesh;
}

// What cloth bumps into: capsules { a, b, r } and the hat brim { c, n, R } (cloth stays below it).
function keepOut(p, bodies, brim, pad) {
  for (const b of bodies) {
    t1.subVectors(b.b, b.a); t2.subVectors(p, b.a);
    const u = clamp(t2.dot(t1) / (t1.lengthSq() || 1));
    t2.addScaledVector(t1, -u);
    const d = t2.length(), r = b.r + pad;
    if (d < r) p.addScaledVector(t2, (r - d) / (d || 1));
  }
  if (brim) {
    t2.subVectors(p, brim.c); const up = t2.dot(brim.n);
    if (up > -0.05 && up < 0.22 && t2.addScaledVector(brim.n, -up).length() < brim.R) p.addScaledVector(brim.n, -0.05 - up);
  }
}

// A hanging sheet: cloak and scarf tails.
export class Sheet {
  constructor({ cols, rows, width, flare = 1, length, color, id, pin, drag = 0.985, lift = 1, gravity = 9, flutter = 0.45, pad = 0.015, stiff = 5, pattern }) {
    Object.assign(this, { cols, rows, pin, drag, lift, gravity, flutter, pad, stiff });
    const n = cols * rows, w = (r) => (width * lerp(1, flare, r / (rows - 1))) / (cols - 1), dy = length / (rows - 1);
    this.p = Array.from({ length: n }, () => V()); this.o = Array.from({ length: n }, () => V());
    this.links = [];
    const tie = (a, b, len, k) => this.links.push([a, b, len, k]);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c + 1 < cols) tie(i, i + 1, w(r), 1);
      if (r + 1 < rows) tie(i, i + cols, dy, 1);
      if (c + 1 < cols && r + 1 < rows) { tie(i, i + cols + 1, Math.hypot(dy, w(r)), 0.7); tie(i + 1, i + cols, Math.hypot(dy, w(r)), 0.7); }
      if (r + 2 < rows) tie(i, i + cols * 2, dy * 1.96, 0.25); // resists sharp folds
      if (c + 2 < cols) tie(i, i + 2, w(r) * 1.94, 0.25);
    }
    const g = new THREE.PlaneGeometry(1, 1, cols - 1, rows - 1);
    this.mesh = sheetMesh(g, n, color, id, pattern);
    this.fresh = true; this.spare = 0; this.age = Math.abs(length * 7.3);
  }

  // Sudden moves (a dash) carry the cloth along, so it streams instead of tearing.
  carry(d) { for (let i = this.cols; i < this.p.length; i++) { this.p[i].add(d); this.o[i].add(d); } }

  // front: { c, n }, an optional wall across his chest. Cloth that swings round in a spin may not stay there.
  update(dt, wind, bodies, brim, floor, front) {
    const { p, o, cols, rows } = this, force = wind.length();
    if (this.fresh) {
      for (let i = 0; i < p.length; i++) { this.pin(i % cols, t0); p[i].copy(t0).y -= Math.floor(i / cols) * 0.08; o[i].copy(p[i]); }
      this.fresh = false;
    }
    this.spare = Math.min(this.spare + dt, 0.07);
    while (this.spare >= H) {
      this.spare -= H; this.age += H;
      for (let i = cols; i < p.length; i++) {
        const r = Math.floor(i / cols) / (rows - 1), c = (i % cols) / (cols - 1) - 0.5;
        t0.subVectors(p[i], o[i]).multiplyScalar(this.drag);
        const fast = t0.length(); if (fast > 0.28) t0.multiplyScalar(0.28 / fast);
        // A travelling ripple, running down the cloth and a little across it.
        const wave = Math.sin(this.age * 8.5 - r * 6.5 + c * 2.2) * 0.34 + Math.sin(this.age * 5.1 - r * 3.6 - c * 1.5) * 0.3, k = H * H * this.lift;
        t0.x += (wind.x - wind.z * wave) * k * (0.5 + r * 0.7); t0.z += (wind.z + wind.x * wave) * k * (0.5 + r * 0.7);
        t0.y += (wave * force * this.flutter * this.lift - this.gravity) * H * H;
        o[i].copy(p[i]); p[i].add(t0);
      }
      for (let c = 0; c < cols; c++) this.pin(c, p[c]);
      for (let n = 0; n < this.stiff; n++) {
        for (const [a, b, len, k] of this.links) {
          t0.subVectors(p[b], p[a]);
          const L = t0.length() || 1e-6, wa = a < cols ? 0 : 1, wb = b < cols ? 0 : 1;
          if (!(wa + wb)) continue;
          const fix = (k * (L - len)) / L / (wa + wb);
          p[a].addScaledVector(t0, fix * wa); p[b].addScaledVector(t0, -fix * wb);
        }
        if (n % 2 === 0 || n === this.stiff - 1) for (let i = cols; i < p.length; i++) {
          keepOut(p[i], bodies, brim, this.pad);
          if (front) { const past = t0.subVectors(p[i], front.c).dot(front.n); if (past > 0) p[i].addScaledVector(front.n, -past); }
          if (p[i].y < floor + 0.03) { p[i].y = floor + 0.03; o[i].lerp(p[i], 0.3); }
        }
      }
    }
    const pos = this.mesh.geometry.attributes.position;
    for (let i = 0; i < p.length; i++) pos.setXYZ(i, p[i].x, p[i].y, p[i].z);
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// A wide soft tube around a bending limb: trouser legs and kimono sleeves.
// Every ring hangs on its own spring, looser towards the hem, so the cloth arrives late and swings past.
export class Tube {
  constructor({ rings = 11, sides = 18, radius, sag = 0, pleats = 0, loose = 0.1, color, inside = '#0f1118', id, pattern }) {
    Object.assign(this, { rings, sides, radius, sag, loose, pleats });
    const n = (rings + 1) * sides, index = [];
    for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
      const a = r * sides + s, b = r * sides + ((s + 1) % sides);
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setIndex(index);
    // Wraps twice around the limb, and there and back, so the seam never shows.
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const r = Math.floor(i / sides), u = (i % sides) / sides; uv[i * 2] = 1 - Math.abs(u * 2 - 1); uv[i * 2 + 1] = 1 - Math.min(1, r / (rings - 1)); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.mesh = sheetMesh(g, n, color, id, pattern);
    const col = g.attributes.color, dark = new THREE.Color(inside), base = new THREE.Color(color), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / sides), u = r / (rings - 1), fold = pleats ? 0.5 + 0.5 * Math.cos(((i % sides) / sides) * Math.PI * 2 * pleats) : 1;
      if (r === rings) c.copy(dark); else c.copy(base).multiplyScalar(lerp(1, 0.62 + 0.45 * fold, Math.min(1, u * 1.5)));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    this.at = Array.from({ length: rings }, () => V()); this.v = Array.from({ length: rings }, () => V());
    this.fresh = true; this.spare = 0;
  }

  carry(d) { for (const p of this.at) p.add(d); }

  // a, b, c: the limb's three joints in world space. front: which way the folds face.
  update(dt, a, b, c, front, wind, time) {
    const { rings, sides, at, v } = this, bend = V().copy(b).multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(c, -0.5);
    // Between a soft curve and the true bend of the joint, so knees still look like knees.
    const crisp = V();
    const line = (u, out) => { crisp.copy(u < 0.5 ? a : b).lerp(u < 0.5 ? b : c, u < 0.5 ? u * 2 : u * 2 - 1); return out.copy(a).multiplyScalar((1 - u) ** 2).addScaledVector(bend, 2 * u * (1 - u)).addScaledVector(c, u * u).lerp(crisp, 0.6); };
    const goal = V(), pull = V();
    this.spare = this.fresh ? H : Math.min(this.spare + dt, 0.07);
    for (; this.spare >= H; this.spare -= H) for (let r = 0; r < rings; r++) {
      const u = r / (rings - 1); line(u, goal); goal.y -= this.sag * u * u;
      if (this.fresh || r === 0) { at[r].copy(goal); v[r].set(0, 0, 0); continue; }
      const k = lerp(1500, 210, u), damp = lerp(48, 13, u);
      pull.subVectors(goal, at[r]).multiplyScalar(k).addScaledVector(v[r], -damp).addScaledVector(wind, u * 1.3 * (1 + 0.5 * Math.sin(time * 9 - u * 5)));
      v[r].addScaledVector(pull, H); at[r].addScaledVector(v[r], H);
      pull.subVectors(at[r], goal); const far = pull.length(), max = this.loose * u + 0.004;
      if (far > max) { at[r].copy(goal).addScaledVector(pull, max / far); v[r].multiplyScalar(0.8); } // the limb stays inside
    }
    this.fresh = false;
    const pos = this.mesh.geometry.attributes.position, along = V(), x = V(), y = V();
    for (let r = 0; r <= rings; r++) {
      const last = r === rings, i = last ? rings - 2 : r, u = i / (rings - 1);
      along.subVectors(at[Math.min(i + 1, rings - 1)], at[Math.max(i - 1, 0)]).normalize();
      if (this.pleats) along.lerp(t0.set(0, -1, 0), u * 0.45).normalize(); // hems hang level
      y.copy(front).addScaledVector(along, -front.dot(along)).normalize(); x.crossVectors(along, y);
      const R = this.radius(u) * (last ? 0.12 : 1);
      for (let s = 0; s < sides; s++) {
        const q = (s / sides) * Math.PI * 2, fold = this.pleats ? 1 + 0.075 * u * Math.cos(q * this.pleats) + 0.035 * u * Math.sin(q * 2 + time * 7 - u * 4) * Math.min(1, wind.length() * 0.12) : 1 + 0.04 * u * Math.sin(q * 3 + time * 6);
        // Sleeves are deeper than wide: they hang below the arm.
        const deep = this.sag ? (Math.sin(q) > 0 ? 1 + 0.55 * u * u : 1) : 1;
        const p = t1.copy(at[i]).addScaledVector(x, Math.cos(q) * R * fold).addScaledVector(y, Math.sin(q) * R * fold * deep);
        pos.setXYZ(r * sides + s, p.x, p.y, p.z);
      }
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// A damped spring for things that hang and wobble: hat, scabbards.
export class Spring {
  constructor(stiffness, damping, limit) { Object.assign(this, { stiffness, damping, limit, x: 0, v: 0 }); }
  update(dt, push, goal = 0) {
    for (let left = Math.min(dt, 0.07); left > 0; left -= H) {
      const h = Math.min(left, H);
      this.v += ((goal - this.x) * this.stiffness - this.v * this.damping + push) * h;
      this.x += this.v * h;
      if (Math.abs(this.x) > this.limit) { this.x = Math.sign(this.x) * this.limit; this.v *= -0.3; }
    }
    return this.x;
  }
}
