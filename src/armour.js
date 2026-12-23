import * as THREE from 'three';
import { frostArmour } from './frost.js';
import { ID, Kit, clamp, lerp, rng } from './kit.js';

const UP = new THREE.Vector3(0, 1, 0), B = ID.BODY, S = ID.SCARF, PI = Math.PI;
const K = () => new Kit();
const sph = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const cyl = (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s);
const tor = (r, tr, rs = 5, ts = 14, a = PI * 2) => new THREE.TorusGeometry(r, tr, rs, ts, a);
const cap = (r, l, cs = 1, rs = 6) => new THREE.CapsuleGeometry(r, l, cs, rs);
const oct = (r) => new THREE.OctahedronGeometry(r, 0);
const ext = (sh, depth, seg = 10, ctr = false) => {
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: seg });
  return ctr ? g.translate(0, 0, -depth * 0.5) : g;
};
const lathe = (pts, seg = 16) =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)), seg);

// Curved, bevelled plate with separate front, back and chamfer rim vertex ranges.
// Local +z faces outward, +x is left, +y is up.
function curvedPlate({
  r, rTop = r, arc, arcTop = arc, h, t = 0.012, depth = 1, curveY = 0,
  arch = 0, archTop = 0, tip = 0, skew = 0, a0 = 0, segA = 6, segH = 2, bevel = 0.36,
}) {
  const pos = [], idx = [];
  const push = (v) => (pos.push(v[0], v[1], v[2]), pos.length / 3 - 1);
  const wRef = Math.max(0.01, Math.max(arc, arcTop) * Math.max(r, rTop));
  const bm = Math.min(t * bevel, wRef * 0.16, h * 0.16);
  const iu = clamp(bm / wRef, 0.02, 0.28), iv = clamp(bm / h, 0.02, 0.28);

  const pt = (u, v, off) => {
    const cu = u * 2 - 1, cv = v * 2 - 1;
    const span = Math.max(0.01, lerp(arc, arcTop, v));
    const taper = tip ? lerp(clamp(tip, 0.12, 1), 1, Math.pow(v, 0.68)) : 1;
    const a = a0 + cu * span * 0.5 * taper + skew * (v - 0.5);
    const rad = Math.max(0.004, lerp(r, rTop, v) + curveY * (1 - cv * cv) + off);
    const edge = 1 - cu * cu;
    const y = cv * h * 0.5 + (v < 0.5 ? arch * (1 - v * 2) * edge : 0) + (v > 0.5 ? archTop * (v * 2 - 1) * edge : 0);
    return [Math.sin(a) * rad, y, Math.cos(a) * rad * depth];
  };

  const front = [], back = [], fIdx = [], bIdx = [];
  for (let j = 0; j <= segH; j++) {
    const v = j / segH, vf = lerp(iv, 1 - iv, v);
    const fr = [], br = [], fi = [], bi = [];
    for (let i = 0; i <= segA; i++) {
      const u = i / segA, uf = lerp(iu, 1 - iu, u);
      const fv = pt(uf, vf, t * 0.5), bv = pt(u, v, -t * 0.5);
      fr.push(fv); br.push(bv); fi.push(push(fv)); bi.push(push(bv));
    }
    front.push(fr); back.push(br); fIdx.push(fi); bIdx.push(bi);
  }
  for (let j = 0; j < segH; j++) for (let i = 0; i < segA; i++) {
    idx.push(fIdx[j][i], fIdx[j][i + 1], fIdx[j + 1][i + 1], fIdx[j][i], fIdx[j + 1][i + 1], fIdx[j + 1][i]);
    idx.push(bIdx[j][i], bIdx[j + 1][i + 1], bIdx[j][i + 1], bIdx[j][i], bIdx[j + 1][i], bIdx[j + 1][i + 1]);
  }
  // Rim strips duplicate boundary vertices so side bevels stay crisp against curved faces.
  const rim = (list) => {
    const bi = list.map(([i, j]) => push(back[j][i])), fi = list.map(([i, j]) => push(front[j][i]));
    for (let k = 0; k < list.length - 1; k++) idx.push(bi[k], bi[k + 1], fi[k + 1], bi[k], fi[k + 1], fi[k]);
  };
  const range = (n, fn) => Array.from({ length: n + 1 }, (_, k) => fn(k));
  rim(range(segA, (i) => [i, 0]));
  rim(range(segH, (j) => [segA, j]));
  rim(range(segA, (i) => [segA - i, segH]));
  rim(range(segH, (j) => [0, segH - j]));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Pre-tilts a plate around local X before yawing around Y to avoid Euler-order surprises.
const tiltPlate = (cfg, tilt, flipZ = false) => {
  const g = curvedPlate(cfg);
  if (flipZ) g.rotateZ(PI);
  if (tilt) g.rotateX(tilt);
  return g;
};

// Closed crescent without self-crossing horn tips.
function crescent(R, r, dy, depth = 0.008, seg = 16) {
  const yInt = clamp((R * R - r * r + dy * dy) / (2 * dy), -R * 0.92, R * 0.92);
  const thO = Math.asin(clamp(yInt / R, -0.95, 0.95)), thI = Math.asin(clamp((yInt - dy) / r, -0.95, 0.95));
  const sh = new THREE.Shape();
  sh.absarc(0, 0, R, PI - thO, PI * 2 + thO, false);
  sh.absarc(0, dy, r, thI, PI - thI, true);
  return ext(sh, depth, seg, true).translate(0, R * 0.42, 0);
}

// Places a capsule spanning a -> b (used for fingers, cords and straps).
function addSeg(kit, a, b, r, opts) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), dist = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dist > 1e-4 ? d.normalize() : UP);
  const e = new THREE.Euler().setFromQuaternion(q);
  kit.add(cap(r, Math.max(0.002, dist - r * 1.4)), {
    ...opts, pos: [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5], rot: [e.x, e.y, e.z],
  });
}

// Articulated hand (~0.085m) curled around a sword grip passing through (0, 0.295, 0) along local x.
function addHand(kit, side, skin, palm) {
  const po = { color: palm, id: B }, so = { color: skin, id: B };
  kit.add(sph(0.036, 10, 8), { ...po, pos: [0, 0.273, -0.017], scale: [1.02, 0.92, 0.44] });
  kit.add(cyl(0.025, 0.028, 0.034, 8), { ...po, pos: [0, 0.244, -0.006], scale: [1.1, 1, 0.72] });
  for (const [fx, r, sc] of [[-side * 0.024, 0.0080, 0.98], [-side * 0.008, 0.0084, 1.04], [side * 0.009, 0.0079, 0.96], [side * 0.024, 0.0072, 0.86]]) {
    const k0 = [fx, 0.302, -0.018], k1 = [fx, 0.312 + 0.009 * sc, 0.014], k2 = [fx, 0.285 + (1 - sc) * 0.012, 0.024];
    addSeg(kit, k0, k1, r, po);
    addSeg(kit, k1, k2, r * 0.92, so);
  }
  const t0 = [-side * 0.031, 0.258, -0.008], t1 = [-side * 0.032, 0.274, 0.021], t2 = [-side * 0.010, 0.281, 0.030];
  addSeg(kit, t0, t1, 0.0088, po);
  addSeg(kit, t1, t2, 0.0080, so);
}

function addScarfCollar(chest, C, y0 = 0.455) {
  chest.add(tor(0.096, 0.044, 8, 18), { color: C.red, id: S, pos: [0, y0, 0], rot: [PI / 2 + 0.14, 0, 0], scale: [1.08, 1, 1.12] });
  chest.add(tor(0.086, 0.032, 7, 18), { color: C.deep, id: S, pos: [0, y0 + 0.046, 0.004], rot: [PI / 2 - 0.12, 0.08, 0], scale: [1.06, 1, 1.06] });
}

function addHeadBase(C, hairA, hairB, slim, hat) {
  const head = K(), r = rng(slim ? 41 : 17), sc = slim ? [0.85, 1.09, 0.94] : [0.88, 1.11, 0.96];
  head.add(lathe([[slim ? 0.052 : 0.060, -0.02], [slim ? 0.044 : 0.050, 0.05], [slim ? 0.046 : 0.052, 0.09]], 12), { color: C.skin, id: B, pos: [0, 0, -0.004] });
  head.add(sph(0.102, 12, 10), { color: C.skin, id: B, pos: [0, 0.10, 0.01], scale: sc });
  head.add(sph(0.108, 12, 9), { color: hairA, id: B, pos: [0, 0.120, -0.022], scale: [sc[0] + 0.06, 0.98, 0.94] });
  // Nape locks stay low so they clear both masks and hat/helm brims.
  const n = slim ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const a = PI + (i - (n - 1) * 0.5) * (slim ? 0.34 : 0.30), len = (slim ? 0.095 : 0.062) + r() * 0.028;
    head.add(cap(slim ? 0.015 : 0.018, len), {
      color: i % 2 ? hairB : hairA, id: B,
      pos: [Math.sin(a) * 0.092, 0.042 - len * 0.25, Math.cos(a) * 0.088 - 0.012], rot: [Math.cos(a) * -0.22, 0, Math.sin(a) * -0.14],
    });
  }
  if (!hat) head.add(cap(0.019, 0.075), { color: hairB, id: B, pos: [0, 0.145, -0.105], rot: [0.55, 0, 0] });
  return head;
}

// ---------- KAGE: The Ember Blade ----------
function buildKage(C, hasHat) {
  const lacA = '#181c28', lacB = '#23293a', gold = '#e0a838', bronze = '#a67628', iron = '#3e4454';
  const chest = K(), hips = K(), head = addHeadBase(C, '#151210', '#231e1b', false, hasHat);
  const lace = (k, pos, rot = [0, 0, 0], color = C.red) => k.add(oct(0.0085), { color, id: B, pos, rot, scale: [0.7, 1.35, 0.72] });

  // Torso kimono, crossed collar, shoulder straps and red scarf wrap.
  chest.add(lathe([[0.15, -0.04], [0.172, 0.12], [0.20, 0.28], [0.18, 0.38], [0.082, 0.45], [0.056, 0.50]], 18), { color: C.robe, id: B, scale: [1.06, 1, 0.76] });
  for (const s of [-1, 1]) {
    chest.add(sph(0.098, 10, 8), { color: C.robe, id: B, pos: [s * 0.195, 0.34, 0], scale: [1.08, 0.80, 0.94] });
    chest.add(curvedPlate({ r: 0.15, arc: 0.30, h: 0.23, t: 0.012, depth: 0.84, segA: 2, segH: 2 }), { color: C.under, id: B, pos: [s * 0.036, 0.34, 0.024], rot: [-0.22, s * 0.12, -s * 0.38] });
    chest.add(curvedPlate({ r: 0.095, arc: 0.34, h: 0.16, t: 0.015, segA: 3, segH: 2 }), { color: lacA, id: B, sway: 0.55, pos: [s * 0.105, 0.34, 0], rot: [-PI / 2, 0, s * 0.12], scale: [1, 1, 0.85] });
  }
  addScarfCollar(chest, C);

  // Do (cuirass): 5 curved horizontal bands front and back with gold rims and crimson lacing.
  [[0.046, 0.168, 0.178, 0.068, 2.66], [0.106, 0.179, 0.190, 0.068, 2.72], [0.166, 0.191, 0.203, 0.068, 2.78], [0.226, 0.204, 0.214, 0.066, 2.82], [0.284, 0.213, 0.203, 0.064, 2.68]].forEach(([y, rB, rT, h, arc], bi) => {
    const col = bi % 2 ? lacB : lacA, d = 0.76, step = bi * 0.003;
    for (const face of [0, PI]) {
      chest.add(curvedPlate({ r: rB + step, rTop: rT + step, arc, h, t: 0.013, depth: d, curveY: 0.005, segA: 7, segH: 1 }), { color: col, id: B, sway: 0.55, pos: [0, y, 0], rot: [0, face, 0], scale: [1.06, 1, 1] });
      chest.add(curvedPlate({ r: rB + step + 0.004, arc: arc + 0.02, h: 0.010, t: 0.011, depth: d, segA: 7, segH: 1, bevel: 0.2 }), { color: gold, id: B, sway: 1, pos: [0, y - h * 0.44, 0], rot: [0, face, 0], scale: [1.06, 1, 1] });
      const dots = face ? 4 : 5;
      for (let k = 0; k < dots; k++) {
        const a = lerp(-arc * 0.38, arc * 0.38, k / (dots - 1)) + face, rr = rT + step + 0.010;
        lace(chest, [Math.sin(a) * rr * 1.06, y + h * 0.24, Math.cos(a) * rr * d], [0, a, 0], bi % 2 ? C.deep : C.red);
      }
    }
  });
  chest.add(cyl(0.028, 0.030, 0.008, 12), { color: gold, id: B, sway: 1, pos: [0, 0.292, 0.174], rot: [PI / 2 - 0.14, 0, 0] });
  chest.add(oct(0.011), { color: '#ff641f', id: B, emissive: 1.3, pos: [0, 0.292, 0.180], scale: [0.85, 1.15, 0.65] });
  // Small gorget (nodowa) guarding the throat beneath the scarf.
  for (let i = 0; i < 2; i++) {
    const yy = 0.365 + i * 0.034, rr = 0.124 - i * 0.012;
    chest.add(tiltPlate({ r: rr, rTop: rr - 0.01, arc: 1.75 - i * 0.18, h: 0.038, t: 0.010, depth: 0.88, segA: 5, segH: 1 }, -0.30), { color: i ? lacB : lacA, id: B, sway: 0.55, pos: [0, yy, 0.044] });
    chest.add(tiltPlate({ r: rr + 0.004, arc: 1.76 - i * 0.18, h: 0.007, t: 0.010, depth: 0.88, segA: 5, segH: 1, bevel: 0.2 }, -0.30), { color: gold, id: B, sway: 1, pos: [0, yy - 0.016, 0.044] });
  }

  // Hips: hakama core, wide obi sash, tied back knot, hanging tassels and 5x3 kusazuri.
  hips.add(lathe([[0.19, -0.16], [0.182, 0], [0.156, 0.12], [0.148, 0.16]], 16), { color: C.hakama, id: B, scale: [1.05, 1, 0.84] });
  hips.add(lathe([[0.174, 0.045], [0.168, 0.10], [0.162, 0.155]], 18), { color: C.wrap, id: B, scale: [1.08, 1, 0.88] });
  for (const yy of [0.052, 0.148]) hips.add(tor(0.172, 0.008, 5, 22), { color: C.deep, id: B, pos: [0, yy, 0], rot: [PI / 2, 0, 0], scale: [1.09, 0.89, 1] });
  hips.add(cap(0.036, 0.055, 2, 8), { color: C.wrap, id: B, pos: [0, 0.112, -0.165], rot: [0, 0, PI / 2] });
  for (const s of [-1, 1]) {
    hips.add(cap(0.025, 0.095, 2, 7), { color: C.wrap, id: B, pos: [s * 0.068, 0.124, -0.164], rot: [0.18, s * -0.25, s * 1.18], scale: [0.85, 1, 0.55] });
    hips.add(cap(0.016, 0.12, 2, 6), { color: C.deep, id: B, pos: [s * 0.038, 0.022, -0.176], rot: [-0.14, 0, s * 0.24], scale: [1, 1, 0.5] });
    addSeg(hips, [0, 0.088, 0.156], [s * 0.042, 0.022, 0.194], 0.007, { color: C.red, id: S });
    addSeg(hips, [s * 0.042, 0.022, 0.194], [s * 0.054, -0.095, 0.222], 0.006, { color: C.red, id: S });
    hips.add(cyl(0.009, 0.009, 0.012, 7), { color: gold, id: B, sway: 1, pos: [s * 0.054, -0.10, 0.224] });
    hips.add(new THREE.ConeGeometry(0.016, 0.046, 7), { color: C.red, id: S, pos: [s * 0.056, -0.125, 0.230], rot: [-0.16, 0, 0] });
  }
  hips.add(sph(0.017, 8, 6), { color: gold, id: B, sway: 1, pos: [0, 0.088, 0.156], scale: [1.1, 0.9, 0.7] });

  // 5 skirt plates (kusazuri) of 3 rows each, radius matched to the elliptical pelvis.
  for (const ang of [0, 1.18, -1.18, 2.45, -2.45]) {
    const ell = Math.hypot(1.05 * Math.sin(ang), 0.84 * Math.cos(ang));
    for (let row = 0; row < 3; row++) {
      const yy = 0.022 - row * 0.070, rr = (0.194 + row * 0.017) * ell, arc = 0.78 + row * 0.07;
      hips.add(tiltPlate({ r: rr, rTop: rr - 0.006, arc, h: 0.072, t: 0.011, segA: 4, segH: 1 }, -0.18), { color: row % 2 ? lacB : lacA, id: B, sway: 0.55, pos: [0, yy, 0], rot: [0, ang, 0] });
      hips.add(tiltPlate({ r: rr + 0.005, arc: arc + 0.02, h: 0.009, t: 0.010, segA: 4, segH: 1, bevel: 0.2 }, -0.18), { color: gold, id: B, sway: 1, pos: [0, yy - 0.032, 0], rot: [0, ang, 0] });
      for (const ls of [-1, 1]) {
        const la = ang + ls * arc * 0.26, rl = rr + 0.007;
        lace(hips, [Math.sin(la) * rl, yy + 0.018, Math.cos(la) * rl], [0, la, 0]);
      }
    }
  }

  // Upper arms: sleeve + big rectangular sode (5 overlapping curved lamellae on both arms).
  const upper = [0, 1].map((i) => {
    const side = i === 0 ? 1 : -1, kit = K(), yaw = side * PI * 0.5, flare = 0.22;
    kit.add(lathe([[0.062, -0.02], [0.058, 0.14], [0.050, 0.29]], 12), { color: C.robe, id: B });
    kit.add(tor(0.050, 0.009, 5, 12), { color: C.wrap, id: B, pos: [0, 0.275, 0], rot: [PI / 2, 0, 0] });
    for (let k = 0; k < 5; k++) {
      const yy = 0.022 + k * 0.044, rr = 0.072 + k * 0.006, ox = 0.014 + k * 0.007, lr = rr + 0.008;
      kit.add(tiltPlate({ r: rr, rTop: rr - 0.004, arc: 1.88, h: 0.054, t: 0.011, depth: 0.92, segA: 5, segH: 1 }, flare), { color: k % 2 ? lacB : lacA, id: B, sway: 0.55, pos: [side * ox, yy, 0], rot: [0, yaw, 0] });
      kit.add(tiltPlate({ r: rr + 0.004, arc: 1.90, h: 0.008, t: 0.010, depth: 0.92, segA: 5, segH: 1, bevel: 0.2 }, flare), { color: gold, id: B, sway: 1, pos: [side * (ox + 0.005), yy + 0.024, 0], rot: [0, yaw, 0] });
      for (const ls of [-0.62, 0, 0.62]) lace(kit, [side * (ox + Math.cos(ls) * lr * 0.92 - 0.012 * Math.sin(flare)), yy - 0.012, -side * Math.sin(ls) * lr], [0, yaw, 0], k === 0 ? gold : C.red);
    }
    return kit;
  });

  // Forearms: wrapped sleeve, studded kote with 3 vertical splints, tekko and real hand.
  const fore = [0, 1].map((i) => {
    const side = i === 0 ? 1 : -1, kit = K();
    kit.add(lathe([[0.043, -0.01], [0.039, 0.12], [0.030, 0.255]], 12), { color: C.wrap, id: B });
    kit.add(curvedPlate({ r: 0.047, rTop: 0.045, arc: 1.9, h: 0.052, t: 0.010, segA: 5, segH: 1 }), { color: lacA, id: B, sway: 0.55, pos: [0, 0.022, 0], rot: [0, side * PI * 0.5, 0] });
    for (const sa of [-0.72, 0, 0.72]) {
      const a = side * PI * 0.5 + sa;
      kit.add(curvedPlate({ r: 0.046, rTop: 0.036, arc: 0.50, h: 0.175, t: 0.009, segA: 3, segH: 1 }), { color: lacB, id: B, sway: 0.55, pos: [0, 0.145, 0], rot: [0, a, 0] });
      for (let st = 0; st < 3; st++) {
        const sy = 0.088 + st * 0.056, sr = lerp(0.049, 0.041, st / 2);
        kit.add(oct(0.0055), { color: st === 1 ? gold : iron, id: B, sway: 0.9, pos: [Math.sin(a) * sr, sy, Math.cos(a) * sr] });
      }
    }
    for (const [by, br] of [[0.08, 0.044], [0.20, 0.036]]) kit.add(tor(br, 0.005, 4, 14), { color: bronze, id: B, sway: 0.85, pos: [0, by, 0], rot: [PI / 2, 0, 0] });
    kit.add(curvedPlate({ r: 0.034, rTop: 0.028, arc: 1.5, h: 0.052, t: 0.008, segA: 4, segH: 1 }), { color: lacA, id: B, sway: 0.55, pos: [0, 0.278, -0.004], rot: [0, PI, 0] });
    addHand(kit, side, C.skin, C.wrap);
    return kit;
  });

  // Thighs: inner hakama plus layered thigh guard bands.
  const thigh = [0, 1].map((i) => {
    const side = i === 0 ? 1 : -1, kit = K();
    kit.add(lathe([[0.090, 0], [0.080, 0.22], [0.066, 0.44]], 12), { color: C.hakama, id: B });
    for (let r = 0; r < 2; r++) {
      const yy = 0.27 + r * 0.085, rr = 0.080 - r * 0.006;
      kit.add(curvedPlate({ r: rr, rTop: rr - 0.004, arc: 1.9, h: 0.068, t: 0.010, segA: 5, segH: 1 }), { color: r ? lacB : lacA, id: B, sway: 0.55, pos: [0, yy, 0], rot: [0, side * 0.25, 0] });
      kit.add(tor(rr + 0.001, 0.005, 4, 14), { color: C.deep, id: B, pos: [0, yy, 0], rot: [PI / 2, 0, 0] });
    }
    return kit;
  });

  // Shins: wrapped gaiter, knee plate (tateage) and 5-splint suneate with gold buckles.
  const shin = [0, 1].map(() => {
    const kit = K();
    kit.add(lathe([[0.056, 0], [0.053, 0.20], [0.046, 0.34]], 12), { color: C.wrap, id: B });
    kit.add(lathe([[0.047, 0.33], [0.042, 0.455]], 12), { color: C.sock, id: B });
    kit.add(curvedPlate({ r: 0.066, rTop: 0.060, arc: 1.95, archTop: 0.022, h: 0.082, t: 0.012, segA: 5, segH: 1 }), { color: lacA, id: B, sway: 0.55, pos: [0, 0.032, 0] });
    kit.add(curvedPlate({ r: 0.070, arc: 1.95, h: 0.008, t: 0.010, segA: 5, segH: 1, bevel: 0.2 }), { color: gold, id: B, sway: 1, pos: [0, 0.068, 0] });
    lace(kit, [0, 0.034, 0.075]);
    for (let k = -2; k <= 2; k++) kit.add(curvedPlate({ r: 0.063, rTop: 0.050, arc: 0.42, h: 0.255, t: 0.010, segA: 2, segH: 1 }), { color: Math.abs(k) % 2 ? lacB : lacA, id: B, sway: 0.55, pos: [0, 0.215, 0], rot: [0, k * 0.54, 0] });
    for (const [sy, sr] of [[0.14, 0.063], [0.30, 0.054]]) {
      kit.add(tor(sr, 0.006, 4, 14), { color: C.wrap, id: B, pos: [0, sy, 0], rot: [PI / 2, 0, 0] });
      kit.add(cyl(0.010, 0.010, 0.008, 8), { color: gold, id: B, sway: 1, pos: [0, sy, sr + 0.005], rot: [PI / 2, 0, 0] });
    }
    return kit;
  });

  // Feet: split-toe tabi sock and straw sandals (waraji) with bottom resting at y = -0.085.
  const sole = new THREE.Shape();
  sole.moveTo(-0.040, -0.042); sole.quadraticCurveTo(0, -0.072, 0.040, -0.042);
  sole.lineTo(0.047, 0.110); sole.quadraticCurveTo(0, 0.158, -0.047, 0.110); sole.closePath();
  const soleG = ext(sole, 0.017, 10);
  const foot = [0, 1].map((i) => {
    const side = i === 0 ? 1 : -1, kit = K();
    kit.add(cyl(0.042, 0.045, 0.048, 10), { color: C.sock, id: B, pos: [0, -0.006, -0.005] });
    kit.add(sph(0.046, 10, 8), { color: C.sock, id: B, pos: [0, -0.044, 0.032], scale: [0.96, 0.72, 1.72] });
    kit.add(sph(0.034, 8, 6), { color: C.sock, id: B, pos: [0, -0.048, -0.032], scale: [0.98, 0.78, 0.95] });
    kit.add(sph(0.020, 8, 6), { color: C.sock, id: B, pos: [-side * 0.020, -0.052, 0.112], scale: [0.88, 0.90, 1.85] });
    kit.add(sph(0.024, 8, 6), { color: C.sock, id: B, pos: [side * 0.014, -0.054, 0.106], scale: [1.14, 0.78, 1.55] });
    kit.add(soleG, { color: C.straw, id: B, pos: [0, -0.068, 0], rot: [PI / 2, 0, 0] });
    for (const s of [-1, 1]) {
      addSeg(kit, [-side * 0.004, -0.066, 0.088], [s * 0.040, -0.058, 0.015], 0.006, { color: C.red, id: B });
      addSeg(kit, [s * 0.040, -0.058, 0.015], [s * 0.042, -0.024, -0.044], 0.005, { color: C.wrap, id: B });
      addSeg(kit, [s * 0.042, -0.024, -0.044], [0, -0.004, 0.036], 0.005, { color: C.wrap, id: B });
    }
    return kit;
  });

  return { hips, chest, head, upper, fore, thigh, shin, foot };
}

export function armour(look, hat) {
  const hasHat = hat ?? look.hat;
  return look.name === 'Yuki' ? frostArmour(look, addHand) : buildKage(look, hasHat);
}
