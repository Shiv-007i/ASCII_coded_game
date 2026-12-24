import * as THREE from 'three';
import { aim, clamp, ID, Kit, lerp, smooth } from '../kit.js';
import { arm, joint } from '../samurai.js';
import { makeSurface } from '../surface.js';
import { ARM, band, bones, closeHand, fine, FORE, GESTURES, HIP, LEG, LIVELY, PALM, QUIET, sew, Sewing, sheet, UPPER, V } from './body.js';

// The people of Kasumi. One body (body.js), one shader (people.js); here is only what makes each of them somebody.
const B = ID.BODY, PI = Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hex = (c, k = 1) => { const q = new THREE.Color(c); return V(q.r * k, q.g * k, q.b * k); };
const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h), box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
// Patterns, by their names (people.js draws them).
const WAVES = 1, HEMP = 2, TREASURE = 3, CHECK = 4, STRIPE = 5, ARROW = 6, SHELL = 7, BLOSSOM = 8, WATER = 9, KASURI = 10, DOTS = 11, PLAIN = 19;

// ---- heads ----
// Carved by height: half width, front and back of every slice, from the chin to the crown (metres, 0 is the middle of the head).
const SLICE = [-0.128, -0.122, -0.11, -0.092, -0.07, -0.045, -0.015, 0.02, 0.06, 0.1, 0.12, 0.13], tracks = (values) => { const t = new THREE.CubicInterpolant(SLICE, values, 1, new Float32Array(1)); return (y) => t.evaluate(clamp(y, -0.128, 0.13))[0]; };
const WIDE = { woman: [0.004, 0.019, 0.034, 0.054, 0.075, 0.09, 0.0985, 0.102, 0.097, 0.073, 0.046, 0.004], man: [0.008, 0.03, 0.05, 0.068, 0.083, 0.0935, 0.0985, 0.1015, 0.097, 0.073, 0.046, 0.004], child: [0.004, 0.022, 0.042, 0.066, 0.086, 0.097, 0.101, 0.103, 0.098, 0.074, 0.046, 0.004] };
for (const k in WIDE) WIDE[k] = tracks(WIDE[k]);
const FRONT = tracks([0.072, 0.083, 0.09, 0.093, 0.0955, 0.098, 0.1, 0.103, 0.097, 0.073, 0.046, 0.004]), BACK = tracks([-0.062, -0.045, -0.012, 0.034, 0.07, 0.094, 0.108, 0.115, 0.11, 0.082, 0.05, 0.004]);
const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
// Where the eyes sit: distance from the middle, height, half width, half height (metres), and how far the outer corner rises.
const eyesOf = (L) => { const f = L.face, child = L.kind === 'child', old = f.old; return { x: child ? 0.0425 : 0.0405, y: old ? -0.014 : child ? -0.024 : -0.019, w: old ? 0.0185 : child ? 0.0245 : f.lash ? 0.0235 : 0.0212, h: old ? 0.0105 : child ? 0.0245 : f.lash ? 0.0215 : 0.0155, up: 0.07 + (f.lash ? 0.05 : 0) }; };
// How much the features stand out from the plain slice.
function relief(L, x, y) {
  const e = eyesOf(L), ax = Math.abs(x), man = L.kind === 'man' ? 1 : 0, child = L.kind === 'child' ? 1 : 0, old = L.face.old ? 1 : 0;
  const n = smooth(-0.012, -0.056, y), nose = n * (1 - smooth(-0.0595, -0.0685, y)) * (0.0155 + man * 0.004 - child * 0.005) * Math.exp(-((x / lerp(0.0062, 0.0092, n)) ** 2));
  return nose + bump(ax, y, 0.0075, -0.0605, 0.0052, 0.0052) * 0.0035 - bump(ax, y, e.x, e.y + 0.001, 0.025, 0.0185) * (0.0082 + old * 0.002) + bump(x, y, 0, 0.018, 0.06, 0.013) * (0.002 + man * 0.0022) + bump(ax, y, 0.053, -0.056, 0.022, 0.019) * (0.004 + child * 0.002)
    - bump(x, y, 0, -0.0725, 0.005, 0.005) * 0.0012 + bump(x, y, 0, -0.0795, 0.015, 0.0042) * 0.0034 + bump(x, y, 0, -0.0905, 0.012, 0.0046) * 0.0046 - bump(x, y, 0, -0.101, 0.016, 0.0055) * 0.0034 + bump(x, y, 0, -0.115, 0.017 + man * 0.006, 0.009) * 0.0045 - old * bump(ax, y, 0.05, -0.082, 0.014, 0.016) * 0.0035;
}
const slice = (L, y) => [WIDE[L.kind](y), (FRONT(y) + BACK(y)) / 2, (FRONT(y) - BACK(y)) / 2];
// The skin in front, straight ahead of (x, y).
const front = (L, x, y) => { const [w, d, z] = slice(L, y); return z + d * Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(x) / w) ** 2.3)) + relief(L, x, y); };
function skull(L) {
  return sheet(96, 84, (u, v) => { // half of all lines run over the face
    const q = u * 2 - 1, turn = PI * (0.55 * q + 0.45 * q * q * q), y = v < 0.72 ? lerp(-0.128, 0.03, v / 0.72) : lerp(0.03, 0.13, Math.sin((v - 0.72) / 0.28 * PI / 2)), [w, d, z] = slice(L, y), s = Math.sin(turn), c = Math.cos(turn), k = (Math.abs(s) ** 2.3 + Math.abs(c) ** 2.3) ** (-1 / 2.3), x = s * k * w;
    return V(x, y, z + c * k * d + (c > 0 ? relief(L, x, y) * smooth(0, 0.35, c) : 0));
  });
}
// Lashes and brows are real: they stand off the skin and throw their own outline. travel: how far down the lid carries them.
function lashes(L, i) {
  const e = eyesOf(L), s = i ? -1 : 1, lash = L.face.lash ? 1 : 0, thick = lash ? 0.0042 : 0.0029, lid = (t) => Math.max(1 - Math.min(1, Math.abs(t)) ** 2, 0) ** 0.55;
  return sheet(26, 7, (u, v) => { const t = lerp(-1.04, 1.1 + lash * 0.16, u), body = Math.sin(PI * Math.min(1, u * 1.02) ** 0.62) ** 0.7, x = e.x + t * e.w, y = e.y + lid(t) * e.h + e.up * t * e.w * 0.85 + (t > 1 ? (t - 1) * 0.02 * lash : 0), a = (v - 0.5) * PI; return V(s * x, y + (0.0005 + 0.5 * thick * Math.sin(a)) * body + thick * 0.25, front(L, x, Math.min(y, e.y + e.h)) + 0.0008 + (0.0012 + 0.0042 * Math.cos(a) * (0.5 + 0.5 * u)) * body); }, i === 1);
}
// A strand of hair along points, thick in the middle, pointed at its end.
function strand(points, w, t = 0.35, from = 0.55) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), mid = V(0, 0.13, -0.01), T = V(), O = V(), Q = V();
  return sheet(8, 12, (u, v) => { const p = c.getPoint(v); c.getTangent(v, T); O.copy(p).sub(mid); O.addScaledVector(T, -O.dot(T)).normalize(); Q.crossVectors(T, O); const k = v < 0.35 ? lerp(from, 1, smooth(0, 0.35, v)) : (1 - ((v - 0.35) / 0.65) ** 2.2), a = u * PI * 2; return p.addScaledVector(Q, Math.cos(a) * w * k / 2).addScaledVector(O, Math.sin(a) * w * k * t / 2); });
}
// Hair in the space of the head. put(geometry, options, bone).
function hairdo(L, put) {
  const c = L.hairC, own = (q, [u, v]) => [u * 0.35 + q.x, v, 21, 0], H = { color: c, wear: own }, style = L.hair, S = (points, w, t, from) => put(strand(points, w, t, from), H);
  // The hair on the skull: its edge runs over the forehead, before the ears, and down to the neck.
  const line = (a) => { const f = Math.cos(a); return f > 0 ? lerp(1.72, style === 'topknot' ? 0.82 : 1.0, smooth(0.05, 0.75, f)) : lerp(1.72, style === 'bun' || style === 'topknot' || style === 'tied' ? 1.95 : 2.3, smooth(0, 0.8, -f)); };
  put(sheet(72, 22, (u, v) => { const a = u * PI * 2, m = v * line(a), r = 0.1215 * (1 + 0.012 * Math.sin(a * 26 + v * 3) * smooth(0.1, 0.5, v) + (style === 'short' ? 0.05 * smooth(0.8, 0.2, v) : 0)) * (1 - 0.05 * smooth(0.86, 1, v)); return V(Math.sin(m) * Math.sin(a) * r * 1.0, 0.139 + Math.cos(m) * r * 1.13, Math.sin(m) * Math.cos(a) * r - 0.0135); }, true), H);
  const pin = L.pin ?? '#d8653a';
  if (style === 'short') { // a boy who has never met a comb
    for (let i = 0; i < 11; i++) { const a = lerp(-1.1, 1.1, i / 10), e = 0.062 + 0.02 * Math.sin(i * 2.7); S([[Math.sin(a) * 0.045, 0.268, Math.cos(a) * 0.05 - 0.012], [Math.sin(a) * 0.092, 0.25, Math.cos(a) * 0.09 - 0.006], [Math.sin(a) * 0.122 + 0.008, 0.215 - e * 0.35, Math.cos(a) * 0.108], [Math.sin(a) * 0.118 + 0.016, 0.205 - e, Math.cos(a) * 0.108]], 0.042); }
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.045 + (i % 4) * 0.02; S([[Math.sin(a) * r * 0.5, 0.255, Math.cos(a) * r * 0.5 - 0.02], [Math.sin(a) * r * 1.25, 0.276 - r * 0.32, Math.cos(a) * r * 1.25 - 0.022], [Math.sin(a + 0.4) * r * 1.62, 0.262 - r * 1.05, Math.cos(a + 0.4) * r * 1.62 - 0.026]], 0.045); }
    for (const s of [-1, 1]) S([[s * 0.1, 0.19, 0.03], [s * 0.115, 0.14, 0.03], [s * 0.106, 0.075, 0.03]], 0.035); for (let i = -3; i <= 3; i++) S([[i * 0.022, 0.1, -0.118], [i * 0.026, 0.05, -0.12], [i * 0.024, 0.005, -0.1]], 0.036);
  } else if (style === 'long') { // cut straight over the eyes, two long locks, the rest down her back
    // the fringe: broad and narrow locks in turn, each with its own length, swept a little to one side
    for (let i = 0; i < 15; i++) { const q = i / 14 - 0.5, a = q * 2.0, r = Math.sin(i * 12.9898) * 43758.5453, h = r - Math.floor(r), thin = i % 3 === 1, end = 0.152 - h * 0.022 - (thin ? 0.012 : 0) - 0.02 * Math.abs(q), z = thin ? 0.115 : 0.111; S([[Math.sin(a) * 0.035, 0.272, Math.cos(a) * 0.045 - 0.012], [Math.sin(a) * 0.1, 0.238, Math.cos(a) * 0.1 - 0.002], [Math.sin(a) * 0.116, 0.195, Math.cos(a) * z], [Math.sin(a + 0.1) * 0.114, end, Math.cos(a + 0.1) * z]], thin ? 0.02 : 0.04, 0.34, 0.8); }
    // behind the ears: full locks that round off the sides
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = 1.75 + i * 0.36, sway = 0.006 * Math.sin(i * 2.3); put(strand([[s * Math.sin(a) * 0.09, 0.225, Math.cos(a) * 0.09 - 0.012], [s * Math.sin(a) * 0.125, 0.13, Math.cos(a) * 0.12 - 0.012], [s * (Math.sin(a) * 0.118 + sway), 0.0, Math.cos(a) * 0.09 - 0.02], [s * (Math.sin(a) * 0.098 - sway), -0.2 - i * 0.05, Math.cos(a) * 0.055 - 0.035]], 0.056, 0.5, 0.9), H, 'flow'); }
    for (const s of [-1, 1]) { S([[s * 0.098, 0.2, 0.045], [s * 0.114, 0.13, 0.052], [s * 0.112, 0.03, 0.056], [s * 0.1, -0.09, 0.075], [s * 0.095, -0.2, 0.088]], 0.034, 0.5, 0.8); S([[s * 0.104, 0.19, 0.02], [s * 0.12, 0.1, 0.018], [s * 0.112, -0.02, 0.01]], 0.044, 0.4, 0.8); }
    put(sheet(22, 18, (u, v) => { const a = (u - 0.5) * 3.0, y = lerp(0.2, -0.44, v), r = lerp(0.119, 0.1, smooth(0, 0.5, v)) * (1 - 0.35 * smooth(0.5, 1, v)); return V(Math.sin(a) * r * 1.05 + 0.004 * Math.sin(u * 40), y - 0.02 * Math.cos(a * 3) * v, -Math.cos(a) * r * lerp(1, 0.55, smooth(0.1, 0.5, v)) - 0.013 - 0.02 * smooth(0.3, 0.7, v)); }), H, 'flow');
    if (L.ribbon) { put(new THREE.TorusGeometry(0.047, 0.008, 8, 20), { color: L.ribbon, pos: [0, -0.1, -0.078], rot: [PI / 2, 0, 0], scale: [1.7, 0.75, 1] }, 'tail'); for (const s of [-1, 1]) { put(sheet(4, 8, (u, v) => V(s * (0.01 + v * 0.085), -0.1 + 0.03 * Math.sin(v * PI) + (u - 0.5) * 0.045 * Math.sin(0.4 + v * 2.4), -0.125 - 0.02 * Math.sin(v * PI))), { color: L.ribbon, wear: [0, 0, 19, 0] }, 'tail'); put(sheet(4, 8, (u, v) => V(s * (0.014 + v * 0.03) + (u - 0.5) * 0.03, -0.1 - v * 0.2, -0.125)), { color: L.ribbon, wear: [0, 0, 19, 0] }, 'tail'); } }
    for (let i = 0; i < 5; i++) put(sph(0.0125, 10, 8), { color: '#ffc9d8', pos: [0.105 + Math.sin(i * 1.257) * 0.019, 0.212 + Math.cos(i * 1.257) * 0.019, 0.043], scale: [1, 1, 0.5] }); put(sph(0.009, 8, 6), { color: '#f2c14a', pos: [0.107, 0.212, 0.05] }); for (const [x, l] of [[0.1, 0.05], [0.112, 0.075]]) { put(cyl(0.0014, 0.0014, l, 5), { color: '#e2b04a', pos: [x, 0.19 - l / 2, 0.05] }); put(sph(0.0065, 8, 6), { color: pin, pos: [x, 0.188 - l, 0.05] }); }
  } else if (style === 'bun') { // combed back and rolled up
    for (let i = 0; i < 9; i++) { const q = i / 8 - 0.5, a = q * 2.1; S([[Math.sin(a) * 0.09, 0.222 - Math.abs(q) * 0.05, Math.cos(a) * 0.1 - 0.004], [Math.sin(a) * 0.105, 0.258 - Math.abs(q) * 0.06, Math.cos(a) * 0.07], [Math.sin(a) * 0.07, 0.275 - Math.abs(q) * 0.04, -0.03], [q * 0.05, 0.268, -0.075]], 0.046, 0.55, 0.7); }
    put(sph(0.056, 24, 16), { ...H, pos: [0, 0.275, -0.075], scale: [1.15, 0.8, 1] }); put(new THREE.TorusGeometry(0.045, 0.016, 10, 26), { ...H, pos: [0, 0.27, -0.074], rot: [PI / 2 - 0.35, 0, 0] }); for (const s of [-1, 1]) S([[s * 0.1, 0.17, 0.035], [s * 0.112, 0.12, 0.03], [s * 0.104, 0.07, 0.022]], 0.018);
    put(cyl(0.0032, 0.0032, 0.2, 6), { color: '#c98f3a', pos: [0, 0.285, -0.075], rot: [0, 0.5, 1.35] }); put(sph(0.0115, 10, 8), { color: pin, pos: [-0.087, 0.306, -0.123] }); put(sheet(10, 2, (u, v) => V((u - 0.5) * 0.075, 0.292 + v * 0.018 + 0.008 * Math.cos((u - 0.5) * 3), -0.022 - v * 0.004)), { color: '#8a4a2a' });
  } else if (style === 'topknot') { // oiled, combed back, folded forward again
    for (let i = 0; i < 9; i++) { const q = i / 8 - 0.5, a = q * 2.5; S([[Math.sin(a) * 0.1, 0.2 - Math.abs(q) * 0.07, Math.cos(a) * 0.1 - 0.012], [Math.sin(a) * 0.104, 0.25 - Math.abs(q) * 0.08, Math.cos(a) * 0.06 - 0.01], [q * 0.06, 0.262, -0.07]], 0.05, 0.45, 0.8); }
    S([[0, 0.255, -0.085], [0, 0.292, -0.095], [0, 0.302, -0.05], [0, 0.292, 0.005]], 0.034, 0.75, 0.9); put(cyl(0.0165, 0.0165, 0.022, 14), { color: '#e6dcc4', pos: [0, 0.282, -0.094], rot: [0.25, 0, 0] }); for (const s of [-1, 1]) S([[s * 0.102, 0.17, 0.03], [s * 0.112, 0.11, 0.028], [s * 0.104, 0.06, 0.022]], 0.03);
  } else { // tied: a tail behind, loose hair in front, a band around the head
    for (let i = 0; i < 9; i++) { const a = lerp(-1.1, 1.1, i / 8) + 0.05, e = 0.055 + 0.022 * Math.sin(i * 3.1); S([[Math.sin(a) * 0.045, 0.268, Math.cos(a) * 0.05 - 0.012], [Math.sin(a) * 0.092, 0.248, Math.cos(a) * 0.09 - 0.006], [Math.sin(a) * 0.12 + 0.01, 0.2 - e * 0.3, Math.cos(a) * 0.109], [Math.sin(a) * 0.122 + 0.022, 0.2 - e, Math.cos(a) * 0.106]], 0.037); }
    for (const s of [-1, 1]) S([[s * 0.1, 0.18, 0.035], [s * 0.117, 0.12, 0.036], [s * 0.106, 0.045, 0.04]], 0.026); for (let i = 0; i < 7; i++) { const a = i * 0.9; put(strand([[Math.sin(a) * 0.012, 0.175, -0.125], [Math.sin(a) * 0.03, 0.17, -0.18], [Math.sin(a) * 0.036, 0.06 + Math.cos(a) * 0.02, -0.215], [Math.sin(a) * 0.02, -0.05 - (i % 3) * 0.03, -0.19]], 0.036, 0.6, 0.8), H, 'tail'); } put(new THREE.TorusGeometry(0.018, 0.007, 8, 16), { color: pin, pos: [0, 0.173, -0.135], rot: [0.2, 0, 0] }, 'tail');
    if (L.bandana !== false) { put(sheet(48, 3, (u, v) => { const a = u * PI * 2; return V(Math.sin(a) * 0.1255, 0.186 + v * 0.028 - 0.016 * Math.cos(a) * -1, Math.cos(a) * 0.1255 - 0.012); }, true), { color: pin, wear: (q) => [q.x + q.z, q.y, ...(L.bandPattern ?? [19, 0])] }); for (const s of [-1, 1]) put(sheet(4, 8, (u, v) => V(s * (0.012 + v * 0.045), 0.17 - v * 0.09 + (u - 0.5) * 0.026, -0.142 - v * 0.03)), { color: pin }, 'tail'); }
  }
  for (const s of [-1, 1]) { const ear = { color: L.skin, wear: [0, 0, 0, 0] }; put(sph(0.021, 14, 10), { ...ear, pos: [s * 0.1, 0.098, -0.008], rot: [0, s * 0.4, s * -0.12], scale: [0.36, 1.35, 0.9] }); put(new THREE.TorusGeometry(0.0185, 0.0042, 7, 18, 4.6), { ...ear, pos: [s * 0.107, 0.1, -0.008], rot: [0, s * 1.25, s * -0.1], scale: [0.85, 1.3, 1] }); put(sph(0.011, 8, 6), { ...ear, shade: () => 0.55, pos: [s * 0.1065, 0.097, -0.005], rot: [0, s * 0.4, 0], scale: [0.35, 1.35, 0.8] }); }
}
function crown(S, L) { // head and hair together, sewn to the bones
  const big = L.head ?? 1, up = (o) => ({ ...o, pos: (o.pos ?? [0, 0, 0]).map((v) => v * big), scale: (Array.isArray(o.scale) ? o.scale : [o.scale ?? 1, o.scale ?? 1, o.scale ?? 1]).map((v) => v * big) }), board = (q) => { const x = q.x / big, y = (q.y - HIP - 0.603) / big - 0.12, z = (q.z - 0.01) / big; return [128 + x * 1280, 128 - y * 1085, 20, z]; };
  S.pin(skull(L), 'head', { color: L.skin, wear: board, pos: [0, 0.12 * big, 0], scale: big });
  { const e = eyesOf(L); for (const i of [0, 1]) S.pin(lashes(L, i), 'head', { color: '#0b0709', wear: (q) => { const t = Math.min(1, Math.abs((Math.abs(q.x) / big - e.x) / e.w)), arch = 1 - t * t; return [(arch ** 0.55 + 0.42 * arch) * e.h * big, 0, 23, 0]; }, pos: [0, 0.12 * big, 0], scale: big }); }
  hairdo(L, (g, o, bone) => { if (bone === 'flow') { const m = new THREE.Matrix4().makeScale(big, big, big).premultiply(new THREE.Matrix4().makeTranslation(0, HIP + 0.603, 0.01)); S.add(g, (q) => { const w = smooth(HIP + 0.603 + 0.08 * big, HIP + 0.603 - 0.14 * big, q.y); return [['head', 1 - w], ['tail', w]]; }, { ...o, at: m }); } else if (bone === 'tail') { const m = new THREE.Matrix4().compose(V(...up(o).pos).add(V(0, HIP + 0.603, 0.01)), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))), V(...up(o).scale)); S.add(g, 'tail', { ...o, at: m }); } else S.pin(g, 'head', up(o)); });
}
// Everything the shader has to know about one person.
function nature(L) {
  const f = L.face, old = f.old ? 1 : 0, child = f.child ? 1 : 0, lash = f.lash ? 1 : 0, e = eyesOf(L); return { uAura: { value: new THREE.Vector4() }, uHit: { value: 0 }, uFade: { value: 0 }, uMotif: { value: (L.dyes ?? ['#e8dcc0', '#8a94b0', '#d8a646', '#8a6a44']).map((c) => hex(c)) }, uIris: { value: hex(f.eye, 1.05) }, uIrisLow: { value: hex(f.glow ?? f.eye, 1.15) }, uHair: { value: hex(L.hairC) }, uLip: { value: lash ? V(1.05, 0.5, 0.5) : V(0.95, 0.72, 0.68) },
    uLook: { value: new THREE.Vector4(0, 0, 0, f.smile ?? 0) }, uMouth: { value: new THREE.Vector4(0, (f.wideMouth ?? (child ? 9.5 : 11.5)) * 1.3, 0, lash ? 1 : 0.35) }, uBrows: { value: new THREE.Vector4(0, { angry: 1.1, kind: -0.8, soft: -0.3 }[f.brow] ?? 0, f.thick ?? 6, child ? 0.62 : lash ? 0.5 : 0.28) }, uEyes: { value: new THREE.Vector4(e.x * 1280, 128 - e.y * 1085, e.w * 1280, e.h * 1085) }, uFringe: { value: { topknot: 0, bun: 0.25 }[L.hair] ?? 1 }, uAge: { value: new THREE.Vector4(old, lash, f.beard ? 1 : 0, f.goatee ? 1 : 0) } };
}
// Keeps a face alive: eyes that wander, blink and follow, a mouth that moves with the words.
class Face {
  blink = 2; dart = [0, 0]; wait = 1; mood = 0; shut = 0;
  constructor(u, L) { this.u = u; this.base = L.face.smile ?? 0; this.squint = L.face.squint ?? 0; }
  update(dt, time, talking, gaze, mood) { // gaze: how far the eyes have to go beyond the head
    const { uLook: { value: e }, uMouth: { value: m }, uBrows: { value: b } } = this.u, soft = (r) => 1 - Math.exp(-dt * r); if ((this.blink -= dt) < -0.16) this.blink = Math.random() < 0.18 ? 0.12 : 1.4 + Math.random() * 3.8; if ((this.wait -= dt) < 0) { this.wait = 0.5 + Math.random() * 2.2; this.dart = [(Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 0.25]; }
    this.mood = lerp(this.mood, mood ?? this.base, soft(4)); const lid = this.blink < 0 ? Math.sin(clamp(-this.blink / 0.16) * PI) : 0, sad = Math.max(-this.mood, 0);
    e.x = lerp(e.x, clamp(gaze[0] + this.dart[0] * (gaze[2] ? 0.35 : 1), -1, 1), soft(16)); e.y = lerp(e.y, clamp(gaze[1] + this.dart[1] + sad * 0.35, -1, 1), soft(14)); e.z = Math.max(lid, this.shut, this.squint + sad * 0.22 + Math.max(this.mood, 0) * 0.12); e.w = this.mood;
    const say = talking > 0 ? 0.18 + 0.62 * Math.abs(Math.sin(time * 9.3) * Math.sin(time * 5.1 + 1.3)) : 0; m.x = lerp(m.x, say, soft(22)); m.z = lerp(m.z, talking > 0 ? 0.5 + 0.5 * Math.sin(time * 4.3) : 0, soft(12)); b.x = lerp(b.x, talking > 0 ? 0.35 * Math.sin(time * 1.9) : sad * 0.5, soft(5));
  }
}

// ---- what they hold: made for a lower arm, hung into the fist ----
const HOLD = {
  brush(k) { k.add(cyl(0.008, 0.008, 0.22, 6), { color: '#5a3a24', id: B, pos: [0, 0.33, 0.05], rot: [1.1, 0, 0] }); k.add(new THREE.ConeGeometry(0.014, 0.06, 7), { color: '#0d0b10', id: B, pos: [0, 0.39, 0.165], rot: [1.1, 0, 0] }); },
  hammer(k) { k.add(cyl(0.013, 0.013, 0.36, 6), { color: '#6b4a2c', id: B, pos: [0, 0.31, 0.1], rot: [PI / 2, 0, 0] }); k.add(box(0.07, 0.13, 0.07), { color: '#4d525c', id: B, pos: [0, 0.31, 0.28] }); },
  rod(k) { k.add(cyl(0.004, 0.013, 2.7, 6), { color: '#a98a4c', id: B, pos: [0, 0.62, 1.2], rot: [1.3, 0, 0] }); k.add(cyl(0.0022, 0.0022, 1.5, 4), { color: '#d8d2c2', id: B, pos: [0, 0.72, 2.5] }); },
  spear(k) { k.add(cyl(0.014, 0.014, 2.2, 7), { color: '#3a2018', id: B, pos: [0, 0.3, 0.35], rot: [PI / 2, 0, 0] }); k.add(new THREE.ConeGeometry(0.03, 0.26, 5), { color: '#c9ced8', id: B, pos: [0, 0.3, -0.86], rot: [-PI / 2, 0, 0] }); },
  kettle(k) { k.add(sph(0.085), { color: '#2a2b33', id: B, pos: [0, 0.34, 0.16], scale: [1, 0.85, 1] }); k.add(new THREE.TorusGeometry(0.07, 0.008, 6, 14, PI), { color: '#b07a3a', id: B, pos: [0, 0.34, 0.09], rot: [-PI / 2, 0, 0] }); k.add(cyl(0.01, 0.02, 0.1, 6), { color: '#2a2b33', id: B, pos: [0, 0.42, 0.16], rot: [-0.5, 0, 0] }); },
  broom(k) { k.add(cyl(0.012, 0.012, 1.3, 6), { color: '#8a6a3e', id: B, pos: [0, 0.31, 0.28], rot: [PI / 2, 0, 0] }); k.add(new THREE.ConeGeometry(0.11, 0.36, 8), { color: '#a98a4c', id: B, pos: [0, 0.31, 1.02], rot: [-PI / 2, 0, 0], scale: [1, 1, 0.5] }); },
};

const FIST = new THREE.Matrix4().makeTranslation(0, -0.228, 0.026);

const HEM = { woman: 0.09, child: 0.4, man: 0.46 };
// name -> look. kind: woman, man, child. size: height against a grown man. dyes: the four colours patterns may use.
// pattern: [which, which dye]. coat: a haori over the robe. wings: the stiff shoulders of a samurai in office.
export const FOLK = {
  Ren: { kanji: '蓮', color: '#8fd0ff', kind: 'child', size: 0.72, head: 1.28, skin: '#eebf9c', hair: 'short', hairC: '#1c1318', robe: '#23587a', pattern: [KASURI, 0], belt: '#c99a3c', under: '#a59c8a', collar: '#17394f', dyes: ['#bfe0ee', '#f0d9a0', '#d8a646', '#8a6a44'], legs: '#2b3348', bell: true, bow: true, face: { eye: '#3f86c9', glow: '#9fdcff', child: true, brow: 'kind', thick: 6.5, smile: 0.35 } },
  'O-Kiku': { kanji: '菊', color: '#ffc46b', kind: 'woman', size: 0.88, head: 1.08, skin: '#dcae8c', hair: 'bun', hairC: '#86828a', pin: '#d8453a', robe: '#6b2f35', pattern: [BLOSSOM, 0], belt: '#b98a3a', beltPattern: [SHELL, 1], under: '#b0a48e', collar: '#2c1a22', dyes: ['#e9b7a0', '#6a4415', '#d8a646', '#8a6a44'], lining: '#c9772e', stoop: 0.13, hold: 'kettle', apron: '#a89a80', apronMark: '菊', shawl: '#8d7f8f', face: { eye: '#7a5236', glow: '#c48f5a', old: true, brow: 'kind', thick: 5, smile: 0.75, squint: 0.3 } },
  Daigo: { kanji: '大', color: '#b6d56a', kind: 'man', size: 1.06, head: 1.06, skin: '#bd7f55', hair: 'tied', hairC: '#1d130f', pin: '#b9b2a2', bandPattern: [DOTS, 3], robe: '#46662f', pattern: [STRIPE, 1], sleeve: 0.5, belt: '#28361f', under: '#9c9480', collar: '#22301a', dyes: ['#dfe8b0', '#2c431d', '#d8a646', '#2d4a78'], legs: '#2a3440', wide: 1.12, hold: 'broom', towel: '#a9a596', strawHat: true, tie: '#a33a24', face: { eye: '#7a5630', glow: '#c89a58', brow: 'kind', thick: 10, smile: 0.8, squint: 0.16, wideMouth: 14 } },
  Tetsu: { kanji: '鉄', color: '#ff8f5a', kind: 'woman', size: 0.98, head: 1.06, skin: '#cf946b', hair: 'tied', hairC: '#6b1f14', pin: '#202c4c', bandPattern: [CHECK, 0], robe: '#222b48', pattern: [HEMP, 0], sleeve: 0, hem: 0.44, belt: '#7a3a1e', under: '#8f8674', collar: '#11172a', dyes: ['#8f9cc4', '#d8c9a0', '#d8a646', '#8a6a44'], plainKnot: true, legs: '#2a2430', tie: '#b8432a', apron: '#4a2c1e', hold: 'hammer', face: { eye: '#c8702c', glow: '#ffc06a', brow: 'angry', lash: true, thick: 7, smile: 0.05 } },
  Nami: { kanji: '波', color: '#7fe0d0', kind: 'woman', size: 0.93, head: 1.08, skin: '#ecc5a8', hair: 'long', hairC: '#10242f', pin: '#7fe0d0', ribbon: '#3fa89c', robe: '#2f7f86', pattern: [WATER, 0], skirt: '#1f5f6c', skirtPattern: [WAVES, 0], belt: '#cdbb8e', beltPattern: [TREASURE, 1], under: '#b9b6ac', collar: '#174650', dyes: ['#a8e2dc', '#7c5a2c', '#d8a646', '#8a6a44'], lining: '#e0a08a', sleeve: 1.15, face: { eye: '#2f8f8a', glow: '#a4fff0', lash: true, brow: 'soft', thick: 4.6, smile: -0.12 } },
  Iwao: { kanji: '岩', color: '#b9c2d6', kind: 'man', size: 1.03, head: 1.04, skin: '#c18c66', hair: 'topknot', hairC: '#8f8f98', robe: '#2b3348', pattern: [DOTS, 0], hakama: '#262c40', hakamaPattern: [STRIPE, 1], belt: '#6d231a', under: '#a09a8c', collar: '#141a2a', dyes: ['#8390b4', '#56617f', '#d8a646', '#8a6a44'], wings: '#3a445e', wingsMark: '岩', hold: 'spear', stoop: 0.04, face: { eye: '#6a7484', glow: '#b4c4d8', old: true, brow: 'angry', thick: 10, smile: -0.25 } },
  Setsu: { kanji: '雪', color: '#9ec8ff', kind: 'woman', size: 0.95, head: 1.08, skin: '#f2d0ba', hair: 'long', hairC: '#15131f', pin: '#ff6a4a', ribbon: '#c8261c', robe: '#a79fb0', pattern: [BLOSSOM, 0], hakama: '#9c1f1c', hakamaPattern: [PLAIN, 0], belt: '#8c1a18', under: '#c04a3c', collar: '#b9b2c0', dyes: ['#d8d0e2', '#c8261c', '#d8a646', '#8a6a44'], lining: '#b8302a', sleeve: 1.4, plainKnot: true, ink: true, hold: 'brush', face: { eye: '#3f63b8', glow: '#a9c8ff', lash: true, brow: 'kind', thick: 4.4, smile: 0.45 } },
  Genzo: { kanji: '玄', color: '#e2b04a', kind: 'man', size: 1.08, head: 1.03, skin: '#c89069', hair: 'topknot', hairC: '#2a2228', robe: '#4a3a52', pattern: [SHELL, 0], hakama: '#33293c', hakamaPattern: [STRIPE, 1], belt: '#b98a34', under: '#a89c86', collar: '#1b1320', dyes: ['#7a6688', '#6d5f78', '#d8a646', '#8a6a44'], wide: 1.1, coat: '#241630', coatLining: '#b5842e', coatPattern: [TREASURE, 1], face: { eye: '#8a5a34', glow: '#d8a060', h: 13.5, brow: 'soft', thick: 10, smile: 0.1 } },
  Hachi: { kanji: '鴉', color: '#ffb52e', kind: 'man', size: 1.12, head: 1.04, skin: '#b57c55', hair: 'short', hairC: '#0f0c12', robe: '#1c1626', pattern: [ARROW, 0], sleeve: 0.8, belt: '#9c3a18', under: '#8f8674', collar: '#0d0a12', dyes: ['#3d3450', '#d8a646', '#d8a646', '#8a6a44'], legs: '#15121c', wide: 1.2, coat: '#120e18', coatLining: '#8a2f16', feathers: true, face: { eye: '#8a561c', glow: '#ffc05a', h: 14, brow: 'soft', thick: 12, goatee: true, smile: 0.4, wideMouth: 14 } },
  // The one under the oni mask, and a traveller who comes much later.
  Haru: { kanji: '春', color: '#ff9db8', kind: 'man', size: 1, head: 1.05, skin: '#d29a76', hair: 'tied', bandana: false, hairC: '#2a1c18', pin: '#c8261c', robe: '#2f3f74', pattern: [WAVES, 0], hakama: '#2a2c42', hakamaPattern: [PLAIN, 0], belt: '#a8180f', under: '#a59c8a', collar: '#1a2346', dyes: ['#6f8cc8', '#56617f', '#d8a646', '#8a6a44'], towel: '#b01a10', face: { eye: '#8a522e', glow: '#eab070', brow: 'kind', h: 17, thick: 7.5, smile: 0.2 } },
  Girl: { kanji: '旅', color: '#c8e6a0', kind: 'child', size: 0.8, head: 1.22, skin: '#e4b48e', hair: 'tied', hairC: '#3a2016', pin: '#5f8f3e', bandana: false, robe: '#96702c', pattern: [ARROW, 0], belt: '#4a6a3a', under: '#b3a88e', collar: '#4a3212', dyes: ['#e6cf8e', '#d8a646', '#d8a646', '#8a6a44'], legs: '#4a3a2c', pack: '#4f7a4a', bow: true, face: { eye: '#5a8a3a', glow: '#c4f08a', child: true, lash: true, brow: 'kind', thick: 5.5, smile: 0.4 } },
  Sahei: { kanji: '平', color: '#ffc46b', kind: 'man', size: 0.94, head: 1.06, skin: '#cf9c76', hair: 'topknot', hairC: '#96969e', robe: '#5b4a36', pattern: [KASURI, 0], sleeve: 0.7, belt: '#6a5a3a', under: '#a59c8a', collar: '#2c2318', dyes: ['#b8a47e', '#d8a646', '#d8a646', '#8a6a44'], legs: '#3a342c', stoop: 0.15, towel: '#8f98a8', bucket: true, face: { eye: '#7a6448', glow: '#c8a870', old: true, brow: 'kind', thick: 7, smile: 0.7, squint: 0.24 } },
};

// What makes one body somebody: coats, aprons, wings, packs.
function dress(S, L, { at, outward, waist, wrap: legs }) {
  const wide = L.wide ?? 1, cloth = (what) => (q) => [q.x, q.y, ...(what ?? [PLAIN, 0])];
  if (L.coat) { // haori: open in front, a straight collar down both sides, a cord that holds them together
    const y0 = 1.5, y1 = L.feathers ? 0.66 : 0.5, round = (out) => (u, v) => { const y = lerp(y0, y1, v), gap = lerp(0.36, 0.62, smooth(0, 0.8, v)), a = lerp(gap, PI * 2 - gap, u), p = at(Math.max(y, 0.9), a, out + 0.05 * smooth(1.0, 0.5, y) + 0.007 * Math.sin(a * 9) * smooth(1.1, 0.6, y)); p.y = y; return p; };
    const hang = (q) => { const h = smooth(1.0, 0.6, q.y) * 0.5, l = smooth(-0.15, 0.15, q.x); return [...waist(q).map(([n, w]) => [n, w * (1 - h)]), ['thigh0', h * l], ['thigh1', h * (1 - l)]]; };
    S.add(sheet(48, 22, round(0.026), true), hang, { color: L.coat, wear: (q, [u, v]) => [u * 1.3, q.y, ...(v > 0.62 ? L.coatPattern ?? [PLAIN, 0] : [PLAIN, 0])], shade: (q) => 1 - 0.15 * smooth(1.35, 1.5, q.y) }); S.add(sheet(48, 12, round(0.02)), hang, { color: L.coatLining, wear: cloth([PLAIN, 0]), shade: () => 0.7 });
    for (const s of [-1, 1]) { S.add(band([V(s * 0.055, 1.555, -0.05), V(s * 0.086, 1.52, 0.02), ...[1.44, 1.3, 1.1, 0.9, 0.7, y1].map((y) => { const p = at(Math.max(y, 0.9), s * lerp(0.36, 0.62, smooth(0, 0.8, (y0 - y) / (y0 - y1))), 0.034 + 0.05 * smooth(1.0, 0.5, y)); p.y = y; return p; })], 0.05, 0.01, outward, 34), hang, { color: L.coatLining, wear: cloth([PLAIN, 0]), shade: () => 0.8 }); const c = at(1.24, s * 0.44, 0.05); S.add(band([c, V(c.x * 0.45, 1.205, c.z + 0.022), V(s * 0.004, 1.2, c.z + 0.028)], 0.01, 0.008, () => V(0, 0, 1), 12), 'chest', { color: '#a89c86', wear: [0, 0, 19, 0] }); }
    S.pin(sph(0.014, 12, 8), 'chest', { color: '#c9bfa8', pos: [0, 0.085, 0.215 * wide] }); S.pin(cyl(0.004, 0.012, 0.05, 8), 'chest', { color: '#c9bfa8', pos: [0, 0.05, 0.215 * wide] });
    if (L.feathers) for (let i = 0; i < 26; i++) { const a = lerp(0.55, PI * 2 - 0.55, i / 25), p = at(1.46, a, 0.05); S.add(strand([[p.x * 0.72, 1.51, p.z * 0.72], [p.x * 1.02, 1.5, p.z * 1.02], [p.x * 1.2, 1.43 - (i % 3) * 0.012, p.z * 1.22]], 0.05, 0.25), 'chest', { color: i % 2 ? '#17131f' : '#0c0a10', wear: (q, [u, v]) => [u, v, 21, 0] }); }
  }
  if (L.wings) for (const s of [-1, 1]) { // kataginu: starched, wider than he is
    S.add(sheet(14, 10, (u, v) => V(s * lerp(0.055, 0.335, u), lerp(1.525, 1.41, u) - 0.012 * Math.sin(u * PI) + (v - 0.5) * 0 - v * 0.025 * u, lerp(0.095, -0.135, v) * lerp(0.95, 0.72, u))), 'chest', { color: L.wings, wear: (q) => [q.x, q.z, ...[DOTS, 1]] });
    for (const z of [1, -1]) S.add(band([V(s * 0.17, 1.47, 0.09 * z), at(1.38, z > 0 ? s * 0.62 : PI - s * 0.62, 0.012), at(1.25, z > 0 ? s * 0.5 : PI - s * 0.5, 0.012), at(1.06, z > 0 ? s * 0.34 : PI - s * 0.34, 0.012)], 0.125, 0.007, outward, 18), waist, { color: L.wings, wear: (q) => [q.x, q.y, DOTS, 1] });
    S.pin(cyl(0.016, 0.016, 0.004, 20), 'chest', { color: '#b9b4a4', pos: [s * 0.095, 0.24, 0.145 * wide], rot: [PI / 2, 0, 0] });
  }
  if (L.hakama) S.add(sheet(14, 6, (u, v) => { const p = at(lerp(1.17, 1.02, v), PI + (u - 0.5) * lerp(0.9, 1.3, v), 0.02); return p; }, true), waist, { color: L.hakama, wear: cloth(L.hakamaPattern), shade: () => 0.9 }); // the stiff board in the small of the back
  if (L.apron) { S.add(sheet(18, 14, (u, v) => { const y = lerp(1.04, L.kind === 'woman' && !L.plainKnot ? 0.36 : 0.5, v), p = at(Math.max(y, 0.9), (u - 0.5) * lerp(1.5, 1.75, v), 0.02 + 0.03 * smooth(0.95, 0.4, y) + 0.003 * Math.sin(u * 22)); p.y = y; return p; }, true), (q) => legs(q), { color: L.apron, wear: cloth([PLAIN, 0]), shade: (q) => 1 - 0.2 * smooth(0.95, 1.04, q.y) }); S.add(sheet(40, 3, (u, v) => at(lerp(1.055, 1.03, v), u * PI * 2, 0.024), true), waist, { color: L.apron, wear: [0, 0, 19, 0], shade: () => 0.85 }); }
  if (L.tie) { const c = [V(0.13, 1.47, 0.085), V(0.215, 1.4, 0.04), V(0.2, 1.31, -0.06), V(0.05, 1.33, -0.135), V(-0.12, 1.46, -0.105), V(-0.13, 1.47, 0.085), V(-0.215, 1.4, 0.04), V(-0.2, 1.31, -0.06), V(-0.05, 1.33, -0.135), V(0.12, 1.46, -0.105), V(0.13, 1.47, 0.085)].map((p) => p.multiply(V(wide, 1, wide))); S.add(band(c, 0.022, 0.009, outward, 70), 'chest', { color: L.tie, wear: [0, 0, 19, 0] }); } // tasuki: the cord that holds sleeves out of the way
  if (L.towel) { S.pin(new THREE.TorusGeometry(0.079, 0.02, 10, 30), 'chest', { color: L.towel, pos: [0, 0.41, -0.012], rot: [PI / 2 + 0.3, 0, 0], scale: [1.08, 1.05, 1.1], wear: (q) => [q.x + q.z, q.y, DOTS, 3] }); for (const s of [-1, 1]) S.add(band([V(s * 0.058, 1.5, 0.07), at(1.42, s * 0.36, 0.024), at(1.3, s * 0.26, 0.022)], 0.05, 0.012, outward, 14), 'chest', { color: L.towel, wear: (q) => [q.x, q.y, DOTS, 3] }); }
  if (L.shawl) S.add(sheet(44, 8, (u, v) => { const a = u * PI * 2, y = lerp(1.5, 1.33 - 0.09 * Math.max(Math.cos(a), 0) - 0.05 * Math.max(-Math.cos(a), 0), v); return at(y, a, 0.03 + 0.004 * Math.sin(a * 10)); }, true), waist, { color: L.shawl, wear: (q, [u]) => [u, q.y, CHECK, 3], shade: (q) => 0.92 });
  if (L.strawHat) S.pin(new THREE.ConeGeometry(0.25, 0.12, 32, 3, true), 'chest', { color: '#a5803f', pos: [0, 0.3, -0.2], rot: [-1.35, 0, 0], wear: (q) => [Math.atan2(q.x, q.y - 1.41) * 0.6, q.y, STRIPE, 3] });
  if (L.pack) { S.pin(sph(0.13, 24, 16), 'chest', { color: L.pack, pos: [0, 0.14, -0.23], scale: [1.15, 0.95, 0.8], wear: (q) => [q.x, q.y, HEMP, 0] }); for (const s of [-1, 1]) S.add(strand([[s * 0.1, 1.33, -0.27], [s * 0.16, 1.42, -0.12], [s * 0.1, 1.46, 0.07], [0, 1.31, 0.145]], 0.045, 0.5, 1), 'chest', { color: L.pack, wear: [0, 0, 19, 0] }); S.pin(sph(0.022, 10, 8), 'chest', { color: L.pack, pos: [0, 0.195, 0.15] }); }
  if (L.bow) for (const s of [-1, 1]) { S.pin(sheet(8, 12, (u, v) => { const a = v * PI * 2; return V(s * (0.012 + 0.055 * (1 - Math.cos(a)) * 0.9), (u - 0.5) * 0.055 + 0.026 * Math.sin(a) , -0.02 - 0.02 * Math.sin(a * 0.5)); }), 'sash', { color: L.belt, wear: [0, 0, 19, 0], pos: [0, -0.1, 0] }); S.pin(sheet(4, 8, (u, v) => V(s * (0.01 + v * 0.04) + (u - 0.5) * 0.04, -v * 0.2, -0.012)), 'sash', { color: L.belt, wear: [0, 0, 19, 0], pos: [0, -0.1, 0] }); }
  if (L.bell) { S.pin(new THREE.CylinderGeometry(0.016, 0.031, 0.045, 18), 'hips', { color: '#e6ecff', pos: [0.13, -0.02, 0.13] }); S.pin(sph(0.0165, 14, 10), 'hips', { color: '#e6ecff', pos: [0.13, 0.003, 0.13] }); S.pin(cyl(0.004, 0.004, 0.08, 6), 'hips', { color: '#d8432c', pos: [0.13, 0.045, 0.13] }); }
  if (L.ink) for (const [n, y] of [['indexTip1', 0.018], ['tips1', 0.02], ['thumb1', 0.056]]) S.pin(sph(0.0104, 10, 8), n, { color: '#0b0a12', pos: [0, y, 0.002], scale: [1, 1.5, 1.02] });
  if (L.hold) S.kit((() => { const k = new Kit(); HOLD[L.hold](k); return k; })(), 'hand1', FIST);
  if (L.bucket) S.kit(new Kit().add(cyl(0.12, 0.1, 0.17, 18), { color: '#7a5a34', id: B, pos: [0, 0.31, 0.3], rot: [-PI / 2, 0, 0] }).add(new THREE.TorusGeometry(0.115, 0.006, 6, 22, PI), { color: '#c4ab72', id: B, pos: [0, 0.31, 0.2], rot: [-PI / 2, 0, 0] }), 'hand1', FIST);
}
const patterns = new Map(); // the same person is sewn only once
// far: the same person seen from a distance, without fingers and with a third of the stitches.
function tailor(name, far = false) {
  const id = name + (far ? '~' : '');
  if (!patterns.has(id)) { const L = { ...FOLK[name] }; fine(far ? 0.24 : L.extra ? 0.46 : 0.7); // whoever only walks by is sewn with a wider needle
    L.hem ??= HEM[L.kind]; L.sleeveColor ??= L.robe; L.collar = `#${new THREE.Color(L.robe).multiplyScalar(0.62).getHexString()}`; if (L.coat) { L.sleeveColor = L.coat; L.sleevePattern = [PLAIN, 0]; L.lining = L.coatLining; } const { S, ...rest } = sew(L.plainKnot ? { ...L, kind: 'woman', plain: true } : L); dress(S, L, rest); crown(S, L); patterns.set(id, [L, S.geometry()]); }
  return patterns.get(id);
}
// Only the head: face and hair as one group, for a fighter who takes his mask off.
export function head(name, own) {
  const L = { ...FOLK[name] }, S = new Sewing(); crown(S, L); S.pin(cyl(0.047, 0.056, 0.13, 18), 'head', { color: L.skin, wear: [0, 0, 0, 0], pos: [0, -0.03, -0.008] }); const g = S.geometry(false); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.translate(0, -(HIP + 0.603), -0.01);
  const u = nature(L); u.uAura = own.uAura; u.uHit = own.uHit; if (own.uFade) u.uFade = own.uFade; const mesh = new THREE.Mesh(g, makeSurface(null, u, false, true)), group = new THREE.Group(), face = new Face(u, L); mesh.frustumCulled = false; mesh.layers.enable(2); group.add(mesh); group.who = name; group.live = (dt, time, talking) => face.update(dt, time, talking, [0, 0], undefined); return group;
}

export class Folk {
  yaw = 0; speed = 0; gaze = null; pose = 'stand'; talking = 0; bow = 0; #phase = 0; #look = [0, 0]; #mix = {}; #goal = null; #turn = null; #act = null; #rest = 0; #swing = [V(), V()]; #hands = [V(), V()]; #lag = [0, 0]; #beat = 0; #skip = 0; #late = 0; #half = 0;

  constructor(name, x, z, yaw = 0) {
    const [L, geometry] = tailor(name); this.look = L; this.name = name; this.own = nature(L); this.face = new Face(this.own, L);
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.position = this.group.position; this.position.set(x, 0, z); this.yaw = yaw; this.rig = bones();
    this.mesh = new THREE.SkinnedMesh(geometry, makeSurface(null, this.own, false, true)); this.mesh.add(...this.rig.roots); this.mesh.bind(this.rig.skeleton, new THREE.Matrix4()); this.mesh.boundingSphere = new THREE.Sphere(V(0, 0.95, 0), 1.7); this.mesh.layers.enable(2);
    this.root.add(this.mesh); this.group.add(this.root); this.root.scale.setScalar(L.size); this.off = (name.length * 1.7 + name.charCodeAt(0) * 0.31) % 5; this.lively = ['Daigo', 'Hachi', 'Ren', 'Tetsu', 'O-Kiku', 'Girl'].includes(name) ? 1 : 0;
    this.update(0.016, 0, () => 1, null);
  }
  // Near: every stitch, and drawn a second time in full sharpness. Far: the simple body behind the letters.
  #dress(far) { const simple = far > (this.simple ? 13 : 15); if (simple === this.simple) return; this.simple = simple; this.mesh.geometry = tailor(this.name, simple)[1]; if (simple) this.mesh.layers.disable(2); else this.mesh.layers.enable(2); }
  // Walks there by himself. Returns a promise that ends when he has arrived.
  walk(points, speed = 1.35) { return new Promise((done) => { this.#goal = { points: points.map((p) => [...p]), speed, done }; }); }
  // Comes apart into light, or comes back. seconds: how long it takes.
  leave(seconds = 3) { this.going = [this.own.uFade.value, 1, 0, seconds]; }
  // Somebody else decides where he goes and how fast; the legs follow.
  puppet(p, yaw, speed) { this.position.copy(p); this.yaw = yaw; this.speed = speed; this.held = this.led = true; }
  stop() { this.#goal?.done(); this.#goal = null; this.speed = 0; }
  face_(yaw) { this.#turn = yaw; }
  get walking() { return !!this.#goal; }
  // The middle of the face, for the camera.
  get eyes() { return V(this.position.x, this.position.y + (this.pose === 'sit' ? 1.06 : 1.7) * this.look.size, this.position.z); }

  // floorAt(x, z, from). eye: where the camera is; people far from it move less often, and very far ones not at all.
  update(dt, time, floorAt, eye) {
    if (this.going) { const g = this.going; g[2] += dt; this.own.uFade.value = lerp(g[0], g[1], clamp(g[2] / g[3])); if (g[2] > g[3]) this.going = null; }
    if (this.held) this.held = false; else if (this.#goal) {
      const g = this.#goal, [x, z] = g.points[0], dx = x - this.position.x, dz = z - this.position.z, far = Math.hypot(dx, dz);
      if (far < 0.22) { g.points.shift(); if (!g.points.length) { this.#goal = null; g.done(); } }
      else { const to = wrap(Math.atan2(dx, dz) - this.yaw); this.yaw += clamp(to, -5 * dt, 5 * dt); this.speed = lerp(this.speed, g.speed * Math.max(0.15, Math.cos(clamp(to, -1.4, 1.4))) * (g.points.length === 1 ? clamp(far * 1.6, 0.35, 1) : 1), 1 - Math.exp(-dt * 6)); }
    } else { this.speed *= Math.exp(-dt * 9); if (this.#turn !== null) { const to = wrap(this.#turn - this.yaw); this.yaw += clamp(to, -3.4 * dt, 3.4 * dt); if (Math.abs(to) < 0.03) this.#turn = null; } }
    if (!this.led) { this.position.x += Math.sin(this.yaw) * this.speed * dt; this.position.z += Math.cos(this.yaw) * this.speed * dt; }
    if (this.free !== true && !this.led) this.position.y = lerp(this.position.y || 1, floorAt(this.position.x, this.position.z, (this.position.y || 1) + 1.2), this.position.y ? 1 - Math.exp(-dt * 14) : 1);
    this.root.rotation.y = this.yaw; this.talking = Math.max(0, this.talking - dt);
    if (eye) { const far = Math.hypot(eye.x - this.position.x, eye.z - this.position.z); this.group.visible = far < (this.look.extra ? 55 : 75) && this.own.uFade.value < 0.995 && !this.unseen; this.#dress(far); if (far > 45 || !this.group.visible) return; this.#late += dt; if (far > 14 && ++this.#skip % (far > 26 ? 4 : 2)) return; dt = this.#late; this.#late = 0; }
    this.#move(dt, time);
  }

  #move(dt, time) {
    const L = this.look, soft = (r) => 1 - Math.exp(-dt * r), mix = (n) => (this.#mix[n] = lerp(this.#mix[n] ?? 0, this.pose === n && this.speed < 0.3 ? 1 : 0, soft(5))), woman = L.kind === 'woman';
    const v = this.speed / L.size, move = smooth(0.08, 0.7, v), stride = lerp(0.75, 1.25, smooth(0.5, 2.6, v)) * (woman && !L.plainKnot ? 0.72 : 1); this.#phase = (this.#phase + v * dt / stride) % 1;
    const half = Math.floor(this.#phase * 2); this.trod = half !== this.#half && move > 0.5 ? half + 1 : 0; this.#half = half; // 1, 2: a foot has just come down
    const w = this.#phase * PI * 2, t = time + this.off, breath = Math.sin(t * 1.5) * (1 - move), shift = Math.sin(t * 0.45) * 0.03 * (1 - move);
    const sit = mix('sit'), write = mix('write'), hammer = mix('hammer'), sweep = mix('sweep'), pour = mix('pour'), guard = mix('guard'), sad = mix('sad'), hold = mix('hold'), point = mix('point'), cheer = mix('cheer'), stand = mix('stand');
    const beat = (t * 0.95) % 1, blow = hammer * (beat < 0.55 ? smooth(0, 0.5, beat) : 1 - smooth(0.55, 0.68, beat)), hit = hammer * Math.exp(-Math.max(0, beat - 0.66) * 14) * (beat > 0.66);
    this.struck = hammer > 0.5 && beat > 0.66 && this.was <= 0.66; this.was = beat; // the hammer has just met the steel
    const { hips, chest, head: skull_, thigh, shin, foot, upper, fore, hand, sleeve, tail, sash } = this.rig;
    // Talking: every sentence gets a gesture, every word a small push.
    const speaks = this.talking > 0; this.#beat = lerp(this.#beat, speaks ? Math.max(0, Math.sin(time * 7.5)) : 0, soft(14)); if (this.gesture) { this.#act = { g: GESTURES[this.gesture], t: 0, long: 2.2 }; this.gesture = null; this.#rest = 1; }
    if (speaks && !this.#act && (this.#rest -= dt) < 0) { const pool = sad > 0.4 || !this.lively ? QUIET : LIVELY; this.#act = { g: GESTURES[pool[Math.floor(Math.random() * pool.length)]], t: 0, long: 1.1 + Math.random() * 1.3 }; this.#rest = 0.25 + Math.random() * 1.2; }
    let act = 0; if (this.#act) { const a = this.#act; a.t += dt; act = smooth(0, 0.38, a.t) * (1 - smooth(a.long, a.long + 0.5, a.t)); if (a.t > a.long + 0.5) this.#act = null; } act *= (1 - move) * (1 - hammer) * (1 - sweep) * (1 - guard) * (1 - cheer);

    const stoop = (L.stoop ?? 0) + sad * 0.2 + pour * 0.1 + sweep * 0.2 + hit * 0.1 + this.bow;
    const hip = V(Math.sin(w) * 0.018 * move + shift, HIP + Math.cos(w * 2) * 0.014 * move - 0.012 - sit * 0.63 + breath * 0.003 - this.bow * 0.02 + cheer * Math.abs(Math.sin(t * 7)) * 0.05, -this.bow * 0.12 - sit * 0.1);
    hips.position.copy(hip); hips.rotation.set(stoop * 0.35, -Math.cos(w) * 0.1 * move, shift * 0.8, 'YXZ');
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, p = (this.#phase + i * 0.5) % 1, A = stride * 0.31 * move, on = p < 0.6, q = on ? p / 0.6 : (p - 0.6) / 0.4;
      const at = V(s * lerp(0.1, 0.07, move), on ? smooth(0.7, 1, q) * 0.05 * move : Math.sin(q * PI) * 0.09 * move, on ? lerp(A, -A, q) : lerp(-A, A, smooth(0, 1, q))); let pitch = (on ? smooth(0.6, 1, q) * 0.5 : lerp(0.5, -0.25, q)) * move;
      if (sit > 0.01) { at.lerp(V(s * 0.09, 0.0, -0.36), sit); pitch = lerp(pitch, 1.35, sit); } // on his knees, as one sits at a low table
      at.y += 0.085; const top = V(s * 0.085, -0.03, 0).applyEuler(hips.rotation).add(hip), knee = joint(top, at, LEG, LEG, V(s * 0.16, 0, 1), V()), toes = V(s * 0.1, 0, 1);
      aim(thigh[i], top, knee, toes); aim(shin[i], knee, at, toes); foot[i].position.copy(at); foot[i].rotation.set(pitch, s * 0.12, 0, 'YXZ');
    }
    const low = V(0, 0.15, 0).applyEuler(hips.rotation).add(hip); chest.position.copy(low); chest.rotation.set(stoop + 0.03 * move + breath * 0.012 - act * 0.02 + this.#beat * 0.012, Math.cos(w) * 0.08 * move + Math.sin(t * 1.3) * 0.12 * sweep - blow * 0.25 - act * 0.05, -shift, 'YXZ');
    const neck = V(0, 0.453, 0.01).applyEuler(chest.rotation).add(low); skull_.position.copy(neck);
    let yaw = Math.sin(t * 0.37) * 0.25 * (1 - move) * (1 - write), pitch = Math.sin(t * 0.29) * 0.05, wantY = yaw, wantP = pitch, sees = false;
    if (this.gaze) { const g = this.gaze, d = Math.hypot(g.x - this.position.x, g.z - this.position.z); if (d < 9) { sees = true; wantY = wrap(Math.atan2(g.x - this.position.x, g.z - this.position.z) - this.yaw); wantP = -Math.atan2(g.y + 1.55 - this.eyes.y, Math.max(0.5, d)); yaw = clamp(wantY * 0.86, -1.05, 1.05); pitch = clamp(wantP * 0.8, -0.5, 0.4); } }
    this.#look[0] = lerp(this.#look[0], yaw, soft(5)); this.#look[1] = lerp(this.#look[1], pitch, soft(6)); const nod = this.#beat * 0.05 + (speaks ? Math.sin(time * 2.1) * 0.03 : 0);
    skull_.rotation.set(this.#look[1] + stoop * -0.35 + sad * 0.35 + this.bow * 0.5 + nod, this.#look[0] - Math.cos(w) * 0.04 * move, Math.sin(t * 0.6) * 0.025 + (speaks ? Math.sin(time * 1.3) * 0.05 : 0) + sad * 0.05, 'YXZ');
    this.face.update(dt, time, this.talking, [clamp((wantY - this.#look[0]) * 2.2, -1, 1), clamp((wantP - this.#look[1]) * 2.2 + write * 0.2 + (pour + sweep + hammer) * 0.4, -1, 1), sees], sad > 0.3 ? -0.75 : cheer > 0.3 ? 1 : undefined);

    const follow = new THREE.Euler(0, chest.rotation.y * 0.6, 0), under = (s) => V(-s * 0.4, -1, -0.15);
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, right = i === 1, swing = Math.cos(w) * move * (i ? 1 : -1), shoulder = V(s * ARM[0], ARM[1] - HIP - 0.15, 0).applyEuler(chest.rotation).add(low), busy = L.hold && right;
      const at = V(s * 0.262, 0.93 + Math.abs(swing) * 0.02, 0.045 + swing * 0.19), to = (x, y, z, k) => { if (k > 0.004) at.lerp(V(x, y, z).applyEuler(follow), k); };
      let curl = 0.42 + 0.06 * Math.sin(t * 0.8 + i), first = curl * 0.8, thumb = 0.25, palm = null, grip = 0; const palmTo = (d, k) => { palm = palm ? palm.lerp(d, k) : under(s).lerp(d, k); };
      if (woman && !L.hold) { const k = stand * (1 - move); to(s * 0.028, 1.01, 0.21, k); palmTo(V(0, -0.25, -1), k); curl = lerp(curl, 0.3, k); } // hands laid over each other
      else if (!L.hold && !L.bucket) { const k = stand * (1 - move) * (L.kind === 'man' ? 0.55 : 0.25); to(s * 0.24, 0.95, 0.09, k); }
      if (L.hold === 'kettle') { to(s > 0 ? 0.09 : -0.17, s > 0 ? 1.0 : 1.09, 0.27, 1 - move * 0.5); if (!right) { palmTo(V(0, 1, -0.2), 0.8); curl = 0.35; } }
      if (L.hold === 'rod') to(right ? -0.16 : 0.02, right ? 1.02 : 0.98, right ? 0.3 : 0.36, 1 - move); if (L.hold === 'spear') to(-0.31, 1.13, 0.15, i); if (L.hold === 'broom') { to(s * 0.05 - 0.05, right ? 1.16 : 0.97, 0.27, 1 - move * 0.35); grip = 1; } if (L.hold === 'hammer' && right) to(-0.27, 0.92, 0.12, 1 - hammer); if (L.hold === 'brush' && right) to(-0.2, 1.08, 0.25, 1 - write);
      to(s * 0.1, 0.8, 0.22, sit); if (sit > 0.3) { palmTo(V(0, -1, -0.1), sit); curl = lerp(curl, 0.25, sit); } to(s * 0.03, 1.02, 0.19, sad); if (sad > 0.3) palmTo(V(-s * 0.4, -0.2, -1), sad);
      if (right) { to(-0.1 + Math.sin(t * 2.2) * 0.05, 1.42 + Math.sin(t * 3.1) * 0.045, 0.36, write); to(-0.2 + blow * -0.05, lerp(1.0, 1.66, blow), lerp(0.4, 0.08, blow), hammer); to(-0.17, 1.27, 0.38, point); if (point > 0.3) { first = 0; curl = lerp(curl, 1.45, point); } } else { to(0.16, 1.18, 0.3, write); to(0.12, 0.98, 0.36, hammer); if (write > 0.3) palmTo(V(0, 1, -0.3), write); }
      to(s * 0.06 + Math.sin(t * 1.3) * 0.14, i ? 1.1 : 0.9, 0.31, sweep); to(i ? -0.1 : 0.05, i ? 1.18 : 1.0, 0.36, pour); to(s * 0.06, 1.05, 0.22, hold); if (hold > 0.3) palmTo(V(-s, 0.3, 0), hold); to(s * 0.3, 1.68 + Math.sin(t * 9 + i) * 0.05, 0.06, cheer); if (cheer > 0.3) { curl = lerp(curl, 1.3, cheer); first = curl; }
      if (guard && !i) to(0.23, 0.94, 0.03, guard);
      const act_ = this.#act && (right && !busy ? this.#act.g.r : !right ? this.#act.g.l ?? (busy || L.hold ? this.#act.g.r : null) : null);
      if (act_ && act > 0.01 && !(L.hold === 'broom' || L.hold === 'kettle' && right)) { const [x, y, z, way, c, f] = act_, bob = this.#beat * 0.028; to(s * x, 1.115 + y - bob + 0.012 * Math.sin(time * 3.1 + i), z + bob * 0.8, act); palmTo(PALM(way, s), act); curl = lerp(curl, c + this.#beat * 0.14, act); first = lerp(first, f ?? c * 0.7, act); thumb = lerp(thumb, 0.1, act); }
      if (busy || L.bucket && right || grip) { curl = first = 1.42; thumb = 0.95; }
      at.y += hip.y - HIP + sit * 0.38; const soul = this.#hands[i]; if (!soul.lengthSq()) soul.copy(at); soul.lerp(at, soft(hammer > 0.3 ? 40 : 13)); const wrist = soul.clone(), elbow = arm(shoulder, wrist, UPPER, FORE, V(s * 0.75, -0.7, -0.62), V(0, 0.12, 0.02).applyQuaternion(skull_.quaternion).add(neck), 0.17);
      aim(upper[i], shoulder, elbow, under(s)); aim(fore[i], elbow, wrist, under(s)); const along = V().subVectors(wrist, elbow).normalize(), dir = along.clone().lerp(V(0, 0.15, 1), palm && act > 0.1 ? 0.25 * act : 0).add(V(0, -0.1 * (1 - move), 0)).normalize(); aim(hand[i], wrist, wrist.clone().add(dir), palm ?? under(s));
      closeHand(this.rig, i, curl, first, thumb, t);
      // The sleeve hangs from the arm and comes a little late.
      const from = elbow.clone().lerp(wrist, 0.305), down = V(0, -1, 0), side = down.clone().addScaledVector(along, -down.dot(along)).add(V(-s * 0.1, 0, -0.42)).normalize().add(V(0, -0.55, 0)).normalize(), was = this.#swing[i]; if (!was.lengthSq()) was.copy(side); const last = this[`p${i}`] ?? (this[`p${i}`] = from.clone()); was.addScaledVector(V().subVectors(last, from), 2.2).add(V(0, 0, -v * 0.02)).lerp(side, soft(8.5)).normalize(); last.copy(from); aim(sleeve[i], from, from.clone().add(was), along);
    }
    // Hair and the knot of the sash follow a moment later.
    const lag = this.#lag; lag[0] = lerp(lag[0], skull_.rotation.y, soft(6)); lag[1] = lerp(lag[1], Math.min(v, 3) * 0.16 + Math.abs(Math.sin(w)) * 0.05 * move, soft(5)); const big = L.head ?? 1;
    tail.quaternion.copy(skull_.quaternion).slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(chest.rotation.x * 0.4, lag[0] * 0.8, 0)), 0.55).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lag[1] + Math.sin(t * 1.1) * 0.02, 0, (lag[0] - skull_.rotation.y) * 0.5 + Math.sin(w) * 0.06 * move))); tail.position.copy(V(0, 0.165 * big, -0.125 * big).applyQuaternion(skull_.quaternion)).add(neck);
    sash.position.copy(V(0, 0.01, -0.15).applyEuler(chest.rotation)).add(low); sash.quaternion.copy(chest.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lag[1] * 0.4, 0, Math.sin(w) * 0.07 * move + Math.sin(t * 0.9) * 0.015)));
  }
}
