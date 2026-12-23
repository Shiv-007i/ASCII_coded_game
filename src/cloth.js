import * as THREE from 'three';
import { clamp, lerp } from './kit.js';
import { makeSurface, surface } from './surface.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let H = 1 / 90, care = 1; // fixed step, so cloth behaves the same at any frame rate
// For slow processors: bigger steps and half the corrections. A little looser, and less than half the work.
export function simpleCloth() { H = 1 / 60; care = 0.5; }
const t0 = V(), t1 = V(), t2 = V();

function sheetMesh(geometry, count, color, id, pattern, own, skin = surface) {
  const colors = new Float32Array(count * 3), mats = new Float32Array(count * 3), c = new THREE.Color();
  for (let i = 0; i < count; i++) { c.set(color).toArray(colors, i * 3); mats[i * 3] = id; }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  const mesh = new THREE.Mesh(geometry, pattern ? makeSurface(pattern, own) : skin);
  mesh.frustumCulled = false; mesh.layers.enable(2);
  return mesh;
}

// Cloth is most of the work the processor does, so these inner loops are plain numbers: no vectors, nothing to clean up.
// What cloth bumps into: capsules { a, b, r } and the hat brim { c, n, R } (cloth stays below it).
const walls = new Float64Array(8 * 16); let wallCount = 0;
function measure(bodies, pad) {
  wallCount = bodies.length; let k = 0;
  for (const { a, b, r } of bodies) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z; walls[k++] = a.x; walls[k++] = a.y; walls[k++] = a.z; walls[k++] = x; walls[k++] = y; walls[k++] = z; walls[k++] = 1 / (x * x + y * y + z * z || 1); walls[k++] = r + pad; }
}
function keepOut(p, brim) {
  let px = p.x, py = p.y, pz = p.z;
  for (let i = 0, k = 0; i < wallCount; i++, k += 8) {
    let x = px - walls[k], y = py - walls[k + 1], z = pz - walls[k + 2]; const bx = walls[k + 3], by = walls[k + 4], bz = walls[k + 5];
    let u = (x * bx + y * by + z * bz) * walls[k + 6]; u = u < 0 ? 0 : u > 1 ? 1 : u;
    x -= bx * u; y -= by * u; z -= bz * u;
    const r = walls[k + 7], d2 = x * x + y * y + z * z;
    if (d2 < r * r) { const d = Math.sqrt(d2), f = (r - d) / (d || 1); px += x * f; py += y * f; pz += z * f; }
  }
  if (brim) {
    const { c, n } = brim; let x = px - c.x, y = py - c.y, z = pz - c.z; const up = x * n.x + y * n.y + z * n.z;
    if (up > -0.05 && up < 0.22) { x -= n.x * up; y -= n.y * up; z -= n.z * up; if (x * x + y * y + z * z < brim.R * brim.R) { const f = -0.05 - up; px += n.x * f; py += n.y * f; pz += n.z * f; } }
  }
  p.x = px; p.y = py; p.z = pz;
}

// The same result as computeVertexNormals(), several times faster.
function dress(geometry) {
  const p = geometry.attributes.position.array, index = geometry.index.array, normal = geometry.attributes.normal ?? geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length), 3)).attributes.normal, n = normal.array;
  n.fill(0);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, x = p[c] - p[b], y = p[c + 1] - p[b + 1], z = p[c + 2] - p[b + 2], u = p[a] - p[b], v = p[a + 1] - p[b + 1], w = p[a + 2] - p[b + 2];
    const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) { const l = 1 / (Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1); n[i] *= l; n[i + 1] *= l; n[i + 2] *= l; }
  normal.needsUpdate = true;
}

// A hanging sheet: cloak and scarf tails.
export class Sheet {
  constructor({ cols, rows, width, flare = 1, length, color, id, pin, drag = 0.985, lift = 1, gravity = 9, flutter = 0.45, pad = 0.015, stiff = 5, float = 0, pattern, own, skin }) {
    Object.assign(this, { cols, rows, pin, drag, lift, gravity, flutter, pad, stiff, float }); // float: slow air rising around him
    const n = cols * rows, w = (r) => (width * lerp(1, flare, r / (rows - 1))) / (cols - 1), dy = length / (rows - 1);
    this.p = Array.from({ length: n }, () => V()); this.o = Array.from({ length: n }, () => V());
    this.links = [];
    const tie = (a, b, len, k) => this.links.push(a, b, len, k);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c + 1 < cols) tie(i, i + 1, w(r), 1);
      if (r + 1 < rows) tie(i, i + cols, dy, 1);
      if (c + 1 < cols && r + 1 < rows) { tie(i, i + cols + 1, Math.hypot(dy, w(r)), 0.7); tie(i + 1, i + cols, Math.hypot(dy, w(r)), 0.7); }
      if (r + 2 < rows) tie(i, i + cols * 2, dy * 1.96, 0.25); // resists sharp folds
      if (c + 2 < cols) tie(i, i + 2, w(r) * 1.94, 0.25);
    }
    this.links = new Float64Array(this.links);
    const g = new THREE.PlaneGeometry(1, 1, cols - 1, rows - 1);
    this.mesh = sheetMesh(g, n, color, id, pattern, own, skin);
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
    const links = this.links, stiff = Math.ceil(this.stiff * care); measure(bodies, this.pad);
    while (this.spare >= H) {
      this.spare -= H; this.age += H;
      for (let i = cols; i < p.length; i++) {
        const r = Math.floor(i / cols) / (rows - 1), c = (i % cols) / (cols - 1) - 0.5;
        t0.subVectors(p[i], o[i]).multiplyScalar(this.drag);
        const fast = t0.length(); if (fast > 0.28) t0.multiplyScalar(0.28 / fast);
        // A travelling ripple, running down the cloth and a little across it.
        const wave = Math.sin(this.age * 8.5 - r * 6.5 + c * 2.2) * 0.34 + Math.sin(this.age * 5.1 - r * 3.6 - c * 1.5) * 0.3, k = H * H * this.lift;
        t0.x += (wind.x - wind.z * wave) * k * (0.5 + r * 0.7); t0.z += (wind.z + wind.x * wave) * k * (0.5 + r * 0.7);
        t0.y += (wave * force * this.flutter * this.lift - this.gravity + this.float * r * (0.6 + 0.4 * Math.sin(this.age * 1.7 + c * 3.1 - r * 2.2))) * H * H;
        o[i].copy(p[i]); p[i].add(t0);
      }
      for (let c = 0; c < cols; c++) this.pin(c, p[c]);
      for (let n = 0; n < stiff; n++) {
        for (let q = 0; q < links.length; q += 4) {
          const a = links[q], b = links[q + 1], A = p[a], B = p[b], x = B.x - A.x, y = B.y - A.y, z = B.z - A.z;
          if (b < cols) continue; // both are pinned: b always comes after a
          const L = Math.sqrt(x * x + y * y + z * z) || 1e-6, fix = (links[q + 3] * (L - links[q + 2])) / L * (a < cols ? 1 : 0.5);
          if (a >= cols) { A.x += x * fix; A.y += y * fix; A.z += z * fix; }
          B.x -= x * fix; B.y -= y * fix; B.z -= z * fix;
        }
        if (n % 2 === 0 || n === stiff - 1) for (let i = cols; i < p.length; i++) {
          keepOut(p[i], brim);
          if (front) { const past = t0.subVectors(p[i], front.c).dot(front.n); if (past > 0) p[i].addScaledVector(front.n, -past); }
          if (p[i].y < floor + 0.03) { p[i].y = floor + 0.03; o[i].lerp(p[i], 0.3); }
        }
      }
    }
    const pos = this.mesh.geometry.attributes.position;
    for (let i = 0; i < p.length; i++) pos.setXYZ(i, p[i].x, p[i].y, p[i].z);
    pos.needsUpdate = true;
    dress(this.mesh.geometry);
  }
}

// A wide soft tube around a bending limb: trouser legs and kimono sleeves.
// Every ring hangs on its own spring, looser towards the hem, so the cloth arrives late and swings past.
export class Tube {
  constructor({ rings = 11, sides = 18, radius, sag = 0, pleats = 0, loose = 0.1, color, inside = '#0f1118', id, pattern, own, skin }) {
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
    this.mesh = sheetMesh(g, n, color, id, pattern, own, skin);
    const col = g.attributes.color, dark = new THREE.Color(inside), base = new THREE.Color(color), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / sides), u = r / (rings - 1), fold = pleats ? 0.5 + 0.5 * Math.cos(((i % sides) / sides) * Math.PI * 2 * pleats) : 1;
      if (r === rings) c.copy(dark); else c.copy(base).multiplyScalar(lerp(1, 0.62 + 0.45 * fold, Math.min(1, u * 1.5)));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    this.cos = Array.from({ length: sides }, (_, s) => Math.cos((s / sides) * Math.PI * 2)); this.sin = Array.from({ length: sides }, (_, s) => Math.sin((s / sides) * Math.PI * 2));
    this.fold = Array.from({ length: sides }, (_, s) => Math.cos((s / sides) * Math.PI * 2 * pleats));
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
    const pos = this.mesh.geometry.attributes.position, out = pos.array, gale = Math.min(1, wind.length() * 0.12), along = V(), x = V(), y = V();
    for (let r = 0; r <= rings; r++) {
      const last = r === rings, i = last ? rings - 2 : r, u = i / (rings - 1);
      along.subVectors(at[Math.min(i + 1, rings - 1)], at[Math.max(i - 1, 0)]).normalize();
      if (this.pleats) along.lerp(t0.set(0, -1, 0), u * 0.45).normalize(); // hems hang level
      y.copy(front).addScaledVector(along, -front.dot(along)).normalize(); x.crossVectors(along, y);
      const R = this.radius(u) * (last ? 0.12 : 1);
      const { cos, sin } = this, o = at[i];
      for (let s = 0, k = r * sides * 3; s < sides; s++, k += 3) {
        const q = (s / sides) * Math.PI * 2, fold = this.pleats ? 1 + 0.075 * u * this.fold[s] + 0.035 * u * Math.sin(q * 2 + time * 7 - u * 4) * gale : 1 + 0.04 * u * Math.sin(q * 3 + time * 6);
        // Sleeves are deeper than wide: they hang below the arm.
        const deep = this.sag && sin[s] > 0 ? 1 + 0.55 * u * u : 1, a = cos[s] * R * fold, b = sin[s] * R * fold * deep;
        out[k] = o.x + x.x * a + y.x * b; out[k + 1] = o.y + x.y * a + y.y * b; out[k + 2] = o.z + x.z * a + y.z * b;
      }
    }
    pos.needsUpdate = true;
    dress(this.mesh.geometry);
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
