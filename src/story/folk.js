import * as THREE from 'three';
import { clamp, ID, Kit, lerp, smooth } from '../kit.js';
import { aim, Rig } from '../rig.js';
import { joint } from '../samurai.js';
import { makeSurface } from '../surface.js';

// The people of Kasumi. The same thirteen bones as the fighters, but no cloth simulation: their clothes are part of the skin.
// Every face is painted on a small canvas, three times: looking, blinking, talking.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), B = ID.BODY, PI = Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h), box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);

// ---- faces ----
// eye: colour of the iris. brow: thick, soft, angry, kind. old: lines. lash: long ones. beard: colour.
function paintFace(f, state) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
  const ink = '#1d1418', closed = state === 'blink' || f.smile;
  const line = (w, color, ...p) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); if (p.length === 6) g.quadraticCurveTo(...p.slice(2)); else g.lineTo(p[2], p[3]); g.stroke(); };
  for (const s of [-1, 1]) {
    const x = 128 + s * (f.wide ?? 40), y = f.old ? 128 : 134, w = f.old ? 17 : f.child ? 23 : 20, h = f.h ?? (f.old ? 10 : f.child ? 27 : f.lash ? 23 : 19);
    g.fillStyle = `rgba(214,72,60,${f.child ? 0.3 : 0.2})`; g.beginPath(); g.ellipse(x + s * 8, y + 36, 19, 9, 0, 0, 7); g.fill();
    if (closed) line(6, ink, x - w, y + 6, x, y + (f.smile && state !== 'blink' ? -12 : 16), x + w, y + 6);
    else {
      g.save(); g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 7); g.clip();
      g.fillStyle = '#f7f1ec'; g.fillRect(x - 40, y - 40, 80, 80);
      const iris = g.createLinearGradient(0, y - h, 0, y + h); iris.addColorStop(0, '#140d12'); iris.addColorStop(0.5, f.eye); iris.addColorStop(1, f.glow ?? f.eye);
      g.fillStyle = iris; g.beginPath(); g.ellipse(x - s * 1.5, y + 2, w * 0.68, h * 0.92, 0, 0, 7); g.fill();
      g.fillStyle = '#0c0709'; g.beginPath(); g.ellipse(x - s * 1.5, y + 2, w * 0.28, h * 0.42, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(20,10,16,.4)'; g.fillRect(x - 40, y - h, 80, h * 0.5);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 6, y - h * 0.36, f.old ? 3 : 5.6, 0, 7); g.arc(x + 6, y + h * 0.4, 2.6, 0, 7); g.fill(); g.restore();
      line(f.lash ? 8 : 6.5, ink, x - w - 1, y - h * 0.3, x, y - h * 1.42, x + w + 1, y - h * 0.3); // the upper lid carries the whole look
      if (f.lash) { line(5, ink, x + s * w, y - h * 0.35, x + s * (w + 9), y - h * 0.72); }
      line(2, 'rgba(60,30,30,.6)', x - w * 0.6, y + h, x, y + h * 1.14, x + w * 0.6, y + h);
    }
    const by = y - h - (f.old ? 17 : 14), tilt = { angry: 8, kind: -7, soft: -2 }[f.brow] ?? 0;
    line(f.thick ?? 6, f.hair, x - s * 19, by + tilt, x, by - 8, x + s * 21, by + 4 - tilt * 0.4);
    if (f.old) { line(2.4, 'rgba(92,44,34,.55)', x + s * 22, y + 2, x + s * 33, y - 6); line(2.4, 'rgba(92,44,34,.55)', x + s * 22, y + 8, x + s * 34, y + 9); line(3, 'rgba(92,44,34,.4)', 128 + s * 17, 166, 128 + s * 30, 178, 128 + s * 29, 198); }
  }
  line(2.6, 'rgba(120,58,44,.6)', 125, 168, 128, 172, 132, 168);
  const my = 194;
  if (state === 'talk') { g.fillStyle = '#7c211f'; g.beginPath(); g.ellipse(128, my + 1, 10, 8, 0, 0, 7); g.fill(); g.fillStyle = '#e88a84'; g.beginPath(); g.ellipse(128, my + 5, 6, 3, 0, 0, 7); g.fill(); }
  else line(3.6, f.lash ? '#b03a3a' : '#7a3a30', 118, my, 128, my + (f.stern ? -4 : 6), 138, my);
  if (f.beard) { g.fillStyle = f.beard; g.beginPath(); g.moveTo(98, 186); g.quadraticCurveTo(128, 172, 158, 186); g.quadraticCurveTo(128, 194, 98, 186); g.fill(); if (f.goatee) { g.beginPath(); g.moveTo(112, 212); g.quadraticCurveTo(128, 262, 144, 212); g.fill(); } }
  if (f.soot) { g.fillStyle = 'rgba(30,24,28,.55)'; g.beginPath(); g.ellipse(180, 172, 16, 6, -0.4, 0, 7); g.ellipse(88, 92, 12, 5, 0.3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// The front of the head: a soft egg with a small chin. The picture is projected onto it from the front.
function faceShape(skin) {
  const g = sph(0.112, 44, 34), p = g.attributes.position, uv = [], c = new THREE.Color(skin), col = [], mat = [];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const down = smooth(0.02, -0.11, y);
    x *= 1 - down * 0.34; z = z * (1 - down * 0.1) + down * 0.012; y *= 1.16; if (z > 0.09) z = 0.09 + (z - 0.09) * 0.72;
    z += Math.exp(-((x / 0.011) ** 2) - ((y + 0.03) / 0.016) ** 2) * 0.014 * (z > 0 ? 1 : 0); // the nose
    p.setXYZ(i, x, y, z); uv.push(z > 0 ? 0.5 + x / 0.2 : 0, z > 0 ? 0.5 + y / 0.236 : 0); col.push(c.r, c.g, c.b); mat.push(B, 0, 0);
  }
  for (const [n, d, k] of [['uv', uv, 2], ['color', col, 3], ['aMat', mat, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, k));
  g.computeVertexNormals(); return g;
}

// One lock of hair: thin at both ends, so nothing sticks out where it grows.
const lock = (r, l) => new THREE.LatheGeometry([[0, 0], [r * 0.55, l * 0.18], [r, l * 0.5], [r * 0.8, l * 0.78], [0, l]].map(([a, b]) => new THREE.Vector2(a, b - l / 2)), 7);
// ---- hair, in head space: the face is centred at y 0.12 ----
const HAIR = {
  cap(k, c, back = 0.02) { k.add(sph(0.122, 40, 28), { color: c, id: B, pos: [0, 0.142, -0.016], scale: [1, 1.1, 1] }); k.add(sph(0.1, 16, 10), { color: c, id: B, pos: [0, 0.07, -0.05], scale: [1.02, 1, 0.8] }); for (const s of [-1, 1]) k.add(sph(0.03), { color: c, id: B, pos: [s * 0.103, 0.1, 0.012 + back], scale: [0.5, 2, 1] }); },
  fringe(k, c, n = 7, len = 0.062, part = 0) { for (let i = 0; i < n; i++) { const a = lerp(-1.15, 1.15, i / (n - 1)), l = len * (1 + 0.35 * Math.sin(i * 2.7)) * (Math.abs(a - part) < 0.2 ? 0.55 : 1); const h = 0.243 - l * 0.8; k.add(lock(0.026, l * 2.1), { color: c, id: B, pos: [Math.sin(a) * 0.107, h, Math.cos(a) * 0.112 - 0.012], rot: [-0.32 * Math.cos(a), 0, Math.sin(a) * 0.34 + (a > part ? 0.2 : -0.2)], scale: [1.15, 1, 0.55] }); } },
  bun(k, c, pin) { HAIR.cap(k, c); HAIR.fringe(k, c, 7, 0.045, 0.2); k.add(sph(0.062), { color: c, id: B, pos: [0, 0.262, -0.062] }); k.add(new THREE.TorusGeometry(0.04, 0.012, 6, 14), { color: pin, id: B, pos: [0, 0.232, -0.05], rot: [PI / 2 - 0.5, 0, 0] }); k.add(cyl(0.004, 0.004, 0.2), { color: '#e6b85a', id: B, pos: [0, 0.264, -0.066], rot: [0, 0.3, 1.2] }); },
  long(k, c, pin) { HAIR.cap(k, c); HAIR.fringe(k, c, 9, 0.066, 0.1); k.add(cyl(0.1, 0.07, 0.3, 14), { color: c, id: B, pos: [0, -0.03, -0.07], scale: [1.05, 1, 0.5] }); for (const s of [-1, 1]) k.add(new THREE.CapsuleGeometry(0.017, 0.17, 4, 8), { color: c, id: B, pos: [s * 0.108, 0.03, 0.045], rot: [0, 0, s * 0.05] }); k.add(sph(0.024, 8, 6), { color: pin, id: B, pos: [0.1, 0.215, 0.03] }); for (let i = 0; i < 5; i++) k.add(sph(0.015, 8, 6), { color: '#ffd9e2', id: B, pos: [0.108 + Math.sin(i * 1.257) * 0.022, 0.215 + Math.cos(i * 1.257) * 0.022, 0.04] }); },
  topknot(k, c) { HAIR.cap(k, c, -0.02); k.add(new THREE.CapsuleGeometry(0.02, 0.07, 4, 8), { color: c, id: B, pos: [0, 0.283, -0.03], rot: [1.2, 0, 0] }); k.add(cyl(0.02, 0.02, 0.022), { color: '#d8cdb8', id: B, pos: [0, 0.274, -0.062], rot: [1.2, 0, 0] }); },
  short(k, c) { HAIR.cap(k, c); HAIR.fringe(k, c, 8, 0.056, -0.3); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + (i % 3) * 0.025; k.add(lock(0.026, 0.13), { color: c, id: B, pos: [Math.sin(a) * r * 1.1, 0.266 - r * 0.5, Math.cos(a) * r - 0.035], rot: [Math.cos(a) * 1.15 + 0.2, 0, -Math.sin(a) * 1.15] }); } },
  tied(k, c, pin) { HAIR.cap(k, c); HAIR.fringe(k, c, 6, 0.05, 0.3); k.add(new THREE.CapsuleGeometry(0.032, 0.17, 4, 8), { color: c, id: B, pos: [0, 0.13, -0.17], rot: [0.5, 0, 0], scale: [1, 1, 0.7] }); k.add(new THREE.TorusGeometry(0.114, 0.013, 6, 26), { color: pin, id: B, pos: [0, 0.19, -0.008], rot: [PI / 2 - 0.12, 0, 0], scale: [1, 1.02, 1.6] }); },
  bald(k, c) { k.add(sph(0.114, 20, 14), { color: c, id: B, pos: [0, 0.137, -0.012], scale: [1, 1.08, 1] }); },
};
// ---- what they hold, in the space of the right hand: y runs along the lower arm, the fist is at 0.31 ----
const HOLD = {
  brush(k) { k.add(cyl(0.008, 0.008, 0.22, 6), { color: '#5a3a24', id: B, pos: [0, 0.33, 0.05], rot: [1.1, 0, 0] }); k.add(new THREE.ConeGeometry(0.014, 0.06, 7), { color: '#0d0b10', id: B, pos: [0, 0.39, 0.165], rot: [1.1, 0, 0] }); },
  hammer(k) { k.add(cyl(0.013, 0.013, 0.36, 6), { color: '#6b4a2c', id: B, pos: [0, 0.31, 0.1], rot: [PI / 2, 0, 0] }); k.add(box(0.07, 0.13, 0.07), { color: '#4d525c', id: B, pos: [0, 0.31, 0.28] }); },
  spear(k) { k.add(cyl(0.014, 0.014, 2.2, 7), { color: '#3a2018', id: B, pos: [0, 0.3, 0.35], rot: [PI / 2, 0, 0] }); k.add(new THREE.ConeGeometry(0.03, 0.26, 5), { color: '#c9ced8', id: B, pos: [0, 0.3, -0.86], rot: [-PI / 2, 0, 0] }); },
  kettle(k) { k.add(sph(0.085), { color: '#2a2b33', id: B, pos: [0, 0.34, 0.16], scale: [1, 0.85, 1] }); k.add(new THREE.TorusGeometry(0.07, 0.008, 6, 14, PI), { color: '#b07a3a', id: B, pos: [0, 0.34, 0.09], rot: [-PI / 2, 0, 0] }); k.add(cyl(0.01, 0.02, 0.1, 6), { color: '#2a2b33', id: B, pos: [0, 0.42, 0.16], rot: [-0.5, 0, 0] }); },
  broom(k) { k.add(cyl(0.012, 0.012, 1.3, 6), { color: '#8a6a3e', id: B, pos: [0, 0.31, 0.28], rot: [PI / 2, 0, 0] }); k.add(new THREE.ConeGeometry(0.11, 0.36, 8), { color: '#a98a4c', id: B, pos: [0, 0.31, 1.02], rot: [-PI / 2, 0, 0], scale: [1, 1, 0.5] }); },
};

const HEM = { woman: 0.1, child: 0.42, man: 0.5 };
// name -> look. kind: woman, man, child. size: height against a grown man.
export const FOLK = {
  Ren: { kanji: '蓮', color: '#8fd0ff', kind: 'child', size: 0.72, head: 1.3, skin: '#f0c8a6', hair: 'short', hairC: '#2a1c22', robe: '#2f6f8f', skirt: '#2f6f8f', belt: '#b8934a', under: '#f4ead6', bell: true, face: { eye: '#3f86c9', glow: '#9fdcff', child: true, brow: 'kind', thick: 5 } },
  'O-Kiku': { kanji: '菊', color: '#ffc46b', kind: 'woman', size: 0.88, head: 1.1, skin: '#e3b795', hair: 'bun', hairC: '#b9b4b6', pin: '#d8653a', robe: '#8a4a3c', skirt: '#7a4034', belt: '#e2c07a', under: '#f1e4cc', stoop: 0.16, hold: 'kettle', apron: '#e6dcc6', face: { eye: '#6b4a34', old: true, brow: 'kind', smile: true } },
  Daigo: { kanji: '大', color: '#b6d56a', kind: 'man', size: 1.06, head: 1.08, skin: '#c98e63', hair: 'tied', hairC: '#2b1d17', pin: '#e9e2d0', robe: '#5d7a44', skirt: '#5d7a44', belt: '#3a4a2e', under: '#e6dcc4', wide: 1.12, hold: 'broom', face: { eye: '#6a4b2a', brow: 'kind', thick: 9, smile: true } },
  Tetsu: { kanji: '鉄', color: '#ff8f5a', kind: 'man', size: 0.97, head: 1.08, skin: '#d9a07a', hair: 'tied', hairC: '#7a2a1c', pin: '#1f2a44', robe: '#39405a', skirt: '#39405a', belt: '#8a4a2a', under: '#c9b79a', bare: true, apron: '#5a3a28', hold: 'hammer', face: { eye: '#c06a2c', glow: '#ffb25a', brow: 'angry', lash: true, soot: true, stern: true } },
  Nami: { kanji: '波', color: '#7fe0d0', kind: 'woman', size: 0.93, head: 1.1, skin: '#efcbb0', hair: 'long', hairC: '#1d3a48', pin: '#7fe0d0', robe: '#5fa6a8', skirt: '#4c8d94', belt: '#f0e2c0', under: '#f7f0e2', face: { eye: '#2f8f8a', glow: '#a4fff0', lash: true, brow: 'soft', thick: 4, stern: true } },
  Iwao: { kanji: '岩', color: '#b9c2d6', kind: 'man', size: 1.02, head: 1.06, skin: '#cf9d78', hair: 'topknot', hairC: '#d3d3d8', robe: '#3b4256', skirt: '#30364a', belt: '#7c2a20', under: '#d8d2c2', armour: true, hold: 'spear', stoop: 0.05, face: { eye: '#59606e', old: true, brow: 'angry', thick: 9, beard: '#dcdce2', goatee: true, stern: true } },
  Setsu: { kanji: '雪', color: '#9ec8ff', kind: 'woman', size: 0.95, head: 1.1, skin: '#f7d9c6', hair: 'long', hairC: '#26243c', pin: '#ff6a4a', robe: '#a59aa8', skirt: '#a82a26', belt: '#a82a26', under: '#e8dccb', ink: true, hold: 'brush', face: { eye: '#3f63b8', glow: '#a9c8ff', lash: true, brow: 'kind', thick: 4 } },
  Hachi: { kanji: '鴉', color: '#ffb52e', kind: 'man', size: 1.12, head: 1.06, skin: '#c58a62', hair: 'short', hairC: '#17131c', robe: '#241a26', skirt: '#1d1a2c', belt: '#a3421f', under: '#e6dcc4', wide: 1.18, face: { eye: '#7a4a1c', glow: '#ffb25a', h: 14, brow: 'soft', thick: 11, beard: '#17131c', goatee: true } },
  // The one under the oni mask, and a traveller who comes much later.
  Haru: { kanji: '春', color: '#ff9db8', kind: 'man', size: 1, head: 1.06, skin: '#d9a684', hair: 'short', hairC: '#3b2a26', robe: '#46548a', skirt: '#46548a', belt: '#e0170f', under: '#e6dcc4', face: { eye: '#7a4a2c', glow: '#e0a060', brow: 'kind', h: 15, thick: 7 } },
  Girl: { kanji: '旅', color: '#c8e6a0', kind: 'child', size: 0.8, head: 1.25, skin: '#e9bd98', hair: 'tied', hairC: '#4a2c1e', pin: '#6fa04a', robe: '#8a6a3a', skirt: '#8a6a3a', belt: '#4a6a3a', under: '#efe4cc', face: { eye: '#5a8a3a', glow: '#c4f08a', child: true, lash: true, brow: 'kind', thick: 5 } },
  Sahei: { kanji: '平', color: '#ffc46b', kind: 'man', size: 0.94, head: 1.08, skin: '#d9a884', hair: 'topknot', hairC: '#dcdce0', robe: '#5a5146', skirt: '#4a4238', belt: '#8a7a5a', under: '#e6dcc4', stoop: 0.18, face: { eye: '#6b5a4a', old: true, brow: 'kind', smile: true, beard: '#e6e6ea' } },
  Genzo: { kanji: '玄', color: '#e2b04a', kind: 'man', size: 1.08, head: 1.05, skin: '#d3a07c', hair: 'topknot', hairC: '#3a3238', robe: '#3c2246', skirt: '#2e1a38', belt: '#d8a646', under: '#f0e4cc', wide: 1.1, coat: '#5a2f5e', face: { eye: '#7a5230', h: 13, brow: 'soft', thick: 9, beard: '#3a3238', stern: true } },
};

const plain = (outfit) => { // clothes and hands as stiff pieces on their bones
  const L = outfit, plates = { hips: new Kit(), chest: new Kit(), head: new Kit() }; for (const n of ['upper', 'fore', 'thigh', 'shin', 'foot']) plates[n] = [new Kit(), new Kit()];
  const add = (kit, g, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) => kit.add(g, { color, id: B, pos, rot, scale });
  // The collar, crossed left over right, and the bow of the belt.
  const w = L.slim ?? 1, band = (s, r, color, out) => add(plates.chest, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.01, 0.455, -0.072), V(s * 0.068, 0.44, -0.02), V(s * 0.07, 0.4, 0.062 * w + out), V(s * 0.052, 0.345, 0.128 * w + out), V(s * 0.012, 0.25, 0.158 * w + out), V(s * -0.05, 0.12, 0.139 * w + out)]), 22, r, 7), color);
  for (const s of [-1, 1]) { band(s, 0.021, L.under, s > 0 ? 0.008 : 0.002); band(s * 1.32, 0.015, new THREE.Color(L.robe).multiplyScalar(0.7), s > 0 ? 0.004 : -0.002); }
  add(plates.chest, new THREE.SphereGeometry(0.06, 12, 8), L.skin, [0, 0.385, 0.05 * w], [0, 0, 0], [0.9, 1.1, 0.95]);
  add(plates.hips, cyl(0.168, 0.176, 0.13, 24), L.belt, [0, 0.13, 0], [0, 0, 0], [1.04, 1, 0.84]);
  if (L.kind === 'woman') { add(plates.hips, box(0.2, 0.17, 0.07), L.belt, [0, 0.17, -0.165], [0.12, 0, 0]); add(plates.hips, cyl(0.172, 0.172, 0.02, 24), L.under, [0, 0.135, 0], [0, 0, 0], [1.05, 1, 0.86]); }
  else { add(plates.hips, new THREE.CapsuleGeometry(0.014, 0.16, 3, 6), L.belt, [0.07, 0.0, 0.16], [0.05, 0, 0.15]); add(plates.hips, new THREE.CapsuleGeometry(0.014, 0.12, 3, 6), L.belt, [0.1, 0.02, 0.155], [0.05, 0, 0.4]); }
  if (L.apron) add(plates.hips, box(0.24, 0.42, 0.012), L.apron, [0, -0.13, 0.178], [-0.06, 0, 0]);
  if (L.coat) for (const s of [-1, 1]) { add(plates.chest, box(0.13, 0.5, 0.03), L.coat, [s * 0.135, 0.12, 0.125], [-0.02, s * 0.35, s * -0.06]); add(plates.chest, sph(0.1), L.coat, [s * 0.19, 0.34, 0], [0, 0, s * -0.4], [1.1, 0.7, 1.15]); add(plates.chest, box(0.2, 0.62, 0.03), L.coat, [s * 0.1, 0.08, -0.165], [0.05, s * -0.2, 0]); }
  if (L.armour) { add(plates.chest, cyl(0.19, 0.175, 0.3, 20), '#2a3040', [0, 0.17, 0.004], [0, 0, 0], [1.04, 1, 0.86]); for (let i = 0; i < 4; i++) add(plates.chest, new THREE.TorusGeometry(0.188, 0.006, 5, 26), '#8c2f24', [0, 0.06 + i * 0.075, 0.004], [PI / 2, 0, 0], [1.04, 0.86, 1]); for (const i of [0, 1]) for (let r = 0; r < 3; r++) add(plates.upper[i], box(0.15, 0.075, 0.03), r % 2 ? '#333a4e' : '#2a3040', [0, 0.03 + r * 0.068, 0.07 + r * 0.006], [0.12, 0, 0]); }
  if (L.bell) { add(plates.hips, new THREE.CylinderGeometry(0.02, 0.034, 0.05, 12), '#eef2ff', [0.15, 0.02, 0.12]); add(plates.hips, sph(0.02, 10, 8), '#eef2ff', [0.15, 0.045, 0.12]); add(plates.hips, cyl(0.005, 0.005, 0.07, 5), '#d8432c', [0.15, 0.085, 0.12]); }
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, fore = plates.fore[i], skin = L.skin;
    if (!L.bare) add(fore, box(0.075, 0.21, L.kind === 'woman' ? 0.27 : 0.16), L.robe, [0, 0.14, L.kind === 'woman' ? 0.12 : 0.055], [0.08, 0, 0]); // the sleeve hangs from the arm
    if (!L.bare) add(fore, box(0.079, 0.02, L.kind === 'woman' ? 0.275 : 0.165), L.under, [0, 0.247, L.kind === 'woman' ? 0.125 : 0.058], [0.08, 0, 0]);
    add(fore, cyl(0.027, 0.032, 0.12, 9), skin, [0, 0.24, 0]); add(fore, sph(0.036), skin, [0, 0.318, 0], [0, 0, 0], [0.8, 1.15, 1]);
    add(fore, new THREE.CapsuleGeometry(0.011, 0.04, 3, 6), skin, [s * -0.02, 0.325, 0.03], [0.6, 0, 0]);
    for (let q = 0; q < 4; q++) add(fore, new THREE.CapsuleGeometry(0.0095, 0.035, 3, 6), L.ink && q < 2 ? '#14121c' : skin, [0, 0.358 - Math.abs(q - 1.5) * 0.004, -0.024 + q * 0.0165], [0.05 * (q - 1.5), 0, 0]);
    add(plates.foot[i], new THREE.CapsuleGeometry(0.038, 0.12, 4, 8), '#efe8da', [0, -0.035, 0.045], [PI / 2, 0, 0], [1, 1, 0.8]); add(plates.foot[i], box(0.085, 0.024, 0.23), '#6b4a2c', [0, -0.073, 0.045]); add(plates.foot[i], new THREE.TorusGeometry(0.036, 0.007, 5, 10, PI), L.belt, [0, -0.045, 0.075], [0.3, 0, 0], [1, 0.9, 1]);
  }
  if (L.hold) HOLD[L.hold](plates.fore[1]);
  const big = L.head ?? 1, hair = new Kit(); HAIR[L.hair](hair, L.hair === 'bald' ? L.skin : L.hairC, L.pin); for (const s of [-1, 1]) add(hair, sph(0.022, 8, 6), L.skin, [s * 0.108, 0.108, -0.004], [0, 0, 0], [0.5, 1.3, 0.9]);
  plates.head.add(hair.build(), { id: B, scale: big, color: '#fff' }); plates.head.parts[0].setAttribute('color', hair.build().getAttribute('color'));
  return plates;
};

// Only the head: face and hair as one group, for a fighter who takes his mask off.
export function head(name, own) {
  const L = FOLK[name], g = new THREE.Group(), k = new Kit(), big = L.head ?? 1; HAIR[L.hair](k, L.hairC, L.pin); for (const s of [-1, 1]) k.add(sph(0.022, 8, 6), { color: L.skin, id: B, pos: [s * 0.108, 0.108, -0.004], scale: [0.5, 1.3, 0.9] });
  k.add(cyl(0.05, 0.058, 0.14, 14), { color: L.skin, id: B, pos: [0, -0.02, -0.012] });
  const hair = new THREE.Mesh(k.build(), makeSurface(null, own)), face = new THREE.Mesh(faceShape(L.skin), makeSurface(paintFace({ hair: L.hairC, ...L.face }, 'look'), own)); face.position.y = 0.12; g.add(hair, face); g.scale.setScalar(big);
  for (const m of [hair, face]) { m.frustumCulled = false; m.layers.enable(2); } return g;
}

export class Folk {
  yaw = 0; speed = 0; gaze = null; pose = 'stand'; talking = 0; bow = 0; #phase = 0; #look = [0, 0]; #blink = 2; #mix = {}; #goal = null; #turn = null;

  constructor(name, x, z, yaw = 0) {
    const L = this.look = { ...FOLK[name], hakama: '#4a4038', sock: '#efe8da', wrap: FOLK[name].skin, closed: true, slim: FOLK[name].wide ?? (FOLK[name].kind === 'woman' ? 0.9 : 1), hem: HEM[FOLK[name].kind] };
    L.under = `#${new THREE.Color(L.under).multiplyScalar(0.62).getHexString()}`; // white cloth would outshine the lanterns
    if (L.kind !== 'woman') L.hakama = L.skirt; if (L.bare) L.wrap = L.skin;
    const own = this.own = { uAura: { value: new THREE.Vector4() }, uHit: { value: 0 }, uFade: { value: 0 } };
    this.name = name; this.group = new THREE.Group(); this.root = new THREE.Group(); this.position = this.group.position; this.position.set(x, 0, z); this.yaw = this.#look.at = yaw;
    this.rig = new Rig(plain(L), L, makeSurface(null, own)); this.root.add(this.rig.mesh); this.group.add(this.root); this.root.scale.setScalar(L.size);
    this.faces = ['look', 'blink', 'talk'].map((s) => paintFace({ hair: L.hairC, ...L.face }, s));
    this.skin = makeSurface(this.faces[0], own); this.face = new THREE.Mesh(faceShape(L.skin), this.skin); this.face.position.y = 0.12 * (L.head ?? 1); this.face.scale.setScalar(L.head ?? 1); this.face.frustumCulled = false; this.face.layers.enable(2);
    this.rig.head.add(this.face); this.off = (name.length * 1.7) % 5;
    this.update(0.016, 0, () => 1, null);
  }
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

  // floorAt(x, z, from). eye: where the camera is; people far from it are not moved at all.
  update(dt, time, floorAt, eye) {
    if (this.going) { const g = this.going; g[2] += dt; this.own.uFade.value = lerp(g[0], g[1], clamp(g[2] / g[3])); if (g[2] > g[3]) this.going = null; }
    if (this.held) this.held = false; else if (this.#goal) {
      const g = this.#goal, [x, z] = g.points[0], dx = x - this.position.x, dz = z - this.position.z, far = Math.hypot(dx, dz);
      if (far < 0.22) { g.points.shift(); if (!g.points.length) { this.#goal = null; g.done(); } }
      else { const to = wrap(Math.atan2(dx, dz) - this.yaw); this.yaw += clamp(to, -5 * dt, 5 * dt); this.speed = lerp(this.speed, g.speed * Math.max(0.15, Math.cos(clamp(to, -1.4, 1.4))) * (g.points.length === 1 ? clamp(far * 1.6, 0.35, 1) : 1), 1 - Math.exp(-dt * 6)); }
    } else { this.speed *= Math.exp(-dt * 9); if (this.#turn !== null) { const to = wrap(this.#turn - this.yaw); this.yaw += clamp(to, -3.4 * dt, 3.4 * dt); if (Math.abs(to) < 0.03) this.#turn = null; } }
    if (!this.led) { this.position.x += Math.sin(this.yaw) * this.speed * dt; this.position.z += Math.cos(this.yaw) * this.speed * dt; }
    if (this.free !== true && !this.led) this.position.y = lerp(this.position.y || 1, floorAt(this.position.x, this.position.z, (this.position.y || 1) + 1.2), this.position.y ? 1 - Math.exp(-dt * 14) : 1);
    this.root.rotation.y = this.yaw;
    if (eye && Math.hypot(eye.x - this.position.x, eye.z - this.position.z) > 45) return (this.group.visible = Math.hypot(eye.x - this.position.x, eye.z - this.position.z) < 75), undefined;
    this.group.visible = this.own.uFade.value < 0.995 && !this.unseen;

    // Blinking and talking are just another picture.
    this.talking = Math.max(0, this.talking - dt); this.#blink -= dt; if (this.#blink < -0.12) this.#blink = 1.6 + Math.random() * 3.5;
    this.skin.uniforms.uPattern.value = this.faces[this.#blink < 0 ? 1 : this.talking > 0 && Math.sin(time * 17) > -0.15 ? 2 : 0];

    const soft = (r) => 1 - Math.exp(-dt * r), mix = (n) => (this.#mix[n] = lerp(this.#mix[n] ?? 0, this.pose === n && this.speed < 0.3 ? 1 : 0, soft(5)));
    const v = this.speed / this.look.size, move = smooth(0.08, 0.7, v), stride = lerp(0.75, 1.25, smooth(0.5, 2.6, v)) * (this.look.kind === 'woman' ? 0.72 : 1); this.#phase = (this.#phase + v * dt / stride) % 1;
    const w = this.#phase * PI * 2, t = time + this.off, breath = Math.sin(t * 1.5) * (1 - move), shift = Math.sin(t * 0.45) * 0.03 * (1 - move);
    const sit = mix('sit'), write = mix('write'), hammer = mix('hammer'), sweep = mix('sweep'), pour = mix('pour'), guard = mix('guard'), sad = mix('sad'), hold = mix('hold'), point = mix('point'), cheer = mix('cheer'), folded = mix('stand') * (this.look.kind === 'woman' ? 1 : 0);
    const beat = (t * 0.95) % 1, blow = hammer * (beat < 0.55 ? smooth(0, 0.5, beat) : 1 - smooth(0.55, 0.68, beat)), hit = hammer * Math.exp(-Math.max(0, beat - 0.66) * 14) * (beat > 0.66);
    this.struck = hammer > 0.5 && beat > 0.66 && this.was <= 0.66; this.was = beat; // the hammer has just met the steel
    const stoop = (this.look.stoop ?? 0) + sad * 0.24 + pour * 0.12 + sweep * 0.2 + hit * 0.1 + this.bow, { hips, chest, head, thigh, shin, foot, upper, fore } = this.rig;
    const hip = V(Math.sin(w) * 0.018 * move + shift, 0.965 + Math.cos(w * 2) * 0.014 * move - 0.012 - sit * 0.63 + breath * 0.003 - this.bow * 0.02 + cheer * Math.abs(Math.sin(t * 7)) * 0.05, -this.bow * 0.12 - sit * 0.1);
    hips.position.copy(hip); hips.rotation.set(stoop * 0.35, -Math.cos(w) * 0.1 * move, shift * 0.8, 'YXZ');
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, p = (this.#phase + i * 0.5) % 1, A = stride * 0.31 * move, on = p < 0.6, q = on ? p / 0.6 : (p - 0.6) / 0.4;
      const at = V(s * lerp(0.1, 0.07, move), on ? smooth(0.7, 1, q) * 0.05 * move : Math.sin(q * PI) * 0.09 * move, on ? lerp(A, -A, q) : lerp(-A, A, smooth(0, 1, q))); let pitch = (on ? smooth(0.6, 1, q) * 0.5 : lerp(0.5, -0.25, q)) * move;
      if (sit > 0.01) { at.lerp(V(s * 0.09, 0.0, -0.36), sit); pitch = lerp(pitch, 1.35, sit); } // on his knees, as one sits at a low table
      at.y += 0.085; const top = V(s * 0.085, -0.03, 0).applyEuler(hips.rotation).add(hip), knee = joint(top, at, 0.45, 0.45, V(s * 0.16, 0, 1), V()), toes = V(s * 0.1, 0, 1);
      aim(thigh[i], top, knee, toes); aim(shin[i], knee, at, toes); foot[i].position.copy(at); foot[i].rotation.set(pitch, s * 0.12, 0, 'YXZ');
    }
    const low = V(0, 0.15, 0).applyEuler(hips.rotation).add(hip); chest.position.copy(low); chest.rotation.set(stoop + 0.03 * move + breath * 0.012, Math.cos(w) * 0.08 * move + Math.sin(t * 1.3) * 0.12 * sweep - blow * 0.25, -shift, 'YXZ');
    const neck = V(0, 0.5, 0.012).applyEuler(chest.rotation).add(low); head.position.copy(neck);
    let yaw = Math.sin(t * 0.37) * 0.25 * (1 - move) * (1 - write), pitch = Math.sin(t * 0.29) * 0.05;
    if (this.gaze) { const g = this.gaze, d = Math.hypot(g.x - this.position.x, g.z - this.position.z); if (d < 9) { yaw = clamp(wrap(Math.atan2(g.x - this.position.x, g.z - this.position.z) - this.yaw), -1.1, 1.1); pitch = clamp(-Math.atan2(g.y + 1.6 - this.position.y - 1.6 * this.look.size, Math.max(0.5, d)), -0.5, 0.4); } }
    this.#look[0] = lerp(this.#look[0], yaw, soft(5)); this.#look[1] = lerp(this.#look[1], pitch + (this.talking > 0 ? Math.sin(time * 6) * 0.025 : 0), soft(6));
    head.rotation.set(this.#look[1] + stoop * -0.35 + sad * 0.35 + this.bow * 0.5, this.#look[0] - Math.cos(w) * 0.04 * move, Math.sin(t * 0.6) * 0.02, 'YXZ');
    const follow = new THREE.Euler(0, chest.rotation.y * 0.5, 0);
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, swing = Math.cos(w) * move * (i ? 1 : -1), shoulder = V(s * 0.205, 0.335, 0).applyEuler(chest.rotation).add(low);
      const hand = V(s * 0.25, 0.86 + Math.abs(swing) * 0.02, 0.05 + swing * 0.17), to = (x, y, z, k) => { if (k > 0.004) hand.lerp(V(x, y, z).applyEuler(follow), k); };
      to(s * 0.035, 1.0, 0.235, folded * (this.look.hold ? 0 : 1)); // hands together in front
      if (this.look.hold === 'kettle') to(s > 0 ? 0.12 : -0.17, s > 0 ? 0.98 : 1.06, 0.3, 1 - move * 0.5);
      if (this.look.hold === 'spear') to(-0.32, 1.12, 0.16, i);
      to(s * 0.1, 0.8, 0.27, sit); to(s * 0.03, 1.02, 0.2, sad);
      if (i) { to(-0.12 + Math.sin(t * 2.2) * 0.05, 1.42 + Math.sin(t * 3.1) * 0.045, 0.43, write); to(-0.2 + blow * -0.05, lerp(1.0, 1.72, blow), lerp(0.44, 0.1, blow), hammer); to(-0.2, 1.25, 0.42, point); } else { to(0.16, 1.18, 0.34, write); to(0.14, 0.95, 0.42, hammer); }
      to(s * 0.06 + Math.sin(t * 1.3) * 0.14, i ? 1.06 : 0.86, 0.36, sweep); to(i ? -0.1 : 0.05, i ? 1.16 : 0.98, 0.42, pour); to(s * 0.07, 1.05, 0.26, hold); to(s * 0.32, 1.75 + Math.sin(t * 9 + i) * 0.05, 0.1, cheer);
      if (guard && !i) to(0.24, 0.9, 0.05, guard);
      hand.y += hip.y - 0.965 + sit * 0.38; const elbow = joint(shoulder, hand, 0.29, 0.31, V(s * 0.7, -0.6, -0.7), V());
      aim(upper[i], shoulder, elbow, V(s, 0.2, 0.55)); aim(fore[i], elbow, hand, V(0, -1, i && (guard || this.look.hold === 'spear') ? 0 : -0.35));
    }
  }
}
