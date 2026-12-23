import * as THREE from 'three';
import { ID, Kit } from './kit.js';

// Yuki's war gear: a full suit in the old manner. Horned helmet with a flaring neck guard, a snarling iron face,
// and rows of blue-black plates tied with bright cord. Built like the real thing: small plates, laced row under row.
const id = ID.BODY, PI = Math.PI, IRON = '#1a2342', DARK = '#0c1122', EDGE = '#c9dcff', CORD = '#2f86ff', PALE = '#dfeaff', SKY = '#6fa6f5', ICE = '#8fe6ff';
const V = (x, y, z) => new THREE.Vector3(x, y, z), G = (x) => Math.exp(-x * x);
const metal = (color, m = 0.8, emissive = 0) => ({ color, id, sway: m, emissive }), cloth = (color) => ({ color, id });
// Puts a part that was modelled facing +z somewhere else: at `base`, turned by yaw, then leaning out by tilt.
const at = (base, yaw = 0, tilt = 0) => new THREE.Matrix4().makeTranslation(...base).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationX(tilt));
const put = (kit, g, m, look) => kit.add(g.applyMatrix4(m), look);

// A bent plate, w wide and h high, with real thickness. bend: radius of the curve. taper: how much narrower its far end is.
function plate(w, h, bend, { taper = 0, t = 0.007, seg = 8, point = 0 } = {}) {
  const g = new THREE.BoxGeometry(1, h, t, seg, 2, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) / h + 0.5, u = p.getX(i), a = (u * w * (1 - taper * (1 - v))) / bend, r = bend + p.getZ(i);
    p.setXYZ(i, Math.sin(a) * r, p.getY(i) - point * (1 - v) * (1 - Math.abs(u) * 2), Math.cos(a) * r - bend);
  }
  g.computeVertexNormals(); return g;
}
// Rows of plates hanging one under the other. down: -1 when down is -y, 1 on hanging limbs, whose y runs towards the hand.
function rows(kit, m, { n, w, h, bend, grow = 0, step = 0.86, lean = 0.006, cords = 5, down = -1, color = IRON }) {
  for (let k = 0; k < n; k++) {
    const wide = w * (1 + grow * k), y = down * (k + 0.5) * h * step, z = k * lean, here = (dy, dz) => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y + dy, z + dz));
    put(kit, plate(wide, h, bend), here(0, 0), metal(color, 0.72));
    put(kit, plate(wide * 1.01, 0.006, bend, { t: 0.011 }), here(down * h * 0.5, 0.001), metal(EDGE, 0.95));
    for (let c = 0; c < cords; c++) { // each row hangs from the one above on pairs of cord
      const a = ((c + 0.5) / cords - 0.5) * wide * 0.92 / bend;
      for (const o of [-0.0045, 0.0045]) put(kit, new THREE.BoxGeometry(0.0046, h * 0.62, 0.004), here(-down * h * 0.12, 0).multiply(new THREE.Matrix4().makeTranslation(Math.sin(a) * bend + o, 0, Math.cos(a) * bend - bend + 0.0055)).multiply(new THREE.Matrix4().makeRotationY(a)), cloth(k % 2 ? SKY : CORD));
    }
  }
}
const ring = (r, t, y, sx = 1, sz = 1) => new THREE.TorusGeometry(r, t, 6, 28).rotateX(PI / 2).scale(sx, 1, sz).translate(0, y, 0);
const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const flat = (points, depth = 0.007) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });

// The iron face. One smooth shell, pushed out and in where a furious face has its brow, nose, cheeks and open mouth.
export function warFace() {
  const kit = new Kit(), g = new THREE.SphereGeometry(1, 72, 60, 0.12, PI - 0.24, 0.62, 1.95), p = g.attributes.position;
  const mouth = (x, y) => G(x / 0.05) * G((y + 0.05 + Math.abs(x) * 0.12) / 0.0165);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 0.1, y = p.getY(i) * 0.132, ax = Math.abs(x), z = p.getZ(i) * 0.112;
    let d = 0.03 * G(x / 0.0125) * G((y - 0.012) / 0.032) + 0.017 * G(x / 0.017) * G((y + 0.013) / 0.013) + 0.011 * G((ax - 0.018) / 0.009) * G((y + 0.017) / 0.01); // nose
    d += 0.026 * G((y - (0.03 + ax * 0.5)) / 0.0095) * G((ax - 0.034) / 0.036); // brows, drawn together in anger
    d -= 0.02 * G((ax - 0.04) / 0.022) * G((y - (0.013 + ax * 0.3)) / 0.012);    // eyes, deep in shadow
    d += 0.017 * G((ax - 0.06) / 0.02) * G((y + 0.014 - (ax - 0.06) * 0.5) / 0.015); // cheekbones
    d += 0.017 * G((ax - 0.05 + (y + 0.04) * 0.35) / 0.009) * G((y + 0.047) / 0.026); // the folds beside the mouth
    d += 0.006 * G(x / 0.05) * (G((y + 0.031 + ax * 0.2) / 0.007) + G((y + 0.079 + ax * 0.1) / 0.008)) - 0.036 * mouth(x, y); // lips, and the dark between them
    d += 0.018 * G(x / 0.024) * G((y + 0.1) / 0.014); // chin
    p.setXYZ(i, x, y, z + d);
  }
  g.computeVertexNormals(); g.translate(0, 0.095, 0.014);
  const c = { iron: new THREE.Color('#8ea4da'), dark: new THREE.Color('#02040a') }, mix = new THREE.Color();
  kit.add(g, { id, sway: 0.22, color: (x, y) => mix.copy(c.iron).lerp(c.dark, Math.min(1, mouth(x, y - 0.095) * 1.9 + 1.6 * G((Math.abs(x) - 0.04) / 0.02) * G((y - 0.108 - Math.abs(x) * 0.3) / 0.012))) });
  for (const s of [-1, 1]) {
    // Eyes like embers of ice under the brow.
    const eye = flat([[0.012, -0.005], [0.034, 0.0065], [0.068, 0.021], [0.05, 0.0], [0.03, -0.0085]].map(([x, y]) => [x * s, y]), 0.004);
    kit.add(eye, { color: '#1fb4ff', id, emissive: 5, pos: [0, 0.103, 0.121], rot: [0, s * 0.42, 0] });
    for (const [x, h, up] of [[0.01, 0.012, -1], [0.021, 0.014, -1], [0.035, 0.034, -1], [0.01, 0.01, 1], [0.022, 0.013, 1], [0.041, 0.034, 1]]) kit.add(new THREE.ConeGeometry(h > 0.02 ? 0.0055 : 0.0042, h, 7), { ...metal(PALE, 0.35), pos: [s * x, 0.0445 - x * 0.12 + (up < 0 ? 0.013 - h / 2 : -0.016 + h / 2), 0.125 - x * 0.45], rot: [up < 0 ? PI : 0, 0, 0] }); // fangs
  }
  // The throat guard hangs from the chin.
  rows(kit, at([0, 0.0, 0.088], 0, -0.3), { n: 3, w: 0.15, h: 0.032, bend: 0.1, grow: 0.12, cords: 5 });
  return kit;
}

// The helmet. Its origin sits a little above the middle of the head.
export function warHelm() {
  const kit = new Kit();
  kit.add(lathe([[0.139, -0.03], [0.143, 0.0], [0.137, 0.045], [0.112, 0.092], [0.068, 0.121], [0.0, 0.13]], 40), { ...metal(IRON, 0.8), scale: [0.98, 1, 1.12], pos: [0, 0, -0.006] });
  for (let i = 0; i < 16; i++) { // sixteen raised ribs, meeting at the crown
    const a = (i / 16) * PI * 2, rib = new THREE.CatmullRomCurve3([[0.142, -0.02], [0.139, 0.04], [0.114, 0.0935], [0.068, 0.1235], [0.016, 0.132]].map(([r, y]) => V(Math.sin(a) * r * 0.98, y, Math.cos(a) * r * 1.12 - 0.006)));
    kit.add(new THREE.TubeGeometry(rib, 10, 0.0032, 5), metal(EDGE, 0.95));
  }
  kit.add(lathe([[0.022, 0.126], [0.026, 0.134], [0.014, 0.142], [0.0, 0.15]], 14), metal(EDGE, 0.95));
  // Peak over the brow.
  put(kit, plate(0.34, 0.05, 0.152, { t: 0.006, seg: 18 }).rotateX(-1.0), at([0, -0.008, 0.166]), metal(DARK, 0.7)); put(kit, plate(0.345, 0.006, 0.166, { t: 0.01, seg: 18 }), at([0, -0.02, 0.189]), metal(EDGE, 0.95));
  // The neck guard: five rows that open like a bell, broken only at the face.
  for (let k = 0; k < 5; k++) {
    const r0 = 0.142 + k * 0.027, r1 = r0 + 0.031, y = -0.03 - k * 0.031, open = 0.98, band = (a, b, h, dy, look) => kit.add(new THREE.CylinderGeometry(a, b, h, 44, 1, true, open, PI * 2 - open * 2), { ...look, pos: [0, y + dy, -0.012] });
    band(r0, r1, 0.036, -0.012, metal(k % 2 ? DARK : IRON, 0.7)); band(r1, r1 + 0.002, 0.006, -0.032, metal(EDGE, 0.95));
    for (let c = 0; c < 22; c++) { const a = open + 0.08 + (c / 21) * (PI * 2 - open * 2 - 0.16), r = (r0 + r1) / 2 + 0.003; kit.add(new THREE.BoxGeometry(0.0075, 0.026, 0.004).rotateX(-0.7).rotateY(a).translate(Math.sin(a) * r, y - 0.01, Math.cos(a) * r - 0.012), cloth(k % 2 ? SKY : CORD)); }
  }
  for (const s of [-1, 1]) {
    // The first row turns back at the temples: two small wings with a crest.
    const wing = flat([[0, 0], [0.075, 0.018], [0.09, 0.062], [0.062, 0.088], [0.004, 0.06]], 0.006); wing.rotateY(-0.5); if (s < 0) wing.rotateY(PI).translate(0, 0, 0.0);
    kit.add(wing, { ...metal(IRON, 0.75), pos: [s * 0.118, -0.062, 0.098] });
    kit.add(new THREE.TorusGeometry(0.015, 0.0035, 6, 18), { ...metal(EDGE, 0.95), pos: [s * 0.158, -0.018, 0.098 + 0.03], rot: [0, s * 0.5, 0] });
    // Horns: flat, rising wide, swelling near the end and cut to a point.
    const horn = flat([[0.012, 0], [0.036, -0.006], [0.082, 0.05], [0.116, 0.145], [0.136, 0.25], [0.166, 0.345], [0.112, 0.312], [0.098, 0.235], [0.083, 0.15], [0.054, 0.07], [0.014, 0.024]].map(([x, y]) => [x * s, y]), 0.006);
    kit.add(horn, { ...metal('#93abdf', 0.8), pos: [0, 0.03, 0.143], rot: [-0.16, s * 0.12, 0] });
  }
  kit.add(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 24), { ...metal(IRON, 0.7), pos: [0, 0.04, 0.155], rot: [PI / 2 - 0.16, 0, 0] }); kit.add(new THREE.TorusGeometry(0.03, 0.004, 6, 24), { ...metal(EDGE, 0.95), pos: [0, 0.04, 0.158], rot: [-0.16, 0, 0] });
  const moon = new THREE.Shape(); moon.absarc(0, 0, 0.02, PI * 0.92, PI * 2.08, false); moon.absarc(0, 0.008, 0.0165, PI * 2, PI, true);
  kit.add(new THREE.ExtrudeGeometry(moon, { depth: 0.004, bevelEnabled: false }), { color: ICE, id, emissive: 2, pos: [0, 0.041, 0.159], rot: [-0.16, 0, 0] });
  return kit;
}

// addHand: adds a closed fist to a forearm. See armour.js.
export function frostArmour(look, addHand) {
  const K = () => new Kit(), chest = K(), hips = K(), head = K();
  head.add(new THREE.SphereGeometry(0.104, 18, 14), { ...cloth(DARK), pos: [0, 0.1, 0], scale: [0.9, 1.1, 0.96] }); head.add(new THREE.CylinderGeometry(0.052, 0.062, 0.12, 14), { ...cloth(DARK), pos: [0, 0.0, 0] });

  // Cuirass: seven rows around the body, a solid plate above them, straps over the shoulders.
  for (let k = 0; k < 7; k++) {
    const y = -0.055 + k * 0.043, r = 0.176 + 0.02 * Math.sin((k / 6) * 2.2), sz = 0.83, dark = k % 2 ? DARK : IRON;
    chest.add(new THREE.CylinderGeometry(r + 0.004, r, 0.047, 44, 1, true).scale(1.06, 1, sz).translate(0, y, 0), metal(dark, 0.72)); chest.add(ring(r + 0.004, 0.0036, y + 0.023, 1.06, sz), metal(EDGE, 0.95));
    for (let c = 0; c < 30; c++) { const a = (c / 30) * PI * 2; chest.add(new THREE.BoxGeometry(0.0085, 0.024, 0.005).rotateY(Math.atan2(Math.sin(a) * sz, Math.cos(a) * 1.06)).translate(Math.sin(a) * (r + 0.0045) * 1.06, y, Math.cos(a) * (r + 0.0045) * sz), cloth(k % 2 ? SKY : CORD)); }
  }
  for (const yaw of [0, PI]) { put(chest, plate(0.3, 0.1, 0.2, { t: 0.01, seg: 16, taper: -0.12 }).rotateX(-0.12), at([0, 0.302, 0], yaw).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.17)), metal(IRON, 0.82)); put(chest, plate(0.32, 0.008, 0.2, { t: 0.014, seg: 16 }), at([0, 0.352, 0], yaw).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.163)), metal(EDGE, 0.95)); }
  const moon = new THREE.Shape(); moon.absarc(0, 0, 0.034, PI * 0.95, PI * 2.05, false); moon.absarc(0, 0.013, 0.029, PI * 2, PI, true);
  chest.add(new THREE.ExtrudeGeometry(moon, { depth: 0.006, bevelEnabled: false }), { color: ICE, id, emissive: 1.5, pos: [0, 0.31, 0.181], rot: [-0.12, 0, 0] });
  for (const s of [-1, 1]) { chest.add(new THREE.TorusGeometry(0.125, 0.018, 6, 16, PI * 0.95).rotateY(PI / 2).scale(1.6, 1, 1.05), { ...metal(DARK, 0.6), pos: [s * 0.115, 0.3, 0] }); chest.add(new THREE.CylinderGeometry(0.009, 0.009, 0.035, 8), { ...metal(EDGE, 0.95), pos: [s * 0.115, 0.352, 0.155], rot: [0, 0, PI / 2] }); }
  chest.add(new THREE.CylinderGeometry(0.072, 0.1, 0.075, 26, 1, true), { ...metal(DARK, 0.6), pos: [0, 0.445, 0] }); chest.add(ring(0.073, 0.004, 0.482), metal(EDGE, 0.95));

  // A thick twisted sash, and seven laced skirts under it.
  for (const [y, r, c] of [[0.135, 0.162, CORD], [0.108, 0.168, PALE], [0.081, 0.17, CORD]]) hips.add(ring(r, 0.0155, y, 1.08, 0.86), cloth(c));
  hips.add(new THREE.SphereGeometry(0.03, 14, 10), { ...cloth(CORD), pos: [0.02, 0.105, 0.165], scale: [1.35, 1, 0.8] });
  for (const s of [-1, 1]) { hips.add(new THREE.CapsuleGeometry(0.0085, 0.15, 3, 8), { ...cloth(CORD), pos: [0.02 + s * 0.02, 0.015, 0.192], rot: [-0.12, 0, s * 0.14] }); hips.add(new THREE.ConeGeometry(0.016, 0.055, 10), { ...cloth(PALE), pos: [0.02 + s * 0.034, -0.085, 0.205], rot: [-0.12, 0, s * 0.14] }); }
  for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * PI * 2; rows(hips, at([Math.sin(a) * 0.178, 0.065, Math.cos(a) * 0.146], a, -0.24), { n: 4, w: 0.142, h: 0.062, bend: 0.2, grow: 0.075, cords: 4 }); }

  const upper = [0, 1].map((i) => { // the great shoulder guards: broad, square, standing off the arm
    const kit = K(), s = i ? -1 : 1;
    rows(kit, at([s * 0.066, -0.045, 0], s * PI / 2, 0.2), { n: 6, w: 0.235, h: 0.052, bend: 0.17, grow: 0.022, cords: 6, down: 1 });
    put(kit, plate(0.23, 0.04, 0.17, { t: 0.012 }), at([s * 0.062, -0.06, 0], s * PI / 2, 0.34), metal(IRON, 0.8));
    return kit;
  });
  const fore = [0, 1].map((i) => {
    const kit = K();
    kit.add(lathe([[0.046, -0.01], [0.044, 0.1], [0.034, 0.25]], 16), cloth(DARK));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; put(kit, plate(0.026, 0.17, 0.05, { t: 0.006, seg: 3, taper: 0.2 }).rotateZ(PI), at([Math.sin(a) * 0.044, 0.12, Math.cos(a) * 0.044], a, 0.06), metal(k % 2 ? IRON : EDGE, 0.85)); }
    for (const [y, r] of [[0.03, 0.05], [0.205, 0.042]]) kit.add(ring(r, 0.005, y), metal(EDGE, 0.95));
    put(kit, plate(0.066, 0.075, 0.05, { t: 0.007, point: 0.02 }).rotateX(PI), at([0, 0.262, 0], 0).multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.045)).multiply(new THREE.Matrix4().makeRotationY(PI)), metal(IRON, 0.85));
    addHand(kit, i ? -1 : 1, '#1c2546', DARK);
    return kit;
  });
  const thigh = [0, 1].map(() => { const kit = K(); kit.add(lathe([[0.08, 0], [0.07, 0.24], [0.06, 0.44]], 14), cloth(look.hakama)); return kit; });
  const shin = [0, 1].map(() => { // greaves: a plate at the knee and long splints below it
    const kit = K();
    kit.add(lathe([[0.056, 0.02], [0.06, 0.14], [0.042, 0.4], [0.04, 0.46]], 16), cloth(DARK));
    for (let k = -2; k <= 2; k++) put(kit, plate(0.034, 0.27, 0.06, { t: 0.007, seg: 3, taper: 0.25 }).rotateZ(PI), at([Math.sin(k * 0.52) * 0.057, 0.255, Math.cos(k * 0.52) * 0.057], k * 0.52, 0.05), metal(k % 2 ? EDGE : IRON, 0.86));
    put(kit, plate(0.12, 0.1, 0.065, { t: 0.011, point: 0.035 }).rotateX(PI).rotateY(PI), at([0, 0.075, 0.066]), metal(IRON, 0.85)); put(kit, new THREE.OctahedronGeometry(0.015).scale(0.8, 1.4, 0.6), at([0, 0.07, 0.076]), { color: ICE, id, emissive: 1.6 });
    for (const [y, r] of [[0.15, 0.064], [0.36, 0.05]]) kit.add(ring(r, 0.006, y), cloth(CORD));
    return kit;
  });
  const foot = [0, 1].map(() => {
    const kit = K(); kit.add(new THREE.CylinderGeometry(0.04, 0.046, 0.06, 14), { ...cloth(DARK), pos: [0, -0.01, -0.004] }); kit.add(new THREE.SphereGeometry(0.045, 16, 10), { ...cloth(DARK), pos: [0, -0.046, 0.036], scale: [0.92, 0.72, 1.95] });
    for (let k = 0; k < 4; k++) put(kit, plate(0.075 - k * 0.006, 0.032, 0.05, { t: 0.006, seg: 5 }).rotateX(-1.05), at([0, -0.012 - k * 0.0085, 0.02 + k * 0.026]), metal(k % 2 ? EDGE : IRON, 0.85));
    kit.add(new THREE.BoxGeometry(0.082, 0.013, 0.215), { ...cloth('#39466a'), pos: [0, -0.079, 0.034] }); return kit;
  });
  return { hips, chest, head, upper, fore, thigh, shin, foot };
}
