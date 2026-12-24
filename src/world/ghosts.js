import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp } from '../kit.js';
import { STREET, POND, height, roadDistance, pondDistance, roadLines } from './terrain.js';
import { surface } from '../surface.js';

// Muted greys and weathered tones with red as the only strong colour.
const C = {
  char: '#1d1c1e',
  ash: '#3b3a3c',
  woodDark: '#474340',
  woodGrey: '#65605a',
  woodPale: '#7d776f',
  straw: '#857d6e',
  stone: '#7b7a76',
  stoneDark: '#555452',
  plaster: '#9c9890',
  moss: '#555c4e',
  mossDark: '#3d4238',
  roofDark: '#2c2d34',
  roofTile: '#42434c',
  paper: '#d5d1c8',
  clothLight: '#a8a59d',
  clothGrey: '#7d7c78',
  clothDark: '#505055',
  slate: '#5e6a77',
  ink: '#17171a',
  web: '#c8c6c2',
  stain: '#332c29',
  weed: '#54584b',
  vine: '#40453a',
  crow: '#131317',
  whiteLily: '#d8d4cc',
  red: '#b5221e',
  redDeep: '#8c1c19',
  redBright: '#cc3027',
};

const add = (kit, geo, opts) => kit.add(geo, opts);
const box = (kit, w, h, d, opts) => kit.add(new THREE.BoxGeometry(w, h, d), opts);
const cyl = (kit, rt, rb, h, seg, opts) => kit.add(new THREE.CylinderGeometry(rt, rb, h, seg), opts);
const toBlock = (kit) => ({
  geometry: kit.build(),
  solid: kit.solids.length ? mergeGeometries(kit.solids) : null,
});

const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _mat = new THREE.Matrix4();

function addBeamBetween(kit, p0, p1, r0, r1, opts, seg = 5) {
  _va.set(p0[0], p0[1], p0[2]);
  _vb.set(p1[0], p1[1], p1[2]).sub(_va);
  const len = _vb.length();
  if (len < 1e-4) return;
  _quat.setFromUnitVectors(_up, _vb.divideScalar(len));
  _euler.setFromQuaternion(_quat);
  cyl(kit, r1, r0, len, seg, {
    ...opts,
    pos: [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5],
    rot: [_euler.x, _euler.y, _euler.z],
  });
}

// Flat quad in XY plane facing +Z (single-sided geometry; surface material is DoubleSide).
function quadGeo(w, h, segY = 1) {
  return new THREE.PlaneGeometry(w, h, 1, segY);
}

// Tapered 2-segment curved strip (3 triangles: base quad + pointed tip).
function curvedPetalGeo(pts, w0, w1) {
  const [a, b, c] = pts;
  const pos = new Float32Array([
    a[0], a[1], a[2] - w0,  a[0], a[1], a[2] + w0,  b[0], b[1], b[2] - w1,
    a[0], a[1], a[2] + w0,  b[0], b[1], b[2] + w1,  b[0], b[1], b[2] - w1,
    b[0], b[1], b[2] - w1,  b[0], b[1], b[2] + w1,  c[0], c[1], c[2],
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function southRoadCenter(z) {
  const line = roadLines[0];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    if ((z <= az && z >= bz) || (z >= az && z <= bz)) {
      return ax + (bx - ax) * ((z - az) / (bz - az || 1));
    }
  }
  return 1;
}

// --- (1) Spider lily (higanbana) template: 46 triangles (< 60) ---
function buildSpiderLilyGeo(petalCol, tipCol) {
  const kit = new Kit();
  const sway = (_x, y) => 0.24 * clamp(y / 0.56);
  // Open 3-sided stem (6 tris) + calyx tetrahedron (4 tris)
  add(kit, new THREE.CylinderGeometry(0.011, 0.015, 0.45, 3, 1, true), {
    color: C.mossDark, id: ID.LEAF, sway, pos: [0, 0.225, 0], solid: false,
  });
  add(kit, new THREE.TetrahedronGeometry(0.025, 0), {
    color: C.moss, id: ID.LEAF, sway, pos: [0, 0.44, 0], solid: false,
  });
  // 6 curled backward-arching petals (6 * 3 = 18 tris)
  const petal = curvedPetalGeo([[0.01, 0.45, 0], [0.095, 0.495, 0], [0.14, 0.415, 0]], 0.011, 0.017);
  // 6 long arching stamens (6 * 3 = 18 tris)
  const stamen = curvedPetalGeo([[0.01, 0.46, 0], [0.105, 0.565, 0], [0.225, 0.535, 0]], 0.004, 0.003);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(kit, petal, { color: i % 2 ? petalCol : tipCol, id: ID.LEAF, sway, rot: [0, a, 0], solid: false });
    add(kit, stamen, { color: tipCol, id: ID.LEAF, sway, rot: [0, a + 0.26, 0], solid: false });
  }
  return kit.build();
}

function scatterLilies() {
  const rand = rng(4109);
  const redMats = [];
  const whiteMats = [];

  const pushLily = (x, z, scaleMin = 0.78, scaleMax = 1.25, forceRed = false) => {
    if (roadDistance(x, z) <= 1.9) return;
    if (pondDistance(x, z) < 1.04) return;
    const y = height(x, z) - 0.02;
    const s = scaleMin + rand() * (scaleMax - scaleMin);
    _pos.set(x, y, z);
    _euler.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    _quat.setFromEuler(_euler);
    _scale.set(s, s * (0.85 + rand() * 0.35), s);
    const m = new THREE.Matrix4().compose(_pos, _quat, _scale);
    if (!forceRed && rand() < 0.06) whiteMats.push(m);
    else redMats.push(m);
  };

  // Dense drifts along south road edges z = 80..96
  for (let i = 0; i < 165; i++) {
    const z = 80 + rand() * 16;
    const side = i % 2 === 0 ? -1 : 1;
    const cx = southRoadCenter(z);
    const off = 2.1 + rand() * 2.9;
    pushLily(cx + side * off + (rand() - 0.5) * 0.6, z + (rand() - 0.5) * 0.6, 0.85, 1.32);
  }
  // Around the pond shore
  for (let i = 0; i < 95; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 1.08 + rand() * 0.34;
    const x = POND.x + Math.cos(a) * POND.rx * rr;
    const z = POND.z + Math.sin(a) * POND.rz * rr;
    pushLily(x, z, 0.8, 1.28);
  }
  // Along the path to the lone gate (ROADS[2])
  const gateLine = roadLines[2];
  for (let i = 0; i < 65; i++) {
    const idx = Math.floor(rand() * gateLine.length);
    const [gx, gz] = gateLine[idx];
    const side = rand() < 0.5 ? -1 : 1;
    pushLily(gx + (rand() - 0.5) * 1.4, gz + side * (2.15 + rand() * 2.2), 0.78, 1.22);
  }
  // Behind the houses (west & east & behind Genzo)
  for (let i = 0; i < 36; i++) pushLily(-12.0 - rand() * 3.5, 34.5 + rand() * 33.5, 0.8, 1.25);
  for (let i = 0; i < 28; i++) pushLily(11.4 + rand() * 4.2, 51.0 + rand() * 20.5, 0.8, 1.25);
  for (let i = 0; i < 16; i++) pushLily(22.4 + rand() * 3.5, 34.0 + rand() * 12.5, 0.8, 1.2);
  // Overgrown around both ruins
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2, r = 1.4 + rand() * 4.5;
    pushLily(-23 + Math.cos(a) * r, 47 + Math.sin(a) * r, 0.85, 1.3, true);
  }
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2, r = 1.0 + rand() * 4.8;
    pushLily(31 + Math.cos(a) * r, 60 + Math.sin(a) * r, 0.85, 1.3, true);
  }

  const redGeo = buildSpiderLilyGeo(C.red, C.redBright);
  const whiteGeo = buildSpiderLilyGeo(C.whiteLily, C.paper);
  const redMesh = new THREE.InstancedMesh(redGeo, surface, redMats.length);
  const whiteMesh = new THREE.InstancedMesh(whiteGeo, surface, whiteMats.length);
  for (let i = 0; i < redMats.length; i++) redMesh.setMatrixAt(i, redMats[i]);
  for (let i = 0; i < whiteMats.length; i++) whiteMesh.setMatrixAt(i, whiteMats[i]);
  redMesh.instanceMatrix.needsUpdate = true;
  whiteMesh.instanceMatrix.needsUpdate = true;
  redMesh.frustumCulled = false;
  whiteMesh.frustumCulled = false;
  return [redMesh, whiteMesh];
}

// --- (2) 26 Stone Jizo statues with red bibs, knitted caps & stone cairns ---
function addJizo(kit, x, y, z, yaw, rand, idx) {
  const fallen = idx === 17;
  const tiltX = fallen ? 1.48 : (rand() - 0.5) * 0.2;
  const tiltZ = fallen ? 0.25 : (rand() - 0.5) * 0.22;
  const mossy = rand() < 0.52;
  const colS = rand() < 0.4 ? C.stoneDark : C.stone;
  const s = 1.12 + rand() * 0.36;
  const g = new Kit();

  // Solid pedestal + seated/standing body + head
  cyl(g, 0.21 * s, 0.24 * s, 0.14 * s, 6, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.03 * s, 0] });
  cyl(g, 0.135 * s, 0.175 * s, 0.44 * s, 6, { color: colS, id: ID.STONE, pos: [0, 0.30 * s, 0] });
  add(g, new THREE.SphereGeometry(0.112 * s, 6, 4), { color: colS, id: ID.STONE, pos: [0, 0.62 * s, 0] });
  // Red knitted cap (rim + pointed crown); fallen statue's cap knocked off beside it
  if (!fallen) {
    cyl(g, 0.118 * s, 0.122 * s, 0.042 * s, 6, { color: C.redDeep, id: ID.WOOD, pos: [0, 0.685 * s, 0], solid: false });
    add(g, new THREE.ConeGeometry(0.11 * s, 0.145 * s, 6), { color: C.red, id: ID.WOOD, pos: [0, 0.77 * s, -0.01 * s], rot: [-0.22, 0, 0], solid: false });
  }
  // Red cloth bib (yodarekake) gently swaying at lower edge
  add(g, quadGeo(0.21 * s, 0.20 * s, 2), {
    color: C.red, id: ID.WOOD, pos: [0, 0.43 * s, 0.15 * s], rot: [-0.22, 0, 0], solid: false,
    sway: (_x, vy) => 0.07 * clamp((0.52 * s - vy) / (0.2 * s)),
  });
  // Optional moss patches
  if (mossy) {
    box(g, 0.12 * s, 0.04 * s, 0.1 * s, { color: C.moss, id: ID.LEAF, pos: [0.09 * s, 0.50 * s, -0.02 * s], solid: false });
    box(g, 0.11 * s, 0.03 * s, 0.12 * s, { color: C.mossDark, id: ID.LEAF, pos: [-0.08 * s, 0.12 * s, 0.06 * s], solid: false });
  }

  // Transform into world
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, fallen ? y + 0.13 : y - 0.04, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, tiltZ)),
    new THREE.Vector3(1, 1, 1),
  );
  const built = g.build().applyMatrix4(m);
  const sol = mergeGeometries(g.solids).applyMatrix4(m);
  kit.parts.push(built);
  kit.solids.push(sol);

  // If fallen over, cap rests nearby on the ground
  if (fallen) {
    add(kit, new THREE.ConeGeometry(0.11, 0.14, 6), {
      color: C.red, id: ID.WOOD, pos: [x + 0.28, y + 0.07, z + 0.45], rot: [1.3, 0.6, 0.4], solid: false,
    });
  }

  // Small pile of balanced stones beside most statues
  if (rand() < 0.78) {
    const px = x + (rand() - 0.5) * 0.45 + (x < southRoadCenter(z) ? 0.36 : -0.36);
    const pz = z + (rand() - 0.5) * 0.55;
    let cy = height(px, pz) - 0.01;
    const n = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const r = (0.095 - k * 0.016) * (0.9 + rand() * 0.2);
      const h = r * 0.65;
      add(kit, new THREE.DodecahedronGeometry(r, 0), {
        color: k % 2 ? C.stone : C.stoneDark, id: ID.STONE,
        pos: [px + (rand() - 0.5) * 0.018, cy + h * 0.5, pz + (rand() - 0.5) * 0.018],
        scale: [1, 0.55, 1], rot: [0, rand() * 6, 0], solid: false,
      });
      cy += h * 0.72;
    }
  }
}

// --- (3) 60 Pinwheels (kazaguruma): two InstancedMeshes (sticks & heads) ---
function buildPinwheelStickGeo() {
  const kit = new Kit();
  cyl(kit, 0.009, 0.012, 0.74, 4, { color: C.woodGrey, id: ID.WOOD, pos: [0, 0.37, 0], solid: false });
  return kit.build();
}

function buildPinwheelHeadGeo() {
  const kit = new Kit();
  box(kit, 0.032, 0.032, 0.038, { color: C.ink, id: ID.WOOD, pos: [0, 0, 0.01], solid: false });
  const colors = [C.red, C.paper, C.slate, C.clothLight];
  // 4 cupped paper sails around local Z axis (8 tris per wheel vane pair = 16 tris total)
  const vane = new Float32Array([
    0, 0, 0.015,  0.145, 0.035, 0.042,  0.075, 0.145, -0.005,
    0, 0, 0.015,  0.075, 0.145, -0.005,  -0.015, 0.055, 0.025,
  ]);
  const gV = new THREE.BufferGeometry();
  gV.setAttribute('position', new THREE.BufferAttribute(vane, 3));
  gV.computeVertexNormals();
  for (let i = 0; i < 4; i++) {
    add(kit, gV, { color: colors[i], id: ID.WOOD, rot: [0, 0, (i * Math.PI) / 2], solid: false });
  }
  return kit.build();
}

function buildPinwheels(jizoPositions) {
  const rand = rng(7331);
  const spots = [];

  // Beside Jizo statues (34 pinwheels)
  for (let i = 0; i < jizoPositions.length && spots.length < 34; i++) {
    const j = jizoPositions[i];
    const cx = southRoadCenter(j.z);
    const dir = j.x < cx ? 1 : -1;
    spots.push({ x: j.x + dir * 0.28, z: j.z + (rand() - 0.5) * 0.36, yaw: dir * Math.PI * 0.5 });
    if (i % 3 === 0 && spots.length < 34) {
      spots.push({ x: j.x + dir * 0.18, z: j.z + 0.34, yaw: dir * Math.PI * 0.5 + 0.25 });
    }
  }
  // In front of street houses & near gate fences (26 pinwheels, strictly outside x ∈ [-3.0, 5.0])
  const houseRows = [
    [-4.1, 36.2, 1.4], [-4.2, 37.0, 1.5], [-4.1, 40.2, 1.6], [-4.3, 41.3, 1.4],
    [-4.2, 48.2, 1.5], [-4.2, 52.0, 1.6],
    [-4.1, 60.1, 1.5], [-4.2, 61.1, 1.7], [-4.1, 64.0, 1.4], [-4.2, 64.8, 1.5],
    [5.85, 52.0, -1.6], [5.95, 56.8, -1.4],
    [5.8, 63.8, -1.5], [5.95, 64.9, -1.6], [5.85, 67.8, -1.4], [5.9, 68.7, -1.7],
    [5.9, 38.0, -1.5], [6.0, 41.9, -1.6], [5.8, 43.2, -1.4],
    [-4.3, 76.4, 0.2], [-5.2, 76.4, 0.0], [-6.1, 76.4, -0.1],
    [6.1, 76.4, -0.1], [7.0, 76.4, 0.0], [7.9, 76.4, 0.2], [-4.8, 78.2, 2.8],
  ];
  for (const [x, z, yaw] of houseRows) if (spots.length < 60) spots.push({ x, z, yaw });

  const count = spots.length;
  const stickMesh = new THREE.InstancedMesh(buildPinwheelStickGeo(), surface, count);
  const headMesh = new THREE.InstancedMesh(buildPinwheelHeadGeo(), surface, count);

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const pz = new Float32Array(count);
  const yaw = new Float32Array(count);
  const tilt = new Float32Array(count);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const sc = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const sp = spots[i];
    const gy = height(sp.x, sp.z);
    const s = 0.85 + rand() * 0.35;
    px[i] = sp.x;
    py[i] = gy + 0.72 * s;
    pz[i] = sp.z;
    yaw[i] = sp.yaw + (rand() - 0.5) * 0.35;
    tilt[i] = -0.12 + (rand() - 0.5) * 0.1;
    // Roughly 20% stand completely still.
    speed[i] = rand() < 0.2 ? 0 : (1.5 + rand() * 2.8) * (rand() < 0.5 ? 1 : -1);
    phase[i] = rand() * Math.PI * 2;
    sc[i] = s;

    _pos.set(sp.x, gy - 0.03, sp.z);
    _euler.set((rand() - 0.5) * 0.08, yaw[i], (rand() - 0.5) * 0.08);
    _quat.setFromEuler(_euler);
    _scale.set(1, s, 1);
    _mat.compose(_pos, _quat, _scale);
    stickMesh.setMatrixAt(i, _mat);

    _pos.set(sp.x + Math.sin(yaw[i]) * 0.026 * s, py[i], sp.z + Math.cos(yaw[i]) * 0.026 * s);
    _euler.set(tilt[i], yaw[i], phase[i]);
    _quat.setFromEuler(_euler);
    _scale.set(s, s, s);
    _mat.compose(_pos, _quat, _scale);
    headMesh.setMatrixAt(i, _mat);
  }
  stickMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  stickMesh.frustumCulled = false;
  headMesh.frustumCulled = false;

  return { stickMesh, headMesh, count, px, py, pz, yaw, tilt, speed, phase, sc };
}

// --- (4) Paper talismans (ofuda): white slips, black strokes, red seal, swaying ---
function addOfuda(kit, x, y, z, rotY = 0, s = 1, flutter = 0.22) {
  const c = Math.cos(rotY), sn = Math.sin(rotY);
  const w = 0.11 * s, h = 0.32 * s;
  const swayFn = (_x, vy) => flutter * clamp((y + h * 0.5 - vy) / h);
  add(kit, quadGeo(w, h, 2), { color: C.paper, id: ID.WOOD, pos: [x, y, z], rot: [0, rotY, 0], sway: swayFn, solid: false });
  // Two vertical black brush strokes + small red seal stamp offset slightly forward (+local Z)
  const fwd = (offX, offY, offZ) => [x + offX * c + offZ * sn, y + offY, z - offX * sn + offZ * c];
  add(kit, quadGeo(0.022 * s, 0.13 * s), { color: C.ink, id: ID.WOOD, pos: fwd(-0.014 * s, 0.05 * s, 0.006), rot: [0, rotY, 0], sway: swayFn, solid: false });
  add(kit, quadGeo(0.018 * s, 0.1 * s), { color: C.ink, id: ID.WOOD, pos: fwd(0.02 * s, 0.02 * s, 0.006), rot: [0, rotY, 0], sway: swayFn, solid: false });
  add(kit, quadGeo(0.036 * s, 0.036 * s), { color: C.red, id: ID.WOOD, pos: fwd(0, -0.095 * s, 0.007), rot: [0, rotY, 0], sway: swayFn, solid: false });
}

// --- (5) Small storytelling helpers ---
function addSandals(kit, x, y, z, rotY = 0, rand) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (const side of [-0.13, 0.13]) {
    const sx = x + side * c, sz = z - side * s;
    const ry = rotY + (rand() - 0.5) * 0.14;
    cyl(kit, 0.062, 0.065, 0.026, 7, { color: C.straw, id: ID.WOOD, pos: [sx, y + 0.013, sz], rot: [0, ry, 0], scale: [0.85, 1, 1.85], solid: false });
    box(kit, 0.09, 0.018, 0.022, { color: C.woodDark, id: ID.WOOD, pos: [sx, y + 0.034, sz + 0.02], rot: [0, ry, 0], solid: false });
    box(kit, 0.02, 0.022, 0.07, { color: C.woodDark, id: ID.WOOD, pos: [sx, y + 0.034, sz + 0.055], rot: [0, ry, 0], solid: false });
    // Dry leaf resting inside sandal
    box(kit, 0.055, 0.008, 0.035, { color: C.woodGrey, id: ID.LEAF, pos: [sx + (rand() - 0.5) * 0.02, y + 0.032, sz - 0.02], rot: [0.1, rand() * 3, 0.1], solid: false });
  }
}

function addShutters(kit, x, y, z, w, h, rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const f = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
  box(kit, w * 1.06, 0.12, 0.05, { color: C.woodPale, id: ID.WOOD, pos: f(0, h * 0.25, 0.02), rot: [0, rotY, 0.05], solid: false });
  box(kit, w * 1.04, 0.12, 0.05, { color: C.woodDark, id: ID.WOOD, pos: f(0, -h * 0.22, 0.02), rot: [0, rotY, -0.06], solid: false });
  box(kit, w * 1.15, 0.11, 0.05, { color: C.woodGrey, id: ID.WOOD, pos: f(0, 0, 0.045), rot: [0, rotY, 0.42], solid: false });
  for (const [nx, ny] of [[-w * 0.42, h * 0.25], [w * 0.42, h * 0.25], [-w * 0.4, -h * 0.22], [w * 0.4, -h * 0.22]]) {
    box(kit, 0.035, 0.035, 0.02, { color: C.ink, id: ID.METAL, pos: f(nx, ny, 0.052), rot: [0, rotY, 0], solid: false });
  }
}

function addCobweb(kit, x, y, z, rotY = 0, r = 0.72) {
  const swayFn = (_x, vy) => 0.06 * clamp((y + r - vy) / r);
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const pt = (lx, ly) => [x + lx * c, y + ly, z - lx * s];
  // Thin pale radial & cross threads
  for (let i = 0; i < 4; i++) {
    const a = (i / 3) * (Math.PI * 0.5);
    addBeamBetween(kit, pt(0, 0), pt(Math.cos(a) * r, -Math.sin(a) * r), 0.004, 0.004, { color: C.web, id: ID.WOOD, sway: swayFn, solid: false }, 3);
  }
  for (const rr of [r * 0.35, r * 0.68]) {
    for (let i = 0; i < 3; i++) {
      const a0 = (i / 3) * Math.PI * 0.5, a1 = ((i + 1) / 3) * Math.PI * 0.5;
      addBeamBetween(kit, pt(Math.cos(a0) * rr, -Math.sin(a0) * rr), pt(Math.cos(a1) * rr, -Math.sin(a1) * rr), 0.0035, 0.0035, { color: C.web, id: ID.WOOD, sway: swayFn, solid: false }, 3);
    }
  }
}

function addCrackAndMoss(kit, x, y, z, rotY = 0, rand) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const p = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
  // Jagged dark crack
  box(kit, 0.032, 0.55 + rand() * 0.4, 0.02, { color: C.ink, id: ID.STONE, pos: p(0, 0.35, 0.015), rot: [0, rotY, (rand() - 0.5) * 0.35], solid: false });
  box(kit, 0.024, 0.38, 0.02, { color: C.ash, id: ID.STONE, pos: p(0.08, -0.05, 0.015), rot: [0, rotY, (rand() - 0.5) * 0.6], solid: false });
  // Muted moss smears near base
  box(kit, 0.55 + rand() * 0.5, 0.28 + rand() * 0.2, 0.03, { color: C.moss, id: ID.LEAF, pos: p((rand() - 0.5) * 0.3, -0.65, 0.018), rot: [0, rotY, 0], solid: false });
  box(kit, 0.38 + rand() * 0.3, 0.16, 0.03, { color: C.mossDark, id: ID.LEAF, pos: p(0.28, -0.45, 0.02), rot: [0, rotY, 0.08], solid: false });
}

function addWeedCluster(kit, x, y, z, rand, n = 4) {
  const swayFn = (_x, vy) => 0.18 * clamp((vy - y) / 0.38);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const h = 0.16 + rand() * 0.24;
    box(kit, 0.028, h, 0.012, {
      color: i % 2 ? C.weed : C.mossDark, id: ID.LEAF,
      pos: [x + Math.cos(a) * 0.06, y + h * 0.46, z + Math.sin(a) * 0.06],
      rot: [(rand() - 0.5) * 0.5, a, (rand() - 0.5) * 0.5],
      sway: swayFn, solid: false,
    });
  }
}

function addFallenTiles(kit, x, y, z, rand, count = 4) {
  for (let i = 0; i < count; i++) {
    const ox = (rand() - 0.5) * 1.6, oz = (rand() - 0.5) * 1.2;
    box(kit, 0.24 + rand() * 0.12, 0.038, 0.22 + rand() * 0.1, {
      color: i % 2 ? C.roofDark : C.roofTile, id: ID.ROOF,
      pos: [x + ox, y + 0.025, z + oz],
      rot: [(rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25],
      solid: false,
    });
  }
}

function addMissingTileGap(kit, x, y, z, rotZ = 0) {
  box(kit, 0.42, 0.07, 0.55, { color: C.ink, id: ID.ROOF, pos: [x, y, z], rot: [0, 0, rotZ], solid: false });
}

function addVineOnPost(kit, x, y0, z, h, r, rand) {
  const swayFn = (_x, vy) => 0.06 * clamp((vy - y0) / h);
  for (let i = 0; i < 6; i++) {
    const t = i / 6, a = t * Math.PI * 3.2 + rand();
    box(kit, 0.055, 0.24, 0.055, {
      color: i % 2 ? C.vine : C.mossDark, id: ID.LEAF,
      pos: [x + Math.cos(a) * r, y0 + t * h + 0.1, z + Math.sin(a) * r],
      rot: [0.3, a, 0.25], sway: swayFn, solid: false,
    });
  }
}

// --- Static Block Builders (6 spatial blocks for culling) ---
function buildWestStreetBlock() {
  const kit = new Kit();
  const y = STREET.y;
  const rand = rng(1001);

  // Sandals before Rice Merchant, Smithy, Dyer
  for (const dz of [38.5, 50.3, 62.3]) addSandals(kit, -4.3, y, dz, Math.PI * 0.5, rand);

  // Broom fallen across Dyer's doorstep
  addBeamBetween(kit, [-4.32, y + 0.03, 62.8], [-4.22, y + 0.05, 61.55], 0.022, 0.024, { color: C.woodGrey, id: ID.WOOD, solid: false }, 5);
  cyl(kit, 0.045, 0.13, 0.34, 6, { color: C.straw, id: ID.WOOD, pos: [-4.33, y + 0.045, 62.95], rot: [Math.PI * 0.5, 0.08, 0], scale: [1, 1, 0.5], solid: false });

  // Wooden bucket lying on its side with dark dry stain (between Smithy & Dyer)
  const bx = -4.38, bz = 53.6;
  cyl(kit, 0.16, 0.135, 0.29, 8, { color: C.woodGrey, id: ID.WOOD, pos: [bx, y + 0.145, bz], rot: [0.05, 0.4, Math.PI * 0.5], solid: false });
  cyl(kit, 0.165, 0.165, 0.035, 8, { color: C.ash, id: ID.METAL, pos: [bx - 0.05, y + 0.145, bz + 0.02], rot: [0.05, 0.4, Math.PI * 0.5], solid: false });
  cyl(kit, 0.38, 0.38, 0.012, 8, { color: C.stain, id: ID.STONE, pos: [bx + 0.38, y + 0.008, bz - 0.12], scale: [1.3, 1, 0.85], solid: false });

  // Grey washing line in alley between Smithy & Dyer with empty kimono (outstretched sleeves)
  const lz = 56.4, ly = y + 2.8;
  cyl(kit, 0.05, 0.065, 3.0, 5, { color: C.woodDark, id: ID.WOOD, pos: [-4.65, y + 1.48, lz], solid: false });
  cyl(kit, 0.05, 0.065, 3.0, 5, { color: C.woodDark, id: ID.WOOD, pos: [-8.85, y + 1.48, lz], solid: false });
  addBeamBetween(kit, [-4.65, ly, lz], [-8.85, ly, lz], 0.018, 0.018, { color: C.woodPale, id: ID.WOOD, solid: false }, 4);
  const clothSway = (top) => (_x, vy) => 0.32 * clamp((top - vy) / 1.4);
  // Faded grey laundry towels
  for (const [cx, ch, col] of [[-5.35, 0.92, C.clothGrey], [-8.1, 1.05, C.clothDark]]) {
    add(kit, quadGeo(0.46, ch, 3), { color: col, id: ID.WOOD, pos: [cx, ly - ch * 0.5 - 0.02, lz], sway: clothSway(ly), solid: false });
  }
  // Empty grey kimono with outstretched sleeves on bamboo pole
  const kx = -6.75;
  addBeamBetween(kit, [kx - 0.82, ly - 0.08, lz], [kx + 0.82, ly - 0.08, lz], 0.022, 0.022, { color: C.woodGrey, id: ID.WOOD, solid: false }, 4);
  add(kit, quadGeo(0.54, 1.42, 4), { color: C.clothLight, id: ID.WOOD, pos: [kx, ly - 0.79, lz], sway: clothSway(ly - 0.08), solid: false });
  for (const side of [-1, 1]) {
    add(kit, quadGeo(0.52, 0.56, 2), { color: C.clothGrey, id: ID.WOOD, pos: [kx + side * 0.52, ly - 0.36, lz], sway: clothSway(ly - 0.08), solid: false });
  }
  add(kit, quadGeo(0.14, 0.55, 2), { color: C.clothDark, id: ID.WOOD, pos: [kx, ly - 0.36, lz + 0.012], sway: clothSway(ly - 0.08), solid: false });
  add(kit, quadGeo(0.55, 0.14), { color: C.clothDark, id: ID.WOOD, pos: [kx, ly - 0.84, lz + 0.012], sway: clothSway(ly - 0.08), solid: false });

  // Shutters nailed with boards
  addShutters(kit, -4.55, y + 1.65, 35.95, 1.8, 1.8, Math.PI * 0.5);
  addShutters(kit, -4.55, y + 1.65, 41.05, 1.8, 1.8, Math.PI * 0.5);
  addShutters(kit, -4.55, y + 1.6, 59.8, 1.7, 1.8, Math.PI * 0.5);
  addShutters(kit, -4.55, y + 1.6, 64.8, 1.7, 1.8, Math.PI * 0.5);

  // Cobwebs in roof corners & eaves
  for (const [wx, wy, wz] of [
    [-4.3, y + 3.05, 35.1], [-4.3, y + 3.05, 41.9],
    [-4.5, y + 3.55, 47.0], [-4.5, y + 3.55, 53.6],
    [-4.3, y + 3.05, 59.1], [-4.3, y + 3.05, 65.5],
  ]) addCobweb(kit, wx, wy, wz, Math.PI * 0.5, 0.72);

  // Cracks, moss, weeds, fallen tiles & missing tile gaps
  for (const zc of [35.4, 40.9, 48.0, 52.8, 59.3, 64.7]) addCrackAndMoss(kit, -4.56, y + 1.0, zc, Math.PI * 0.5, rand);
  for (let z = 34.5; z <= 67.5; z += 2.2) addWeedCluster(kit, -4.25 + (rand() - 0.5) * 0.45, y, z, rand, 4);
  for (const tz of [36.2, 41.6, 48.5, 53.1, 60.4, 65.2]) {
    addFallenTiles(kit, -4.05, y, tz, rand, 4);
    addMissingTileGap(kit, -4.15, y + 3.35, tz, -0.34);
  }

  // 26 ofuda on West houses (Rice Merchant 10, Smithy 7, Dyer 9)
  const wOfuda = [
    [37.2, 2.2], [37.5, 1.9], [38.0, 2.3], [38.5, 2.35], [39.1, 2.1], [39.6, 2.25], [35.4, 1.7], [36.5, 1.9], [40.4, 1.6], [41.5, 1.85],
    [47.0, 2.4], [48.1, 2.6], [49.1, 2.3], [50.3, 2.9], [51.5, 2.35], [52.6, 2.5], [53.6, 2.15],
    [59.5, 1.8], [60.8, 2.2], [61.4, 2.35], [62.3, 2.3], [63.2, 2.2], [63.8, 2.05], [64.4, 1.75], [65.3, 1.9], [66.0, 1.6],
  ];
  for (const [oz, oy] of wOfuda) addOfuda(kit, -4.46, y + oy, oz, Math.PI * 0.5, 0.9 + rand() * 0.22);

  return toBlock(kit);
}

function buildEastStreetBlock() {
  const kit = new Kit();
  const y = STREET.y;
  const rand = rng(2002);

  // Sandals before Tea Stall, East House, Genzo gate
  for (const dz of [40.0, 54.4, 66.5]) addSandals(kit, 6.2, y, dz, -Math.PI * 0.5, rand);

  // Fallen paper umbrella (wagasa) between Tea Stall & East House
  const ux = 6.18, uz = 59.6;
  addBeamBetween(kit, [ux - 0.15, y + 0.08, uz - 0.45], [ux + 0.55, y + 0.42, uz + 0.72], 0.025, 0.022, { color: C.woodGrey, id: ID.WOOD, solid: false }, 5);
  add(kit, new THREE.ConeGeometry(0.92, 0.34, 10, 1, true), { color: C.redDeep, id: ID.ROOF, pos: [ux + 0.45, y + 0.38, uz + 0.58], rot: [-1.15, 0.42, 0.2], solid: false });
  box(kit, 0.18, 0.06, 0.18, { color: C.woodDark, id: ID.WOOD, pos: [ux + 0.56, y + 0.42, uz + 0.72], solid: false });

  // Half-eaten meal on Tea Stall north bench (x=6.15, top y=1.485, z=52.95) with pot of dust
  const my = y + 0.485, mz = 52.95;
  box(kit, 0.36, 0.022, 0.52, { color: C.ash, id: ID.WOOD, pos: [6.15, my + 0.012, mz], rot: [0, 0.08, 0], solid: false });
  cyl(kit, 0.075, 0.048, 0.075, 7, { color: C.paper, id: ID.STONE, pos: [6.12, my + 0.06, mz - 0.1], solid: false });
  cyl(kit, 0.064, 0.064, 0.025, 7, { color: C.clothLight, id: ID.STONE, pos: [6.12, my + 0.082, mz - 0.1], solid: false });
  // Crooked chopsticks across bowl
  box(kit, 0.01, 0.01, 0.22, { color: C.straw, id: ID.WOOD, pos: [6.12, my + 0.1, mz - 0.09], rot: [0, 0.65, 0], solid: false });
  box(kit, 0.01, 0.01, 0.22, { color: C.straw, id: ID.WOOD, pos: [6.14, my + 0.1, mz - 0.07], rot: [0, 0.85, 0], solid: false });
  // Tipped cup + pot of dust
  cyl(kit, 0.038, 0.03, 0.068, 6, { color: C.clothGrey, id: ID.STONE, pos: [6.22, my + 0.056, mz + 0.05], rot: [Math.PI * 0.48, 0.3, 0], solid: false });
  cyl(kit, 0.095, 0.085, 0.16, 7, { color: C.stoneDark, id: ID.STONE, pos: [6.14, my + 0.1, mz + 0.18], solid: false });
  add(kit, new THREE.SphereGeometry(0.085, 6, 4), { color: C.plaster, id: ID.STONE, pos: [6.14, my + 0.175, mz + 0.18], scale: [1, 0.55, 1], solid: false });

  // Child's ball (temari) and toy wooden horse near z = 44
  add(kit, new THREE.SphereGeometry(0.115, 8, 6), { color: C.paper, id: ID.WOOD, pos: [5.82, y + 0.115, 44.08], solid: false });
  add(kit, new THREE.TorusGeometry(0.116, 0.011, 4, 12), { color: C.red, id: ID.WOOD, pos: [5.82, y + 0.115, 44.08], rot: [0.4, 0.6, 0.2], solid: false });
  add(kit, new THREE.TorusGeometry(0.116, 0.011, 4, 12), { color: C.redDeep, id: ID.WOOD, pos: [5.82, y + 0.115, 44.08], rot: [1.9, 0.2, 0.7], solid: false });
  // Toy wooden horse (slightly tipped over)
  const hx = 6.18, hz = 44.52;
  box(kit, 0.11, 0.11, 0.26, { color: C.woodPale, id: ID.WOOD, pos: [hx, y + 0.13, hz], rot: [0.1, 0.55, 0.25], solid: false });
  box(kit, 0.09, 0.16, 0.09, { color: C.woodGrey, id: ID.WOOD, pos: [hx + 0.06, y + 0.22, hz + 0.08], rot: [-0.45, 0.55, 0.2], solid: false });
  box(kit, 0.115, 0.06, 0.11, { color: C.red, id: ID.WOOD, pos: [hx, y + 0.165, hz], rot: [0.1, 0.55, 0.25], solid: false });
  for (const [lx, lz] of [[-0.04, -0.09], [0.04, -0.09], [-0.04, 0.08], [0.04, 0.08]]) {
    box(kit, 0.028, 0.12, 0.028, { color: C.woodDark, id: ID.WOOD, pos: [hx + lx, y + 0.06, hz + lz], rot: [0, 0.55, 0.22], solid: false });
  }

  // Shutters nailed with boards
  addShutters(kit, 6.62, y + 1.65, 64.1, 1.7, 1.8, -Math.PI * 0.5);
  addShutters(kit, 6.62, y + 1.65, 68.9, 1.7, 1.8, -Math.PI * 0.5);

  // Cobwebs in roof corners & eaves
  for (const [wx, wy, wz] of [
    [6.45, y + 2.65, 51.6], [6.45, y + 2.65, 57.2],
    [6.45, y + 3.05, 63.0], [6.45, y + 3.05, 70.0],
    [7.2, y + 2.8, 38.6], [7.2, y + 2.8, 41.4],
  ]) addCobweb(kit, wx, wy, wz, -Math.PI * 0.5, 0.7);

  // Cracks, moss, weeds, fallen tiles & missing tile gaps
  for (const zc of [36.5, 43.2, 52.3, 56.4, 63.6, 69.2]) addCrackAndMoss(kit, 6.68, y + 1.0, zc, -Math.PI * 0.5, rand);
  for (let z = 34.5; z <= 71.0; z += 2.3) addWeedCluster(kit, 6.05 + (rand() - 0.5) * 0.45, y, z, rand, 4);
  for (const tz of [37.4, 42.6, 52.0, 56.8, 63.8, 69.4]) {
    addFallenTiles(kit, 5.95, y, tz, rand, 4);
    addMissingTileGap(kit, 6.15, y + 3.25, tz, 0.34);
  }

  // 24 ofuda on East houses & Genzo gate (Tea 7, East House 9, Genzo 8)
  const eOfuda = [
    [51.7, 2.1], [52.8, 2.3], [53.6, 2.2], [54.4, 2.35], [55.2, 2.15], [56.1, 2.2], [57.0, 1.9],
    [63.8, 1.9], [64.7, 2.2], [65.5, 2.1], [66.5, 2.25], [67.3, 2.1], [68.2, 2.2], [69.0, 1.85], [65.8, 3.65], [67.4, 3.65],
    [36.5, 1.5], [37.6, 1.6], [38.35, 2.1], [38.35, 1.5], [41.65, 2.1], [41.65, 1.5], [42.6, 1.6], [43.8, 1.45],
  ];
  for (const [oz, oy] of eOfuda) addOfuda(kit, oz < 45 ? 7.22 : 6.52, y + oy, oz, -Math.PI * 0.5, 0.9 + rand() * 0.22);

  return toBlock(kit);
}

function buildGateAndEntranceBlock() {
  const kit = new Kit();
  const y = STREET.y;
  const gz = 77.0;
  const rand = rng(3003);

  // Main shimenawa rope across village gate opening (x: -3.6..5.6, clear well above player)
  const segs = 12;
  const ropePt = (t, zOff = 0, yBase = 4.95, sag = 0.48) => [
    -3.6 + t * 9.2,
    y + yBase - Math.sin(t * Math.PI) * sag,
    gz + zOff,
  ];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const r0 = 0.045 + Math.sin(t0 * Math.PI) * 0.055;
    const r1 = 0.045 + Math.sin(t1 * Math.PI) * 0.055;
    addBeamBetween(kit, ropePt(t0, 0.14), ropePt(t1, 0.14), r0, r1, { color: C.straw, id: ID.WOOD, solid: false }, 5);
  }
  // Zigzag paper shide along the gate rope
  const addShide = (px, py, pz, s = 1) => {
    const sway = (_x, vy) => 0.34 * clamp((py - vy) / (0.55 * s));
    add(kit, quadGeo(0.11 * s, 0.18 * s, 2), { color: C.paper, id: ID.WOOD, pos: [px, py - 0.1 * s, pz], rot: [0, 0, 0.18], sway, solid: false });
    add(kit, quadGeo(0.10 * s, 0.18 * s, 2), { color: C.paper, id: ID.WOOD, pos: [px + 0.04 * s, py - 0.25 * s, pz], rot: [0, 0, -0.26], sway, solid: false });
    add(kit, quadGeo(0.08 * s, 0.18 * s, 2), { color: C.clothLight, id: ID.WOOD, pos: [px - 0.02 * s, py - 0.41 * s, pz], rot: [0, 0, 0.2], sway, solid: false });
  };
  for (let i = 1; i <= 7; i++) {
    const p = ropePt(i / 8, 0.16);
    addShide(p[0], p[1], p[2], 1.0 + (i === 4 ? 0.22 : 0));
  }

  // Long faded cloth banners with torn ends on both flanks (leaves center wide open)
  const addTornBanner = (bx, topY, bz, w, h, col) => {
    const sway = (_x, vy) => 0.46 * clamp((topY - vy) / h);
    add(kit, quadGeo(w, h, 5), { color: col, id: ID.WOOD, pos: [bx, topY - h * 0.5, bz], sway, solid: false });
    // Faded red crest stripe near top
    add(kit, quadGeo(w * 0.72, 0.14, 1), { color: C.redDeep, id: ID.WOOD, pos: [bx, topY - 0.48, bz + 0.01], sway, solid: false });
    // Torn jagged tail strips hanging at bottom
    for (const dx of [-w * 0.28, 0, w * 0.28]) {
      const th = 0.28 + rand() * 0.36;
      add(kit, quadGeo(w * 0.24, th, 2), { color: col, id: ID.WOOD, pos: [bx + dx, topY - h - th * 0.45, bz], sway, solid: false });
    }
  };
  addTornBanner(-2.55, y + 4.02, gz + 0.18, 0.52, 2.35, C.clothGrey);
  addTornBanner(-1.82, y + 4.02, gz + 0.18, 0.46, 1.95, C.clothDark);
  addTornBanner(3.82, y + 4.02, gz + 0.18, 0.46, 2.1, C.clothDark);
  addTornBanner(4.55, y + 4.02, gz + 0.18, 0.52, 2.55, C.clothLight);

  // Outer entrance rope with shide at z = 81.5 (supported by two weathered bamboo poles, solid:false)
  const oz = 81.5;
  for (const px of [-3.9, 5.9]) {
    cyl(kit, 0.055, 0.072, 4.3, 5, { color: C.woodDark, id: ID.WOOD, pos: [px, y + 2.08, oz], rot: [0.02, 0, px < 0 ? 0.03 : -0.03], solid: false });
  }
  for (let i = 0; i < 10; i++) {
    const t0 = i / 10, t1 = (i + 1) / 10;
    const p0 = [-3.9 + t0 * 9.8, y + 4.1 - Math.sin(t0 * Math.PI) * 0.55, oz];
    const p1 = [-3.9 + t1 * 9.8, y + 4.1 - Math.sin(t1 * Math.PI) * 0.55, oz];
    addBeamBetween(kit, p0, p1, 0.028, 0.028, { color: C.straw, id: ID.WOOD, solid: false }, 4);
  }
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    addShide(-3.9 + t * 9.8, y + 4.1 - Math.sin(t * Math.PI) * 0.55, oz, 0.85);
  }

  // 18 ofuda on village gate posts & bamboo fences
  for (const [ox, oy, ozp, ry] of [
    [-3.6, 2.1, gz + 0.22, 0], [-3.6, 2.6, gz + 0.22, 0], [-3.6, 1.55, gz + 0.22, 0], [-3.6, 2.1, gz - 0.22, Math.PI],
    [5.6, 2.1, gz + 0.22, 0], [5.6, 2.6, gz + 0.22, 0], [5.6, 1.55, gz + 0.22, 0], [5.6, 2.1, gz - 0.22, Math.PI],
    [-1.4, 3.92, gz + 0.16, 0], [0.2, 3.92, gz + 0.16, 0], [1.8, 3.92, gz + 0.16, 0], [3.4, 3.92, gz + 0.16, 0],
    [-5.9, 1.25, gz + 0.09, 0], [-7.9, 1.15, gz + 0.09, 0], [-9.9, 1.2, gz + 0.09, 0],
    [7.9, 1.2, gz + 0.09, 0], [9.9, 1.15, gz + 0.09, 0], [11.9, 1.25, gz + 0.09, 0],
  ]) addOfuda(kit, ox, y + oy, ozp, ry, 0.95 + rand() * 0.2);

  // Cobwebs & weeds around gate base
  addCobweb(kit, -3.35, y + 4.02, gz + 0.1, 0, 0.85);
  addCobweb(kit, 5.35, y + 4.02, gz + 0.1, Math.PI, 0.85);
  for (const wx of [-4.2, -5.8, -8.2, 6.2, 8.1, 10.6]) addWeedCluster(kit, wx, y, gz + 0.35, rand, 5);

  return toBlock(kit);
}

function buildJizoRoadBlock() {
  const kit = new Kit();
  const rand = rng(4004);
  const positions = [];
  // 26 small stone Jizo statues: 13 on each side, z = 84..98, 3.4 m from road middle
  for (let i = 0; i < 13; i++) {
    const z = 84 + (i / 12) * 14;
    const cx = southRoadCenter(z);
    for (let side = 0; side < 2; side++) {
      const s = side === 0 ? -1 : 1;
      const x = cx + s * 2.65 + (rand() - 0.5) * 0.18;
      const jz = z + (rand() - 0.5) * 0.22;
      const y = height(x, jz);
      const idx = i * 2 + side;
      addJizo(kit, x, y, jz, -s * Math.PI * 0.5 + (rand() - 0.5) * 0.24, rand, idx);
      addWeedCluster(kit, x + s * 0.24, y, jz + (rand() - 0.5) * 0.3, rand, 3);
      positions.push({ x, z: jz });
    }
  }
  return { block: toBlock(kit), positions };
}

function buildBurnedHouseRuin() {
  const kit = new Kit();
  const rand = rng(5005);
  const rx = -23, rz = 47;
  const ry = height(rx, rz);

  // Foundation stones & charred ash floor slab
  box(kit, 7.2, 0.55, 6.0, { color: C.stoneDark, id: ID.STONE, pos: [rx, ry - 0.2, rz] });
  box(kit, 6.8, 0.08, 5.6, { color: C.char, id: ID.STONE, pos: [rx, ry + 0.09, rz], solid: false });
  add(kit, new THREE.SphereGeometry(2.2, 7, 4), { color: C.ash, id: ID.STONE, pos: [rx - 0.4, ry + 0.08, rz + 0.3], scale: [1.1, 0.14, 0.9], solid: false });

  // Surviving blackened corner & mid posts (solid), some broken jaggedly
  const posts = [
    [-3.1, -2.6, 3.1, 0.04, 0.03], [0, -2.6, 3.4, -0.05, 0.02], [3.1, -2.6, 2.35, 0.09, -0.08],
    [-3.1, 2.6, 1.85, -0.14, 0.06], [0, 2.6, 1.4, 0.06, 0.04], [3.1, 2.6, 2.65, 0.12, 0.1],
  ];
  for (const [dx, dz, h, tx, tz] of posts) {
    box(kit, 0.22, h, 0.22, { color: C.char, id: ID.TRUNK, pos: [rx + dx, ry + h * 0.5, rz + dz], rot: [tx, 0, tz] });
    addVineOnPost(kit, rx + dx, ry + 0.1, rz + dz, h * 0.78, 0.14, rand);
  }
  // Surviving charred back wall fragment
  box(kit, 3.8, 1.9, 0.2, { color: C.char, id: ID.WOOD, pos: [rx - 1.2, ry + 0.95, rz - 2.6] });
  box(kit, 2.2, 1.15, 0.2, { color: C.ash, id: ID.WOOD, pos: [rx + 1.8, ry + 0.6, rz - 2.6], rot: [0, 0, -0.08] });

  // Fallen charred roof slab sloping down from surviving back beam into ash
  box(kit, 7.6, 0.22, 4.4, { color: C.roofDark, id: ID.ROOF, pos: [rx - 0.1, ry + 1.45, rz - 0.3], rot: [0.58, 0.05, -0.08] });
  // Collapsed rafters & ridge beam
  addBeamBetween(kit, [rx - 3.3, ry + 2.85, rz - 2.5], [rx + 3.1, ry + 2.2, rz - 2.4], 0.13, 0.12, { color: C.char, id: ID.TRUNK }, 5);
  addBeamBetween(kit, [rx - 2.6, ry + 2.7, rz - 2.4], [rx - 2.1, ry + 0.12, rz + 2.1], 0.09, 0.08, { color: C.char, id: ID.WOOD }, 5);
  addBeamBetween(kit, [rx + 0.4, ry + 2.35, rz - 2.3], [rx + 1.2, ry + 0.12, rz + 2.3], 0.09, 0.08, { color: C.woodDark, id: ID.WOOD }, 5);
  addBeamBetween(kit, [rx + 2.8, ry + 0.25, rz + 1.6], [rx + 0.6, ry + 0.15, rz + 3.1], 0.09, 0.09, { color: C.char, id: ID.WOOD, solid: false }, 5);

  // Overgrown fallen roof tiles & weeds
  addFallenTiles(kit, rx, ry + 0.1, rz + 2.8, rand, 6);
  for (let i = 0; i < 6; i++) addWeedCluster(kit, rx + (rand() - 0.5) * 6.4, ry + 0.05, rz + (rand() - 0.5) * 5.4, rand, 4);

  return toBlock(kit);
}

function buildCollapsedShrineRuin() {
  const kit = new Kit();
  const rand = rng(6006);
  const sx = 31, sz = 60;
  const sy = height(sx, sz);

  // Leaning red torii facing west towards the village street
  const tx = sx - 3.8, tz = sz;
  const ty = height(tx, tz);
  const lean = new THREE.Matrix4().compose(
    new THREE.Vector3(tx, ty - 0.1, tz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -Math.PI * 0.5, -0.2)),
    new THREE.Vector3(1, 1, 1),
  );
  const tk = new Kit();
  for (const px of [-1.45, 1.45]) {
    cyl(tk, 0.18, 0.22, 0.72, 7, { color: C.stoneDark, id: ID.STONE, pos: [px, 0.3, 0] });
    cyl(tk, 0.15, 0.18, 3.65, 7, { color: C.redDeep, id: ID.TRUNK, pos: [px, 2.05, 0] });
  }
  // Nuki crossbeam & partially snapped kasagi lintel
  box(tk, 4.1, 0.22, 0.22, { color: C.red, id: ID.WOOD, pos: [0, 3.05, 0] });
  box(tk, 3.3, 0.28, 0.36, { color: C.red, id: ID.WOOD, pos: [-0.65, 3.92, 0], rot: [0, 0, 0.06] });
  box(tk, 3.4, 0.12, 0.44, { color: C.roofDark, id: ID.ROOF, pos: [-0.65, 4.08, 0], rot: [0, 0, 0.06], solid: false });
  addVineOnPost(tk, -1.45, 0.2, 0, 3.0, 0.19, rand);
  addOfuda(tk, -1.45, 1.85, 0.2, 0, 0.95);
  addOfuda(tk, 1.45, 2.1, 0.2, 0, 0.9);
  kit.parts.push(tk.build().applyMatrix4(lean));
  kit.solids.push(mergeGeometries(tk.solids).applyMatrix4(lean));

  // Snapped end of torii lintel lying in the grass
  box(kit, 1.55, 0.26, 0.34, { color: C.redDeep, id: ID.WOOD, pos: [tx + 0.4, ty + 0.16, tz + 2.35], rot: [0.12, 0.65, 0.18], solid: false });

  // Stone approach slabs
  for (let i = 0; i < 4; i++) {
    const px = sx - 2.6 + i * 0.85, py = height(px, sz);
    box(kit, 0.68, 0.14, 1.25, { color: C.stone, id: ID.STONE, pos: [px, py + 0.01, sz + (rand() - 0.5) * 0.15], rot: [0, (rand() - 0.5) * 0.14, (rand() - 0.5) * 0.08], solid: false });
  }

  // Collapsed small shrine dais + leaning posts + tipped fallen roof
  box(kit, 3.8, 0.65, 3.8, { color: C.stoneDark, id: ID.STONE, pos: [sx, sy - 0.05, sz] });
  box(kit, 3.2, 0.14, 3.2, { color: C.stone, id: ID.STONE, pos: [sx, sy + 0.32, sz] });
  for (const [dx, dz, h, tzr] of [[-1.1, -1.1, 1.8, -0.18], [-1.1, 1.1, 1.45, 0.24], [1.1, -1.1, 2.05, 0.14]]) {
    box(kit, 0.18, h, 0.18, { color: C.woodDark, id: ID.TRUNK, pos: [sx + dx, sy + 0.35 + h * 0.5, sz + dz], rot: [0.1, 0, tzr] });
  }
  // Tipped shrine roof resting on the dais and ground
  add(kit, new THREE.ConeGeometry(2.65, 1.45, 4), {
    color: C.roofTile, id: ID.ROOF, pos: [sx + 0.25, sy + 1.25, sz + 0.3], rot: [0.42, Math.PI * 0.25 + 0.18, -0.32],
  });
  // Spilled offering box + broken stone lantern
  box(kit, 0.92, 0.42, 0.56, { color: C.woodGrey, id: ID.WOOD, pos: [sx - 1.95, sy + 0.22, sz + 1.45], rot: [0.35, 0.55, 0.18], solid: false });
  cyl(kit, 0.12, 0.15, 0.65, 6, { color: C.stone, id: ID.STONE, pos: [tx + 1.1, height(tx + 1.1, sz - 1.9) + 0.12, sz - 1.9], rot: [1.35, 0.5, 0.2], solid: false });
  addVineOnPost(kit, sx - 1.1, sy + 0.3, sz - 1.1, 1.4, 0.15, rand);
  addFallenTiles(kit, sx - 0.6, sy + 0.05, sz + 2.1, rand, 5);
  for (let i = 0; i < 6; i++) addWeedCluster(kit, sx + (rand() - 0.5) * 5.8, sy + 0.02, sz + (rand() - 0.5) * 5.2, rand, 4);

  return toBlock(kit);
}

// --- (7) 9 Crows in `moving`: hop, turn heads, fly away in an arc when hero < 7 m ---
function makeCrowPart(buildFn) {
  const kit = new Kit();
  buildFn(kit);
  return new THREE.Mesh(kit.build(), surface);
}

function buildCrows() {
  const y = STREET.y;
  const perches = [
    [-1.0, y + 6.86, 77.0],   // village gate ridge
    [-7.9, y + 1.48, 77.0],   // west gate bamboo fence
    [9.8, y + 1.48, 77.0],    // east gate bamboo fence
    [-8.1, y + 7.96, 38.5],   // rice merchant ridge
    [-8.5, y + 6.92, 50.3],   // smithy monitor ridge
    [-8.1, y + 7.96, 62.3],   // dyer ridge
    [8.55, y + 4.42, 54.4],   // tea stall ridge
    [9.9, y + 8.00, 66.5],    // east house ridge
    [7.4, y + 3.91, 40.0],    // genzo gate ridge
  ];

  const rand = rng(9009);
  const crows = [];

  for (let i = 0; i < perches.length; i++) {
    const [px, py, pz] = perches[i];
    const root = new THREE.Group();
    root.position.set(px, py, pz);

    const body = makeCrowPart((k) => {
      add(k, new THREE.SphereGeometry(0.11, 6, 4), { color: C.crow, id: ID.WOOD, scale: [0.85, 0.78, 1.55], pos: [0, 0.14, 0], solid: false });
      box(k, 0.085, 0.025, 0.2, { color: C.crow, id: ID.WOOD, pos: [0, 0.12, -0.22], rot: [-0.22, 0, 0], solid: false });
      box(k, 0.014, 0.12, 0.014, { color: C.ash, id: ID.WOOD, pos: [-0.04, 0.05, 0], solid: false });
      box(k, 0.014, 0.12, 0.014, { color: C.ash, id: ID.WOOD, pos: [0.04, 0.05, 0], solid: false });
    });

    const head = makeCrowPart((k) => {
      add(k, new THREE.SphereGeometry(0.068, 6, 4), { color: C.crow, id: ID.WOOD, pos: [0, 0.02, 0.02], solid: false });
      add(k, new THREE.ConeGeometry(0.022, 0.085, 4), { color: C.ash, id: ID.WOOD, pos: [0, 0.012, 0.095], rot: [Math.PI * 0.5, 0, 0], solid: false });
    });
    head.position.set(0, 0.22, 0.13);

    const leftWing = makeCrowPart((k) => {
      box(k, 0.28, 0.022, 0.16, { color: C.crow, id: ID.WOOD, pos: [0.14, 0, -0.02], rot: [0, -0.15, 0], solid: false });
      box(k, 0.16, 0.018, 0.11, { color: C.ash, id: ID.WOOD, pos: [0.32, 0, -0.05], rot: [0, -0.35, 0], solid: false });
    });
    leftWing.position.set(0.06, 0.17, 0.02);

    const rightWing = makeCrowPart((k) => {
      box(k, 0.28, 0.022, 0.16, { color: C.crow, id: ID.WOOD, pos: [-0.14, 0, -0.02], rot: [0, 0.15, 0], solid: false });
      box(k, 0.16, 0.018, 0.11, { color: C.ash, id: ID.WOOD, pos: [-0.32, 0, -0.05], rot: [0, 0.35, 0], solid: false });
    });
    rightWing.position.set(-0.06, 0.17, 0.02);

    root.add(body, head, leftWing, rightWing);
    const yaw0 = rand() * Math.PI * 2;
    root.rotation.y = yaw0;
    leftWing.rotation.z = -1.15;
    rightWing.rotation.z = 1.15;

    crows.push({
      root, head, leftWing, rightWing,
      x: px, y: py, z: pz,
      sx: px, sy: py, sz: pz,
      tx: px, ty: py, tz: pz,
      yaw: yaw0,
      flying: false,
      flightT: 0,
      flightDur: 2.2,
      cooldown: 0,
      hopTimer: 1.5 + rand() * 3.5,
      hopT: -1,
      headTimer: 0.6 + rand() * 2.2,
      headTarget: 0,
      headYaw: 0,
      seed: rand() * 100,
    });
  }
  return crows;
}

export function createGhosts() {
  const westBlock = buildWestStreetBlock();
  const eastBlock = buildEastStreetBlock();
  const gateBlock = buildGateAndEntranceBlock();
  const { block: jizoBlock, positions: jizoPositions } = buildJizoRoadBlock();
  const burnedBlock = buildBurnedHouseRuin();
  const shrineBlock = buildCollapsedShrineRuin();

  const statics = [westBlock, eastBlock, gateBlock, jizoBlock, burnedBlock, shrineBlock];

  const moving = new THREE.Group();
  const [redLilies, whiteLilies] = scatterLilies();
  moving.add(redLilies, whiteLilies);

  const pinwheels = buildPinwheels(jizoPositions);
  moving.add(pinwheels.stickMesh, pinwheels.headMesh);

  const crows = buildCrows();
  for (let i = 0; i < crows.length; i++) moving.add(crows[i].root);

  let lastTime = -1;

  function update(time, hero, _eye) {
    const dt = lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    if (!hero) return;
    const hx = hero.x ?? 0, hz = hero.z ?? 0;

    // Update pinwheel heads only for wheels nearer than 30 m to hero.
    const { headMesh, count, px, py, pz, yaw, tilt, speed, phase, sc } = pinwheels;
    let movedAny = false;
    for (let i = 0; i < count; i++) {
      if (speed[i] === 0) continue;
      const dx = px[i] - hx, dz = pz[i] - hz;
      if (dx * dx + dz * dz > 900) continue;
      const gust = 1 + 0.35 * Math.sin(time * 0.9 + phase[i]);
      const s = sc[i];
      _pos.set(px[i] + Math.sin(yaw[i]) * 0.026 * s, py[i], pz[i] + Math.cos(yaw[i]) * 0.026 * s);
      _euler.set(tilt[i], yaw[i], phase[i] + time * speed[i] * gust);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat.compose(_pos, _quat, _scale);
      headMesh.setMatrixAt(i, _mat);
      movedAny = true;
    }
    if (movedAny) headMesh.instanceMatrix.needsUpdate = true;

    // Update 9 crows (zero allocations).
    for (let i = 0; i < crows.length; i++) {
      const c = crows[i];
      if (c.cooldown > 0) c.cooldown -= dt;

      if (c.flying) {
        c.flightT += dt;
        const u = clamp(c.flightT / c.flightDur);
        const arc = 4 * u * (1 - u);
        c.x = c.sx + (c.tx - c.sx) * u;
        c.z = c.sz + (c.tz - c.sz) * u;
        c.y = c.sy + (c.ty - c.sy) * u + arc * 6.5;
        const flap = u < 0.72 ? Math.sin(time * 16 + c.seed) * 0.78 : -0.15;
        c.leftWing.rotation.z = flap;
        c.rightWing.rotation.z = -flap;
        c.root.position.set(c.x, c.y, c.z);
        c.root.rotation.y = Math.atan2(c.tx - c.sx, c.tz - c.sz);
        c.head.rotation.y = 0;
        if (u >= 1) {
          c.flying = false;
          c.cooldown = 3.0;
          c.leftWing.rotation.z = -1.15;
          c.rightWing.rotation.z = 1.15;
          c.root.position.set(c.tx, c.ty, c.tz);
        }
        continue;
      }

      // Check flee trigger: hero nearer than 7 m horizontally
      const dx = c.x - hx, dz = c.z - hz;
      if (c.cooldown <= 0 && dx * dx + dz * dz < 49) {
        c.flying = true;
        c.flightT = 0;
        c.sx = c.x;
        c.sy = c.y;
        c.sz = c.z;
        const dist = 12 + ((Math.sin(time * 3.1 + c.seed) * 0.5 + 0.5) * 6);
        const baseA = Math.atan2(dz, dx) + (Math.sin(c.seed + time) * 0.7);
        c.tx = c.x + Math.cos(baseA) * dist;
        c.tz = c.z + Math.sin(baseA) * dist;
        c.ty = height(c.tx, c.tz) + 0.04;
        c.flightDur = 1.9 + dist * 0.06;
        c.hopT = -1;
        continue;
      }

      // Perched idle: curious head turns and occasional little hops
      c.headTimer -= dt;
      if (c.headTimer <= 0) {
        c.headTimer = 1.1 + (Math.sin(time * 1.7 + c.seed) * 0.5 + 0.5) * 2.4;
        c.headTarget = Math.sin(time * 2.3 + c.seed * 1.7) * 0.95;
      }
      c.headYaw += (c.headTarget - c.headYaw) * Math.min(1, dt * 6);
      c.head.rotation.y = c.headYaw;

      c.hopTimer -= dt;
      if (c.hopTimer <= 0 && c.hopT < 0) {
        c.hopT = 0;
        c.hopTimer = 3.0 + (Math.cos(time * 1.3 + c.seed) * 0.5 + 0.5) * 4.5;
      }
      let hopY = 0;
      if (c.hopT >= 0) {
        c.hopT += dt * 4.2;
        if (c.hopT >= Math.PI) c.hopT = -1;
        else hopY = Math.sin(c.hopT) * 0.14;
      }
      c.root.position.set(c.x, c.y + hopY, c.z);
    }
  }

  return { statics, moving, update };
}
