import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp } from '../kit.js';
import { STREET, PLACES, height } from './terrain.js';
import { curvedRoof } from './shrines.js';

const C = {
  timber: '#463022',
  timberWarm: '#6e472d',
  cedar: '#845435',
  plaster: '#dfd5c2',
  plasterAged: '#cfc3ae',
  roof: '#35334a',
  roofAlt: '#403d5a',
  roofDark: '#2b293e',
  vermilion: '#b83a28',
  vermilionLit: '#cc4933',
  indigo: '#263b5e',
  indigoLit: '#344f7a',
  clothWhite: '#ebe4d6',
  paper: '#ffcf8a',
  paperSoft: '#ffd89e',
  ember: '#ff7a18',
  emberHot: '#ffb444',
  stone: '#87857f',
  stoneDark: '#676661',
  gravel: '#bdb7a8',
  gravelDark: '#a7a191',
  tatami: '#9ba065',
  tatamiEdge: '#3c362c',
  straw: '#9c804e',
  strawWorn: '#7a6c54',
  snow: '#d7dde3',
  earth: '#564332',
  ash: '#4b4947',
  metal: '#484d55',
  blade: '#9aa2ab',
  pine: '#2f4a34',
  pineLit: '#3c5d41',
  bamboo: '#898e55',
  rope: '#bfa76f',
  water: '#243c48',
  scroll: '#e8e0cf',
  notch: '#1a120d',
  cupTeal: '#4c7574',
  cupClay: '#a46444',
  lacquer: '#6a261d',
  lanternCap: '#2a221d',
};

const add = (kit, geo, opts) => kit.add(geo, opts);
const box = (kit, w, h, d, opts) => kit.add(new THREE.BoxGeometry(w, h, d), opts);
const cyl = (kit, rt, rb, h, seg, opts) => kit.add(new THREE.CylinderGeometry(rt, rb, h, seg), opts);

function localToWorld(place, lx, ly, lz) {
  const c = Math.cos(place.rot), s = Math.sin(place.rot);
  return { x: place.x + lx * c + lz * s, y: place.y + ly, z: place.z - lx * s + lz * c };
}

function withWorld(settled, extraKit) {
  if (!extraKit || !extraKit.parts.length) return settled;
  return {
    geometry: mergeGeometries([settled.geometry, extraKit.build()]),
    solid: extraKit.solids.length
      ? mergeGeometries([settled.solid, mergeGeometries(extraKit.solids)])
      : settled.solid,
  };
}

function addPostBetween(kit, p0, p1, w, opts, seg = 6) {
  const v0 = new THREE.Vector3(...p0), v1 = new THREE.Vector3(...p1);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  if (len < 1e-4) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const mid = v0.add(v1).multiplyScalar(0.5);
  cyl(kit, w * 0.5, w * 0.5, len, seg, { ...opts, pos: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] });
}

function addRidge(kit, cx, y, cz, len, alongX = true, thick = 0.28, color = C.roofDark) {
  const w = alongX ? len : thick, d = alongX ? thick : len;
  box(kit, w, thick * 0.85, d, { color, id: ID.ROOF, pos: [cx, y, cz], solid: false });
  for (const s of [-1, 1]) {
    const ox = alongX ? s * (len * 0.5) : 0;
    const oz = alongX ? 0 : s * (len * 0.5);
    box(kit, alongX ? 0.26 : thick * 1.35, thick * 1.45, alongX ? thick * 1.35 : 0.26, {
      color: C.roofDark, id: ID.ROOF, pos: [cx + ox, y + 0.14, cz + oz], solid: false,
    });
  }
}

function addGableRoofSlabs(kit, spanX, riseY, lengthZ, peakY, thickness, color, id = ID.ROOF, solid = true) {
  const theta = Math.atan2(riseY, spanX);
  const slopeLen = Math.hypot(spanX, riseY) + 0.08;
  const sinT = Math.sin(theta), cosT = Math.cos(theta);
  for (const side of [-1, 1]) {
    box(kit, slopeLen, thickness, lengthZ, {
      color, id, solid,
      pos: [side * (spanX * 0.5) - side * (thickness * 0.5) * sinT, peakY - riseY * 0.5 - (thickness * 0.5) * cosT, 0],
      rot: [0, 0, -side * theta],
    });
  }
}

function addEaveSkirt(kit, cx, y, cz, w, d, slope = 0.34, color = C.roof) {
  box(kit, w, 0.14, d, { color, id: ID.ROOF, pos: [cx, y, cz], rot: [slope, 0, 0], solid: false });
  for (const tx of [-w * 0.45, 0, w * 0.45]) {
    box(kit, 0.09, 0.09, d * 0.9, { color: C.timber, id: ID.WOOD, pos: [cx + tx, y - 0.11, cz], rot: [slope, 0, 0], solid: false });
  }
}

function addShojiGlow(kit, x, y, z, w, h, rotY = 0, bars = 3, emissive = 0.55) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  box(kit, w, h, 0.07, { color: C.paper, id: ID.LIGHT, emissive, pos: [x, y, z], rot: [0, rotY, 0], solid: false });
  for (const dy of [-h * 0.5, 0, h * 0.5]) {
    box(kit, w + 0.1, 0.08, 0.11, { color: C.timber, id: ID.WOOD, pos: [x, y + dy, z], rot: [0, rotY, 0], solid: false });
  }
  for (let i = 0; i <= bars; i++) {
    const dx = (i / bars - 0.5) * w;
    box(kit, 0.07, h + 0.08, 0.11, { color: C.timber, id: ID.WOOD, pos: [x + dx * c, y, z - dx * s], rot: [0, rotY, 0], solid: false });
  }
}

function addLattice(kit, x, y, z, w, h, count = 6, color = C.timber) {
  for (let i = 0; i <= count; i++) {
    box(kit, 0.055, h, 0.07, { color, id: ID.WOOD, pos: [x + (i / count - 0.5) * w, y, z], solid: false });
  }
  for (const dy of [-h * 0.45, 0, h * 0.45]) {
    box(kit, w + 0.08, 0.06, 0.075, { color, id: ID.WOOD, pos: [x, y + dy, z], solid: false });
  }
}

function addHangingLantern(kit, x, y, z, r = 0.18, emissive = 0.85, drop = 0.45) {
  box(kit, 0.03, drop, 0.03, { color: C.lanternCap, id: ID.WOOD, pos: [x, y + r * 1.1 + drop * 0.5, z], solid: false });
  add(kit, new THREE.SphereGeometry(r, 7, 5), {
    color: C.paper, id: ID.LIGHT, emissive, pos: [x, y, z], scale: [1, 1.2, 1], solid: false,
  });
  for (const dy of [-r * 1.12, r * 1.12]) {
    box(kit, r * 1.1, 0.06, r * 1.1, { color: C.lanternCap, id: ID.WOOD, pos: [x, y + dy, z], solid: false });
  }
}

function addBracketLantern(kit, x, y, z, outZ = 0.45, emissive = 0.85) {
  box(kit, 0.08, 0.08, Math.abs(outZ) + 0.1, { color: C.timber, id: ID.WOOD, pos: [x, y + 0.36, z - outZ * 0.5], solid: false });
  addHangingLantern(kit, x, y, z, 0.18, emissive, 0.18);
}

function addStoneLantern(kit, x, y0, z, emissive = 0.82, scale = 1, solid = false) {
  cyl(kit, 0.28 * scale, 0.35 * scale, 0.22 * scale, 6, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 0.11 * scale, z], solid });
  cyl(kit, 0.11 * scale, 0.14 * scale, 0.68 * scale, 6, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.54 * scale, z], solid });
  cyl(kit, 0.28 * scale, 0.18 * scale, 0.16 * scale, 6, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.94 * scale, z], solid });
  box(kit, 0.22 * scale, 0.26 * scale, 0.22 * scale, { color: C.paper, id: ID.LIGHT, emissive, pos: [x, y0 + 1.15 * scale, z], solid: false });
  for (const sx of [-0.12, 0.12]) {
    for (const sz of [-0.12, 0.12]) {
      box(kit, 0.055 * scale, 0.28 * scale, 0.055 * scale, { color: C.stoneDark, id: ID.STONE, pos: [x + sx * scale, y0 + 1.15 * scale, z + sz * scale], solid: false });
    }
  }
  add(kit, curvedRoof(0.84 * scale, 0.84 * scale, 0.26 * scale, 0.07 * scale, 4), {
    color: C.stone, id: ID.STONE, pos: [x, y0 + 1.32 * scale, z], solid: false,
  });
  cyl(kit, 0.06 * scale, 0.1 * scale, 0.14 * scale, 6, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 1.62 * scale, z], solid: false });
}

function addNoren(kit, cx, yTop, z, w, h = 0.68, panels = 4, color = C.indigo) {
  box(kit, w + 0.24, 0.05, 0.05, { color: C.bamboo, id: ID.WOOD, pos: [cx, yTop, z], solid: false });
  const pw = (w - (panels - 1) * 0.05) / panels;
  for (let i = 0; i < panels; i++) {
    const px = cx - w * 0.5 + pw * 0.5 + i * (pw + 0.05);
    add(kit, new THREE.BoxGeometry(pw, h, 0.035, 1, 3, 1), {
      color, id: ID.WOOD, pos: [px, yTop - h * 0.5 - 0.02, z], solid: false,
      sway: (_x, vy) => 0.18 * clamp((yTop - vy) / h),
    });
  }
}

function addBarrel(kit, x, y, z, r = 0.26, h = 0.62, rot = [0, 0, 0], solid = false) {
  cyl(kit, r * 0.9, r * 0.88, h, 8, { color: C.timberWarm, id: ID.WOOD, pos: [x, y, z], rot, solid });
  for (const dy of [-h * 0.3, h * 0.28]) {
    const off = new THREE.Vector3(0, dy, 0).applyEuler(new THREE.Euler(...rot));
    cyl(kit, r, r, 0.07, 8, { color: C.timber, id: ID.WOOD, pos: [x + off.x, y + off.y, z + off.z], rot, solid: false });
  }
}

function addRiceSack(kit, x, y, z, rotY = 0) {
  cyl(kit, 0.21, 0.21, 0.62, 8, { color: C.straw, id: ID.WOOD, pos: [x, y, z], rot: [0, rotY, Math.PI * 0.5], solid: false });
  for (const dx of [-0.18, 0.18]) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    cyl(kit, 0.222, 0.222, 0.05, 8, { color: C.rope, id: ID.WOOD, pos: [x + dx * c, y, z - dx * s], rot: [0, rotY, Math.PI * 0.5], solid: false });
  }
}

function addPot(kit, x, y0, z, r = 0.2, h = 0.36, color = C.cupClay) {
  cyl(kit, r * 0.72, r * 0.65, h * 0.75, 8, { color, id: ID.STONE, pos: [x, y0 + h * 0.375, z], solid: false });
  cyl(kit, r * 0.56, r * 0.76, h * 0.32, 8, { color, id: ID.STONE, pos: [x, y0 + h * 0.84, z], solid: false });
}

function addBucket(kit, x, y0, z, r = 0.16, h = 0.28) {
  cyl(kit, r, r * 0.84, h, 8, { color: C.cedar, id: ID.WOOD, pos: [x, y0 + h * 0.5, z], solid: false });
  cyl(kit, r * 1.03, r * 1.03, 0.04, 8, { color: C.timber, id: ID.WOOD, pos: [x, y0 + h * 0.7, z], solid: false });
  box(kit, 0.03, 0.24, 0.03, { color: C.timber, id: ID.WOOD, pos: [x, y0 + h + 0.09, z + r * 0.75], solid: false });
}

function addCrate(kit, x, y0, z, w = 0.56, h = 0.42, d = 0.48, rotY = 0) {
  box(kit, w, h, d, { color: C.cedar, id: ID.WOOD, pos: [x, y0 + h * 0.5, z], rot: [0, rotY, 0], solid: false });
  box(kit, w + 0.03, 0.06, d + 0.03, { color: C.timber, id: ID.WOOD, pos: [x, y0 + h - 0.05, z], rot: [0, rotY, 0], solid: false });
}

function addFirewood(kit, x, y0, z, rows = 3, cols = 4, rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const lx = (k - (cols - 1) * 0.5) * 0.17 + (r % 2) * 0.04;
      cyl(kit, 0.065, 0.065, 0.52, 6, {
        color: (r + k) % 2 ? C.timberWarm : C.cedar, id: ID.WOOD,
        pos: [x + lx * c, y0 + 0.065 + r * 0.125, z - lx * s],
        rot: [Math.PI * 0.5, rotY, 0], solid: false,
      });
    }
  }
}

function addBroom(kit, x, y0, z, tiltX = 0.22, rotY = 0) {
  const q = new THREE.Euler(tiltX, rotY, 0);
  const up = new THREE.Vector3(0, 0.72, 0).applyEuler(q);
  cyl(kit, 0.024, 0.026, 1.38, 6, { color: C.bamboo, id: ID.WOOD, pos: [x + up.x, y0 + up.y, z + up.z], rot: [tiltX, rotY, 0], solid: false });
  cyl(kit, 0.05, 0.16, 0.34, 6, { color: C.straw, id: ID.WOOD, pos: [x, y0 + 0.16, z], rot: [tiltX, rotY, 0], solid: false });
}

function addSteppingStones(kit, points, r = 0.34, y0 = 0) {
  for (const [x, z, s = 1] of points) {
    cyl(kit, r * s, r * s * 1.06, 0.07, 7, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.015, z], solid: false });
  }
}

function addBonsai(kit, x, y0, z, scale = 1) {
  cyl(kit, 0.18 * scale, 0.14 * scale, 0.14 * scale, 8, { color: C.cupTeal, id: ID.STONE, pos: [x, y0 + 0.07 * scale, z], solid: false });
  addPostBetween(kit, [x, y0 + 0.12 * scale, z], [x - 0.08 * scale, y0 + 0.36 * scale, z + 0.03 * scale], 0.07 * scale, { color: C.timber, id: ID.WOOD, solid: false });
  addPostBetween(kit, [x - 0.08 * scale, y0 + 0.34 * scale, z + 0.03 * scale], [x + 0.06 * scale, y0 + 0.56 * scale, z], 0.05 * scale, { color: C.timber, id: ID.WOOD, solid: false });
  const pads = [[-0.14, 0.38, 0.02, 0.18], [0.12, 0.48, -0.04, 0.16], [0.04, 0.62, 0.02, 0.21]];
  for (const [px, py, pz, pr] of pads) {
    cyl(kit, pr * 0.72 * scale, pr * scale, 0.11 * scale, 7, { color: C.pine, id: ID.WOOD, pos: [x + px * scale, y0 + py * scale, z + pz * scale], solid: false });
  }
}

function addLanternString(worldKit, x0, z0, x1, z1, yEnd = 5.0, sag = 0.52, count = 6, poles = [false, false]) {
  const y0 = STREET.y;
  for (let i = 0; i < 2; i++) {
    if (!poles[i]) continue;
    const px = i === 0 ? x0 : x1, pz = i === 0 ? z0 : z1;
    cyl(worldKit, 0.065, 0.085, yEnd + 0.24, 6, { color: C.timber, id: ID.WOOD, pos: [px, y0 + (yEnd + 0.24) * 0.5 - 0.08, pz], solid: false });
  }
  const segs = count + 1;
  const pt = (t) => [x0 + (x1 - x0) * t, y0 + yEnd - sag * Math.sin(t * Math.PI), z0 + (z1 - z0) * t];
  for (let i = 0; i < segs; i++) {
    addPostBetween(worldKit, pt(i / segs), pt((i + 1) / segs), 0.032, { color: C.lanternCap, id: ID.WOOD, solid: false }, 5);
  }
  for (let i = 1; i <= count; i++) {
    const [lx, ly, lz] = pt(i / (count + 1));
    addHangingLantern(worldKit, lx, ly - 0.16, lz, 0.20, 0.75, 0.08);
  }
}

function addTimberPosts(kit, xs, zs, yBot, h, w = 0.20, color = C.timber) {
  for (const x of xs) for (const z of zs) box(kit, w, h, w, { color, id: ID.WOOD, pos: [x, yBot + h * 0.5, z] });
}

// 1. Rice merchant's two-storey machiya (west side, front at x=-4.6, z=38.5)
function buildRiceMerchant(lights) {
  const place = { x: -8.0, y: STREET.y, z: 38.5, rot: Math.PI / 2 };
  const kit = new Kit();

  // Floor & stone foundation
  box(kit, 7.6, 0.22, 6.8, { color: C.stoneDark, id: ID.STONE, pos: [0, -0.05, 0] });
  // Ground floor shell (y: 0..3.15)
  box(kit, 7.6, 3.15, 0.24, { color: C.plaster, id: ID.WOOD, pos: [0, 1.575, -3.28] });
  box(kit, 0.24, 3.15, 6.8, { color: C.plaster, id: ID.WOOD, pos: [-3.68, 1.575, 0] });
  box(kit, 0.24, 3.15, 6.8, { color: C.plaster, id: ID.WOOD, pos: [3.68, 1.575, 0] });
  box(kit, 2.5, 3.15, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [-2.55, 1.575, 3.28] });
  box(kit, 2.5, 3.15, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [2.55, 1.575, 3.28] });
  box(kit, 2.6, 0.65, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 2.825, 3.28] });
  // Recessed glowing shop front + lattice koshi
  box(kit, 2.6, 2.5, 0.14, { color: C.paperSoft, id: ID.LIGHT, emissive: 0.45, pos: [0, 1.25, 3.05], solid: false });
  addLattice(kit, -2.55, 1.65, 3.43, 1.9, 2.1, 7, C.timber);
  addLattice(kit, 2.55, 1.65, 3.43, 1.9, 2.1, 7, C.timber);
  addNoren(kit, 0, 2.52, 3.55, 2.45, 0.66, 4, C.indigo);
  addTimberPosts(kit, [-3.7, -1.3, 1.3, 3.7], [3.32], 0, 3.18, 0.22);
  box(kit, 7.8, 0.18, 0.24, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.12, 3.38], solid: false });

  // Lower deep eave skirt (hisashi)
  addEaveSkirt(kit, 0, 3.18, 4.02, 8.6, 1.6, 0.34, C.roofAlt);

  // Second storey (y: 3.15..5.8)
  box(kit, 7.2, 2.65, 6.2, { color: C.plaster, id: ID.WOOD, pos: [0, 4.475, -0.15] });
  addTimberPosts(kit, [-3.55, 0, 3.55], [2.98, -3.22], 3.15, 2.68, 0.20);
  box(kit, 7.5, 0.22, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 5.75, 3.02] });
  box(kit, 7.6, 0.14, 0.16, { color: C.vermilion, id: ID.WOOD, pos: [0, 5.52, 3.1], solid: false });
  for (const wx of [-1.75, 1.75]) {
    addShojiGlow(kit, wx, 4.55, 3.0, 2.1, 1.25, 0, 4, 0.62);
    addLattice(kit, wx, 4.55, 3.08, 2.15, 1.28, 7, C.timber);
  }

  // Main curved tiled roof + ridge
  add(kit, curvedRoof(9.8, 8.8, 2.05, 0.55, 8), { color: C.roof, id: ID.ROOF, pos: [0, 5.75, -0.1] });
  addRidge(kit, 0, 7.82, -0.1, 1.6, true, 0.32, C.roofDark);

  // Front daily-life props (outside front wall, world x <= -3.7)
  addRiceSack(kit, -2.55, 0.21, 3.82, 0.1);
  addRiceSack(kit, -1.9, 0.21, 3.85, -0.08);
  addRiceSack(kit, -1.25, 0.21, 3.8, 0.05);
  addRiceSack(kit, -2.22, 0.57, 3.82, 0.04);
  addRiceSack(kit, -1.56, 0.57, 3.82, -0.06);
  addRiceSack(kit, -1.9, 0.93, 3.82, 0.02);
  addBarrel(kit, 1.85, 0.31, 3.82, 0.27, 0.62);
  addBarrel(kit, 2.52, 0.31, 3.88, 0.25, 0.58);
  addBarrel(kit, 3.12, 0.28, 3.78, 0.24, 0.56);
  addCrate(kit, -3.15, 0, 3.85, 0.54, 0.38, 0.44, 0.12);
  addBroom(kit, 1.38, 0, 3.55, -0.18, 0.2);
  addFirewood(kit, -4.15, 0, 1.4, 3, 4, Math.PI * 0.5);
  addPot(kit, -3.95, 0, -1.8, 0.22, 0.42);
  addSteppingStones(kit, [[0, 3.85, 1.1], [0.1, 4.45, 0.95], [-0.15, 5.05, 0.9]]);
  addBracketLantern(kit, 0, 2.2, 4.12, 0.72, 0.9);
  lights.push({ ...localToWorld(place, 0, 2.2, 4.12), strength: 0.85 });

  // World-space lantern strings anchored at z=34.2 and z=42.0
  const wk = new Kit();
  addLanternString(wk, -4.6, 34.2, 7.4, 34.2, 5.0, 0.52, 6, [true, true]);
  addLanternString(wk, -4.6, 42.0, 7.4, 42.0, 5.0, 0.52, 7, [true, true]);
  return withWorld(kit.settle(place), wk);
}

// 2. Open-front smithy (west side, front at x=-4.6, z=50.3) + hand cart near z=44
function buildSmithy(lights) {
  const place = { x: -8.0, y: STREET.y, z: 50.3, rot: Math.PI / 2 };
  const kit = new Kit();

  // Dark compacted stone/earth floor
  box(kit, 7.6, 0.2, 6.6, { color: C.stoneDark, id: ID.STONE, pos: [0, -0.04, 0.1] });
  // Solid back wall + half side walls (wide open front!)
  box(kit, 7.6, 3.65, 0.24, { color: C.plasterAged, id: ID.WOOD, pos: [0, 1.825, -3.08] });
  box(kit, 7.6, 1.1, 0.28, { color: C.stone, id: ID.STONE, pos: [0, 0.55, -3.06] });
  for (const sx of [-3.68, 3.68]) {
    box(kit, 0.24, 3.65, 3.6, { color: C.plasterAged, id: ID.WOOD, pos: [sx, 1.825, -1.3] });
    box(kit, 0.28, 1.1, 3.6, { color: C.stone, id: ID.STONE, pos: [sx, 0.55, -1.3] });
  }
  // Sturdy posts supporting open roof + vermilion fascia beam
  addTimberPosts(kit, [-3.6, -1.2, 1.2, 3.6], [3.22], 0, 3.72, 0.24);
  addTimberPosts(kit, [-3.6, 3.6], [-3.05, 0.5], 0, 3.72, 0.24);
  box(kit, 7.8, 0.24, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 3.6, 3.22] });
  box(kit, 7.9, 0.16, 0.18, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.46, 3.3], solid: false });
  box(kit, 7.8, 0.24, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 3.6, -3.05] });
  for (const sx of [-3.6, 3.6]) box(kit, 0.24, 0.24, 6.4, { color: C.timber, id: ID.WOOD, pos: [sx, 3.6, 0.1] });

  // Layered roof with raised smoke-vent monitor roof
  add(kit, curvedRoof(9.8, 8.6, 2.25, 0.58, 8), { color: C.roof, id: ID.ROOF, pos: [0, 3.68, 0.15] });
  box(kit, 3.4, 0.72, 2.5, { color: C.timber, id: ID.WOOD, pos: [0, 5.42, -0.5] });
  box(kit, 2.8, 0.32, 2.6, { color: C.ember, id: ID.LIGHT, emissive: 0.5, pos: [0, 5.48, -0.5], solid: false });
  add(kit, curvedRoof(4.4, 3.6, 1.05, 0.26, 6), { color: C.roofDark, id: ID.ROOF, pos: [0, 5.75, -0.5] });
  addRidge(kit, 0, 6.8, -0.5, 1.2, true, 0.24, C.roofDark);

  // Stone forge (solid) with glowing coals (emissive) + chimney hood
  box(kit, 2.2, 0.96, 1.45, { color: C.stone, id: ID.STONE, pos: [-0.4, 0.48, -1.95] });
  box(kit, 1.45, 0.24, 0.95, { color: C.ash, id: ID.STONE, pos: [-0.4, 0.96, -1.85], solid: false });
  box(kit, 0.92, 0.18, 0.62, { color: C.ember, id: ID.LIGHT, emissive: 1.15, pos: [-0.4, 1.04, -1.8], solid: false });
  for (const [ex, ez, s] of [[-0.65, -1.72, 0.16], [-0.32, -1.84, 0.2], [-0.08, -1.75, 0.15]]) {
    add(kit, new THREE.OctahedronGeometry(s, 0), { color: C.emberHot, id: ID.LIGHT, emissive: 1.2, pos: [ex, 1.12, ez], solid: false });
  }
  box(kit, 1.9, 1.9, 1.2, { color: C.stoneDark, id: ID.STONE, pos: [-0.4, 2.85, -2.15] });
  // Bellows box
  box(kit, 0.56, 0.46, 0.9, { color: C.cedar, id: ID.WOOD, pos: [-2.0, 0.4, -1.85], solid: false });
  box(kit, 0.12, 0.1, 0.62, { color: C.timber, id: ID.WOOD, pos: [-1.58, 0.55, -1.85], rot: [0, 0, Math.PI * 0.5], solid: false });

  // Anvil on heavy wooden block (solid)
  cyl(kit, 0.34, 0.38, 0.66, 8, { color: C.timber, id: ID.WOOD, pos: [-0.35, 0.33, 0.95] });
  box(kit, 0.28, 0.18, 0.24, { color: C.metal, id: ID.METAL, pos: [-0.35, 0.74, 0.95] });
  box(kit, 0.56, 0.16, 0.24, { color: C.metal, id: ID.METAL, pos: [-0.32, 0.9, 0.95] });
  add(kit, new THREE.ConeGeometry(0.11, 0.28, 6), { color: C.metal, id: ID.METAL, pos: [0.06, 0.9, 0.95], rot: [0, 0, -Math.PI * 0.5], solid: false });

  // Water quenching tub (solid)
  cyl(kit, 0.46, 0.42, 0.66, 10, { color: C.timberWarm, id: ID.WOOD, pos: [1.3, 0.33, 0.95] });
  cyl(kit, 0.48, 0.48, 0.07, 10, { color: C.timber, id: ID.WOOD, pos: [1.3, 0.52, 0.95], solid: false });
  cyl(kit, 0.41, 0.41, 0.05, 10, { color: C.water, id: ID.STONE, pos: [1.3, 0.61, 0.95], solid: false });

  // Hanging tools on back wall (solid: false)
  box(kit, 2.3, 0.1, 0.08, { color: C.timber, id: ID.WOOD, pos: [2.15, 2.05, -2.9], solid: false });
  for (let i = 0; i < 6; i++) {
    const tx = 1.2 + i * 0.36;
    box(kit, 0.045, 0.58 + (i % 2) * 0.14, 0.04, { color: i % 2 ? C.metal : C.cedar, id: i % 2 ? ID.METAL : ID.WOOD, pos: [tx, 1.72, -2.86], solid: false });
    if (i < 3) box(kit, 0.18, 0.08, 0.07, { color: C.metal, id: ID.METAL, pos: [tx, 1.44, -2.85], solid: false });
  }

  // Half-finished swords on a rack (solid: false)
  for (const rz of [-0.95, 0.15]) {
    box(kit, 0.12, 1.15, 0.14, { color: C.timber, id: ID.WOOD, pos: [2.85, 0.575, rz], solid: false });
    box(kit, 0.42, 0.08, 0.14, { color: C.timber, id: ID.WOOD, pos: [2.85, 0.04, rz], solid: false });
  }
  for (const sy of [0.46, 0.78, 1.08]) {
    box(kit, 0.055, 0.04, 1.45, { color: C.blade, id: ID.METAL, pos: [2.85, sy, -0.4], solid: false });
    box(kit, 0.07, 0.06, 0.28, { color: C.timberWarm, id: ID.WOOD, pos: [2.85, sy, -1.12], solid: false });
  }

  // Clutter: charcoal crates, firewood, bucket, stepping stones
  addCrate(kit, -2.95, 0, 0.5, 0.62, 0.46, 0.52, 0.18);
  addCrate(kit, -2.95, 0, 1.35, 0.52, 0.36, 0.48, -0.1);
  addFirewood(kit, -2.6, 0, -0.65, 3, 4, 0.1);
  addBucket(kit, 2.1, 0, 1.75);
  addSteppingStones(kit, [[0.3, 3.85, 1.0], [0.2, 4.45, 0.9]]);
  addBracketLantern(kit, 2.4, 2.25, 3.9, 0.68, 0.85);
  lights.push({ ...localToWorld(place, -0.4, 1.35, -1.6), strength: 1.0 });
  lights.push({ ...localToWorld(place, 2.4, 2.25, 3.9), strength: 0.7 });

  // World-space: hand cart near z=44 (tucked safely clear of cherry tree at (-3.6, 44.2)) + lantern strings
  const wk = new Kit();
  const cx = -5.9, cz = 44.3, cy = STREET.y;
  box(wk, 1.05, 0.1, 1.75, { color: C.cedar, id: ID.WOOD, pos: [cx, cy + 0.46, cz], rot: [0.06, 0.12, 0], solid: false });
  for (const sx of [-0.5, 0.5]) {
    box(wk, 0.08, 0.24, 1.75, { color: C.timberWarm, id: ID.WOOD, pos: [cx + sx, cy + 0.58, cz], rot: [0.06, 0.12, 0], solid: false });
    box(wk, 0.06, 0.06, 1.05, { color: C.timber, id: ID.WOOD, pos: [cx + sx, cy + 0.4, cz - 1.25], rot: [0.1, 0.12, 0], solid: false });
    cyl(wk, 0.42, 0.42, 0.08, 12, { color: C.timber, id: ID.WOOD, pos: [cx + sx * 1.15, cy + 0.42, cz + 0.05], rot: [0, 0.12, Math.PI * 0.5], solid: false });
  }
  addRiceSack(wk, cx - 0.12, cy + 0.7, cz + 0.2, 0.15);
  addRiceSack(wk, cx + 0.14, cy + 0.7, cz - 0.35, -0.1);
  addLanternString(wk, -4.6, 46.6, 6.6, 46.6, 5.0, 0.52, 6, [true, true]);
  addLanternString(wk, -4.6, 52.8, 6.6, 52.8, 4.98, 0.52, 7, [true, true]);
  return withWorld(kit.settle(place), wk);
}

// 3. Two-storey dyer's house (west side, front at x=-4.6, z=62.3) + tall drying pole with swaying indigo/white cloths
function buildDyer(lights) {
  const place = { x: -8.0, y: STREET.y, z: 62.3, rot: Math.PI / 2 };
  const kit = new Kit();

  box(kit, 7.2, 0.22, 6.8, { color: C.stoneDark, id: ID.STONE, pos: [0, -0.05, 0] });
  // Ground storey
  box(kit, 7.2, 3.1, 0.24, { color: C.plaster, id: ID.WOOD, pos: [0, 1.55, -3.28] });
  box(kit, 0.24, 3.1, 6.8, { color: C.plaster, id: ID.WOOD, pos: [-3.48, 1.55, 0] });
  box(kit, 0.24, 3.1, 6.8, { color: C.plaster, id: ID.WOOD, pos: [3.48, 1.55, 0] });
  box(kit, 2.2, 3.1, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [-2.5, 1.55, 3.28] });
  box(kit, 2.2, 3.1, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [2.5, 1.55, 3.28] });
  box(kit, 2.8, 0.62, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 2.79, 3.28] });
  box(kit, 2.8, 2.48, 0.12, { color: C.paperSoft, id: ID.LIGHT, emissive: 0.48, pos: [0, 1.24, 3.05], solid: false });
  addLattice(kit, -2.5, 1.6, 3.43, 1.75, 2.0, 6, C.timber);
  addLattice(kit, 2.5, 1.6, 3.43, 1.75, 2.0, 6, C.timber);
  addNoren(kit, 0, 2.48, 3.55, 2.55, 0.72, 5, C.indigoLit);
  addTimberPosts(kit, [-3.5, -1.4, 1.4, 3.5], [3.32], 0, 3.14, 0.20);
  box(kit, 7.4, 0.16, 0.22, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.08, 3.38], solid: false });
  addEaveSkirt(kit, 0, 3.12, 3.98, 8.2, 1.5, 0.34, C.roofAlt);

  // Second storey
  box(kit, 6.8, 2.65, 6.2, { color: C.plaster, id: ID.WOOD, pos: [0, 4.425, -0.15] });
  addTimberPosts(kit, [-3.35, 0, 3.35], [2.98, -3.22], 3.1, 2.68, 0.19);
  for (const wx of [-1.65, 1.65]) addShojiGlow(kit, wx, 4.48, 2.98, 2.0, 1.28, 0, 4, 0.65);
  box(kit, 7.2, 0.14, 0.16, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.68, 3.12], solid: false });
  add(kit, curvedRoof(9.4, 8.6, 2.1, 0.54, 8), { color: C.roof, id: ID.ROOF, pos: [0, 5.72, -0.1] });
  addRidge(kit, 0, 7.82, -0.1, 1.4, true, 0.3, C.roofDark);

  // High drying pole beside house (world z=67.2, x=-9.6..-6.2, well clear of cherry tree at (-3.6, 68.4))
  for (const pz of [-1.65, 1.75]) {
    cyl(kit, 0.08, 0.11, 6.45, 7, { color: C.timber, id: ID.WOOD, pos: [-4.95, 3.22, pz], solid: false });
  }
  cyl(kit, 0.06, 0.06, 3.95, 6, { color: C.bamboo, id: ID.WOOD, pos: [-4.95, 6.08, 0.05], rot: [Math.PI * 0.5, 0, 0], solid: false });
  const clothSpecs = [
    [-1.25, 4.2, C.indigo], [-0.6, 3.7, C.clothWhite], [0.05, 4.4, C.indigoLit],
    [0.7, 3.9, C.clothWhite], [1.35, 4.1, C.indigo],
  ];
  for (const [cz, ch, col] of clothSpecs) {
    const cyTop = 6.04;
    add(kit, new THREE.BoxGeometry(0.04, ch, 0.48, 1, 7, 1), {
      color: col, id: ID.WOOD, pos: [-4.95, cyTop - ch * 0.5, cz], solid: false,
      sway: (_x, vy) => 0.65 * clamp((cyTop - vy) / ch),
    });
  }

  // Front indigo dye tubs & props
  for (const [vx, vz] of [[-2.45, 3.9], [-1.65, 3.95]]) {
    cyl(kit, 0.32, 0.28, 0.52, 8, { color: C.timberWarm, id: ID.WOOD, pos: [vx, 0.26, vz], solid: false });
    cyl(kit, 0.28, 0.28, 0.05, 8, { color: C.indigo, id: ID.STONE, pos: [vx, 0.49, vz], solid: false });
  }
  addPot(kit, 2.1, 0, 3.85, 0.2, 0.38, C.cupTeal);
  addPot(kit, 2.65, 0, 3.82, 0.17, 0.3, C.cupClay);
  addBucket(kit, 3.05, 0, 3.88);
  addBroom(kit, 1.55, 0, 3.55, -0.2, -0.15);
  addSteppingStones(kit, [[0, 3.88, 1.05], [-0.1, 4.48, 0.9], [0.15, 5.08, 0.85]]);
  addBracketLantern(kit, 0, 2.25, 4.02, 0.66, 0.88);
  lights.push({ ...localToWorld(place, 0, 2.25, 4.02), strength: 0.85 });

  const wk = new Kit();
  addLanternString(wk, -4.6, 58.6, 6.6, 58.6, 5.0, 0.52, 6, [true, true]);
  addLanternString(wk, -4.6, 64.4, 6.6, 64.4, 5.0, 0.5, 7, [false, false]);
  return withWorld(kit.settle(place), wk);
}

// 4. Small tea stall (east side, front at x=6.6, z=54.4)
function buildTeaStall(lights) {
  const place = { x: 8.6, y: STREET.y, z: 54.4, rot: -Math.PI / 2 };
  const kit = new Kit();

  // Floor pad
  box(kit, 6.2, 0.18, 4.0, { color: C.stoneDark, id: ID.STONE, pos: [0, -0.04, 0] });
  // Back & partial side walls
  box(kit, 6.2, 2.75, 0.22, { color: C.plaster, id: ID.WOOD, pos: [0, 1.375, -1.89] });
  for (const sx of [-2.99, 2.99]) {
    box(kit, 0.22, 2.75, 2.2, { color: C.plaster, id: ID.WOOD, pos: [sx, 1.375, -0.8] });
  }
  addTimberPosts(kit, [-2.98, 0, 2.98], [1.88], 0, 2.78, 0.19);
  box(kit, 6.4, 0.18, 0.2, { color: C.vermilion, id: ID.WOOD, pos: [0, 2.66, 1.92], solid: false });
  addShojiGlow(kit, 1.65, 1.52, -1.76, 1.45, 1.15, 0, 3, 0.6);

  // Serving counter (solid) with vermilion front skirt
  box(kit, 5.5, 0.86, 0.72, { color: C.timberWarm, id: ID.WOOD, pos: [0, 0.43, 1.48] });
  box(kit, 5.7, 0.09, 0.86, { color: C.lacquer, id: ID.WOOD, pos: [0, 0.9, 1.52] });
  box(kit, 5.5, 0.5, 0.05, { color: C.vermilion, id: ID.WOOD, pos: [0, 0.54, 1.87], solid: false });

  // Stove + glowing embers + iron kettle
  box(kit, 0.96, 0.82, 0.86, { color: C.stone, id: ID.STONE, pos: [-1.85, 0.41, -1.1] });
  box(kit, 0.44, 0.26, 0.14, { color: C.ember, id: ID.LIGHT, emissive: 0.95, pos: [-1.85, 0.48, -0.66], solid: false });
  cyl(kit, 0.17, 0.2, 0.24, 8, { color: C.metal, id: ID.METAL, pos: [-1.85, 0.94, -1.1], solid: false });
  box(kit, 0.2, 0.04, 0.04, { color: C.metal, id: ID.METAL, pos: [-1.62, 0.99, -1.1], rot: [0, 0, 0.5], solid: false });

  // Shelf with many small cups (solid: false)
  for (const sy of [1.18, 1.68]) {
    box(kit, 2.25, 0.06, 0.34, { color: C.timberWarm, id: ID.WOOD, pos: [-0.2, sy, -1.62], solid: false });
    for (let i = 0; i < 6; i++) {
      const cx = -1.08 + i * 0.33;
      const col = i % 3 === 0 ? C.cupTeal : i % 3 === 1 ? C.clothWhite : C.cupClay;
      cyl(kit, 0.065, 0.048, 0.1, 7, { color: col, id: ID.STONE, pos: [cx, sy + 0.08, -1.6], solid: false });
    }
  }
  // Noren curtain
  addNoren(kit, 0, 2.58, 2.02, 4.9, 0.62, 5, C.vermilion);

  // Curved tiled roof
  add(kit, curvedRoof(8.0, 5.8, 1.55, 0.4, 8), { color: C.roofAlt, id: ID.ROOF, pos: [0, 2.75, 0.05] });
  addRidge(kit, 0, 4.3, 0.05, 2.2, true, 0.24, C.roofDark);

  // Two red benches in front at world x = 8.6 - 2.45 = 6.15 (>= 5.8!)
  for (const bx of [-1.45, 1.45]) {
    box(kit, 1.5, 0.09, 0.44, { color: C.vermilionLit, id: ID.WOOD, pos: [bx, 0.44, 2.45], solid: false });
    for (const lx of [-0.58, 0.58]) {
      box(kit, 0.09, 0.42, 0.38, { color: C.timber, id: ID.WOOD, pos: [bx + lx, 0.21, 2.45], solid: false });
    }
  }
  // Big red paper umbrella (wagasa) centered over the benches
  const uz = 2.42;
  cyl(kit, 0.045, 0.05, 2.95, 6, { color: C.bamboo, id: ID.WOOD, pos: [0, 1.47, uz], solid: false });
  add(kit, new THREE.ConeGeometry(1.7, 0.62, 12), { color: C.vermilion, id: ID.ROOF, pos: [0, 2.66, uz], solid: false });
  cyl(kit, 0.14, 0.14, 0.08, 8, { color: C.timber, id: ID.WOOD, pos: [0, 2.96, uz], solid: false });

  // Small props
  addPot(kit, 2.35, 0, 2.28, 0.18, 0.34, C.cupTeal);
  addBucket(kit, -2.5, 0, 2.32);
  addBroom(kit, -2.8, 0, 1.95, 0.2, 0.3);
  addSteppingStones(kit, [[0, 3.05, 0.95], [0, 3.65, 0.9]]);
  addHangingLantern(kit, 0, 2.18, 2.52, 0.2, 0.92, 0.18);
  lights.push({ ...localToWorld(place, 0, 2.18, 2.52), strength: 0.9 });

  return kit.settle(place);
}

// 5. Two-storey east house with balcony, potted bonsai, stone lantern (east side, front at x=6.6, z=66.5)
function buildEastHouse(lights) {
  const place = { x: 9.8, y: STREET.y, z: 66.5, rot: -Math.PI / 2 };
  const kit = new Kit();

  box(kit, 7.6, 0.22, 6.4, { color: C.stoneDark, id: ID.STONE, pos: [0, -0.05, 0] });
  // Ground storey
  box(kit, 7.6, 3.1, 0.24, { color: C.plaster, id: ID.WOOD, pos: [0, 1.55, -3.08] });
  box(kit, 0.24, 3.1, 6.4, { color: C.plaster, id: ID.WOOD, pos: [-3.68, 1.55, 0] });
  box(kit, 0.24, 3.1, 6.4, { color: C.plaster, id: ID.WOOD, pos: [3.68, 1.55, 0] });
  box(kit, 7.6, 3.1, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [0, 1.55, 3.08] });
  addShojiGlow(kit, 0, 1.38, 3.22, 2.2, 2.1, 0, 4, 0.56);
  addLattice(kit, -2.4, 1.65, 3.24, 1.8, 1.9, 6, C.timber);
  addLattice(kit, 2.4, 1.65, 3.24, 1.8, 1.9, 6, C.timber);
  addTimberPosts(kit, [-3.7, -1.25, 1.25, 3.7], [3.12], 0, 3.14, 0.20);
  addEaveSkirt(kit, 0, 3.1, 3.82, 8.5, 1.4, 0.32, C.roofAlt);

  // Second storey with front balcony
  box(kit, 7.2, 2.65, 5.8, { color: C.plaster, id: ID.WOOD, pos: [0, 4.425, -0.2] });
  addTimberPosts(kit, [-3.55, 0, 3.55], [2.75, -3.05], 3.1, 2.68, 0.19);
  for (const wx of [-1.7, 1.7]) addShojiGlow(kit, wx, 4.42, 2.72, 2.15, 1.8, 0, 4, 0.65);

  // Balcony deck + vermilion railing + potted bonsai
  box(kit, 5.8, 0.14, 1.05, { color: C.timberWarm, id: ID.WOOD, pos: [0, 3.15, 3.25], solid: false });
  box(kit, 5.8, 0.1, 0.1, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.92, 3.72], solid: false });
  for (let i = -3; i <= 3; i++) {
    box(kit, 0.08, 0.72, 0.08, { color: C.timber, id: ID.WOOD, pos: [i * 0.9, 3.56, 3.72], solid: false });
  }
  for (const sx of [-2.85, 2.85]) {
    box(kit, 0.08, 0.1, 1.0, { color: C.vermilion, id: ID.WOOD, pos: [sx, 3.92, 3.25], solid: false });
  }
  addBonsai(kit, -1.65, 3.22, 3.35, 1.15);
  addBonsai(kit, 2.15, 0, 3.65, 1.35);

  // Main curved tiled roof
  add(kit, curvedRoof(9.8, 8.6, 2.15, 0.56, 8), { color: C.roof, id: ID.ROOF, pos: [0, 5.72, -0.1] });
  addRidge(kit, 0, 7.86, -0.1, 1.4, true, 0.3, C.roofDark);

  // Stone lantern (world x=6.0, z=68.9 -> clear of street and cherry trees) + props
  addStoneLantern(kit, 2.4, 0, 3.8, 0.85, 1.15, false);
  lights.push({ ...localToWorld(place, 2.4, 1.55, 3.8), strength: 0.8 });
  addCrate(kit, -2.5, 0, 3.7, 0.58, 0.42, 0.46, -0.14);
  addPot(kit, -1.75, 0, 3.75, 0.2, 0.36, C.cupClay);
  addFirewood(kit, 4.15, 0, -0.8, 3, 4, Math.PI * 0.5);
  addSteppingStones(kit, [[0, 3.65, 1.1], [0.1, 4.25, 0.9], [-0.1, 4.85, 0.9]]);

  const wk = new Kit();
  addLanternString(wk, -4.6, 70.6, 6.6, 70.6, 4.98, 0.52, 6, [true, true]);
  return withWorld(kit.settle(place), wk);
}

// 6. Genzo's house at PLACES.genzo ({x:17, z:40, rot:-Math.PI/2}, footprint <= 13 x 11 m)
function buildGenzo(lights) {
  const place = PLACES.genzo;
  const kit = new Kit();

  const floorY = 0.32;
  // Main platform & raised wooden veranda (engawa) — top at y = 0.32
  box(kit, 11.2, floorY + 0.14, 9.2, { color: C.timberWarm, id: ID.WOOD, pos: [0, (floorY - 0.14) * 0.5, 0.15] });
  // 2 steps of 0.16 m each: ground=0 -> step 1 top=0.16 -> veranda top=0.32
  box(kit, 4.2, 0.3, 0.52, { color: C.stone, id: ID.STONE, pos: [0, 0.01, 5.0] });
  // Foundation stone piers under veranda
  for (const px of [-5.2, -2.5, 2.5, 5.2]) {
    box(kit, 0.32, 0.32, 0.32, { color: C.stoneDark, id: ID.STONE, pos: [px, 0.08, 4.55] });
  }

  // Tatami floor inside 9 x 7 m supper room (lx: -4.5..4.5, lz: -4.3..2.7)
  box(kit, 8.9, 0.02, 6.9, { color: C.tatami, id: ID.WOOD, pos: [0, floorY + 0.008, -0.8], solid: false });
  for (const tx of [-3.0, -1.5, 0, 1.5, 3.0]) {
    box(kit, 0.06, 0.024, 6.9, { color: C.tatamiEdge, id: ID.WOOD, pos: [tx, floorY + 0.01, -0.8], solid: false });
  }
  for (const tz of [-2.55, -0.8, 0.95]) {
    box(kit, 8.9, 0.024, 0.06, { color: C.tatamiEdge, id: ID.WOOD, pos: [0, floorY + 0.01, tz], solid: false });
  }

  // Room walls: floorY=0.32, ceiling underside=3.92 => 3.60 m height (>= 3.4 m!)
  const wallH = 3.6;
  const wallMidY = floorY + wallH * 0.5;
  box(kit, 9.48, wallH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [0, wallMidY, -4.42] }); // back
  box(kit, 0.24, wallH, 7.24, { color: C.plaster, id: ID.WOOD, pos: [-4.62, wallMidY, -0.8] }); // left
  box(kit, 0.24, wallH, 7.24, { color: C.plaster, id: ID.WOOD, pos: [4.62, wallMidY, -0.8] }); // right

  // Front wall (lz = +2.7) with wide open sliding doors 3.4 m wide (-1.70..+1.70), 2.90 m tall
  box(kit, 2.8, wallH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [-3.1, wallMidY, 2.7] });
  box(kit, 2.8, wallH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [3.1, wallMidY, 2.7] });
  box(kit, 3.4, wallH - 2.9, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, floorY + 2.9 + (wallH - 2.9) * 0.5, 2.7] });

  // Doorposts right outside [-1.70, +1.70] -> centered at x = ±1.80
  for (const sx of [-1.8, 1.8]) {
    box(kit, 0.2, wallH, 0.28, { color: C.timber, id: ID.WOOD, pos: [sx, wallMidY, 2.7] });
  }
  box(kit, 3.9, 0.16, 0.3, { color: C.timber, id: ID.WOOD, pos: [0, floorY + 2.92, 2.7] });

  // Pushed-aside glowing sliding paper screens flanking the 3.4 m opening
  for (const sx of [-3.1, 3.1]) {
    addShojiGlow(kit, sx, floorY + 1.48, 2.86, 2.15, 2.65, 0, 4, 0.62);
    addShojiGlow(kit, sx, floorY + 1.48, 2.54, 2.15, 2.65, 0, 4, 0.55);
  }
  // Glowing side paper screens
  for (const sx of [-4.47, 4.47]) {
    addShojiGlow(kit, sx, floorY + 1.75, -0.8, 4.4, 2.0, Math.PI * 0.5, 6, 0.55);
  }
  for (const sx of [-4.77, 4.77]) {
    addShojiGlow(kit, sx, floorY + 1.75, -0.8, 4.4, 2.0, Math.PI * 0.5, 6, 0.55);
  }

  // Knife marks on the front of the right doorpost: how tall he is. Dozens of pale cuts, one upon the other, all at the same height.
  for (let i = 0; i < 30; i++) box(kit, 0.1 + ((i * 37) % 11) * 0.007, 0.007, 0.012, { color: i % 3 ? '#e2c08c' : '#c79a62', id: ID.WOOD, pos: [1.8 + (((i * 53) % 17) - 8) * 0.004, 1.28 + (((i * 29) % 13) - 6) * 0.0032, 2.85 + (i % 4) * 0.002], rot: [0, 0, (((i * 41) % 9) - 4) * 0.012], solid: false });

  // Veranda pillars (front bay widened past doorway) + eave beams + vermilion accent
  for (const px of [-5.35, -1.95, 1.95, 5.35]) {
    box(kit, 0.22, 3.62, 0.22, { color: C.timber, id: ID.WOOD, pos: [px, floorY + 1.81, 4.55] });
  }
  for (const px of [-5.35, 5.35]) {
    for (const pz of [-4.2, 0.2]) {
      box(kit, 0.22, 3.62, 0.22, { color: C.timber, id: ID.WOOD, pos: [px, floorY + 1.81, pz] });
    }
  }
  box(kit, 11.1, 0.24, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 3.85, 4.55] });
  box(kit, 11.1, 0.14, 0.16, { color: C.vermilion, id: ID.WOOD, pos: [0, 3.72, 4.62], solid: false });

  // Ceiling slab + exposed dark beams
  box(kit, 9.6, 0.18, 7.4, { color: C.timber, id: ID.WOOD, pos: [0, 4.01, -0.8] });
  for (const bz of [-3.0, -0.8, 1.4]) {
    box(kit, 9.0, 0.2, 0.2, { color: C.timberWarm, id: ID.WOOD, pos: [0, 3.82, bz], solid: false });
  }

  // Low table (0.38 m high) at local (0, 0, -1) with bowls, teapot & cushions
  const tY = floorY + 0.38;
  box(kit, 2.25, 0.08, 1.35, { color: C.lacquer, id: ID.WOOD, pos: [0, tY - 0.04, -1] });
  for (const lx of [-0.94, 0.94]) {
    for (const lz of [-0.52, 0.52]) {
      box(kit, 0.12, 0.34, 0.12, { color: C.timber, id: ID.WOOD, pos: [lx, floorY + 0.17, -1 + lz] });
    }
  }
  const bowls = [[-0.65, -0.35], [0, -0.35], [0.65, -0.35], [-0.65, 0.35], [0, 0.35], [0.65, 0.35]];
  for (const [bx, bz] of bowls) {
    cyl(kit, 0.11, 0.075, 0.09, 8, { color: C.vermilion, id: ID.STONE, pos: [bx, tY + 0.045, -1 + bz], solid: false });
  }
  cyl(kit, 0.11, 0.12, 0.15, 8, { color: C.metal, id: ID.METAL, pos: [-0.25, tY + 0.075, -1], solid: false });
  cyl(kit, 0.16, 0.14, 0.05, 8, { color: C.clothWhite, id: ID.STONE, pos: [0.22, tY + 0.025, -1], solid: false });
  for (const [cx, cz] of [[-0.65, -2.0], [0, -2.0], [0.65, -2.0], [-0.65, 0.0], [0, 0.0], [0.65, 0.0]]) {
    box(kit, 0.5, 0.07, 0.5, { color: cx === 0 ? C.vermilion : C.indigo, id: ID.WOOD, pos: [cx, floorY + 0.04, cz], solid: false });
  }

  // Tokonoma alcove on back wall: dais, hanging scroll, vase, spear rack with long spear
  box(kit, 3.6, 0.08, 0.72, { color: C.timber, id: ID.WOOD, pos: [-1.6, floorY + 0.04, -3.96], solid: false });
  box(kit, 0.76, 1.48, 0.04, { color: C.scroll, id: ID.WOOD, pos: [-2.25, floorY + 1.88, -4.26], solid: false });
  for (const dy of [-0.75, 0.75]) {
    box(kit, 0.9, 0.06, 0.06, { color: C.timber, id: ID.WOOD, pos: [-2.25, floorY + 1.88 + dy, -4.25], solid: false });
  }
  // Ink brush strokes on scroll
  box(kit, 0.06, 0.58, 0.05, { color: C.notch, id: ID.WOOD, pos: [-2.22, floorY + 2.02, -4.24], solid: false });
  box(kit, 0.24, 0.05, 0.05, { color: C.notch, id: ID.WOOD, pos: [-2.25, floorY + 1.72, -4.24], solid: false });
  addPot(kit, -1.3, floorY + 0.08, -3.95, 0.16, 0.34, C.cupTeal);
  // Long spear (yari) on rack on right side of back wall
  for (const rx of [0.95, 2.85]) {
    box(kit, 0.09, 0.38, 0.16, { color: C.timber, id: ID.WOOD, pos: [rx, floorY + 1.85, -4.22], solid: false });
  }
  cyl(kit, 0.028, 0.028, 2.95, 6, { color: C.lacquer, id: ID.WOOD, pos: [1.9, floorY + 1.98, -4.16], rot: [0, 0, Math.PI * 0.5], solid: false });
  add(kit, new THREE.ConeGeometry(0.058, 0.42, 4), { color: C.blade, id: ID.METAL, pos: [3.55, floorY + 1.98, -4.16], rot: [0, 0, -Math.PI * 0.5], solid: false });
  box(kit, 0.08, 0.22, 0.08, { color: C.vermilion, id: ID.WOOD, pos: [3.26, floorY + 1.88, -4.16], solid: false });

  // Interior floor lanterns (andon) + light
  for (const [lx, lz] of [[-3.35, 1.35], [3.35, 1.35], [0, -3.3]]) {
    box(kit, 0.38, 0.08, 0.38, { color: C.timber, id: ID.WOOD, pos: [lx, floorY + 0.04, lz], solid: false });
    box(kit, 0.32, 0.92, 0.32, { color: C.paper, id: ID.LIGHT, emissive: 0.85, pos: [lx, floorY + 0.58, lz], solid: false });
    box(kit, 0.38, 0.07, 0.38, { color: C.timber, id: ID.WOOD, pos: [lx, floorY + 1.07, lz], solid: false });
  }
  lights.push({ ...localToWorld(place, 0, 1.85, -0.8), strength: 0.95 });

  // Deep hipped tiled roof using curvedRoof + porch canopy roof
  add(kit, curvedRoof(13.0, 11.0, 2.55, 0.7, 10), { color: C.roof, id: ID.ROOF, pos: [0, 3.92, 0.1] });
  addRidge(kit, 0, 6.48, 0.1, 2.6, true, 0.34, C.roofDark);
  add(kit, curvedRoof(5.0, 2.8, 0.92, 0.24, 6), { color: C.roofAlt, id: ID.ROOF, pos: [0, 3.55, 4.95] });

  // Garden wall at world x=7.4 (local lz=+9.6) with 3 m roofed gate opening (lx: -1.5..+1.5)
  const wz = 9.6;
  for (const sx of [-4.0, 4.0]) {
    box(kit, 5.0, 0.45, 0.44, { color: C.stoneDark, id: ID.STONE, pos: [sx, 0.225, wz] });
    box(kit, 5.0, 1.38, 0.34, { color: C.plaster, id: ID.WOOD, pos: [sx, 1.14, wz] });
    box(kit, 5.15, 0.2, 0.56, { color: C.roofDark, id: ID.ROOF, pos: [sx, 1.9, wz] });
  }
  // Return garden walls enclosing courtyard sides
  for (const sx of [-6.35, 6.35]) {
    box(kit, 0.36, 0.42, 5.0, { color: C.stoneDark, id: ID.STONE, pos: [sx, 0.21, 7.1] });
    box(kit, 0.28, 1.25, 5.0, { color: C.plaster, id: ID.WOOD, pos: [sx, 1.04, 7.1] });
    box(kit, 0.5, 0.18, 5.1, { color: C.roofDark, id: ID.ROOF, pos: [sx, 1.72, 7.1] });
  }
  // Small roofed gate
  for (const gx of [-1.66, 1.66]) {
    box(kit, 0.26, 2.95, 0.26, { color: C.timber, id: ID.WOOD, pos: [gx, 1.475, wz] });
  }
  box(kit, 3.8, 0.24, 0.28, { color: C.timber, id: ID.WOOD, pos: [0, 2.88, wz] });
  box(kit, 3.9, 0.12, 0.2, { color: C.vermilion, id: ID.WOOD, pos: [0, 2.74, wz + 0.1], solid: false });
  add(kit, curvedRoof(4.4, 2.2, 0.85, 0.24, 6), { color: C.roof, id: ID.ROOF, pos: [0, 2.96, wz] });
  addRidge(kit, 0, 3.8, wz, 2.2, true, 0.22, C.roofDark);
  addHangingLantern(kit, 1.05, 2.22, wz + 0.12, 0.18, 0.88, 0.38);
  lights.push({ ...localToWorld(place, 1.05, 2.22, wz + 0.12), strength: 0.8 });

  // Courtyard: raked gravel, stepping stones, small pine, stone lantern
  box(kit, 12.1, 0.04, 4.7, { color: C.gravel, id: ID.STONE, pos: [0, 0.015, 7.1], solid: false });
  for (let i = 0; i < 10; i++) {
    box(kit, 3.8, 0.044, 0.08, { color: C.gravelDark, id: ID.STONE, pos: [-3.95, 0.02, 5.2 + i * 0.42], solid: false });
    box(kit, 3.8, 0.044, 0.08, { color: C.gravelDark, id: ID.STONE, pos: [3.95, 0.02, 5.2 + i * 0.42], solid: false });
  }
  addSteppingStones(kit, [[0, 5.75, 1.15], [0.18, 6.55, 1.0], [-0.15, 7.35, 1.05], [0.12, 8.2, 1.0], [0, 9.0, 1.1]]);
  // Small courtyard pine
  addPostBetween(kit, [-3.9, 0, 7.2], [-3.65, 1.25, 7.15], 0.22, { color: C.timber, id: ID.WOOD, solid: false });
  addPostBetween(kit, [-3.65, 1.2, 7.15], [-3.35, 2.15, 7.05], 0.14, { color: C.timber, id: ID.WOOD, solid: false });
  const pinePads = [[-4.05, 1.5, 7.25, 0.72], [-3.15, 1.82, 7.1, 0.68], [-3.5, 2.38, 7.0, 0.85], [-3.75, 2.75, 7.05, 0.56]];
  for (const [px, py, pz, pr] of pinePads) {
    cyl(kit, pr * 0.65, pr, 0.34, 8, { color: py > 2.2 ? C.pineLit : C.pine, id: ID.WOOD, pos: [px, py, pz], solid: false });
  }
  addStoneLantern(kit, 3.25, 0, 7.35, 0.85, 1.15, false);

  return kit.settle(place);
}

// 7. Roofed wooden village gate at z=77 + short bamboo fences 8 m outwards on both sides
function buildVillageGate(lights) {
  const kit = new Kit();
  const y0 = STREET.y;
  const gz = 77.0;

  // Main posts at x=-3.6 and x=5.6 (clear opening well past [-3.2, 5.2], clear height > 3.4 m)
  for (const px of [-3.6, 5.6]) {
    box(kit, 0.58, 0.38, 0.58, { color: C.stoneDark, id: ID.STONE, pos: [px, y0 + 0.15, gz] });
    box(kit, 0.38, 4.75, 0.38, { color: C.timber, id: ID.WOOD, pos: [px, y0 + 2.45, gz] });
    box(kit, 0.44, 0.16, 0.44, { color: C.vermilion, id: ID.WOOD, pos: [px, y0 + 3.65, gz], solid: false });
  }
  // High crossbeams (underside >= 4.0 m)
  box(kit, 11.2, 0.32, 0.28, { color: C.vermilion, id: ID.WOOD, pos: [1.0, y0 + 4.16, gz] });
  box(kit, 11.8, 0.38, 0.36, { color: C.timber, id: ID.WOOD, pos: [1.0, y0 + 4.72, gz] });
  for (const bx of [-2.4, 1.0, 4.4]) {
    box(kit, 0.22, 0.42, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [bx, y0 + 4.44, gz], solid: false });
  }
  // Central wooden plaque
  box(kit, 1.45, 0.62, 0.14, { color: C.timber, id: ID.WOOD, pos: [1.0, y0 + 4.42, gz - 0.18], solid: false });
  box(kit, 1.25, 0.46, 0.06, { color: C.clothWhite, id: ID.WOOD, pos: [1.0, y0 + 4.42, gz - 0.25], solid: false });

  // Grand curved tiled gate roof
  add(kit, curvedRoof(12.4, 3.8, 1.85, 0.52, 8), { color: C.roof, id: ID.ROOF, pos: [1.0, y0 + 4.86, gz] });
  addRidge(kit, 1.0, y0 + 6.72, gz, 8.6, true, 0.34, C.roofDark);

  // Hanging lantern on each side
  for (const lx of [-3.02, 5.02]) {
    addBracketLantern(kit, lx, y0 + 2.15, gz, 0.0, 0.9);
    box(kit, 0.58, 0.09, 0.09, { color: C.timber, id: ID.WOOD, pos: [lx < 0 ? -3.32 : 5.32, y0 + 2.52, gz], solid: false });
    lights.push({ x: lx, y: y0 + 2.15, z: gz, strength: 0.75 });
  }

  // Short bamboo fences leading outwards 8 m on both sides
  for (const [startX, dir] of [[-3.95, -1], [5.95, 1]]) {
    for (let i = 0; i <= 4; i++) {
      const fx = startX + dir * i * 2.0;
      cyl(kit, 0.065, 0.075, 1.55, 6, { color: C.timber, id: ID.WOOD, pos: [fx, y0 + 0.74, gz] });
    }
    for (const ry of [0.46, 0.92, 1.36]) {
      cyl(kit, 0.048, 0.048, 8.05, 6, { color: C.bamboo, id: ID.WOOD, pos: [startX + dir * 4.0, y0 + ry, gz], rot: [0, 0, Math.PI * 0.5] });
    }
    for (let i = 0; i < 16; i++) {
      const bx = startX + dir * (0.25 + i * 0.5);
      cyl(kit, 0.042, 0.045, 1.4, 5, { color: i % 2 ? C.bamboo : C.straw, id: ID.WOOD, pos: [bx, y0 + 0.68, gz + 0.02], solid: false });
    }
  }

  return kit.settle({ x: 0, y: 0, z: 0, rot: 0 });
}

// 8. Snow-worn thatched hut at PLACES.hut + fresh grave at world (-1.6, 103.5)
function buildHutAndGrave() {
  const place = PLACES.hut;
  const kit = new Kit();
  const rand = rng(909);

  // Earth floor
  box(kit, 5.0, 0.2, 4.2, { color: C.earth, id: ID.STONE, pos: [0, -0.06, 0] });
  // Walls (open 1.6 m doorway in front: lx in [-0.8, 0.8])
  box(kit, 5.0, 2.38, 0.2, { color: C.plasterAged, id: ID.WOOD, pos: [0, 1.19, -2.0] }); // back
  box(kit, 0.2, 2.38, 4.2, { color: C.plasterAged, id: ID.WOOD, pos: [-2.4, 1.19, 0] }); // left
  box(kit, 0.2, 2.38, 4.2, { color: C.plasterAged, id: ID.WOOD, pos: [2.4, 1.19, 0] }); // right
  box(kit, 1.7, 2.38, 0.2, { color: C.plasterAged, id: ID.WOOD, pos: [-1.65, 1.19, 2.0] });
  box(kit, 1.7, 2.38, 0.2, { color: C.plasterAged, id: ID.WOOD, pos: [1.65, 1.19, 2.0] });
  box(kit, 1.6, 0.28, 0.2, { color: C.timber, id: ID.WOOD, pos: [0, 2.24, 2.0] });
  for (const px of [-2.42, -0.84, 0.84, 2.42]) {
    box(kit, 0.16, 2.42, 0.24, { color: C.timber, id: ID.WOOD, pos: [px, 1.21, 2.0] });
  }

  // Snow-worn thatched gable roof
  addGableRoofSlabs(kit, 3.15, 2.65, 5.35, 4.65, 0.42, C.strawWorn, ID.ROOF, true);
  box(kit, 0.34, 0.32, 5.5, { color: C.timber, id: ID.ROOF, pos: [0, 4.68, 0], solid: false });
  // Crossed thatch binding poles & faded snow patches
  for (const rz of [-1.8, 0, 1.8]) {
    for (const dir of [-1, 1]) {
      box(kit, 0.1, 0.85, 0.1, { color: C.timber, id: ID.WOOD, pos: [dir * 0.14, 4.66, rz], rot: [0, 0, -dir * 0.65], solid: false });
    }
  }
  for (const [sx, sy, sz, sw, sd, rotZ] of [
    [-1.4, 3.45, -1.2, 1.5, 1.8, 0.7], [1.55, 3.3, 0.9, 1.4, 1.7, -0.7],
    [-2.05, 2.9, 1.35, 1.15, 1.3, 0.7], [1.1, 3.7, -1.4, 1.1, 1.3, -0.7],
  ]) {
    box(kit, sw, 0.08, sd, { color: C.snow, id: ID.STONE, pos: [sx, sy, sz], rot: [0, 0, rotZ], solid: false });
  }

  // Interior: bed (back-left)
  box(kit, 1.08, 0.14, 1.95, { color: C.straw, id: ID.WOOD, pos: [-1.52, 0.11, -0.82], solid: false });
  box(kit, 1.02, 0.08, 1.35, { color: C.indigo, id: ID.WOOD, pos: [-1.52, 0.2, -0.58], solid: false });
  cyl(kit, 0.11, 0.11, 0.64, 7, { color: C.clothWhite, id: ID.WOOD, pos: [-1.52, 0.22, -1.58], rot: [0, 0, Math.PI * 0.5], solid: false });

  // Interior: cold stove (solid, NO emissive!)
  box(kit, 0.92, 0.68, 0.82, { color: C.stoneDark, id: ID.STONE, pos: [1.45, 0.36, -1.25] });
  box(kit, 0.5, 0.24, 0.18, { color: C.ash, id: ID.STONE, pos: [1.45, 0.32, -0.86], solid: false });
  cyl(kit, 0.19, 0.21, 0.24, 8, { color: C.metal, id: ID.METAL, pos: [1.45, 0.82, -1.25], solid: false });

  // Interior: low table (solid) with two tea cups (solid: false)
  box(kit, 1.15, 0.07, 0.78, { color: C.timberWarm, id: ID.WOOD, pos: [0.15, 0.4, 0.15] });
  for (const lx of [-0.45, 0.45]) {
    for (const lz of [-0.28, 0.28]) {
      box(kit, 0.08, 0.34, 0.08, { color: C.timber, id: ID.WOOD, pos: [0.15 + lx, 0.2, 0.15 + lz] });
    }
  }
  cyl(kit, 0.055, 0.042, 0.09, 7, { color: C.cupClay, id: ID.STONE, pos: [-0.08, 0.48, 0.2], solid: false });
  cyl(kit, 0.055, 0.042, 0.09, 7, { color: C.cupTeal, id: ID.STONE, pos: [0.36, 0.48, 0.12], solid: false });

  // Inner back wall scratch marks in groups of 5 (24 groups * 5 = 120 thin boxes <= 400)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const gx = -1.55 + col * 0.56 + (rand() - 0.5) * 0.08;
      const gy = 0.72 + row * 0.32 + (rand() - 0.5) * 0.06;
      for (let k = 0; k < 4; k++) {
        box(kit, 0.016, 0.15 + rand() * 0.03, 0.014, {
          color: C.notch, id: ID.WOOD,
          pos: [gx + k * 0.045, gy, -1.885], rot: [0, 0, (rand() - 0.5) * 0.12], solid: false,
        });
      }
      box(kit, 0.22, 0.016, 0.016, {
        color: C.notch, id: ID.WOOD,
        pos: [gx + 0.068, gy, -1.878], rot: [0, 0, 0.55], solid: false,
      });
    }
  }

  // Fresh grave at world x=-1.6, z=103.5 (belongs to same block)
  const wk = new Kit();
  const gx = -1.6, gz = 103.5, gy = height(gx, gz);
  add(wk, new THREE.SphereGeometry(0.68, 8, 5), {
    color: C.earth, id: ID.STONE, pos: [gx, gy - 0.02, gz], scale: [1.0, 0.38, 1.35], solid: false,
  });
  box(wk, 0.34, 0.92, 0.2, { color: C.stoneDark, id: ID.STONE, pos: [gx, gy + 0.44, gz - 0.58], rot: [0.06, 0.15, -0.04] });
  for (const [ox, oz, s] of [[-0.38, 0.58, 0.16], [0.22, 0.68, 0.13], [0.46, 0.22, 0.18]]) {
    add(wk, new THREE.DodecahedronGeometry(s, 0), { color: C.stone, id: ID.STONE, pos: [gx + ox, gy + s * 0.45, gz + oz], solid: false });
  }

  return withWorld(kit.settle(place), wk);
}

export function createStreet() {
  const lights = [];
  const blocks = [
    buildRiceMerchant(lights),
    buildSmithy(lights),
    buildDyer(lights),
    buildTeaStall(lights),
    buildEastHouse(lights),
    buildGenzo(lights),
    buildVillageGate(lights),
    buildHutAndGrave(),
  ];
  return { blocks, lights: lights.slice(0, 10) };
}
