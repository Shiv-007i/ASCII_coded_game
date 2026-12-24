import * as THREE from 'three';
import { aim, ID, Kit, lerp, smooth } from '../kit.js';

// The one body all villagers share: thirty bones, one skin, clothes sewn as clothes: a wrapped robe, a sash with its knot, layered
// collars, sleeves that hang from the arm. Everything is one mesh and one draw call. folk.js decides who wears what.
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI, B = ID.BODY, sides = ['upper', 'fore', 'hand', 'index', 'indexTip', 'fingers', 'tips', 'thumb', 'sleeve', 'thigh', 'shin', 'foot'];
export const NAMES = ['hips', 'chest', 'head', 'tail', 'sash', ...sides.flatMap((n) => [`${n}0`, `${n}1`])], N = Object.fromEntries(NAMES.map((n, i) => [n, i]));
export const HIP = 0.965, ARM = [0.205, 1.45], UPPER = 0.285, FORE = 0.262, LEG = 0.437;
const SMALL = { index: [0.004, 0.088, -0.003, 0.028], fingers: [0, 0.09, -0.003, -0.012], thumb: [0, 0.03, 0.012, 0.034] }; // where fingers begin, seen from the wrist: _, along, towards the palm, towards the thumb

// ---- while the clothes are sewn on he stands with his arms stretched out ----
function pose(fall = 0) { // fall: how far the arms hang down, in radians
  const at = {}, o = new THREE.Object3D(), put = (name, a, b, front) => { aim(o, a, b, front); o.updateMatrix(); at[name] = o.matrix.clone(); }, up = V(0, 0, 1), down = V(0, -1, 0);
  at.hips = new THREE.Matrix4().makeTranslation(0, HIP, 0); at.chest = new THREE.Matrix4().makeTranslation(0, HIP + 0.15, 0); at.head = new THREE.Matrix4().makeTranslation(0, HIP + 0.603, 0.01);
  at.tail = new THREE.Matrix4().makeTranslation(0, HIP + 0.8, -0.115); at.sash = new THREE.Matrix4().makeTranslation(0, HIP + 0.16, -0.15);
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, [x, y] = ARM, e = x + UPPER, w = e + FORE, p = (q, dy = 0, z = 0) => { const r = q - x; return V(s * (x + r * Math.cos(fall) + dy * Math.sin(fall)), y - r * Math.sin(fall) + dy * Math.cos(fall), z); }, far = V(s * Math.cos(fall), -Math.sin(fall), 0), palm_ = V(-s * Math.sin(fall), -Math.cos(fall), 0);
    put(`upper${i}`, p(x), p(e), palm_); put(`fore${i}`, p(e), p(w), palm_); put(`hand${i}`, p(w), p(w + 0.1), palm_); put(`sleeve${i}`, p(e + 0.08), p(e + 0.08).add(fall ? V(-s * 0.35, -1, -0.25) : down), far);
    for (const [n, [, along, palm, side]] of Object.entries(SMALL)) { const a = p(w + along, -palm, side); put(n + i, a, n === 'thumb' ? a.clone().addScaledVector(far, 0.6).addScaledVector(palm_, 0.25).add(V(0, 0, 0.75)) : a.clone().add(far), palm_); }
    put(`indexTip${i}`, p(w + 0.13, 0.003, 0.028), p(w + 0.13, 0.003, 0.028).add(far), palm_); put(`tips${i}`, p(w + 0.132, 0.003, -0.012), p(w + 0.132, 0.003, -0.012).add(far), palm_);
    put(`thigh${i}`, V(s * 0.085, HIP - 0.03, 0), V(s * 0.085, HIP - 0.03 - LEG, 0), up); put(`shin${i}`, V(s * 0.085, HIP - 0.03 - LEG, 0), V(s * 0.085, 0.085, 0), up); at[`foot${i}`] = new THREE.Matrix4().makeTranslation(s * 0.085, 0.085, 0);
  }
  return at;
}
const BIND = pose(), REST = pose(0.95); // sewn like this, bound like that

// ---- the sewing box ----
export class Sewing {
  pos = []; nrm = []; col = []; mat = []; wear = []; si = []; sw = []; index = [];
  // geometry: anything. bone: a name, or (point) => [[name, weight], ...]. color: hex or (point) => THREE.Color. wear: [u, v, what, which] or a function of (point, uv).
  add(geometry, bone, { color = '#888', wear = [0, 0, 22, 0], at, shade } = {}) {
    let g = geometry; if (at) { g = g.clone(); g.applyMatrix4(at); } const base = this.pos.length / 3; if (g.index) for (const i of g.index.array) this.index.push(base + i); else for (let i = 0; i < g.attributes.position.count; i++) this.index.push(base + i);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, own = g.attributes.color, q = V(), c = new THREE.Color(), fixed = typeof color === 'string' ? new THREE.Color(color) : null;
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i); this.pos.push(q.x, q.y, q.z); this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      if (own) c.fromBufferAttribute(own, i); else c.copy(fixed ?? color(q)); if (shade) c.multiplyScalar(shade(q)); this.col.push(c.r, c.g, c.b); this.mat.push(B, 0, 0);
      const w = typeof wear === 'function' ? wear(q, uv ? [uv.getX(i), uv.getY(i)] : [0, 0]) : wear; this.wear.push(...w);
      const b = typeof bone === 'string' ? [[bone, 1]] : bone(q).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = b.reduce((s, x) => s + x[1], 0) || 1; for (let k = 0; k < 4; k++) { this.si.push(N[b[k]?.[0]] ?? 0); this.sw.push((b[k]?.[1] ?? 0) / sum); }
    }
    return this;
  }
  // Sewn with stretched arms, worn with hanging ones: the skin is bent half way down once and for all, so shoulders keep their shape.
  #relax() {
    const M = NAMES.map((n) => REST[n].clone().multiply(BIND[n].clone().invert())), v = V(), q = V(), a = V(), b = V(), R = M.map((m) => new THREE.Matrix3().setFromMatrix4(m));
    for (let i = 0; i < this.pos.length / 3; i++) { v.fromArray(this.pos, i * 3); q.fromArray(this.nrm, i * 3); a.set(0, 0, 0); b.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = this.sw[i * 4 + k]; if (!w) continue; const n = this.si[i * 4 + k]; a.addScaledVector(v.clone().applyMatrix4(M[n]), w); b.addScaledVector(q.clone().applyMatrix3(R[n]), w); } a.toArray(this.pos, i * 3); b.normalize().toArray(this.nrm, i * 3); }
  }
  // A small thing in the space of its bone (a hat, a brush in the hand).
  pin(geometry, bone, options = {}) { const { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, ...rest } = options, m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), Array.isArray(scale) ? V(...scale) : V(scale, scale, scale)); return this.add(geometry, bone, { ...rest, at: m.premultiply(BIND[bone]) }); }
  kit(kit, bone, m = new THREE.Matrix4()) { if (kit.parts.length) this.add(kit.build(), bone, { at: m.clone().premultiply(BIND[bone]) }); return this; }
  geometry(relax = true) { if (relax) this.#relax(); const g = new THREE.BufferGeometry(); g.setIndex(this.index); for (const [n, d, k] of [['position', this.pos, 3], ['normal', this.nrm, 3], ['color', this.col, 3], ['aMat', this.mat, 3], ['aWear', this.wear, 4], ['skinWeight', this.sw, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, k)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); return g; }
}

// How fine everything is: one number for all grids. The eye needs the outline, the shader does the rest.
let FINE = 0.7; const count = (n) => Math.max(2, Math.round(n * FINE));
export const fine = (k) => { FINE = k; };
// A surface over a grid: f(u, v) -> Vector3, both 0 to 1. The normals come from the surface itself.
export function sheet(nu, nv, f, flip = false) {
  if (nu > 6) nu = count(nu); if (nv > 6) nv = count(nv); const g = new THREE.BufferGeometry(), pos = [], uv = [], index = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
}
// A flat band along a path that lies on the body: collars, cords, sashes. out(p) says where outside is.
export function band(points, width, thick, out, n = 26) {
  const curve = new THREE.CatmullRomCurve3(points), T = V(), O = V(), S = V();
  return sheet(8, n, (u, v) => { const p = curve.getPoint(v); curve.getTangent(v, T); O.copy(out(p)).addScaledVector(T, -O.dot(T)).normalize(); O.copy(out(p)); O.addScaledVector(T, -O.dot(T)).normalize(); S.crossVectors(T, O); const a = u * PI * 2, c = Math.cos(a), s = Math.sin(a); return p.addScaledVector(S, Math.sign(c) * Math.abs(c) ** 0.45 * width / 2).addScaledVector(O, Math.sign(s) * Math.abs(s) ** 0.6 * thick / 2 + thick / 2); });
}
const profile = (list, y) => { let k = 0; while (k < list.length - 2 && y < list[k + 1][0]) k++; const a = list[k], b = list[k + 1], t = smooth(a[0], b[0], y); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
export const waist = (q) => { const w = smooth(1.02, 1.22, q.y); return [['hips', 1 - w], ['chest', w]]; };

// The outline of the trunk, clothes on: [height, half width, half depth], from the neck down.
const TRUNK = { woman: [[1.53, 0.062, 0.062], [1.505, 0.1, 0.082], [1.47, 0.168, 0.097], [1.42, 0.19, 0.113], [1.32, 0.172, 0.126], [1.2, 0.155, 0.122], [1.1, 0.15, 0.12], [1.0, 0.165, 0.13], [0.9, 0.178, 0.142]], man: [[1.54, 0.066, 0.066], [1.51, 0.115, 0.088], [1.475, 0.182, 0.104], [1.42, 0.209, 0.122], [1.32, 0.196, 0.133], [1.2, 0.174, 0.126], [1.1, 0.163, 0.122], [1.0, 0.168, 0.13], [0.9, 0.178, 0.14]] };
TRUNK.child = TRUNK.woman;
const oval = (rx, rz, a, power = 2.5) => { const s = Math.sin(a), c = Math.cos(a), k = (Math.abs(s) ** power + Math.abs(c) ** power) ** (-1 / power); return [s * k * rx, c * k * rz]; }; // rounder than an ellipse, as a wrapped body is

// L: a look from folk.js. Returns everything needed for one villager.
export function sew(L) {
  const S = new Sewing(), wide = L.wide ?? 1, trunk = TRUNK[L.kind], woman = L.kind === 'woman' && !L.plain, top = L.robe, mot = L.pattern ?? [19, 0], trim = L.under, collar = L.collar ?? L.belt;
  const at = (y, a, out = 0) => { const [rx, rz] = profile(trunk, y), [x, z] = oval(rx * wide + out, rz * wide + out, a); return V(x, y, z + (y > 1.44 ? (y - 1.44) * -0.12 : 0)); };
  const outward = (p) => V(p.x / 1.6, 0.12, p.z).normalize();

  // The neckline: open in front, high in the neck.
  const neckline = (a) => { const d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return d > 0.95 ? 1.53 : lerp(1.318, 1.53, (d / 0.95) ** 0.72); };
  // The upper robe. Folds gather where the sash holds it.
  S.add(sheet(44, 20, (u, v) => { const a = u * PI * 2, y = lerp(neckline(a), 0.98, v), gather = smooth(1.24, 1.08, y) * 0.004 * Math.sin(a * 11 + 2 * Math.sin(a * 3)); return at(y, a, gather); }, true), (q) => { const c = waist(q), arm = smooth(0.15, 0.215, Math.abs(q.x)) * smooth(1.32, 1.42, q.y) * 0.45, i = q.x > 0 ? 0 : 1; return [...c.map(([n, w]) => [n, w * (1 - arm)]), [`upper${i}`, arm]]; },
    { color: top, wear: (q, [u]) => [u * 1.05, q.y, ...mot], shade: (q) => 1 - 0.32 * smooth(1.2, 1.09, q.y) - 0.2 * smooth(1.47, 1.53, q.y) });
  // Collars: the white one of the undergarment, then the robe's own, left over right. They cross on the chest and vanish in the sash.
  const cross = (s, lift, width, color, wear, rise = 0) => { const over = s > 0, path = [V(s * 0.004, 1.545, -0.074), V(s * 0.05, 1.545, -0.05), V(s * 0.076, 1.53, 0.0), ...[0.78, 0.5, 0.25, 0.06].map((a) => at(neckline(a) + rise, s * a, -0.002)), ...(over ? [at(1.285 + rise, -s * 0.12, 0.001), at(1.2, -s * 0.36, 0.001), at(1.09, -s * 0.66, 0.001)] : [at(1.31 + rise, -s * 0.05, -0.003)])].map((p) => p.addScaledVector(outward(p), lift + (over ? 0.006 : 0))); S.add(band(path, width, 0.007, outward), waist, { color, wear: wear ?? ((q) => [q.x + q.z, q.y, 19, 0]), shade: (q) => 1 - 0.3 * smooth(1.24, 1.12, q.y) }); };
  for (const s of [-1, 1]) cross(s, 0.0112, 0.022, trim, null, 0.034); for (const s of [-1, 1]) cross(s, 0.0125, 0.05, collar, L.collarPattern ? (q) => [q.x + q.z, q.y, ...L.collarPattern] : null);
  // Skin in the opening, and the neck.
  S.add(sheet(20, 10, (u, v) => { const y = lerp(1.6, 1.4, v), a = u * PI * 2, r = lerp(0.0495, 0.068, smooth(1.55, 1.44, y)) * (woman ? 0.92 : L.kind === 'child' ? 0.86 : 1.08); const [x, z] = oval(r, r * 0.95, a, 2); return V(x, y, z + 0.006 + smooth(1.55, 1.42, y) * 0.018); }, true), (q) => { const w = smooth(1.53, 1.585, q.y); return [['chest', 1 - w], ['head', w]]; }, { color: L.skin, wear: [0, 0, 0, 0], shade: (q) => 1 - 0.25 * smooth(1.545, 1.585, q.y) });

  // ---- from the waist down ----
  const leg = (q, side) => { const hang = smooth(1.0, 0.62, q.y) * 0.88, low = smooth(0.64, 0.38, q.y), left = smooth(-0.6, 0.6, side ?? q.x / 0.13); return [['hips', 1 - hang], ...[['thigh', 1 - low * 0.75], ['shin', low * 0.75]].flatMap(([n, w]) => [[n + 0, left * hang * w], [n + 1, (1 - left) * hang * w]])]; };
  const hem = L.hem;
  if (L.hakama) for (const i of [0, 1]) { // wide pleated trousers
    const s = i ? -1 : 1; S.add(sheet(40, 16, (u, v) => { const y = lerp(1.04, 0.1, v), a = u * PI * 2, r = lerp(0.112, 0.176, v ** 0.8), front = smooth(-0.2, 0.7, Math.cos(a)), pleat = 0.017 * smooth(0.05, 0.4, v) * ((((a / PI + 1) * 6.5) % 1) - 0.5) * (0.35 + front), [x, z] = oval(r + pleat, r * 0.96 + pleat, a, 2.2); return V(x + s * lerp(0.062, 0.1, v), y, z); }, true), (q) => { const h = smooth(1.02, 0.86, q.y), k = smooth(0.62, 0.4, q.y); return [['hips', 1 - h], [`thigh${i}`, h * (1 - k)], [`shin${i}`, h * k]]; }, { color: L.hakama, wear: (q, [u, v]) => [u * 1.1, v * 0.95, ...(L.hakamaPattern ?? [5, 1])], shade: (q) => 1 - 0.3 * smooth(0.9, 1.03, q.y) - 0.18 * smooth(0.4, 0.1, q.y) });
  } else {
    // One long cloth wound once around, its end lying over its beginning: when he walks it opens there and shows the lining.
    const wrap = (y0, y1, grow, color, wear, lift, rows = 24) => S.add(sheet(52, rows, (u, v) => { const y = lerp(y0, y1, v), t = 1 - v, a = lerp(0.55, -0.62 - PI * 2, u), over = lerp(0.013, 0, u), flare = grow * smooth(0.95, 0.1, y), fold = 0.006 * smooth(0.85, 0.2, y) * (Math.sin(a * 7 + 1.3) + 0.6 * Math.sin(a * 13)), [rx, rz] = profile([...trunk, [0.6, 0.176, 0.148], [0.1, 0.168, 0.15]], y), [x, z] = oval((rx * wide + lift + over + flare + fold), (rz * wide + lift + over + flare * 1.05 + fold), a, 2.3); return V(x, y - 0.018 * smooth(0.5, 0, u) * smooth(0.5, 0.1, y) * 0 + t * 0, z); }), (q) => leg(q), { color, wear, shade: (q) => 1 - 0.34 * smooth(0.95, 1.05, q.y) - 0.16 * smooth(0.35, 0.05, q.y) });
    wrap(1.06, hem, woman ? 0.012 : 0.03, L.skirt ?? top, (q, [u, v]) => [u * 1.2, q.y, ...(L.skirtPattern ?? mot)], 0.002); wrap(hem + 0.05, hem - 0.018, woman ? 0.01 : 0.028, trim, (q, [u]) => [u, q.y, 19, 0], -0.006, 3);
    if (!woman) for (const i of [0, 1]) S.add(sheet(16, 12, (u, v) => { const y = lerp(0.62, 0.1, v), a = u * PI * 2, r = lerp(0.066, 0.043, v) * (1 + 0.22 * Math.sin(PI * smooth(0.55, 0.15, y))); return V((i ? -1 : 1) * 0.085 + Math.sin(a) * r, y, Math.cos(a) * r); }, true), (q) => { const k = smooth(0.56, 0.46, q.y); return [[`thigh${i}`, 1 - k], [`shin${i}`, k]]; }, { color: L.legs ?? '#3a4058', wear: (q) => [q.x + q.z, q.y, 19, 0] });
  }

  // ---- the sash ----
  const [low, high] = woman ? [1.02, 1.215] : [0.975, 1.055], sash = (y0, y1, out, color, wear, bulge = 0.004) => S.add(sheet(44, 8, (u, v) => { const y = lerp(y1, y0, v), e = 1 - Math.abs(v * 2 - 1) ** 6; return at(y, u * PI * 2, out * e + bulge * Math.sin(v * PI)); }, true), waist, { color, wear });
  sash(low, high, 0.014, L.belt, (q, [u]) => [u * 1.05, q.y, ...(L.beltPattern ?? [19, 0])]);
  if (woman) {
    sash(1.108, 1.128, 0.024, L.cord ?? trim, [0, 0, 19, 0]); sash(1.2, 1.232, 0.013, L.cord ?? trim, [0, 0, 19, 0], 0.008);
    S.pin(new THREE.SphereGeometry(0.017, 12, 8), 'chest', { color: L.clasp ?? '#e2b04a', pos: [0, 0.003, 0.142 * wide], scale: [1.5, 0.8, 0.5] });
    // The drum knot on her back: a pillow, a loop, two ears.
    S.pin(new THREE.CapsuleGeometry(0.052, 0.13, 6, 14), 'sash', { color: L.belt, pos: [0, 0.075, -0.012], rot: [0, 0, PI / 2], scale: [1, 1, 0.72], wear: (q) => [q.x, q.y, ...(L.beltPattern ?? [19, 0])] }); S.pin(sheet(18, 14, (u, v) => { const a = lerp(-0.5, 3.6, v); return V((u - 0.5) * 0.235 * (1 + 0.06 * Math.sin(v * PI)), 0.0 - Math.cos(a) * -0.085 - 0.02, -0.035 - Math.sin(a) * 0.052); }), 'sash', { color: L.belt, wear: (q) => [q.x, q.y + q.z, ...(L.beltPattern ?? [19, 0])], shade: (q) => 0.86 });
    for (const s of [-1, 1]) S.pin(sheet(6, 10, (u, v) => V(s * (0.095 + v * 0.05), 0.07 - v * 0.02 + (u - 0.5) * 0.07, -0.05 + 0.02 * Math.sin(v * 3))), 'sash', { color: L.belt, wear: (q) => [q.x, q.y, ...(L.beltPattern ?? [19, 0])], shade: () => 0.8 });
  } else for (const [x, y, len, r] of [[0.012, 0.0, 0.24, 0.12], [-0.02, 0.0, 0.19, -0.16]]) S.pin(sheet(5, 10, (u, v) => V((u - 0.5) * 0.034, -v * len, 0.006 * Math.sin(v * 5 + r * 9))), 'sash', { color: L.belt, pos: [x, y - 0.1, -0.006], rot: [0.12, 0, r], wear: (q) => [q.x, q.y, ...(L.beltPattern ?? [19, 0])] });
  if (!woman) S.pin(new THREE.SphereGeometry(0.03, 12, 8), 'sash', { color: L.belt, pos: [0, -0.1, -0.006], scale: [1.3, 0.9, 0.7], shade: () => 0.85 });

  // ---- sleeves and arms, stretched out sideways ----
  const drop = { woman: 0.4, man: 0.27, child: 0.24 }[L.kind] * (L.sleeve ?? 1), [ax, ay] = ARM, elbow = ax + UPPER, wrist = elbow + FORE, end = L.sleeve === 0 ? ax + 0.16 : wrist - 0.055;
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, along = (q) => { const x = Math.abs(q.x), f = smooth(elbow - 0.055, elbow + 0.055, x); return [1 - f, f]; };
    const hangs = (q) => { const [u, f] = along(q), h = smooth(0.05, 0.2, ay - q.y) * 0.9, c = smooth(ax + 0.03, ax - 0.05, Math.abs(q.x)) * 0.6; return [['chest', c * (1 - h)], [`upper${i}`, u * (1 - h) * (1 - c) + u * h * 0.35], [`fore${i}`, f * (1 - h) * (1 - c)], [`sleeve${i}`, h * (1 - u * 0.35)]]; };
    const cuff = (inner) => sheet(26, 16, (u, v) => { // around: over the arm, down the back, along the bottom, up the front
      const x = lerp(ax - 0.045, end, v), a = u * PI * 2, long = drop * smooth(ax - 0.03, ax + 0.17, x) * (1 - 0.16 * smooth(end - 0.09, end, x) ** 2) + 0.02, r = lerp(0.068, 0.064, v) * lerp(0.45, 1, smooth(ax - 0.05, ax + 0.11, x)) * (L.kind === 'child' ? 0.9 : 1) - inner, c = Math.cos(a), k = c > 0 ? c * r : 0, deep = c < 0 ? -(Math.abs(c) ** 0.7) * (long + r * 0.4 - inner) : 0, thin = lerp(r, 0.017, smooth(0, 0.7, -c)) + 0.005 * Math.sin(x * 26 + s) * smooth(0, 0.6, -c); return V(s * x, ay + k + deep - 0.03 * (1 - smooth(ax - 0.05, ax + 0.1, x)), Math.sin(a) * thin); }, (s > 0) !== inner > 0);
    if (L.sleeve !== 0) { S.add(cuff(0), hangs, { color: L.sleeveColor ?? top, wear: (q) => [q.x, q.y + Math.sign(q.z) * 0.01, ...(L.sleevePattern ?? mot)], shade: (q) => (1 - 0.16 * smooth(0.02, 0.12, ay - q.y) * smooth(0.3, 0.12, ay - q.y)) }); S.add(cuff(0.004), hangs, { color: L.lining ?? trim, wear: (q) => [q.x, q.y, 19, 0], shade: () => 0.62 }); }
    else S.add(sheet(18, 8, (u, v) => { const x = lerp(ax - 0.06, end, v), a = u * PI * 2, r = (lerp(0.068, 0.062, v) + 0.004 * Math.sin(x * 60)) * lerp(0.5, 1, smooth(ax - 0.05, ax + 0.1, x)); return V(s * x, ay + Math.cos(a) * r - 0.024 * (1 - smooth(ax - 0.05, ax + 0.1, x)), Math.sin(a) * r); }, s > 0), hangs, { color: top, wear: (q) => [q.x, q.y, ...mot], shade: (q) => 1 - 0.25 * smooth(end - 0.03, end, Math.abs(q.x)) }); // rolled up and tied back
    // The arm itself.
    const muscle = L.sleeve === 0 ? 1.12 : 0.92, slim = woman ? 0.86 : L.kind === 'child' ? 0.8 : 1; S.add(sheet(14, 18, (u, v) => { const x = lerp(L.sleeve === 0 ? ax + 0.02 : ax + 0.13, wrist + 0.04, v), a = u * PI * 2, t = (x - ax) / (UPPER + FORE), r = (0.044 - 0.018 * t + 0.007 * muscle * Math.sin(PI * smooth(0.02, 0.42, t)) + 0.006 * muscle * Math.sin(PI * smooth(0.48, 0.85, t))) * slim * lerp(1, 0.9, smooth(0.86, 0.98, t)); return V(s * x, ay + Math.cos(a) * r * lerp(0.94, 0.62, smooth(0.9, 1.05, t)), Math.sin(a) * r); }, s > 0), (q) => { const [u, f] = along(q), h = smooth(wrist - 0.035, wrist + 0.02, Math.abs(q.x)); return [[`upper${i}`, u], [`fore${i}`, f * (1 - h)], [`hand${i}`, f * h]]; }, { color: L.skin, wear: [0, 0, 0, 0] });
    hand(S, i, s, wrist, ay, L, slim);
  }

  // ---- feet: split socks in sandals ----
  for (const i of [0, 1]) { const n = `foot${i}`, s = i ? -1 : 1; S.pin(new THREE.CapsuleGeometry(0.037, 0.105, 6, 14), n, { color: L.sock ?? '#cfc6b4', pos: [0, -0.034, 0.04], rot: [PI / 2, 0, 0], scale: [1.02, 1, 0.82] }); S.pin(new THREE.SphereGeometry(0.018, 10, 8), n, { color: L.sock ?? '#cfc6b4', pos: [s * -0.018, -0.05, 0.125], scale: [1, 0.8, 1.5] }); S.pin(sheet(12, 6, (u, v) => { const a = u * PI * 2, y = -0.085 + v * 0.05; return V(0, y, 0).add(V(Math.sin(a) * 0.034, 0, Math.cos(a) * 0.036 - 0.004)); }, true), n, { color: L.sock ?? '#cfc6b4', pos: [0, 0.055, 0] });
    S.pin(new THREE.CylinderGeometry(0.05, 0.046, 0.02, 20), n, { color: '#6f4f30', pos: [0, -0.075, 0.045], scale: [0.95, 1, 2.45], wear: (q) => [q.x, q.z, 5, 3] }); S.pin(new THREE.TorusGeometry(0.036, 0.0065, 7, 14, PI), n, { color: L.strap ?? L.belt, pos: [0, -0.048, 0.07], rot: [0.55, 0, 0], scale: [1, 0.75, 1] }); }
  return { S, at, outward, waist, wrap: leg };
}

// Five fingers that can close: the first finger on its own, the other three together, the thumb across.
function hand(S, i, s, wrist, y, L, slim) {
  const skin = { color: L.skin, wear: [0, 0, 0, 0] }, glove = { ...skin, color: L.glove ?? L.skin }, k = 0.9 * slim ** 0.5 * 1.04, cap = (r, l, c = 7) => new THREE.CapsuleGeometry(r * k, l * k, 3, c), out = [0, 0, -s * PI / 2], place = (x, dy, z, rot = out, scale = 1) => new THREE.Matrix4().compose(V(s * (wrist + x), y + dy, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), Array.isArray(scale) ? V(...scale) : V(scale, scale, scale));
  if (FINE < 0.3) { S.add(new THREE.SphereGeometry(0.05, 7, 5), `hand${i}`, { ...glove, at: place(0.07, 0, 0.002, [0, 0, 0], [1.5, 0.42, 0.85]) }); return; } // too far to count fingers
  S.add(new THREE.SphereGeometry(0.045, 18, 12), `hand${i}`, { ...glove, at: place(0.052, 0, 0.004, [0, 0, 0], [1.12, 0.36, 0.9 * k]) }); S.add(new THREE.SphereGeometry(0.02, 12, 8), `hand${i}`, { ...glove, at: place(0.035, -0.008, 0.026, [0, s * 0.4, 0], [1.35, 0.75, 0.9]) }); S.add(new THREE.SphereGeometry(0.021, 12, 8), `hand${i}`, { ...glove, at: place(0.006, 0, 0, [0, 0, 0], [1.1, 0.72, 0.95]) });
  [[0.028, 0.044, 0.035, 'index', 'indexTip'], [0.0095, 0.049, 0.039, 'fingers', 'tips'], [-0.0085, 0.046, 0.037, 'fingers', 'tips'], [-0.0255, 0.036, 0.029, 'fingers', 'tips']].forEach(([z, a, b, first, second], f) => { const r = f === 3 ? 0.0074 : 0.0086, fan = (z - 0.001) * 1.6, x = 0.086 - Math.abs(f - 1.3) * 0.0035; for (const [from, len, n, thin] of [[0, a, first, 1], [a, b, second, 0.9]]) S.add(cap(r * thin, len - r), `${n}${i}`, { ...(n === first ? glove : skin), at: place(x + (from + len / 2) * k, 0.003, z * k + (from + len / 2) * fan * 0.5, [0, 0, -s * PI / 2]) }); S.add(new THREE.SphereGeometry(0.0056, 8, 6), `${second}${i}`, { color: L.nail ?? '#e9b8a4', wear: [0, 0, 0, 0], at: place(x + (a + b * 0.86) * k, 0.009, z * k + (a + b) * fan * 0.5, [0, 0, 0], [1.25, 0.4, 0.95]) }); });
  S.pin(cap(0.0112, 0.034), `thumb${i}`, { ...glove, pos: [0, 0.022, 0] }); S.pin(cap(0.0098, 0.022), `thumb${i}`, { ...skin, pos: [0, 0.055, 0.003], rot: [0.18, 0, 0] });
}

// ---- one hand for everybody: villagers, the hero, the bosses ----
const DIGITS = ['index', 'indexTip', 'fingers', 'tips', 'thumb'], PARENT = { index: 'hand', fingers: 'hand', thumb: 'hand', indexTip: 'index', tips: 'fingers' };
// The same hand for a fighter, whose skeleton (rig.js) has its own order. at: resting place of each bone, gets the new ones. n: name -> number.
export function handSkin(i, colours, at, n) {
  const S = new Sewing(), v = V(), q = V(); at[`hand${i}`] = at[`fore${i}`].clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.228, -0.026)); for (const d of DIGITS) at[d + i] = at[`hand${i}`].clone().multiply(BIND[`hand${i}`].clone().invert()).multiply(BIND[d + i]);
  hand(S, i, i ? -1 : 1, ARM[0] + UPPER + FORE, ARM[1], colours, 1.1); const g = S.geometry(false), p = g.attributes.position, m = g.attributes.normal, si = g.attributes.skinIndex;
  const to = at[`hand${i}`].clone().multiply(BIND[`hand${i}`].clone().invert()), turn = new THREE.Matrix3().setFromMatrix4(to);
  for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j).applyMatrix4(to); p.setXYZ(j, v.x, v.y, v.z); q.fromBufferAttribute(m, j).applyMatrix3(turn); m.setXYZ(j, q.x, q.y, q.z); si.setX(j, n[NAMES[si.getX(j)]]); }
  g.deleteAttribute('aWear'); return g.toNonIndexed();
}
export const HAND = ['hand', ...DIGITS];
// Hangs the fingers on the hand. by: name -> bone. at: resting places.
export function handBones(by, at, i, fore) {
  for (const d of [...(fore ? ['hand'] : []), ...DIGITS]) { const up = (d === 'hand' ? 'fore' : PARENT[d]) + i, b = by[d + i]; at[up].clone().invert().multiply(at[d + i]).decompose(b.position, b.quaternion, b.scale); b.rest = b.quaternion.clone(); by[up].add(b); }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler();
// curl: how far three fingers close, first: the first finger, thumb: 0 open to 1 across.
export function closeHand(rig, i, curl, first, thumb, t) {
  const turn = (b, x, z = 0) => b.quaternion.copy(b.rest).multiply(Q.setFromEuler(E.set(x, 0, z))), a = 0.04 * Math.sin(t * 1.7 + i * 2);
  turn(rig.fingers[i], curl * 0.82 + a); turn(rig.tips[i], curl * 1.02 + a); turn(rig.index[i], first * 0.8 - a); turn(rig.indexTip[i], first); turn(rig.thumb[i], thumb * 0.7, (i ? 1 : -1) * thumb * 0.55);
}
// Keeps a point out of a ball around the face: nobody reaches through his own head.
export function clear(p, face, r) { const d = V().subVectors(p, face), l = d.length(); if (l < r) p.copy(face).addScaledVector(l > 1e-3 ? d.divideScalar(l) : V(0, 0, 1), r); return p; }

// How people talk with their hands: where each hand goes (from the middle of the chest), which way the palm looks, how the fingers are.
const G = (r, l) => ({ r, l });
export const GESTURES = {
  offer: G([0.2, -0.13, 0.36, 'up', 0.25], null), both: G([0.24, -0.12, 0.31, 'up', 0.2], [0.24, -0.12, 0.31, 'up', 0.2]), heart: G([0.03, 0.1, 0.165, 'in', 0.3], null), count: G([0.16, 0.12, 0.3, 'side', 0.9, 0], null), think: G([0.05, 0.31, 0.2, 'in', 0.7, 0.2], [0.06, 0.0, 0.22, 'in', 0.5]), wave: G([0.3, 0.36, 0.2, 'out', 0.05], null), away: G([0.36, 0.02, 0.27, 'down', 0.15], null), press: G([0.06, -0.02, 0.25, 'in', 0.35], [0.06, -0.03, 0.25, 'in', 0.35]), small: G([0.17, -0.03, 0.3, 'side', 0.55], [0.15, -0.16, 0.26, 'in', 0.5]),
};
export const LIVELY = ['offer', 'both', 'count', 'away', 'small', 'heart'], QUIET = ['press', 'small', 'heart', 'think'];
export const PALM = (way, s) => ({ up: V(-s * 0.25, 0.95, -0.2), in: V(-s * 0.35, 0, -1), side: V(-s, 0.1, 0.1), out: V(0, 0.1, 1), down: V(0, -1, 0.15) }[way]);

// Bones as they are used while the game runs. Fingers hang on the hand, everything else is placed freely.
export function bones() {
  const list = NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }), by = Object.fromEntries(NAMES.map((n, i) => [n, list[i]])), roots = list.filter((b) => !/^(index|fingers|thumb|tips)/.test(b.name));
  for (const i of [0, 1]) handBones(by, REST, i);
  const rig = { bones: list, roots, skeleton: new THREE.Skeleton(list, NAMES.map((n) => REST[n].clone().invert())) }; for (const n of ['hips', 'chest', 'head', 'tail', 'sash']) rig[n] = by[n]; for (const n of sides) rig[n] = [by[`${n}0`], by[`${n}1`]]; return rig;
}
export { Kit };
