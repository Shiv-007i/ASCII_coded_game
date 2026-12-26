import * as THREE from 'three';
import { addSeg, curvedPlate } from './armour.js';
import { ID, Kit, rng } from './kit.js';

// What Kage and Yuki wear, after the drawing docs/design/chatgpt/7.webp: the same cut for both, in fire and in ice.
// A fighter must be recognised by his outline: wide hat, thick scarf, pointed shoulders, ballooning trousers, bound shins.
const B = ID.BODY, S = ID.SCARF, PI = Math.PI, K = () => new Kit();
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const tor = (r, t, a = 8, b = 22) => new THREE.TorusGeometry(r, t, a, b), box = (...s) => new THREE.BoxGeometry(...s);

// A flat piece of stiff cloth or lacquer with a point: [[x, y], ...], bent backwards at the sides.
function blade(points, { t = 0.012, bend = 0 } = {}) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1, steps: 1 }), p = g.attributes.position;
  if (bend) for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getX(i) ** 2 * bend);
  g.computeVertexNormals(); return g;
}
const edge = (points, k = 1.0, dy = 0) => points.map(([x, y]) => [x * k, y * k + dy]);

export function dress(C) {
  const chest = K(), hips = K(), head = K(), r = rng(C.seed), cloth = (color, more) => ({ color, id: B, ...more }), hard = (color, shine = 0.55, more) => ({ color, id: B, sway: shine, ...more });

  // ---- head: a face in the shade, and a wild head of hair under the hat ----
  head.add(lathe([[0.056, -0.03], [0.05, 0.05], [0.052, 0.09]], 14), cloth(C.neck));
  head.add(new THREE.SphereGeometry(0.103, 18, 14), cloth(C.skin, { pos: [0, 0.1, 0.012], scale: [0.86, 1.1, 0.95] }));
  head.add(new THREE.SphereGeometry(0.111, 16, 12), cloth(C.hair, { pos: [0, 0.125, -0.022], scale: [0.95, 1.02, 0.98] }));
  for (let i = 0; i < 26; i++) { // tufts: long ones behind, short ones over the brow
    const a = (i / 26) * PI * 2, back = -Math.cos(a), L = 0.07 + Math.max(back, 0) * 0.055 + r() * 0.035, y = 0.13 - Math.max(back, 0) * 0.045 + (r() - 0.5) * 0.03, out = 0.098;
    head.add(new THREE.ConeGeometry(0.021 + r() * 0.008, L, 4), cloth(i % 3 ? C.hair : C.hairLight, { pos: [Math.sin(a) * out * 0.94, y - L * 0.32, Math.cos(a) * out - 0.012], rot: [PI - Math.cos(a) * 0.5, 0, Math.sin(a) * 0.62] }));
  }

  // ---- chest: a crossed robe with a bright collar ----
  chest.add(lathe([[0.15, -0.04], [0.17, 0.12], [0.198, 0.28], [0.178, 0.38], [0.085, 0.45], [0.058, 0.5]], 24), cloth(C.robe, { scale: [1.06, 1, 0.76] }));
  for (const s of [-1, 1]) {
    const w = s > 0 ? 0.004 : 0; // the left side lies on top
    addSeg(chest, [s * 0.088, 0.425, 0.095 + w], [s * -0.045, 0.17, 0.153 + w], 0.017, cloth(C.trim)); addSeg(chest, [s * 0.07, 0.42, 0.098 + w], [s * -0.062, 0.17, 0.15 + w], 0.013, cloth(C.under));
    addSeg(chest, [s * -0.045, 0.17, 0.153 + w], [s * -0.075, 0.03, 0.128 + w], 0.015, cloth(C.trim));
    // Shoulders: three pointed layers, each standing out a little further.
    for (let k = 0; k < 3; k++) {
      const pts = [[-0.1 - k * 0.012, 0], [0.1 + k * 0.012, 0], [0.128 + k * 0.014, -0.075 - k * 0.022], [0.02, -0.135 - k * 0.03], [-0.115 - k * 0.014, -0.07 - k * 0.02]], at = { pos: [s * (0.15 + k * 0.034), 0.415 - k * 0.052, 0], rot: [0, s * PI / 2, 0] }, lean = new THREE.Matrix4().makeRotationX(-0.72 + k * 0.17);
      chest.add(blade(edge(pts, 1.07, 0.003), { bend: 2.2 }).applyMatrix4(lean), (k === 2 ? cloth(C.trim) : hard(C.metal, 0.9)) && { ...(k === 2 ? cloth(C.trim) : hard(C.metal, 0.9)), ...at });
      chest.add(blade(pts, { t: 0.019, bend: 2.2 }).translate(0, 0, 0.0035).applyMatrix4(lean), { ...hard(k === 2 ? C.robe : C.plate, k === 2 ? 0 : 0.42), ...at });
    }
  }
  // The scarf, wound thick around the neck.
  for (const [R, t, y, z, a, col] of [[0.112, 0.06, 0.43, 0.004, 0.16, C.red], [0.104, 0.05, 0.492, 0.008, -0.1, C.deep], [0.098, 0.038, 0.54, 0.0, 0.1, C.red]]) chest.add(tor(R, t, 12, 30), { color: col, id: S, pos: [0, y, z], rot: [PI / 2 + a, 0.06, 0], scale: [1.14, 1.06, 1] });
  for (const [x, turn] of [[0.075, 0.3], [-0.06, -0.24]]) chest.add(blade([[-0.045, 0.05], [0.05, 0.055], [0.062, -0.13], [0.0, -0.2], [-0.05, -0.12]], { t: 0.014, bend: 1.5 }), { color: C.red, id: S, pos: [x, 0.4, 0.135], rot: [-0.24, turn, turn * 0.5] });

  // ---- hips: a broad sash with a knot, two falling ends, a pointed apron ----
  hips.add(lathe([[0.19, -0.16], [0.182, 0], [0.156, 0.12], [0.148, 0.16]], 18), cloth(C.hakama, { scale: [1.05, 1, 0.84] }));
  hips.add(lathe([[0.176, 0.03], [0.172, 0.085], [0.162, 0.165]], 22), cloth(C.sash, { scale: [1.09, 1, 0.9] }));
  for (const [y, t] of [[0.045, 0.011], [0.098, 0.009], [0.158, 0.011]]) hips.add(tor(0.171, t, 6, 26), cloth(C.sashDark, { pos: [0, y, 0], rot: [PI / 2, 0, 0], scale: [1.1, 0.91, 1] }));
  hips.add(new THREE.OctahedronGeometry(0.045, 1), cloth(C.sash, { pos: [0.012, 0.095, 0.168], scale: [1.35, 1, 0.75] }));
  for (const s of [-1, 1]) {
    hips.add(new THREE.CapsuleGeometry(0.021, 0.055, 3, 8), cloth(C.sash, { pos: [0.012 + s * 0.06, 0.105, 0.16], rot: [0, 0, s * 1.15], scale: [1, 1, 0.6] }));
    hips.add(blade([[-0.03, 0], [0.03, 0], [0.042, -0.3], [0.005, -0.375], [-0.036, -0.29]], { t: 0.009 }), cloth(s > 0 ? C.sash : C.sashDark, { pos: [0.012 + s * 0.028, 0.085, 0.17 + (s > 0 ? 0.006 : 0)], rot: [-0.2, s * 0.1, s * 0.1] }));
  }
  for (const a of [0.62, -0.62, PI]) { // short stiff panels under the sash; the long ones are moving cloth
    const pts = [[-0.085, 0.02], [0.085, 0.02], [0.112, -0.17], [0.0, -0.265], [-0.112, -0.17]], at = { pos: [Math.sin(a) * 0.19, 0.03, Math.cos(a) * 0.158], rot: [0, a, 0] }, tilt = new THREE.Matrix4().makeRotationX(-0.3);
    hips.add(blade(edge(pts, 1.08, 0.004), { bend: 2 }).applyMatrix4(tilt), cloth(C.trim, at)); hips.add(blade(pts, { t: 0.018, bend: 2 }).applyMatrix4(tilt), cloth(C.robe, at));
  }

  // ---- arms: wide short sleeves are moving cloth; bound forearms with a plate ----
  const upper = [0, 1].map(() => K().add(lathe([[0.066, -0.02], [0.062, 0.14], [0.052, 0.29]], 14), cloth(C.robe)).add(tor(0.053, 0.011, 6, 16), cloth(C.trim, { pos: [0, 0.27, 0], rot: [PI / 2, 0, 0] })));
  const fore = [0, 1].map((i) => {
    const side = i ? -1 : 1, kit = K().add(lathe([[0.046, -0.01], [0.042, 0.1], [0.032, 0.255]], 14), cloth(C.wrap));
    for (let k = 0; k < 5; k++) kit.add(tor(0.0455 - k * 0.0024, 0.0055, 5, 16), cloth(k % 2 ? C.trim : C.wrapLight, { pos: [0, 0.035 + k * 0.05, 0], rot: [PI / 2 + 0.24 * (k % 2 ? 1 : -1), 0, 0] }));
    kit.add(curvedPlate({ r: 0.056, rTop: 0.043, arc: 1.75, h: 0.19, t: 0.011, segA: 6, segH: 2 }), hard(C.plate, 0.5, { pos: [0, 0.13, 0], rot: [PI, side * PI / 2, 0] }));
    for (const [y, R, h] of [[0.036, 0.0585, 0.012], [0.222, 0.047, 0.012]]) kit.add(curvedPlate({ r: R, arc: 1.8, h, t: 0.012, segA: 6, segH: 1, bevel: 0.2 }), hard(C.metal, 0.95, { pos: [0, y, 0], rot: [0, side * PI / 2, 0] }));
    kit.add(new THREE.OctahedronGeometry(0.016), { color: C.glow, id: B, emissive: 1.5, pos: [side * 0.058, 0.11, 0], scale: [0.5, 2.6, 0.9] });
    return kit;
  });

  // ---- legs: trousers are moving cloth down to the shin; below it bandages, crossed straps, sandals ----
  const thigh = [0, 1].map(() => K().add(lathe([[0.09, 0], [0.08, 0.22], [0.066, 0.44]], 12), cloth(C.hakama)));
  const shin = [0, 1].map(() => {
    const kit = K().add(lathe([[0.058, 0], [0.06, 0.14], [0.05, 0.3], [0.041, 0.455]], 16), cloth(C.wrap));
    for (let k = 0; k < 5; k++) kit.add(tor(0.0575 - k * 0.0035, 0.0075, 5, 18), cloth(k % 2 ? C.trim : C.wrapLight, { pos: [0, 0.235 + k * 0.045, 0], rot: [PI / 2 + 0.3 * (k % 2 ? 1 : -1), 0, 0] }));
    return kit;
  });
  const sole = new THREE.Shape(); sole.moveTo(-0.044, -0.05); sole.quadraticCurveTo(0, -0.078, 0.044, -0.05); sole.lineTo(0.05, 0.115); sole.quadraticCurveTo(0, 0.165, -0.05, 0.115); sole.closePath();
  const under = new THREE.ExtrudeGeometry(sole, { depth: 0.022, bevelEnabled: false, curveSegments: 10 });
  const foot = [0, 1].map((i) => {
    const s = i ? -1 : 1, kit = K().add(new THREE.CylinderGeometry(0.042, 0.047, 0.06, 12), cloth(C.sock, { pos: [0, -0.004, -0.004] })).add(new THREE.SphereGeometry(0.046, 14, 10), cloth(C.sock, { pos: [0, -0.043, 0.034], scale: [0.97, 0.74, 1.8] }));
    kit.add(new THREE.SphereGeometry(0.021, 10, 8), cloth(C.sock, { pos: [-s * 0.02, -0.05, 0.116], scale: [0.88, 0.9, 1.7] })); kit.add(under, cloth(C.sandal, { pos: [0, -0.062, 0], rot: [PI / 2, 0, 0] }));
    for (const q of [-1, 1]) { addSeg(kit, [-s * 0.004, -0.045, 0.1], [q * 0.046, -0.048, 0.02], 0.0085, cloth(C.trim)); addSeg(kit, [q * 0.046, -0.048, 0.02], [0, 0.008, -0.046], 0.0085, cloth(C.trim)); }
    kit.add(tor(0.046, 0.0085, 5, 16), cloth(C.trim, { pos: [0, 0.018, -0.003], rot: [PI / 2 + 0.15, 0, 0] })); return kit;
  });
  return { hips, chest, head, upper, fore, thigh, shin, foot, gloves: [C.glove, C.wrap] };
}

// A cloth mask over nose and mouth, a dark brow, and two eyes that burn.
export function halfMask(C) {
  const kit = new Kit();
  kit.add(new THREE.SphereGeometry(0.108, 20, 14, 0.2, PI - 0.4, 1.45, 1.05), { color: C.maskColor, id: B, pos: [0, 0.1, 0.012], scale: [0.92, 1.12, 1.06] });
  kit.add(blade([[-0.013, 0.02], [0.013, 0.02], [0.02, -0.03], [0, -0.05], [-0.02, -0.03]], { t: 0.02 }), { color: C.maskColor, id: B, pos: [0, 0.098, 0.106], rot: [-0.12, 0, 0] });
  for (const s of [-1, 1]) {
    kit.add(new THREE.SphereGeometry(0.03, 12, 8), { color: '#060407', id: B, pos: [s * 0.036, 0.118, 0.089], scale: [1.15, 0.62, 0.55] });
    kit.add(new THREE.ConeGeometry(0.0115, 0.05, 4), { color: C.glow, id: B, emissive: 3.2, pos: [s * 0.036, 0.1175, 0.1075], rot: [0, 0, s * 1.86], scale: [0.72, 1, 0.5] });
    kit.add(new THREE.CapsuleGeometry(0.0085, 0.045, 3, 6), { color: C.hair, id: B, pos: [s * 0.036, 0.139, 0.101], rot: [0, s * 0.3, s * 1.28] });
  }
  return kit;
}

// The colour of the steel along its length, 0 at the guard, 1 at the point.
export const emberSteel = (q) => (q < 0.55 ? new THREE.Color('#2a1a20').lerp(new THREE.Color('#d8300f'), q / 0.55) : new THREE.Color('#d8300f').lerp(new THREE.Color('#ffc24a'), (q - 0.55) / 0.45));
export const frostSteel = (q) => (q < 0.5 ? new THREE.Color('#22365e').lerp(new THREE.Color('#3f8fe0'), q / 0.5) : new THREE.Color('#3f8fe0').lerp(new THREE.Color('#e8f8ff'), (q - 0.5) / 0.5));
