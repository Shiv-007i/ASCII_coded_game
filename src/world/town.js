import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp } from '../kit.js';
import { STREET, POND, height, roadDistance } from './terrain.js';
import { curvedRoof } from './shrines.js';
import { surface } from '../surface.js';

// Warm Edo-period evening village palette (matching street.js)
const C = {
  timber: '#463022',
  timberWarm: '#6e472d',
  timberDark: '#352217',
  cedar: '#845435',
  cedarLight: '#9d6b44',
  plaster: '#dfd5c2',
  plasterAged: '#cfc3ae',
  plasterWarm: '#e6d8be',
  roof: '#35334a',
  roofAlt: '#403d5a',
  roofDark: '#2b293e',
  roofMoss: '#39414a',
  vermilion: '#b83a28',
  vermilionLit: '#cc4933',
  indigo: '#263b5e',
  indigoLit: '#344f7a',
  teal: '#2f5d62',
  clothWhite: '#ebe4d6',
  clothOchre: '#b88446',
  clothRust: '#8d3f2f',
  clothSakura: '#e6a8b2',
  clothGold: '#d8a93e',
  paper: '#ffcf8a',
  paperSoft: '#ffd89e',
  paperRed: '#e85a3a',
  paperCream: '#ffe4b5',
  ember: '#ff7a18',
  emberHot: '#ffb444',
  stone: '#87857f',
  stoneDark: '#676661',
  stoneMoss: '#6e7668',
  gravel: '#bdb7a8',
  tatami: '#9ba065',
  straw: '#9c804e',
  strawGold: '#c29f58',
  strawWorn: '#7a6c54',
  earth: '#564332',
  earthDark: '#3f3023',
  ash: '#4b4947',
  metal: '#484d55',
  brass: '#b99342',
  pine: '#2f4a34',
  pineLit: '#3c5d41',
  hedge: '#375233',
  hedgeLit: '#47683e',
  bamboo: '#898e55',
  bambooGreen: '#647942',
  rope: '#bfa76f',
  water: '#2b5568',
  waterLight: '#6ca4b8',
  ice: '#bfd8e2',
  fishBlue: '#567890',
  fishSilver: '#b8c3c9',
  fishRed: '#c85a4c',
  radish: '#eae5d8',
  carrot: '#d96b27',
  cabbage: '#5d8a45',
  eggplant: '#4b2d5a',
  persimmon: '#df6b24',
  gourd: '#c98834',
  tomato: '#c63b2d',
  flowerPink: '#e698a8',
  flowerGold: '#e6bf4d',
  flowerWhite: '#f0ebe0',
  scroll: '#e8e0cf',
  ink: '#1a120d',
  cupTeal: '#4c7574',
  cupClay: '#a46444',
  lacquer: '#6a261d',
  lanternCap: '#2a221d',
  catGinger: '#c97a3a',
  catCream: '#e8d8c0',
  catDark: '#2c292b',
  chickenWhite: '#ebe3d0',
  chickenBrown: '#9a5b32',
  chickenBuff: '#c99b5b',
  beak: '#d99e32',
  comb: '#b92f28',
  dfTeal: '#46b5b0',
  dfAmber: '#d98a36',
  dfBlue: '#4f7bd9',
  dfWing: '#dcecf0',
  sugidama: '#5c6b3a',
  sugidamaDry: '#7b683b',
};

// Shared geometry shortcuts
const add = (kit, geo, opts) => kit.add(geo, opts);
const box = (kit, w, h, d, opts) => kit.add(new THREE.BoxGeometry(w, h, d), opts);
const cyl = (kit, rt, rb, h, seg, opts) => kit.add(new THREE.CylinderGeometry(rt, rb, h, seg), opts);

function localToWorld(place, lx, ly, lz) {
  const c = Math.cos(place.rot), s = Math.sin(place.rot);
  return {
    x: place.x + lx * c + lz * s,
    y: place.y + ly,
    z: place.z - lx * s + lz * c,
  };
}

function safeMerge(geos) {
  const valid = geos ? geos.filter(Boolean) : [];
  if (!valid.length) return null;
  const merged = valid.length === 1 ? valid[0] : mergeGeometries(valid);
  if (merged) merged.computeBoundingSphere();
  return merged;
}

function finalizeBlock(kit) {
  const geometry = safeMerge(kit.parts);
  if (!geometry) return null;
  const solid = safeMerge(kit.solids);
  return { geometry, solid };
}

function mergePlaced(target, local, { x = 0, y = 0, z = 0, rot = 0 }) {
  const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
  const solidSet = new Set(local.solids);
  for (const g of local.parts) {
    g.applyMatrix4(m);
    target.parts.push(g);
    if (solidSet.has(g)) target.solids.push(g);
  }
}

function buildSurfaceMesh(kit, name = '') {
  const geo = safeMerge(kit.parts);
  const mesh = new THREE.Mesh(geo || new THREE.BufferGeometry(), surface);
  mesh.layers.enable(1);
  if (name) mesh.name = name;
  return mesh;
}

function groundY(x, z) {
  const y = height(x, z);
  return Number.isFinite(y) ? y : STREET.y;
}

const inLane = (x, z, pad = 0) => x > -3.2 - pad && x < 5.2 + pad && z > 24 - pad && z < 100 + pad;
const clearOfRoads = (x, z, min = 2.2) => roadDistance(x, z) >= min;

// --- Structural helpers (styled after street.js) ---

function addPostBetween(kit, p0, p1, w, opts, seg = 6) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  if (len < 1e-4) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const mid = v0.add(v1).multiplyScalar(0.5);
  cyl(kit, w * 0.5, w * 0.5, len, seg, { ...opts, pos: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] });
}

function addRidge(kit, cx, y, cz, len, alongX = true, thick = 0.28, color = C.roofDark) {
  const w = alongX ? len : thick;
  const d = alongX ? thick : len;
  box(kit, w, thick * 0.85, d, { color, id: ID.ROOF, pos: [cx, y, cz], solid: false });
  for (const s of [-1, 1]) {
    const ox = alongX ? s * (len * 0.5) : 0;
    const oz = alongX ? 0 : s * (len * 0.5);
    box(kit, alongX ? 0.26 : thick * 1.35, thick * 1.4, alongX ? thick * 1.35 : 0.26, {
      color: C.roofDark, id: ID.ROOF, pos: [cx + ox, y + 0.12, cz + oz], solid: false,
    });
  }
}

function addGableRoofSlabs(kit, spanX, riseY, lengthZ, peakY, thickness, color, id = ID.ROOF, solid = true, zOff = 0) {
  const theta = Math.atan2(riseY, spanX);
  const slopeLen = Math.hypot(spanX, riseY) + 0.1;
  const sinT = Math.sin(theta), cosT = Math.cos(theta);
  for (const side of [-1, 1]) {
    box(kit, slopeLen, thickness, lengthZ, {
      color, id, solid,
      pos: [
        side * (spanX * 0.5) - side * (thickness * 0.5) * sinT,
        peakY - riseY * 0.5 - (thickness * 0.5) * cosT,
        zOff,
      ],
      rot: [0, 0, -side * theta],
    });
  }
}

function addEaveSkirt(kit, cx, y, cz, w, d, slope = 0.34, color = C.roofAlt, solid = false) {
  box(kit, w, 0.14, d, { color, id: ID.ROOF, pos: [cx, y, cz], rot: [slope, 0, 0], solid });
  const rafters = Math.max(3, Math.round(w / 1.5));
  for (let i = 0; i < rafters; i++) {
    const tx = rafters === 1 ? 0 : (i / (rafters - 1) - 0.5) * w * 0.92;
    box(kit, 0.08, 0.08, d * 0.92, {
      color: C.timber, id: ID.WOOD, pos: [cx + tx, y - 0.1, cz], rot: [slope, 0, 0], solid: false,
    });
  }
}

function addShojiGlow(kit, x, y, z, w, h, rotY = 0, bars = 3, emissive = 0.58) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  box(kit, w, h, 0.07, { color: C.paper, id: ID.LIGHT, emissive, pos: [x, y, z], rot: [0, rotY, 0], solid: false });
  for (const dy of [-h * 0.5, 0, h * 0.5]) {
    box(kit, w + 0.1, 0.075, 0.11, { color: C.timber, id: ID.WOOD, pos: [x, y + dy, z], rot: [0, rotY, 0], solid: false });
  }
  for (let i = 0; i <= bars; i++) {
    const dx = (i / bars - 0.5) * w;
    box(kit, 0.065, h + 0.08, 0.11, {
      color: C.timber, id: ID.WOOD, pos: [x + dx * c, y, z - dx * s], rot: [0, rotY, 0], solid: false,
    });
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

function addTimberPosts(kit, xs, zs, yBot, h, w = 0.2, color = C.timber, solid = true) {
  for (const x of xs) {
    for (const z of zs) {
      box(kit, w, h, w, { color, id: ID.WOOD, pos: [x, yBot + h * 0.5, z], solid });
    }
  }
}

function addHangingLantern(kit, x, y, z, r = 0.18, emissive = 0.85, drop = 0.35, color = C.paper) {
  if (drop > 0.01) {
    box(kit, 0.03, drop, 0.03, { color: C.lanternCap, id: ID.WOOD, pos: [x, y + r * 1.15 + drop * 0.5, z], solid: false });
  }
  add(kit, new THREE.SphereGeometry(r, 7, 5), {
    color, id: ID.LIGHT, emissive, pos: [x, y, z], scale: [1, 1.22, 1], solid: false,
  });
  for (const dy of [-r * 1.15, r * 1.15]) {
    cyl(kit, r * 0.62, r * 0.62, 0.06, 7, { color: C.lanternCap, id: ID.WOOD, pos: [x, y + dy, z], solid: false });
  }
}

function addBracketLantern(kit, x, y, z, outZ = 0.45, emissive = 0.85, color = C.paper) {
  box(kit, 0.08, 0.08, Math.abs(outZ) + 0.12, {
    color: C.timber, id: ID.WOOD, pos: [x, y + 0.38, z - outZ * 0.5], solid: false,
  });
  addHangingLantern(kit, x, y, z, 0.18, emissive, 0.18, color);
}

function addStoneLantern(kit, x, y0, z, emissive = 0.82, scale = 1, solid = false) {
  cyl(kit, 0.28 * scale, 0.35 * scale, 0.22 * scale, 6, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 0.11 * scale, z], solid: false });
  cyl(kit, 0.11 * scale, 0.14 * scale, 0.68 * scale, 6, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.54 * scale, z], solid });
  cyl(kit, 0.28 * scale, 0.18 * scale, 0.16 * scale, 6, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.94 * scale, z], solid });
  box(kit, 0.22 * scale, 0.26 * scale, 0.22 * scale, { color: C.paper, id: ID.LIGHT, emissive, pos: [x, y0 + 1.15 * scale, z], solid: false });
  for (const sx of [-0.12, 0.12]) {
    for (const sz of [-0.12, 0.12]) {
      box(kit, 0.05 * scale, 0.28 * scale, 0.05 * scale, {
        color: C.stoneDark, id: ID.STONE, pos: [x + sx * scale, y0 + 1.15 * scale, z + sz * scale], solid: false,
      });
    }
  }
  add(kit, curvedRoof(0.84 * scale, 0.84 * scale, 0.26 * scale, 0.07 * scale, 4), {
    color: C.stone, id: ID.STONE, pos: [x, y0 + 1.32 * scale, z], solid: false,
  });
  cyl(kit, 0.06 * scale, 0.1 * scale, 0.14 * scale, 6, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 1.62 * scale, z], solid: false });
}

function addNoren(kit, cx, yTop, z, w, h = 0.68, panels = 4, color = C.indigo, stripeColor = null) {
  box(kit, w + 0.26, 0.05, 0.05, { color: C.bamboo, id: ID.WOOD, pos: [cx, yTop, z], solid: false });
  const pw = (w - (panels - 1) * 0.05) / panels;
  for (let i = 0; i < panels; i++) {
    const px = cx - w * 0.5 + pw * 0.5 + i * (pw + 0.05);
    const col = stripeColor && i % 2 === 1 ? stripeColor : color;
    add(kit, new THREE.BoxGeometry(pw, h, 0.035, 1, 3, 1), {
      color: col, id: ID.WOOD, pos: [px, yTop - h * 0.5 - 0.02, z], solid: false,
      sway: (_x, vy) => 0.22 * clamp((yTop - vy) / h),
    });
  }
}

// --- Small prop helpers (all < 0.35m strictly solid: false) ---

function addBarrel(kit, x, y0, z, r = 0.26, h = 0.62, rot = [0, 0, 0], solid = false, wrapped = false) {
  const cy = y0 + (Math.abs(rot[0]) > 0.5 || Math.abs(rot[2]) > 0.5 ? r : h * 0.5);
  cyl(kit, r * 0.92, r * 0.88, h, 8, {
    color: wrapped ? C.straw : C.timberWarm, id: ID.WOOD, pos: [x, cy, z], rot, solid,
  });
  for (const dy of [-h * 0.32, 0, h * 0.32]) {
    if (!wrapped && dy === 0) continue;
    const off = new THREE.Vector3(0, dy, 0).applyEuler(new THREE.Euler(...rot));
    cyl(kit, r * 0.99, r * 0.99, 0.06, 8, {
      color: wrapped ? C.rope : C.timber, id: ID.WOOD, pos: [x + off.x, cy + off.y, z + off.z], rot, solid: false,
    });
  }
  if (wrapped) {
    cyl(kit, r * 0.68, r * 0.68, h + 0.02, 8, { color: C.clothWhite, id: ID.WOOD, pos: [x, cy, z], rot, solid: false });
  }
}

function addWaterBarrel(kit, x, y0, z, r = 0.34, h = 0.68) {
  cyl(kit, r, r * 0.88, h, 9, { color: C.timberWarm, id: ID.WOOD, pos: [x, y0 + h * 0.5, z], solid: true });
  for (const dy of [0.16, h - 0.14]) {
    cyl(kit, r * 1.01, r * 1.01, 0.06, 9, { color: C.timberDark, id: ID.WOOD, pos: [x, y0 + dy, z], solid: false });
  }
  cyl(kit, r * 0.86, r * 0.86, 0.04, 8, { color: C.water, id: ID.WATER, pos: [x, y0 + h - 0.06, z], solid: false });
}

function addRiceSack(kit, x, yCenter, z, rotY = 0) {
  cyl(kit, 0.21, 0.21, 0.62, 8, { color: C.straw, id: ID.WOOD, pos: [x, yCenter, z], rot: [0, rotY, Math.PI * 0.5], solid: false });
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (const dx of [-0.18, 0.18]) {
    cyl(kit, 0.222, 0.222, 0.05, 8, {
      color: C.rope, id: ID.WOOD, pos: [x + dx * c, yCenter, z - dx * s], rot: [0, rotY, Math.PI * 0.5], solid: false,
    });
  }
}

function addCrate(kit, x, y0, z, w = 0.56, h = 0.42, d = 0.48, rotY = 0, solid = false) {
  box(kit, w, h, d, { color: C.cedar, id: ID.WOOD, pos: [x, y0 + h * 0.5, z], rot: [0, rotY, 0], solid: h >= 0.35 && solid });
  box(kit, w + 0.03, 0.06, d + 0.03, { color: C.timber, id: ID.WOOD, pos: [x, y0 + h - 0.05, z], rot: [0, rotY, 0], solid: false });
}

function addBasket(kit, x, y0, z, r = 0.24, h = 0.24, fill = 'persimmon', seed = 1) {
  const rand = rng(seed);
  cyl(kit, r, r * 0.72, h, 8, { color: C.straw, id: ID.WOOD, pos: [x, y0 + h * 0.5, z], solid: false });
  cyl(kit, r * 1.04, r * 1.04, 0.04, 8, { color: C.bamboo, id: ID.WOOD, pos: [x, y0 + h - 0.02, z], solid: false });
  const colorMap = {
    persimmon: C.persimmon,
    cabbage: C.cabbage,
    radish: C.radish,
    carrot: C.carrot,
    eggplant: C.eggplant,
    tomato: C.tomato,
    mixed: null,
  };
  const mixCols = [C.persimmon, C.cabbage, C.radish, C.carrot, C.eggplant, C.tomato];
  const n = fill === 'cabbage' ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5;
    const rad = i === 0 ? 0.01 : r * 0.45 * (0.65 + rand() * 0.35);
    const col = colorMap[fill] ?? mixCols[Math.floor(rand() * mixCols.length)];
    const sr = fill === 'cabbage' ? 0.09 : fill === 'radish' ? 0.055 : 0.068;
    add(kit, new THREE.SphereGeometry(sr, 6, 4), {
      color: col, id: ID.WOOD,
      pos: [x + Math.cos(a) * rad, y0 + h + sr * 0.35 + (i === 0 ? 0.04 : 0), z + Math.sin(a) * rad],
      scale: fill === 'radish' ? [1, 1.9, 1] : fill === 'eggplant' ? [0.85, 1.6, 0.85] : [1, 0.9, 1],
      solid: false,
    });
  }
}

function addClayJar(kit, x, y0, z, r = 0.2, h = 0.38, color = C.cupClay) {
  cyl(kit, r * 0.84, r * 0.62, h * 0.62, 8, { color, id: ID.STONE, pos: [x, y0 + h * 0.31, z], solid: false });
  cyl(kit, r * 0.58, r * 0.86, h * 0.32, 8, { color, id: ID.STONE, pos: [x, y0 + h * 0.74, z], solid: false });
  cyl(kit, r * 0.68, r * 0.56, h * 0.14, 8, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + h * 0.93, z], solid: false });
}

function addFirewood(kit, x, y0, z, rows = 3, cols = 4, rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const lx = (k - (cols - 1) * 0.5) * 0.165 + (r % 2) * 0.04;
      cyl(kit, 0.064, 0.064, 0.5, 6, {
        color: (r + k) % 2 ? C.timberWarm : C.cedar, id: ID.WOOD,
        pos: [x + lx * c, y0 + 0.064 + r * 0.12, z - lx * s],
        rot: [Math.PI * 0.5, rotY, 0], solid: false,
      });
    }
  }
}

function addBenchWithTea(kit, x, y0, z, rotY = 0, withTea = true, cloth = C.vermilionLit) {
  const local = new Kit();
  box(local, 1.55, 0.09, 0.46, { color: cloth, id: ID.WOOD, pos: [0, 0.42, 0], solid: false });
  for (const lx of [-0.6, 0.6]) {
    box(local, 0.1, 0.4, 0.38, { color: C.timber, id: ID.WOOD, pos: [lx, 0.2, 0], solid: false });
  }
  if (withTea) {
    box(local, 0.42, 0.03, 0.28, { color: C.lacquer, id: ID.WOOD, pos: [0.18, 0.48, 0], solid: false });
    cyl(local, 0.065, 0.075, 0.1, 7, { color: C.metal, id: ID.METAL, pos: [0.1, 0.54, 0], solid: false });
    cyl(local, 0.042, 0.032, 0.06, 6, { color: C.cupTeal, id: ID.STONE, pos: [0.27, 0.52, -0.05], solid: false });
    cyl(local, 0.042, 0.032, 0.06, 6, { color: C.cupClay, id: ID.STONE, pos: [0.27, 0.52, 0.06], solid: false });
  }
  mergePlaced(kit, local, { x, y: y0, z, rot: rotY });
}

function addPottedPine(kit, x, y0, z, scale = 1) {
  cyl(kit, 0.22 * scale, 0.16 * scale, 0.24 * scale, 8, { color: C.cupTeal, id: ID.STONE, pos: [x, y0 + 0.12 * scale, z], solid: false });
  cyl(kit, 0.19 * scale, 0.19 * scale, 0.03 * scale, 7, { color: C.earthDark, id: ID.STONE, pos: [x, y0 + 0.23 * scale, z], solid: false });
  addPostBetween(kit, [x, y0 + 0.22 * scale, z], [x - 0.08 * scale, y0 + 0.52 * scale, z + 0.03 * scale], 0.08 * scale, { color: C.timber, id: ID.WOOD, solid: false });
  addPostBetween(kit, [x - 0.08 * scale, y0 + 0.5 * scale, z + 0.03 * scale], [x + 0.06 * scale, y0 + 0.8 * scale, z], 0.06 * scale, { color: C.timber, id: ID.WOOD, solid: false });
  for (const [px, py, pz, pr] of [[-0.18, 0.55, 0.02, 0.22], [0.16, 0.68, -0.04, 0.2], [0.02, 0.86, 0.02, 0.25]]) {
    cyl(kit, pr * 0.7 * scale, pr * scale, 0.13 * scale, 7, {
      color: py > 0.75 ? C.pineLit : C.pine, id: ID.LEAF, pos: [x + px * scale, y0 + py * scale, z + pz * scale], solid: false,
    });
  }
}

function addPottedFlowers(kit, x, y0, z, flowerColor = C.flowerPink, scale = 1) {
  cyl(kit, 0.17 * scale, 0.13 * scale, 0.2 * scale, 7, { color: C.cupClay, id: ID.STONE, pos: [x, y0 + 0.1 * scale, z], solid: false });
  add(kit, new THREE.SphereGeometry(0.16 * scale, 6, 4), {
    color: C.hedge, id: ID.LEAF, pos: [x, y0 + 0.28 * scale, z], scale: [1, 0.75, 1], solid: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    add(kit, new THREE.OctahedronGeometry(0.055 * scale, 0), {
      color: flowerColor, id: ID.LEAF,
      pos: [x + Math.cos(a) * 0.09 * scale, y0 + (0.36 + (i % 2) * 0.04) * scale, z + Math.sin(a) * 0.09 * scale],
      solid: false,
    });
  }
}

function addBroom(kit, x, y0, z, tiltX = 0.22, rotY = 0) {
  const up = new THREE.Vector3(0, 0.72, 0).applyEuler(new THREE.Euler(tiltX, rotY, 0));
  cyl(kit, 0.024, 0.026, 1.38, 6, { color: C.bamboo, id: ID.WOOD, pos: [x + up.x, y0 + up.y, z + up.z], rot: [tiltX, rotY, 0], solid: false });
  cyl(kit, 0.05, 0.16, 0.34, 6, { color: C.straw, id: ID.WOOD, pos: [x, y0 + 0.16, z], rot: [tiltX, rotY, 0], solid: false });
}

function addUmbrella(kit, x, y0, z, open = false, color = C.vermilion, rotY = 0) {
  if (open) {
    cyl(kit, 0.036, 0.042, 2.35, 6, { color: C.bamboo, id: ID.WOOD, pos: [x, y0 + 1.18, z], solid: false });
    add(kit, new THREE.ConeGeometry(1.18, 0.44, 10), { color, id: ID.ROOF, pos: [x, y0 + 2.18, z], solid: false });
    cyl(kit, 0.09, 0.09, 0.06, 7, { color: C.timber, id: ID.WOOD, pos: [x, y0 + 2.4, z], solid: false });
  } else {
    const tilt = 0.24;
    const up = new THREE.Vector3(0, 0.48, 0).applyEuler(new THREE.Euler(tilt, rotY, 0));
    cyl(kit, 0.024, 0.028, 0.96, 6, { color: C.bamboo, id: ID.WOOD, pos: [x + up.x, y0 + up.y, z + up.z], rot: [tilt, rotY, 0], solid: false });
    cyl(kit, 0.055, 0.032, 0.62, 6, { color, id: ID.WOOD, pos: [x + up.x * 1.15, y0 + up.y * 1.15, z + up.z * 1.15], rot: [tilt, rotY, 0], solid: false });
  }
}

function addLadder(kit, x, y0, z, h = 3.2, tiltX = 0.22, rotY = 0) {
  const local = new Kit();
  for (const sx of [-0.24, 0.24]) {
    cyl(local, 0.032, 0.036, h, 6, { color: C.timberWarm, id: ID.WOOD, pos: [sx, h * 0.5, 0], solid: false });
  }
  const rungs = Math.floor(h / 0.42);
  for (let i = 1; i < rungs; i++) {
    cyl(local, 0.022, 0.022, 0.52, 5, { color: C.cedar, id: ID.WOOD, pos: [0, i * 0.42, 0], rot: [0, 0, Math.PI * 0.5], solid: false });
  }
  const m = new THREE.Matrix4()
    .compose(new THREE.Vector3(x, y0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, rotY, 0)), new THREE.Vector3(1, 1, 1));
  for (const g of local.parts) {
    g.applyMatrix4(m);
    kit.parts.push(g);
  }
}

function addSandals(kit, x, y0, z, rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (const dx of [-0.09, 0.09]) {
    const px = x + dx * c, pz = z - dx * s;
    box(kit, 0.11, 0.035, 0.25, { color: C.straw, id: ID.WOOD, pos: [px, y0 + 0.02, pz], rot: [0, rotY, 0], solid: false });
    box(kit, 0.08, 0.025, 0.03, { color: C.indigo, id: ID.WOOD, pos: [px, y0 + 0.045, pz + 0.02], rot: [0, rotY, 0], solid: false });
  }
}

function addBambooFence(kit, x0, z0, x1, z1, y0, h = 1.28, withGate = false) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.3) return;
  const angle = Math.atan2(dx, dz);
  const segs = Math.max(2, Math.round(len / 0.34));
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    if (withGate && t > 0.32 && t < 0.68) continue;
    const px = x0 + dx * t, pz = z0 + dz * t;
    const isPost = i === 0 || i === segs || i % 5 === 0;
    cyl(kit, isPost ? 0.055 : 0.035, isPost ? 0.062 : 0.038, isPost ? h + 0.16 : h, 5, {
      color: isPost ? C.timber : i % 2 ? C.bamboo : C.straw,
      id: ID.WOOD, pos: [px, y0 + h * 0.5, pz], solid: isPost,
    });
  }
  const railYs = [0.28, 0.68, h - 0.12];
  for (const ry of railYs) {
    if (withGate) {
      addPostBetween(kit, [x0, y0 + ry, z0], [x0 + dx * 0.32, y0 + ry, z0 + dz * 0.32], 0.055, { color: C.bamboo, id: ID.WOOD, solid: false }, 5);
      addPostBetween(kit, [x0 + dx * 0.68, y0 + ry, z0 + dz * 0.68], [x1, y0 + ry, z1], 0.055, { color: C.bamboo, id: ID.WOOD, solid: false }, 5);
    } else {
      addPostBetween(kit, [x0, y0 + ry, z0], [x1, y0 + ry, z1], 0.055, { color: C.bamboo, id: ID.WOOD, solid: false }, 5);
    }
  }
  if (withGate) {
    const gx = x0 + dx * 0.5, gz = z0 + dz * 0.5;
    for (const gt of [0.32, 0.68]) {
      cyl(kit, 0.07, 0.075, h + 0.65, 6, { color: C.timber, id: ID.WOOD, pos: [x0 + dx * gt, y0 + (h + 0.65) * 0.5, z0 + dz * gt], solid: true });
    }
    addPostBetween(kit, [x0 + dx * 0.28, y0 + h + 0.55, z0 + dz * 0.28], [x0 + dx * 0.72, y0 + h + 0.55, z0 + dz * 0.72], 0.09, { color: C.timber, id: ID.WOOD, solid: false }, 5);
    box(kit, 0.42, 0.06, Math.max(1.2, len * 0.42), {
      color: C.roofDark, id: ID.ROOF, pos: [gx, y0 + h + 0.66, gz], rot: [0, angle, 0], solid: false,
    });
  }
}

function addHedge(kit, x0, z0, x1, z1, y0, seed = 1) {
  const rand = rng(seed);
  const len = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(2, Math.round(len / 0.62));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t + (rand() - 0.5) * 0.1;
    const pz = z0 + (z1 - z0) * t + (rand() - 0.5) * 0.1;
    const r = 0.34 + rand() * 0.14;
    add(kit, new THREE.DodecahedronGeometry(r, 0), {
      color: i % 2 ? C.hedge : C.hedgeLit, id: ID.LEAF,
      pos: [px, y0 + r * 0.68, pz], scale: [1.15, 0.85, 1.05], solid: false,
    });
  }
}

function addSteppingStones(kit, points, r = 0.32, y0 = null) {
  for (const [x, z, s = 1] of points) {
    const py = y0 === null ? groundY(x, z) : y0;
    cyl(kit, r * s, r * s * 1.08, 0.07, 7, { color: C.stone, id: ID.STONE, pos: [x, py + 0.02, z], solid: false });
  }
}

function addLaundryLine(kit, x0, z0, x1, z1, yTop, seed = 10, withPoles = true) {
  const rand = rng(seed);
  if (withPoles) {
    for (const [px, pz] of [[x0, z0], [x1, z1]]) {
      const gy = groundY(px, pz);
      const h = Math.max(0.8, yTop - gy + 0.25);
      cyl(kit, 0.05, 0.065, h, 6, { color: C.timber, id: ID.WOOD, pos: [px, gy + h * 0.5 - 0.05, pz], solid: false });
    }
  }
  addPostBetween(kit, [x0, yTop, z0], [x1, yTop, z1], 0.026, { color: C.rope, id: ID.WOOD, solid: false }, 4);
  const cols = [C.clothWhite, C.indigo, C.clothSakura, C.indigoLit, C.clothOchre, C.clothRust, C.teal];
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const count = clamp(Math.floor(dist / 0.82), 3, 6);
  const angle = Math.atan2(x1 - x0, z1 - z0) + Math.PI * 0.5;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const cx = x0 + (x1 - x0) * t;
    const cz = z0 + (z1 - z0) * t;
    const ch = 0.65 + rand() * 0.42;
    const cw = 0.42 + rand() * 0.16;
    const col = cols[Math.floor(rand() * cols.length)];
    add(kit, new THREE.BoxGeometry(cw, ch, 0.03, 1, 4, 1), {
      color: col, id: ID.WOOD, pos: [cx, yTop - ch * 0.5 - 0.02, cz], rot: [0, angle, 0], solid: false,
      sway: (_vx, vy) => 0.34 * clamp((yTop - vy) / ch),
    });
  }
}

function addHangingSign(kit, x, y, z, w = 0.44, h = 1.05, rotY = 0, bg = C.timberDark, fg = C.clothWhite) {
  const local = new Kit();
  box(local, 0.06, 0.06, 0.46, { color: C.timber, id: ID.WOOD, pos: [0, h * 0.5 + 0.12, -0.18], solid: false });
  box(local, 0.04, 0.14, 0.04, { color: C.metal, id: ID.METAL, pos: [-w * 0.28, h * 0.5 + 0.05, 0], solid: false });
  box(local, 0.04, 0.14, 0.04, { color: C.metal, id: ID.METAL, pos: [w * 0.28, h * 0.5 + 0.05, 0], solid: false });
  box(local, w, h, 0.055, { color: bg, id: ID.WOOD, pos: [0, 0, 0], solid: false });
  // Stylized kanji-like brush strokes on both faces
  for (const sgn of [-1, 1]) {
    const fz = sgn * 0.032;
    box(local, w * 0.56, 0.05, 0.015, { color: fg, id: ID.WOOD, pos: [0, h * 0.28, fz], solid: false });
    box(local, 0.05, h * 0.58, 0.015, { color: fg, id: ID.WOOD, pos: [0, 0.02, fz], solid: false });
    box(local, w * 0.46, 0.045, 0.015, { color: fg, id: ID.WOOD, pos: [0, 0.04, fz], solid: false });
    box(local, w * 0.52, 0.05, 0.015, { color: fg, id: ID.WOOD, pos: [0, -h * 0.22, fz], solid: false });
    box(local, 0.045, 0.2, 0.015, { color: fg, id: ID.WOOD, pos: [-w * 0.18, -h * 0.12, fz], rot: [0, 0, 0.22], solid: false });
    box(local, 0.045, 0.2, 0.015, { color: fg, id: ID.WOOD, pos: [w * 0.18, -h * 0.12, fz], rot: [0, 0, -0.22], solid: false });
  }
  mergePlaced(kit, local, { x, y, z, rot: rotY });
}

function addWindChime(kit, x, yTop, z, stripColor = C.paperRed) {
  box(kit, 0.015, 0.22, 0.015, { color: C.rope, id: ID.WOOD, pos: [x, yTop - 0.11, z], solid: false });
  cyl(kit, 0.045, 0.068, 0.09, 7, { color: C.waterLight, id: ID.METAL, pos: [x, yTop - 0.26, z], solid: false });
  add(kit, new THREE.BoxGeometry(0.065, 0.26, 0.015, 1, 3, 1), {
    color: stripColor, id: ID.WOOD, pos: [x, yTop - 0.48, z], solid: false,
    sway: (_vx, vy) => 0.45 * clamp((yTop - 0.35 - vy) / 0.26),
  });
}

function addLanternPole(kit, x, z, lights, addLight = false, strength = 0.6) {
  const y0 = groundY(x, z);
  const side = x < STREET.x ? 1 : -1;
  cyl(kit, 0.14, 0.18, 0.26, 6, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 0.12, z], solid: false });
  cyl(kit, 0.065, 0.085, 3.65, 6, { color: C.timber, id: ID.WOOD, pos: [x, y0 + 1.85, z], solid: true });
  box(kit, 0.72, 0.08, 0.08, { color: C.timber, id: ID.WOOD, pos: [x + side * 0.32, y0 + 3.45, z], solid: false });
  box(kit, 0.07, 0.48, 0.07, { color: C.timber, id: ID.WOOD, pos: [x + side * 0.16, y0 + 3.24, z], rot: [0, 0, -side * 0.75], solid: false });
  box(kit, 0.42, 0.07, 0.36, { color: C.roofDark, id: ID.ROOF, pos: [x + side * 0.56, y0 + 3.55, z], solid: false });
  const lx = x + side * 0.56, ly = y0 + 3.06;
  addHangingLantern(kit, lx, ly, z, 0.2, 0.88, 0.2, C.paper);
  if (addLight) lights.push({ x: lx, y: ly, z, strength });
}

// ============================================================
// 6 DISTINCT HOUSES
// ============================================================

// 1. Bath house at (-10, 28) facing east (+x), 8x7 m, chimney
function buildBathHouse(target, lights) {
  const place = { x: -10, y: groundY(-10, 28), z: 28, rot: Math.PI / 2 };
  const kit = new Kit();

  // Stone base & interior floor
  box(kit, 8.2, 0.42, 7.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.08, 0] });
  box(kit, 8.0, 0.12, 7.0, { color: C.stone, id: ID.STONE, pos: [0, 0.32, 0], solid: false });
  box(kit, 2.6, 0.24, 0.72, { color: C.stone, id: ID.STONE, pos: [0, 0.12, 3.88], solid: false });

  // Walls: solid plaster + dark cedar wainscot, front door opening 2.4 m wide (-1.2..1.2)
  const wH = 3.2;
  const fY = 0.38;
  box(kit, 8.0, wH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [0, fY + wH * 0.5, -3.38] });
  box(kit, 8.0, 1.05, 0.28, { color: C.timberDark, id: ID.WOOD, pos: [0, fY + 0.52, -3.38] });
  for (const sx of [-3.88, 3.88]) {
    box(kit, 0.24, wH, 7.0, { color: C.plaster, id: ID.WOOD, pos: [sx, fY + wH * 0.5, 0] });
    box(kit, 0.28, 1.05, 7.0, { color: C.timberDark, id: ID.WOOD, pos: [sx, fY + 0.52, 0] });
  }
  box(kit, 2.8, wH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [-2.6, fY + wH * 0.5, 3.38] });
  box(kit, 2.8, wH, 0.24, { color: C.plaster, id: ID.WOOD, pos: [2.6, fY + wH * 0.5, 3.38] });
  box(kit, 2.4, 0.65, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, fY + wH - 0.325, 3.38] });
  addTimberPosts(kit, [-3.92, -1.24, 1.24, 3.92], [3.42, -3.42], fY, wH, 0.22);

  // Glowing paper windows + lattice + noren
  addShojiGlow(kit, -2.6, fY + 1.9, 3.52, 1.8, 1.25, 0, 3, 0.62);
  addShojiGlow(kit, 2.6, fY + 1.9, 3.52, 1.8, 1.25, 0, 3, 0.62);
  addLattice(kit, -2.6, fY + 1.9, 3.58, 1.84, 1.28, 6, C.timber);
  addLattice(kit, 2.6, fY + 1.9, 3.58, 1.84, 1.28, 6, C.timber);
  addShojiGlow(kit, 4.02, fY + 1.9, 0, 2.8, 1.15, Math.PI / 2, 4, 0.52);
  addShojiGlow(kit, -4.02, fY + 1.9, 0, 2.8, 1.15, Math.PI / 2, 4, 0.52);
  addNoren(kit, 0, fY + 2.52, 3.62, 2.32, 0.72, 4, C.indigoLit, C.indigo);

  // Visible interior furniture: cedar tub, blue water, stools, buckets, towel shelf
  box(kit, 4.4, 0.72, 2.4, { color: C.cedar, id: ID.WOOD, pos: [0, fY + 0.36, -1.55] });
  box(kit, 3.9, 0.08, 1.9, { color: C.waterLight, id: ID.WATER, pos: [0, fY + 0.7, -1.55], solid: false });
  box(kit, 2.2, 0.08, 1.8, { color: C.paperSoft, id: ID.LIGHT, emissive: 0.45, pos: [0, fY + 2.15, -3.2], solid: false });
  for (const bx of [-2.4, 2.4]) {
    box(kit, 1.1, 0.34, 0.42, { color: C.cedarLight, id: ID.WOOD, pos: [bx, fY + 0.17, 1.1], solid: false });
    cyl(kit, 0.16, 0.14, 0.24, 7, { color: C.cedar, id: ID.WOOD, pos: [bx - 0.25, fY + 0.12, 1.75], solid: false });
    cyl(kit, 0.13, 0.12, 0.2, 7, { color: C.cedar, id: ID.WOOD, pos: [bx + 0.25, fY + 0.1, 1.7], solid: false });
  }
  box(kit, 1.2, 1.2, 0.34, { color: C.timberWarm, id: ID.WOOD, pos: [-2.85, fY + 0.9, -2.5], solid: false });
  for (let i = 0; i < 4; i++) {
    box(kit, 0.38, 0.1, 0.24, { color: C.clothWhite, id: ID.WOOD, pos: [-2.85, fY + 0.7 + i * 0.28, -2.44], solid: false });
  }

  // 3 roof layers: front porch eave, main curved hipped roof, raised steam-vent monitor roof
  addEaveSkirt(kit, 0, fY + 3.05, 4.18, 9.0, 1.55, 0.32, C.roofAlt, false);
  addTimberPosts(kit, [-3.8, -1.6, 1.6, 3.8], [4.65], 0, fY + 2.85, 0.18, C.timber, true);
  add(kit, curvedRoof(10.0, 8.8, 2.1, 0.54, 8), { color: C.roof, id: ID.ROOF, pos: [0, fY + wH, 0] });
  box(kit, 3.8, 0.85, 2.5, { color: C.timber, id: ID.WOOD, pos: [0, fY + wH + 1.55, -0.3] });
  box(kit, 3.2, 0.36, 2.62, { color: C.paperSoft, id: ID.LIGHT, emissive: 0.48, pos: [0, fY + wH + 1.58, -0.3], solid: false });
  add(kit, curvedRoof(5.0, 3.8, 1.1, 0.28, 6), { color: C.roofDark, id: ID.ROOF, pos: [0, fY + wH + 1.95, -0.3] });
  addRidge(kit, 0, fY + wH + 3.05, -0.3, 1.6, true, 0.26, C.roofDark);

  // Tall stone-base & dark-timber chimney at back-left
  box(kit, 1.15, 1.8, 1.15, { color: C.stoneDark, id: ID.STONE, pos: [-3.1, 0.9, -3.95] });
  cyl(kit, 0.32, 0.44, 6.2, 8, { color: C.stone, id: ID.STONE, pos: [-3.1, 4.6, -3.95] });
  cyl(kit, 0.48, 0.34, 0.28, 8, { color: C.metal, id: ID.METAL, pos: [-3.1, 7.82, -3.95], solid: false });
  box(kit, 0.95, 0.12, 0.95, { color: C.roofDark, id: ID.ROOF, pos: [-3.1, 8.22, -3.95], solid: false });
  for (const [ox, oz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
    cyl(kit, 0.03, 0.03, 0.35, 4, { color: C.metal, id: ID.METAL, pos: [-3.1 + ox, 8.02, -3.95 + oz], solid: false });
  }

  // Front lantern, sign, wind chime, sandals
  addBracketLantern(kit, 1.65, fY + 2.0, 4.1, 0.65, 0.9);
  addHangingLantern(kit, -1.65, fY + 2.0, 4.1, 0.18, 0.85, 0.35, C.paperRed);
  addHangingSign(kit, 3.2, fY + 2.15, 4.55, 0.48, 1.1, 0, C.indigo, C.clothWhite);
  addWindChime(kit, -3.1, fY + 2.75, 4.65, C.paperRed);
  addSandals(kit, 0.4, fY + 0.01, 3.65, 0);
  addSandals(kit, -0.45, fY + 0.01, 3.72, 0.15);
  lights.push({ ...localToWorld(place, 1.65, fY + 2.0, 4.1), strength: 0.8 });

  mergePlaced(target, kit, place);
}

// 2. Two-storey inn with balcony and hanging lanterns at (11.5, 27.5) facing west (-x), 8x7 m
function buildInn(target, lights) {
  const place = { x: 11.5, y: groundY(11.5, 27.5), z: 27.5, rot: -Math.PI / 2 };
  const kit = new Kit();

  // Stone base & floor
  box(kit, 8.2, 0.4, 7.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.08, 0] });
  box(kit, 2.6, 0.22, 0.72, { color: C.stone, id: ID.STONE, pos: [0, 0.11, 3.88], solid: false });
  const fY = 0.28;

  // Ground floor walls with 2.4 m wide entrance
  const gH = 3.05;
  box(kit, 8.0, gH, 0.24, { color: C.plasterWarm, id: ID.WOOD, pos: [0, fY + gH * 0.5, -3.38] });
  box(kit, 0.24, gH, 7.0, { color: C.plasterWarm, id: ID.WOOD, pos: [-3.88, fY + gH * 0.5, 0] });
  box(kit, 0.24, gH, 7.0, { color: C.plasterWarm, id: ID.WOOD, pos: [3.88, fY + gH * 0.5, 0] });
  box(kit, 2.8, gH, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [-2.6, fY + gH * 0.5, 3.38] });
  box(kit, 2.8, gH, 0.24, { color: C.timberWarm, id: ID.WOOD, pos: [2.6, fY + gH * 0.5, 3.38] });
  box(kit, 2.4, 0.62, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, fY + gH - 0.31, 3.38] });
  addTimberPosts(kit, [-3.92, -1.24, 1.24, 3.92], [3.42, -3.42], fY, gH, 0.22);

  // Visible interior reception counter, low table, tatami, warm glowing screens
  box(kit, 7.5, 0.04, 6.4, { color: C.tatami, id: ID.WOOD, pos: [0, fY + 0.02, 0], solid: false });
  box(kit, 3.2, 0.85, 0.72, { color: C.lacquer, id: ID.WOOD, pos: [-1.4, fY + 0.425, -1.1], solid: true });
  box(kit, 0.34, 0.88, 0.34, { color: C.paper, id: ID.LIGHT, emissive: 0.82, pos: [2.0, fY + 0.48, -1.6], solid: false });
  box(kit, 1.8, 0.36, 1.1, { color: C.timberWarm, id: ID.WOOD, pos: [2.0, fY + 0.18, 0.6], solid: true });
  addShojiGlow(kit, -2.6, fY + 1.65, 3.52, 1.85, 1.45, 0, 4, 0.6);
  addShojiGlow(kit, 2.6, fY + 1.65, 3.52, 1.85, 1.45, 0, 4, 0.6);
  addLattice(kit, -2.6, fY + 1.65, 3.58, 1.9, 1.48, 7, C.timber);
  addLattice(kit, 2.6, fY + 1.65, 3.58, 1.9, 1.48, 7, C.timber);
  addNoren(kit, 0, fY + 2.45, 3.6, 2.35, 0.68, 5, C.vermilion, C.clothWhite);

  // Roof layer 1: front entrance eave overhang
  addEaveSkirt(kit, 0, fY + 3.05, 4.15, 8.9, 1.5, 0.32, C.roofAlt, false);

  // Second storey
  const sY = fY + gH;
  const sH = 2.75;
  box(kit, 7.6, sH, 6.2, { color: C.plasterWarm, id: ID.WOOD, pos: [0, sY + sH * 0.5, -0.25] });
  addTimberPosts(kit, [-3.75, -1.25, 1.25, 3.75], [2.88, -3.32], sY, sH, 0.19);
  for (const wx of [-2.4, 0, 2.4]) {
    addShojiGlow(kit, wx, sY + 1.28, 2.9, 1.9, 1.85, 0, 4, 0.68);
  }
  addShojiGlow(kit, 3.84, sY + 1.35, -0.25, 3.0, 1.3, Math.PI / 2, 5, 0.58);
  addShojiGlow(kit, -3.84, sY + 1.35, -0.25, 3.0, 1.3, Math.PI / 2, 5, 0.58);

  // Projecting wooden balcony + vermilion railing + hanging lanterns
  box(kit, 7.2, 0.16, 1.25, { color: C.timberWarm, id: ID.WOOD, pos: [0, sY + 0.08, 3.45], solid: true });
  box(kit, 7.2, 0.1, 0.1, { color: C.vermilion, id: ID.WOOD, pos: [0, sY + 0.92, 4.02], solid: false });
  box(kit, 7.2, 0.07, 0.07, { color: C.timber, id: ID.WOOD, pos: [0, sY + 0.5, 4.02], solid: false });
  for (let i = -4; i <= 4; i++) {
    box(kit, 0.08, 0.82, 0.08, { color: C.timber, id: ID.WOOD, pos: [i * 0.86, sY + 0.5, 4.02], solid: false });
  }
  for (const sx of [-3.55, 3.55]) {
    box(kit, 0.09, 0.1, 1.2, { color: C.vermilion, id: ID.WOOD, pos: [sx, sY + 0.92, 3.45], solid: false });
  }

  // Roof layer 2: mid balcony eave canopy; layer 3: grand curved main roof
  addEaveSkirt(kit, 0, sY + 2.48, 3.8, 8.2, 1.35, 0.3, C.roofAlt, false);
  for (const lx of [-2.4, 0, 2.4]) {
    addHangingLantern(kit, lx, sY + 1.82, 4.18, 0.18, 0.9, 0.36, lx === 0 ? C.paperRed : C.paper);
  }
  add(kit, curvedRoof(10.4, 9.2, 2.3, 0.62, 8), { color: C.roof, id: ID.ROOF, pos: [0, sY + sH, -0.1] });
  addRidge(kit, 0, sY + sH + 2.32, -0.1, 2.0, true, 0.32, C.roofDark);

  // Lower lanterns, sign, potted pine, sandals
  addBracketLantern(kit, -1.75, fY + 2.05, 4.05, 0.62, 0.9);
  addBracketLantern(kit, 1.75, fY + 2.05, 4.05, 0.62, 0.9);
  addHangingSign(kit, -3.25, fY + 2.1, 4.12, 0.52, 1.15, 0, C.lacquer, C.clothGold);
  addSandals(kit, -0.35, fY + 0.01, 3.68, 0);
  addSandals(kit, 0.42, fY + 0.01, 3.65, -0.12);
  lights.push({ ...localToWorld(place, 0, fY + 2.1, 4.05), strength: 0.85 });
  lights.push({ ...localToWorld(place, 0, sY + 1.82, 4.18), strength: 0.75 });

  mergePlaced(target, kit, place);
}

// 3. Sake brewery at (19, 54.5) facing west (-x), 7x8 m, stacked barrels & sugidama
function buildSakeBrewery(target, lights) {
  const place = { x: 19, y: groundY(19, 54.5), z: 54.5, rot: -Math.PI / 2 };
  const kit = new Kit();

  // Stone base & floor
  box(kit, 8.2, 0.4, 7.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.08, 0] });
  box(kit, 1.8, 0.22, 0.72, { color: C.stone, id: ID.STONE, pos: [0, 0.11, 3.88], solid: false });
  const fY = 0.28;
  const wH = 3.7;

  // Heavy kura plaster walls with dark wainscot, 2.4 m wide open front
  box(kit, 8.0, wH, 0.28, { color: C.clothWhite, id: ID.WOOD, pos: [0, fY + wH * 0.5, -3.36] });
  box(kit, 8.0, 1.35, 0.32, { color: C.roofDark, id: ID.WOOD, pos: [0, fY + 0.675, -3.36] });
  for (const sx of [-3.86, 3.86]) {
    box(kit, 0.28, wH, 7.0, { color: C.clothWhite, id: ID.WOOD, pos: [sx, fY + wH * 0.5, 0] });
    box(kit, 0.32, 1.35, 7.0, { color: C.roofDark, id: ID.WOOD, pos: [sx, fY + 0.675, 0] });
  }
  box(kit, 2.8, wH, 0.28, { color: C.clothWhite, id: ID.WOOD, pos: [-2.6, fY + wH * 0.5, 3.36] });
  box(kit, 2.8, wH, 0.28, { color: C.clothWhite, id: ID.WOOD, pos: [2.6, fY + wH * 0.5, 3.36] });
  box(kit, 2.4, 0.9, 0.28, { color: C.timber, id: ID.WOOD, pos: [0, fY + wH - 0.45, 3.36] });
  addTimberPosts(kit, [-3.92, -1.26, 1.26, 3.92], [3.4, -3.4], fY, wH, 0.22, C.timberDark);

  // Upper glowing kura windows + noren
  for (const wx of [-2.55, 2.55]) {
    addShojiGlow(kit, wx, fY + 2.6, 3.52, 1.45, 0.95, 0, 3, 0.56);
  }
  addShojiGlow(kit, 0, fY + 2.3, -3.15, 2.2, 1.1, 0, 3, 0.42);
  addNoren(kit, 0, fY + 2.75, 3.6, 2.35, 0.72, 4, C.indigo, C.clothWhite);

  // Visible interior fermentation vats & counter with sake flasks
  for (const vx of [-2.0, 0.0, 2.0]) {
    cyl(kit, 0.72, 0.66, 1.45, 10, { color: C.cedar, id: ID.WOOD, pos: [vx, fY + 0.72, -1.75], solid: true });
    cyl(kit, 0.75, 0.75, 0.08, 10, { color: C.timberDark, id: ID.WOOD, pos: [vx, fY + 1.15, -1.75], solid: false });
  }
  box(kit, 2.2, 0.86, 0.62, { color: C.timberWarm, id: ID.WOOD, pos: [2.2, fY + 0.43, 1.45], solid: true });
  for (let i = 0; i < 4; i++) {
    cyl(kit, 0.05, 0.075, 0.22, 6, { color: C.clothWhite, id: ID.STONE, pos: [1.55 + i * 0.36, fY + 0.97, 1.45], solid: false });
  }

  // Stacked wrapped sake barrels (komodaru) right in front on the ground
  for (const [bx, by, bz] of [
    [-2.7, 0.0, 4.15], [-2.0, 0.0, 4.15], [-1.3, 0.0, 4.15],
    [-2.35, 0.62, 4.15], [-1.65, 0.62, 4.15],
    [-2.0, 1.24, 4.15],
    [2.1, 0.0, 4.2], [2.8, 0.0, 4.2], [2.45, 0.62, 4.2],
  ]) {
    addBarrel(kit, bx, by, bz, 0.32, 0.62, [0, 0, 0], by < 0.3, true);
  }

  // 3 roof layers: front eave skirt, main heavy curved roof, raised gable dormer vent
  addEaveSkirt(kit, 0, fY + 3.12, 4.22, 9.2, 1.75, 0.33, C.roofAlt, false);
  add(kit, curvedRoof(10.4, 9.2, 2.35, 0.58, 8), { color: C.roofDark, id: ID.ROOF, pos: [0, fY + wH, 0] });
  box(kit, 3.0, 0.72, 2.2, { color: C.clothWhite, id: ID.WOOD, pos: [0, fY + wH + 1.68, -0.15] });
  addGableRoofSlabs(kit, 1.85, 0.95, 2.7, fY + wH + 2.85, 0.22, C.roof, ID.ROOF, false, -0.15);
  addRidge(kit, 0, fY + wH + 2.9, -0.15, 2.7, false, 0.24, C.roofDark);

  // Iconic cedar ball (sugidama) hanging under the front eave
  box(kit, 0.03, 0.48, 0.03, { color: C.rope, id: ID.WOOD, pos: [0, fY + 2.82, 4.55], solid: false });
  add(kit, new THREE.ConeGeometry(0.46, 0.24, 8), { color: C.cedar, id: ID.WOOD, pos: [0, fY + 2.6, 4.55], solid: false });
  add(kit, new THREE.IcosahedronGeometry(0.42, 1), {
    color: C.sugidama, id: ID.LEAF, pos: [0, fY + 2.18, 4.55], solid: false,
    sway: () => 0.08,
  });
  add(kit, new THREE.DodecahedronGeometry(0.32, 0), { color: C.sugidamaDry, id: ID.LEAF, pos: [0, fY + 1.98, 4.55], solid: false });

  addBracketLantern(kit, 1.55, fY + 2.15, 4.18, 0.65, 0.88);
  addHangingSign(kit, -3.55, fY + 2.25, 4.25, 0.48, 1.15, 0, C.timberDark, C.clothGold);
  lights.push({ ...localToWorld(place, 1.55, fY + 2.15, 4.18), strength: 0.8 });

  mergePlaced(target, kit, place);
}

// 4. Open fishmonger front at (-8.3, 71) facing east (+x), 6x5 m
function buildFishmonger(target, lights) {
  const place = { x: -8.3, y: groundY(-8.3, 71), z: 71, rot: Math.PI / 2 };
  const kit = new Kit();

  // Stone base
  box(kit, 6.2, 0.36, 5.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.06, 0] });
  const fY = 0.24;
  const wH = 2.95;

  // Back wall + partial side walls (very open 5.2 m front!)
  box(kit, 6.0, wH, 0.22, { color: C.plasterAged, id: ID.WOOD, pos: [0, fY + wH * 0.5, -2.39] });
  for (const sx of [-2.89, 2.89]) {
    box(kit, 0.22, wH, 3.0, { color: C.plasterAged, id: ID.WOOD, pos: [sx, fY + wH * 0.5, -0.95] });
  }
  addTimberPosts(kit, [-2.88, -0.95, 0.95, 2.88], [2.42], fY, wH, 0.19);
  box(kit, 6.2, 0.2, 0.22, { color: C.timber, id: ID.WOOD, pos: [0, fY + wH, 2.42] });
  addShojiGlow(kit, 0, fY + 1.65, -2.24, 2.4, 1.25, 0, 4, 0.58);
  addNoren(kit, 0, fY + 2.65, 2.52, 5.2, 0.58, 6, C.teal, C.clothWhite);

  // Two roof layers: forward awning eave + main curved tiled roof
  addEaveSkirt(kit, 0, fY + 2.9, 3.12, 6.8, 1.5, 0.36, C.roofAlt, false);
  add(kit, curvedRoof(7.8, 6.6, 1.75, 0.46, 8), { color: C.roof, id: ID.ROOF, pos: [0, fY + wH + 0.05, 0] });
  addRidge(kit, 0, fY + wH + 1.82, 0, 1.6, true, 0.26, C.roofDark);

  // Tilted ice boards with sculpted fish!
  for (const bx of [-1.45, 1.1]) {
    box(kit, 2.1, 0.72, 0.92, { color: C.timberWarm, id: ID.WOOD, pos: [bx, fY + 0.36, 1.7], solid: true });
    box(kit, 2.02, 0.09, 0.88, { color: C.cedar, id: ID.WOOD, pos: [bx, fY + 0.76, 1.7], rot: [0.22, 0, 0], solid: false });
    box(kit, 1.88, 0.06, 0.76, { color: C.ice, id: ID.WATER, pos: [bx, fY + 0.81, 1.71], rot: [0.22, 0, 0], solid: false });
    for (let i = 0; i < 4; i++) {
      const fx = bx - 0.68 + i * 0.45;
      const fc = i % 3 === 0 ? C.fishRed : i % 3 === 1 ? C.fishBlue : C.fishSilver;
      add(kit, new THREE.SphereGeometry(0.11, 6, 4), {
        color: fc, id: ID.FISH, pos: [fx, fY + 0.88, 1.72], scale: [0.72, 0.42, 2.2], rot: [0.22, 0.1 * (i % 2 ? 1 : -1), 0], solid: false,
      });
      add(kit, new THREE.ConeGeometry(0.08, 0.12, 3), {
        color: fc, id: ID.FISH, pos: [fx, fY + 0.83, 1.98], rot: [-1.35, 0, 0], solid: false,
      });
    }
  }

  // Hanging dried fish rack under eave (gentle sway!)
  cyl(kit, 0.025, 0.025, 2.6, 5, { color: C.bamboo, id: ID.WOOD, pos: [-1.3, fY + 2.28, 3.05], rot: [0, 0, Math.PI * 0.5], solid: false });
  for (let i = 0; i < 5; i++) {
    const fx = -2.2 + i * 0.45;
    add(kit, new THREE.BoxGeometry(0.08, 0.38, 0.14, 1, 3, 1), {
      color: i % 2 ? C.fishSilver : C.fishBlue, id: ID.FISH, pos: [fx, fY + 2.04, 3.05], solid: false,
      sway: (_x, vy) => 0.32 * clamp((fY + 2.25 - vy) / 0.4),
    });
  }

  // Interior chopping block, water tub, hanging lantern
  cyl(kit, 0.34, 0.36, 0.62, 8, { color: C.cedarLight, id: ID.WOOD, pos: [-1.6, fY + 0.31, -0.8], solid: true });
  cyl(kit, 0.38, 0.34, 0.42, 8, { color: C.timberWarm, id: ID.WOOD, pos: [1.65, fY + 0.21, -0.45], solid: true });
  cyl(kit, 0.34, 0.34, 0.04, 8, { color: C.water, id: ID.WATER, pos: [1.65, fY + 0.4, -0.45], solid: false });
  addHangingLantern(kit, 0, fY + 2.15, 2.95, 0.17, 0.86, 0.25);
  addHangingSign(kit, 2.85, fY + 1.95, 2.88, 0.4, 0.92, 0, C.teal, C.clothWhite);
  lights.push({ ...localToWorld(place, 0, fY + 2.15, 2.95), strength: 0.75 });

  mergePlaced(target, kit, place);
}

// 5. Vegetable stand with awning at (8.2, 73) facing west (-x), 4x3 m
function buildVegetableStand(target, lights) {
  const place = { x: 8.2, y: groundY(8.2, 73), z: 73, rot: -Math.PI / 2 };
  const kit = new Kit();

  box(kit, 4.2, 0.28, 3.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.06, 0], solid: false });
  const fY = 0.2;
  const wH = 2.6;

  // Back wall & half sides
  box(kit, 4.0, wH, 0.2, { color: C.plaster, id: ID.WOOD, pos: [0, fY + wH * 0.5, -1.4] });
  for (const sx of [-1.9, 1.9]) {
    box(kit, 0.2, wH, 1.5, { color: C.plaster, id: ID.WOOD, pos: [sx, fY + wH * 0.5, -0.75] });
  }
  addTimberPosts(kit, [-1.9, 1.9], [1.4, -1.4], fY, wH, 0.16);
  addShojiGlow(kit, 0, fY + 1.55, -1.28, 1.8, 0.95, 0, 3, 0.52);

  // Wooden display counter & tilted produce baskets
  box(kit, 3.7, 0.78, 0.85, { color: C.timberWarm, id: ID.WOOD, pos: [0, fY + 0.39, 0.95], solid: true });
  const fills = ['cabbage', 'persimmon', 'radish', 'eggplant', 'carrot'];
  for (let i = 0; i < 5; i++) {
    addBasket(kit, -1.4 + i * 0.7, fY + 0.78, 0.98, 0.26, 0.2, fills[i], 300 + i);
  }
  // Low crates in front
  addBasket(kit, -1.25, fY, 1.72, 0.25, 0.22, 'tomato', 310);
  addBasket(kit, 1.25, fY, 1.72, 0.25, 0.22, 'mixed', 311);

  // Two roof layers: curved tiled roof + striped swaying cloth awning
  add(kit, curvedRoof(5.2, 4.0, 1.35, 0.34, 6), { color: C.roofAlt, id: ID.ROOF, pos: [0, fY + wH, 0] });
  addRidge(kit, 0, fY + wH + 1.35, 0, 1.4, true, 0.2, C.roofDark);
  for (let i = 0; i < 6; i++) {
    const sx = -1.75 + i * 0.7;
    box(kit, 0.71, 0.04, 1.35, {
      color: i % 2 === 0 ? C.vermilionLit : C.clothWhite, id: ID.WOOD,
      pos: [sx, fY + 2.38, 1.85], rot: [0.42, 0, 0], solid: false,
      sway: (_x, _y, vz) => 0.12 * clamp((vz - 1.3) / 1.2),
    });
  }
  addHangingLantern(kit, 0, fY + 1.98, 2.02, 0.16, 0.85, 0.24);
  lights.push({ ...localToWorld(place, 0, fY + 1.98, 2.02), strength: 0.65 });

  mergePlaced(target, kit, place);
}

// 6. Thatched farmhouse outside the gate at (15.5, 92) facing west, 8x7 m, vegetable patch, chicken coop, haystack
function buildFarmhouse(target, lights) {
  const place = { x: 15.5, y: groundY(15.5, 92), z: 92, rot: -Math.PI / 2 };
  const kit = new Kit();
  const rand = rng(606);

  // Stone base & earth/wood floor
  box(kit, 8.2, 0.38, 7.2, { color: C.stoneDark, id: ID.STONE, pos: [0, 0.06, 0] });
  const fY = 0.25;
  const wH = 2.75;

  // Aged plaster & weathered timber walls, 2.2 m wide open front doorway
  box(kit, 8.0, wH, 0.24, { color: C.plasterAged, id: ID.WOOD, pos: [0, fY + wH * 0.5, -3.38] });
  for (const sx of [-3.88, 3.88]) {
    box(kit, 0.24, wH, 7.0, { color: C.plasterAged, id: ID.WOOD, pos: [sx, fY + wH * 0.5, 0] });
  }
  box(kit, 2.9, wH, 0.24, { color: C.plasterAged, id: ID.WOOD, pos: [-2.55, fY + wH * 0.5, 3.38] });
  box(kit, 2.9, wH, 0.24, { color: C.plasterAged, id: ID.WOOD, pos: [2.55, fY + wH * 0.5, 3.38] });
  box(kit, 2.2, 0.58, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, fY + wH - 0.29, 3.38] });
  addTimberPosts(kit, [-3.92, -1.14, 1.14, 3.92], [3.42, -3.42], fY, wH, 0.22);

  addShojiGlow(kit, -2.55, fY + 1.5, 3.52, 1.75, 1.15, 0, 3, 0.56);
  addShojiGlow(kit, 2.55, fY + 1.5, 3.52, 1.75, 1.15, 0, 3, 0.56);
  addShojiGlow(kit, -4.02, fY + 1.55, 0, 2.2, 1.05, Math.PI / 2, 4, 0.5);
  addNoren(kit, 0, fY + 2.22, 3.58, 2.1, 0.62, 4, C.clothRust, C.clothOchre);

  // Visible interior: raised wooden floor, irori hearth with glowing coals, low table
  box(kit, 4.2, 0.24, 4.8, { color: C.timberWarm, id: ID.WOOD, pos: [1.5, fY + 0.12, -0.8], solid: false });
  box(kit, 1.35, 0.14, 1.35, { color: C.stoneDark, id: ID.STONE, pos: [-0.8, fY + 0.08, -0.6], solid: false });
  box(kit, 0.72, 0.12, 0.72, { color: C.ember, id: ID.LIGHT, emissive: 0.95, pos: [-0.8, fY + 0.14, -0.6], solid: false });
  box(kit, 1.3, 0.34, 0.85, { color: C.timber, id: ID.WOOD, pos: [1.7, fY + 0.4, -0.5], solid: false });
  cyl(kit, 0.06, 0.05, 0.09, 6, { color: C.cupClay, id: ID.STONE, pos: [1.45, fY + 0.62, -0.45], solid: false });
  cyl(kit, 0.06, 0.05, 0.09, 6, { color: C.cupTeal, id: ID.STONE, pos: [1.95, fY + 0.62, -0.55], solid: false });

  // 3 roof layers: thick steep thatched gable roof, front eave skirt, side woodshed lean-to
  addGableRoofSlabs(kit, 4.9, 3.6, 9.6, fY + wH + 3.1, 0.56, C.straw, ID.ROOF, true);
  box(kit, 0.48, 0.42, 9.9, { color: C.timber, id: ID.ROOF, pos: [0, fY + wH + 3.15, 0], solid: false });
  // Crossed thatch binding timbers along the ridge
  for (const rz of [-3.2, -1.6, 0, 1.6, 3.2]) {
    for (const side of [-1, 1]) {
      box(kit, 0.14, 1.15, 0.12, {
        color: C.timberDark, id: ID.WOOD, pos: [side * 0.18, fY + wH + 3.15, rz], rot: [0, 0, -side * 0.68], solid: false,
      });
    }
  }
  addEaveSkirt(kit, 0, fY + 2.52, 4.1, 8.6, 1.5, 0.34, C.strawWorn, false);
  // Side lean-to woodshed
  box(kit, 1.8, 0.14, 3.4, { color: C.strawWorn, id: ID.ROOF, pos: [4.85, fY + 1.9, -0.5], rot: [0, 0, -0.22], solid: false });
  for (const lz of [-2.0, 1.0]) {
    cyl(kit, 0.07, 0.08, 1.95, 6, { color: C.timber, id: ID.WOOD, pos: [5.6, fY + 0.9, lz], solid: true });
  }
  addFirewood(kit, 4.75, fY, -0.5, 4, 5, Math.PI / 2);

  addBracketLantern(kit, 1.5, fY + 1.88, 4.12, 0.65, 0.85);
  addSandals(kit, 0.1, fY + 0.01, 3.65, 0);
  addLadder(kit, -4.45, 0, 1.2, 3.4, 0.25, -Math.PI / 2);
  lights.push({ ...localToWorld(place, 1.5, fY + 1.88, 4.12), strength: 0.75 });

  mergePlaced(target, kit, place);

  // Vegetable patch south-west of farmhouse: x 7.6..11.4, z 93.2..98.2
  const vx = 9.5, vz = 95.8, vy = groundY(vx, vz);
  addBambooFence(target, vx - 2.1, vz - 2.3, vx + 2.1, vz - 2.3, vy, 0.75);
  addBambooFence(target, vx - 2.1, vz + 2.3, vx + 2.1, vz + 2.3, vy, 0.75);
  addBambooFence(target, vx - 2.1, vz - 2.3, vx - 2.1, vz + 2.3, vy, 0.75);
  for (let row = 0; row < 4; row++) {
    const rz = vz - 1.5 + row * 1.0;
    box(target, 3.5, 0.14, 0.56, { color: C.earthDark, id: ID.GROUND, pos: [vx, vy + 0.04, rz], solid: false });
    for (let k = 0; k < 5; k++) {
      const kx = vx - 1.35 + k * 0.66 + (rand() - 0.5) * 0.08;
      if (row < 2) {
        add(target, new THREE.SphereGeometry(0.16 + rand() * 0.04, 6, 4), {
          color: k % 2 ? C.cabbage : C.hedgeLit, id: ID.LEAF, pos: [kx, vy + 0.18, rz], scale: [1.1, 0.75, 1.1], solid: false,
        });
      } else {
        add(target, new THREE.ConeGeometry(0.1, 0.28, 5), {
          color: C.bambooGreen, id: ID.LEAF, pos: [kx, vy + 0.22, rz], solid: false,
        });
        if (k % 2 === 0) {
          add(target, new THREE.SphereGeometry(0.075, 5, 4), { color: C.gourd, id: ID.WOOD, pos: [kx + 0.12, vy + 0.13, rz + 0.06], solid: false });
        }
      }
    }
  }
  // Scarecrow in vegetable patch
  cyl(target, 0.045, 0.05, 1.9, 5, { color: C.bamboo, id: ID.WOOD, pos: [vx + 0.4, vy + 0.9, vz - 0.2], solid: false });
  cyl(target, 0.035, 0.035, 1.25, 5, { color: C.bamboo, id: ID.WOOD, pos: [vx + 0.4, vy + 1.35, vz - 0.2], rot: [0, 0, Math.PI * 0.5], solid: false });
  box(target, 0.48, 0.62, 0.22, { color: C.indigo, id: ID.WOOD, pos: [vx + 0.4, vy + 1.22, vz - 0.2], solid: false });
  add(target, new THREE.SphereGeometry(0.16, 6, 5), { color: C.straw, id: ID.WOOD, pos: [vx + 0.4, vy + 1.66, vz - 0.2], solid: false });
  add(target, new THREE.ConeGeometry(0.32, 0.18, 7), { color: C.strawGold, id: ID.WOOD, pos: [vx + 0.4, vy + 1.82, vz - 0.2], solid: false });

  // Chicken coop near (12, 85.2) facing the pecking chickens at (12, 88)
  const cx = 12.2, cz = 84.8, cy = groundY(cx, cz);
  box(target, 2.6, 1.35, 1.8, { color: C.timberWarm, id: ID.WOOD, pos: [cx, cy + 0.675, cz], solid: true });
  box(target, 2.95, 0.14, 2.25, { color: C.strawWorn, id: ID.ROOF, pos: [cx, cy + 1.46, cz], rot: [0.22, 0, 0], solid: false });
  box(target, 0.72, 0.65, 0.1, { color: C.ink, id: ID.WOOD, pos: [cx, cy + 0.34, cz + 0.88], solid: false });
  addLattice(target, cx - 0.78, cy + 0.8, cz + 0.92, 0.68, 0.52, 4, C.bamboo);
  addLattice(target, cx + 0.78, cy + 0.8, cz + 0.92, 0.68, 0.52, 4, C.bamboo);
  box(target, 0.85, 0.08, 0.35, { color: C.cedar, id: ID.WOOD, pos: [cx, cy + 0.08, cz + 1.15], rot: [0.25, 0, 0], solid: false });
  // Low feed trough
  box(target, 1.1, 0.16, 0.28, { color: C.cedarLight, id: ID.WOOD, pos: [cx - 0.8, cy + 0.08, cz + 1.85], solid: false });
  box(target, 0.95, 0.06, 0.2, { color: C.strawGold, id: ID.WOOD, pos: [cx - 0.8, cy + 0.16, cz + 1.85], solid: false });

  // Haystack east-north of farmhouse
  const hx = 19.6, hz = 86.2, hy = groundY(hx, hz);
  cyl(target, 0.95, 1.35, 1.5, 9, { color: C.strawGold, id: ID.WOOD, pos: [hx, hy + 0.75, hz], solid: true });
  add(target, new THREE.ConeGeometry(1.12, 1.15, 9), { color: C.straw, id: ID.WOOD, pos: [hx, hy + 2.02, hz], solid: true });
  cyl(target, 0.06, 0.07, 2.9, 6, { color: C.timber, id: ID.WOOD, pos: [hx, hy + 1.45, hz], solid: false });
  cyl(target, 1.18, 1.18, 0.07, 9, { color: C.rope, id: ID.WOOD, pos: [hx, hy + 0.95, hz], solid: false });
}

// ============================================================
// OUTSKIRTS: 7. CAMP OF VILLAGERS & 8. FISHING PIER
// ============================================================

function buildCamp(target, lights) {
  const cx = -13, cz = 90, cy = groundY(cx, cz);

  // Fire pit with ring of stones, glowing coals, flames, tripod & hanging pot
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    add(target, new THREE.DodecahedronGeometry(0.19, 0), {
      color: i % 2 ? C.stone : C.stoneDark, id: ID.STONE,
      pos: [cx + Math.cos(a) * 0.68, cy + 0.11, cz + Math.sin(a) * 0.68], scale: [1.1, 0.75, 1.0], solid: false,
    });
  }
  cyl(target, 0.56, 0.62, 0.08, 9, { color: C.ash, id: ID.STONE, pos: [cx, cy + 0.04, cz], solid: false });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    cyl(target, 0.05, 0.06, 0.68, 5, {
      color: C.timberDark, id: ID.WOOD,
      pos: [cx + Math.cos(a) * 0.22, cy + 0.1, cz + Math.sin(a) * 0.22],
      rot: [Math.PI * 0.42, a, 0], solid: false,
    });
  }
  add(target, new THREE.OctahedronGeometry(0.24, 0), { color: C.ember, id: ID.LIGHT, emissive: 1.25, pos: [cx, cy + 0.24, cz], solid: false });
  add(target, new THREE.ConeGeometry(0.15, 0.46, 5), { color: C.emberHot, id: ID.LIGHT, emissive: 1.35, pos: [cx, cy + 0.44, cz], solid: false });
  add(target, new THREE.ConeGeometry(0.09, 0.34, 5), { color: C.ember, id: ID.LIGHT, emissive: 1.2, pos: [cx + 0.11, cy + 0.35, cz - 0.08], solid: false });
  // Tripod & hanging iron pot
  const apex = [cx, cy + 1.92, cz];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    addPostBetween(target, [cx + Math.cos(a) * 0.92, cy - 0.05, cz + Math.sin(a) * 0.92], apex, 0.06, { color: C.timber, id: ID.WOOD, solid: false }, 5);
  }
  cyl(target, 0.015, 0.015, 0.92, 4, { color: C.metal, id: ID.METAL, pos: [cx, cy + 1.44, cz], solid: false });
  add(target, new THREE.SphereGeometry(0.28, 8, 6), { color: C.metal, id: ID.METAL, pos: [cx, cy + 0.88, cz], scale: [1, 0.78, 1], solid: false });
  cyl(target, 0.23, 0.26, 0.1, 8, { color: C.metal, id: ID.METAL, pos: [cx, cy + 1.05, cz], solid: false });
  lights.push({ x: cx, y: cy + 0.8, z: cz, strength: 0.9 });

  // Log seats in a ring of radius 2.4 m around the fire
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const lx = cx + Math.cos(a) * 2.4;
    const lz = cz + Math.sin(a) * 2.4;
    const ly = groundY(lx, lz);
    cyl(target, 0.19, 0.2, 1.18, 7, {
      color: i % 2 ? C.timberWarm : C.cedar, id: ID.WOOD,
      pos: [lx, ly + 0.19, lz], rot: [Math.PI * 0.5, -a, 0], solid: true,
    });
  }

  // 3 cloth tents facing the fire
  const tentSpecs = [
    { x: -17.8, z: 86.2, rot: Math.atan2(cx - (-17.8), cz - 86.2), col: C.clothWhite },
    { x: -18.2, z: 93.4, rot: Math.atan2(cx - (-18.2), cz - 93.4), col: C.indigo },
    { x: -9.8, z: 95.8, rot: Math.atan2(cx - (-9.8), cz - 95.8), col: C.clothOchre },
  ];
  for (const t of tentSpecs) {
    const tk = new Kit();
    const ty = groundY(t.x, t.z);
    // Triangular tent body + ridge pole + entrance flaps
    for (const side of [-1, 1]) {
      box(tk, 0.08, 2.15, 2.65, {
        color: t.col, id: ID.WOOD, pos: [side * 0.62, 0.92, 0], rot: [0, 0, side * 0.54], solid: true,
      });
    }
    box(tk, 1.65, 1.15, 0.08, { color: t.col, id: ID.WOOD, pos: [0, 0.58, -1.28], solid: true });
    cyl(tk, 0.045, 0.045, 3.0, 5, { color: C.bamboo, id: ID.WOOD, pos: [0, 1.88, 0], rot: [Math.PI * 0.5, 0, 0], solid: false });
    for (const pz of [-1.32, 1.32]) {
      cyl(tk, 0.045, 0.055, 1.98, 5, { color: C.timber, id: ID.WOOD, pos: [0, 0.95, pz], solid: false });
    }
    // Open dark interior shadow & rolled bedroll
    box(tk, 0.92, 0.14, 1.7, { color: C.clothRust, id: ID.WOOD, pos: [0, 0.08, -0.15], solid: false });
    cyl(tk, 0.12, 0.12, 0.72, 6, { color: C.straw, id: ID.WOOD, pos: [0, 0.18, -0.82], rot: [0, 0, Math.PI * 0.5], solid: false });
    mergePlaced(target, tk, { x: t.x, y: ty, z: t.z, rot: t.rot });
  }

  // Hand cart with goods near (-9.4, 87.2)
  const hcx = -9.4, hcz = 87.2, hcy = groundY(hcx, hcz);
  const ck = new Kit();
  box(ck, 1.1, 0.1, 1.75, { color: C.cedar, id: ID.WOOD, pos: [0, 0.48, 0], rot: [0.06, 0, 0], solid: true });
  for (const sx of [-0.52, 0.52]) {
    box(ck, 0.08, 0.24, 1.75, { color: C.timberWarm, id: ID.WOOD, pos: [sx, 0.6, 0], rot: [0.06, 0, 0], solid: false });
    box(ck, 0.06, 0.06, 1.1, { color: C.timber, id: ID.WOOD, pos: [sx, 0.4, -1.25], rot: [0.1, 0, 0], solid: false });
    cyl(ck, 0.44, 0.44, 0.08, 10, { color: C.timber, id: ID.WOOD, pos: [sx * 1.16, 0.44, 0.06], rot: [0, 0, Math.PI * 0.5], solid: false });
  }
  addRiceSack(ck, -0.15, 0.72, 0.25, 0.1);
  addRiceSack(ck, 0.16, 0.72, -0.32, -0.12);
  addCrate(ck, 0, 0.94, 0.02, 0.58, 0.36, 0.48, 0.18, false);
  mergePlaced(target, ck, { x: hcx, y: hcy, z: hcz, rot: -0.45 });

  // Lantern on a tall pole
  const lpx = -10.8, lpz = 91.6, lpy = groundY(lpx, lpz);
  cyl(target, 0.07, 0.09, 3.65, 6, { color: C.timber, id: ID.WOOD, pos: [lpx, lpy + 1.82, lpz], solid: true });
  box(target, 0.85, 0.08, 0.08, { color: C.timber, id: ID.WOOD, pos: [lpx - 0.38, lpy + 3.45, lpz], solid: false });
  addHangingLantern(target, lpx - 0.68, lpy + 2.95, lpz, 0.2, 0.9, 0.28, C.paper);
  lights.push({ x: lpx - 0.68, y: lpy + 2.95, z: lpz, strength: 0.7 });

  // Drying clothes line at camp
  addLaundryLine(target, -16.8, 90.0, -14.2, 95.2, groundY(-15.5, 92.6) + 2.05, 707, true);

  // Camp banner on tall pole
  const bpx = -15.4, bpz = 84.4, bpy = groundY(bpx, bpz);
  cyl(target, 0.045, 0.06, 4.4, 6, { color: C.bamboo, id: ID.WOOD, pos: [bpx, bpy + 2.2, bpz], solid: false });
  box(target, 0.82, 0.05, 0.05, { color: C.bamboo, id: ID.WOOD, pos: [bpx + 0.4, bpy + 4.18, bpz], solid: false });
  add(target, new THREE.BoxGeometry(0.72, 1.95, 0.03, 1, 5, 1), {
    color: C.vermilion, id: ID.WOOD, pos: [bpx + 0.4, bpy + 3.18, bpz], solid: false,
    sway: (_x, vy) => 0.42 * clamp((bpy + 4.15 - vy) / 1.95),
  });
  box(target, 0.36, 0.36, 0.04, {
    color: C.clothWhite, id: ID.WOOD, pos: [bpx + 0.4, bpy + 3.45, bpz], solid: false,
    sway: () => 0.16,
  });
}

function buildFishingPier(target, lights) {
  const px = -24;
  const zFrom = 17.6, zTo = 23.4;
  const len = zTo - zFrom;
  const zMid = (zFrom + zTo) * 0.5;
  const deckTop = POND.level + 0.35; // 0.90
  const width = 1.6;

  // Solid deck slab + plank grooves
  box(target, width, 0.12, len, { color: C.timberWarm, id: ID.WOOD, pos: [px, deckTop - 0.06, zMid], solid: true });
  for (let i = 0; i < 16; i++) {
    const pz = zFrom + 0.18 + i * (len - 0.36) / 15;
    box(target, width + 0.04, 0.03, 0.24, { color: i % 2 ? C.cedar : C.timberWarm, id: ID.WOOD, pos: [px, deckTop - 0.015, pz], solid: false });
  }
  // Stringer beams underneath
  for (const sx of [-0.62, 0.62]) {
    box(target, 0.14, 0.18, len, { color: C.timber, id: ID.WOOD, pos: [px + sx, deckTop - 0.2, zMid], solid: false });
  }
  // Pilings into pond bed
  for (const pz of [17.75, 19.6, 21.45, 23.2]) {
    for (const sx of [-0.76, 0.76]) {
      const top = pz === 17.75 ? deckTop + 0.95 : deckTop + 0.58;
      const h = top + 0.55;
      cyl(target, 0.095, 0.11, h, 7, { color: C.timberDark, id: ID.WOOD, pos: [px + sx, top - h * 0.5, pz], solid: true });
      cyl(target, 0.115, 0.115, 0.08, 7, { color: C.rope, id: ID.WOOD, pos: [px + sx, deckTop + 0.25, pz], solid: false });
    }
  }

  // Pier-end lantern post + light
  const lx = px - 0.76, lz = 17.75;
  cyl(target, 0.055, 0.07, 1.35, 6, { color: C.timber, id: ID.WOOD, pos: [lx, deckTop + 1.5, lz], solid: false });
  box(target, 0.45, 0.06, 0.06, { color: C.timber, id: ID.WOOD, pos: [lx + 0.2, deckTop + 2.12, lz], solid: false });
  addHangingLantern(target, lx + 0.36, deckTop + 1.72, lz, 0.15, 0.88, 0.22);
  lights.push({ x: lx + 0.36, y: deckTop + 1.72, z: lz, strength: 0.65 });

  // Moored small wooden boat beside the pier (east side)
  const bx = px + 1.95, bz = 19.5, by = POND.level + 0.06;
  const bk = new Kit();
  box(bk, 1.05, 0.1, 3.1, { color: C.timberWarm, id: ID.WOOD, pos: [0, 0.02, 0], solid: false });
  for (const sx of [-0.54, 0.54]) {
    box(bk, 0.09, 0.42, 3.05, { color: C.cedar, id: ID.WOOD, pos: [sx, 0.24, 0], rot: [0, 0, sx > 0 ? -0.22 : 0.22], solid: false });
  }
  for (const sz of [-1.52, 1.52]) {
    const bow = new THREE.ConeGeometry(0.56, 0.75, 4);
    bow.rotateY(Math.PI * 0.25);
    add(bk, bow, {
      color: C.timberWarm, id: ID.WOOD, pos: [0, 0.2, sz * 1.12], rot: [sz > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0, 0],
      scale: [1.1, 1, 0.58], solid: false,
    });
  }
  // Cross seats & oar
  for (const sz of [-0.65, 0.25, 0.95]) {
    box(bk, 0.96, 0.06, 0.24, { color: C.timber, id: ID.WOOD, pos: [0, 0.28, sz], solid: false });
  }
  cyl(bk, 0.026, 0.028, 2.3, 5, { color: C.cedarLight, id: ID.WOOD, pos: [0.22, 0.34, 0.15], rot: [Math.PI * 0.5, 0.14, 0], solid: false });
  box(bk, 0.16, 0.03, 0.58, { color: C.cedarLight, id: ID.WOOD, pos: [0.38, 0.34, 1.25], rot: [0, 0.14, 0], solid: false });
  mergePlaced(target, bk, { x: bx, y: by, z: bz, rot: 0.18 });
  // Mooring rope from pier post to boat bow
  addPostBetween(target, [px + 0.76, deckTop + 0.26, 19.6], [bx - 0.15, by + 0.32, bz + 1.55], 0.026, { color: C.rope, id: ID.WOOD, solid: false }, 4);

  // Buckets on deck
  cyl(target, 0.16, 0.14, 0.28, 7, { color: C.cedar, id: ID.WOOD, pos: [px + 0.45, deckTop + 0.14, 18.4], solid: false });
  cyl(target, 0.14, 0.14, 0.03, 7, { color: C.water, id: ID.WATER, pos: [px + 0.45, deckTop + 0.25, 18.4], solid: false });
  cyl(target, 0.15, 0.13, 0.24, 7, { color: C.cedarLight, id: ID.WOOD, pos: [px + 0.38, deckTop + 0.12, 18.88], solid: false });
  add(target, new THREE.ConeGeometry(0.06, 0.18, 4), { color: C.fishSilver, id: ID.FISH, pos: [px + 0.4, deckTop + 0.3, 18.88], rot: [0.35, 0, -0.3], solid: false });

  // Fishing rods leaning against post at z = 19.6
  for (let i = 0; i < 2; i++) {
    const ox = -0.62 + i * 0.14;
    addPostBetween(
      target,
      [px + ox, deckTop + 0.02, 20.4 + i * 0.25],
      [px + ox - 0.12, deckTop + 2.35 + i * 0.25, 18.6 - i * 0.2],
      0.028, { color: C.bamboo, id: ID.WOOD, solid: false }, 5,
    );
  }

  // Drying fishing net on wooden rack on shore beside pier
  const nx = px - 2.1, nz = 22.8, ny = groundY(nx, nz);
  for (const dx of [-0.95, 0.95]) {
    cyl(target, 0.055, 0.065, 2.25, 6, { color: C.timber, id: ID.WOOD, pos: [nx + dx, ny + 1.1, nz], solid: false });
  }
  cyl(target, 0.045, 0.045, 2.2, 5, { color: C.bamboo, id: ID.WOOD, pos: [nx, ny + 2.1, nz], rot: [0, 0, Math.PI * 0.5], solid: false });
  for (let i = 0; i < 6; i++) {
    add(target, new THREE.BoxGeometry(0.28, 1.35, 0.03, 1, 4, 1), {
      color: i % 2 ? C.rope : C.strawWorn, id: ID.WOOD, pos: [nx - 0.78 + i * 0.31, ny + 1.38, nz], solid: false,
      sway: (_x, vy) => 0.26 * clamp((ny + 2.08 - vy) / 1.35),
    });
  }
  addSteppingStones(target, [[px, 24.0, 1.1], [px + 0.1, 24.7, 0.95]]);
}

// ============================================================
// SPECIAL SMALL LANDMARKS: well, street shrine, stone trough, rope swing
// ============================================================

function buildWell(target, lights) {
  const x = -15, z = 45, y0 = groundY(x, z);
  // Stone curb ring & dark water
  cyl(target, 0.88, 0.94, 0.78, 12, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.39, z], solid: true });
  cyl(target, 0.68, 0.68, 0.06, 10, { color: C.water, id: ID.WATER, pos: [x, y0 + 0.7, z], solid: false });
  for (const sx of [-0.88, 0.88]) {
    box(target, 0.14, 2.05, 0.14, { color: C.timber, id: ID.WOOD, pos: [x + sx, y0 + 1.35, z], solid: true });
  }
  // Curved roof over well
  add(target, curvedRoof(2.5, 2.1, 0.75, 0.2, 6), { color: C.roof, id: ID.ROOF, pos: [x, y0 + 2.38, z], solid: false });
  // Windlass roller, handle, rope, hanging bucket
  cyl(target, 0.08, 0.08, 1.76, 7, { color: C.cedar, id: ID.WOOD, pos: [x, y0 + 1.75, z], rot: [0, 0, Math.PI * 0.5], solid: false });
  cyl(target, 0.018, 0.018, 0.95, 4, { color: C.rope, id: ID.WOOD, pos: [x, y0 + 1.25, z], solid: false });
  cyl(target, 0.15, 0.12, 0.26, 7, { color: C.cedarLight, id: ID.WOOD, pos: [x, y0 + 0.92, z], solid: false });
  addHangingLantern(target, x + 0.88, y0 + 1.85, z + 0.24, 0.14, 0.82, 0.22);
  addWaterBarrel(target, x + 1.35, y0, z - 0.55, 0.28, 0.56);
  addSteppingStones(target, [[x + 1.35, z + 0.45, 0.9], [x + 2.1, z + 0.25, 0.95], [x + 2.8, z - 0.1, 0.85]]);
  lights.push({ x: x + 0.88, y: y0 + 1.85, z: z + 0.24, strength: 0.55 });
}

function buildStreetShrine(target, lights) {
  const x = 5.9, z = 47.8, y0 = groundY(x, z);
  // Stone pedestal
  box(target, 1.15, 0.32, 1.05, { color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 0.16, z], solid: false });
  box(target, 0.92, 0.46, 0.85, { color: C.stone, id: ID.STONE, pos: [x, y0 + 0.55, z], solid: true });
  // Miniature wooden shrine box (hokora) facing west (-x)
  box(target, 0.56, 0.68, 0.62, { color: C.timberWarm, id: ID.WOOD, pos: [x + 0.08, y0 + 1.12, z], solid: true });
  add(target, curvedRoof(0.95, 1.05, 0.34, 0.1, 4), { color: C.roofDark, id: ID.ROOF, pos: [x + 0.08, y0 + 1.46, z], solid: false });
  // Tiny vermilion arch frame & shide
  for (const dz of [-0.36, 0.36]) {
    cyl(target, 0.032, 0.036, 0.88, 5, { color: C.vermilion, id: ID.WOOD, pos: [x - 0.38, y0 + 1.16, z + dz], solid: false });
  }
  box(target, 0.08, 0.07, 0.96, { color: C.vermilionLit, id: ID.WOOD, pos: [x - 0.38, y0 + 1.62, z], solid: false });
  for (const dz of [-0.18, 0, 0.18]) {
    box(target, 0.02, 0.14, 0.06, { color: C.clothWhite, id: ID.WOOD, pos: [x - 0.38, y0 + 1.46, z + dz], solid: false });
  }
  // Offerings: two sake flasks & persimmons
  cyl(target, 0.035, 0.05, 0.16, 6, { color: C.clothWhite, id: ID.STONE, pos: [x - 0.24, y0 + 0.86, z - 0.18], solid: false });
  cyl(target, 0.035, 0.05, 0.16, 6, { color: C.clothWhite, id: ID.STONE, pos: [x - 0.24, y0 + 0.86, z + 0.18], solid: false });
  add(target, new THREE.SphereGeometry(0.065, 6, 4), { color: C.persimmon, id: ID.WOOD, pos: [x - 0.26, y0 + 0.84, z], solid: false });
  // Small glowing paper lantern
  addHangingLantern(target, x - 0.38, y0 + 1.24, z, 0.11, 0.88, 0.12);
  lights.push({ x: x - 0.38, y: y0 + 1.24, z, strength: 0.6 });
}

function buildStoneTrough(target, x, z) {
  const y0 = groundY(x, z);
  // Hollowed mossy stone basin (tsukubai)
  box(target, 1.05, 0.56, 0.72, { color: C.stoneMoss, id: ID.STONE, pos: [x, y0 + 0.28, z], solid: true });
  box(target, 0.82, 0.06, 0.48, { color: C.water, id: ID.WATER, pos: [x, y0 + 0.56, z], solid: false });
  // Bamboo water spout & running stream
  cyl(target, 0.04, 0.045, 0.88, 5, { color: C.bambooGreen, id: ID.WOOD, pos: [x - 0.58, y0 + 0.44, z], solid: false });
  cyl(target, 0.036, 0.036, 0.68, 5, { color: C.bambooGreen, id: ID.WOOD, pos: [x - 0.32, y0 + 0.86, z], rot: [0, 0, Math.PI * 0.44], solid: false });
  cyl(target, 0.022, 0.032, 0.28, 5, { color: C.waterLight, id: ID.WATER, pos: [x - 0.02, y0 + 0.7, z], solid: false });
  // Ladle resting on rim
  cyl(target, 0.045, 0.042, 0.08, 6, { color: C.cedarLight, id: ID.WOOD, pos: [x + 0.22, y0 + 0.6, z + 0.18], solid: false });
  cyl(target, 0.014, 0.014, 0.52, 4, { color: C.bamboo, id: ID.WOOD, pos: [x + 0.02, y0 + 0.6, z + 0.18], rot: [0, 0, Math.PI * 0.5], solid: false });
}

function buildRopeSwing(target, x, z) {
  const y0 = groundY(x, z);
  // Sturdy wooden A-frame swing
  for (const sx of [-1.25, 1.25]) {
    addPostBetween(target, [x + sx, y0 - 0.05, z - 0.78], [x + sx, y0 + 3.05, z], 0.12, { color: C.timber, id: ID.WOOD, solid: true }, 6);
    addPostBetween(target, [x + sx, y0 - 0.05, z + 0.78], [x + sx, y0 + 3.05, z], 0.12, { color: C.timber, id: ID.WOOD, solid: true }, 6);
  }
  cyl(target, 0.08, 0.08, 2.95, 7, { color: C.timberWarm, id: ID.WOOD, pos: [x, y0 + 3.05, z], rot: [0, 0, Math.PI * 0.5], solid: false });
  // Swaying ropes & plank seat
  for (const rx of [-0.36, 0.36]) {
    add(target, new THREE.CylinderGeometry(0.02, 0.02, 2.32, 4), {
      color: C.rope, id: ID.WOOD, pos: [x + rx, y0 + 1.88, z], solid: false,
      sway: (_vx, vy) => 0.2 * clamp((y0 + 3.0 - vy) / 2.32),
    });
  }
  box(target, 0.92, 0.07, 0.32, { color: C.cedar, id: ID.WOOD, pos: [x, y0 + 0.72, z], solid: false, sway: () => 0.2 });
}

// ============================================================
// SMALL PROPS (>= 160 pieces carefully placed outside lane & roads)
// ============================================================

function populateProps(blocks, lights) {
  const [nw, ne, midE, sw, se, farm, camp] = blocks;
  const rand = rng(4242);
  const place = (block, x, z, fn) => {
    if (inLane(x, z, 0.15)) return;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    fn(block, x, groundY(x, z), z);
  };

  // --- Laundry lines between houses (with sway) ---
  addLaundryLine(nw, -11.4, 33.4, -5.2, 33.4, STREET.y + 2.35, 101, true);
  addLaundryLine(nw, -11.8, 44.3, -7.2, 44.3, STREET.y + 2.42, 102, true);
  addLaundryLine(sw, -13.6, 67.4, -10.2, 67.4, STREET.y + 2.45, 103, true);
  addLaundryLine(midE, 10.2, 48.2, 14.5, 48.2, STREET.y + 2.38, 104, true);
  addLaundryLine(midE, 10.2, 60.2, 14.5, 60.2, STREET.y + 2.35, 105, true);
  addLaundryLine(farm, 16.5, 97.6, 21.8, 97.6, groundY(19, 97.6) + 2.1, 106, true);

  // --- Street paper lanterns on poles every ~9 m on BOTH sides (x=-3.6 & x=5.6) ---
  const westPoleZs = [31.5, 40.5, 49.5, 58.5, 66.8, 74.5];
  westPoleZs.forEach((pz, i) => {
    const blk = pz < 46 ? nw : sw;
    addLanternPole(blk, -3.6, pz, lights, i === 2, 0.6); // light at (-3.6, 49.5)
  });
  const eastPoleZs = [31.5, 40.5, 49.5, 58.5, 67.5, 74.5];
  eastPoleZs.forEach((pz, i) => {
    const blk = pz < 35 ? ne : pz < 62 ? midE : se;
    addLanternPole(blk, 5.6, pz, lights, i === 3, 0.6); // light at (5.6, 58.5)
  });

  // --- Special landmarks ---
  buildWell(nw, lights);
  buildStreetShrine(midE, lights);
  buildStoneTrough(nw, -6.0, 32.8);
  buildRopeSwing(farm, 9.6, 82.8);

  // --- Low plaster wall for cat #2 to walk along (near sake brewery at x=15.6, z=59.2..64.2, top y=1.65+groundY) ---
  const cwX = 15.6, cwZ0 = 59.2, cwZ1 = 64.2;
  const cwY = groundY(cwX, (cwZ0 + cwZ1) * 0.5);
  box(midE, 0.36, 0.42, cwZ1 - cwZ0, { color: C.stoneDark, id: ID.STONE, pos: [cwX, cwY + 0.21, (cwZ0 + cwZ1) * 0.5], solid: true });
  box(midE, 0.28, 1.05, cwZ1 - cwZ0, { color: C.plaster, id: ID.WOOD, pos: [cwX, cwY + 0.945, (cwZ0 + cwZ1) * 0.5], solid: true });
  box(midE, 0.48, 0.16, cwZ1 - cwZ0 + 0.16, { color: C.roofDark, id: ID.ROOF, pos: [cwX, cwY + 1.55, (cwZ0 + cwZ1) * 0.5], solid: false });

  // --- Bamboo fences & small gates between houses ---
  addBambooFence(nw, -13.6, 24.4, -13.6, 32.6, groundY(-13.6, 28), 1.32, false);
  addBambooFence(nw, -13.6, 32.6, -7.2, 32.6, groundY(-10, 32.6), 1.28, true);
  addBambooFence(ne, 15.6, 24.0, 15.6, 31.8, groundY(15.6, 28), 1.3, false);
  addBambooFence(midE, 16.0, 59.2, 21.8, 59.2, groundY(19, 59.2), 1.24, true);
  addBambooFence(sw, -12.2, 68.0, -12.2, 74.5, groundY(-12.2, 71), 1.28, false);
  addBambooFence(se, 10.6, 70.8, 10.6, 75.2, groundY(10.6, 73), 1.22, false);
  addBambooFence(farm, 19.8, 88.2, 19.8, 96.4, groundY(19.8, 92), 1.28, false);

  // --- Low hedges ---
  addHedge(nw, -5.8, 25.0, -5.8, 26.8, groundY(-5.8, 26), 201);
  addHedge(nw, -12.6, 43.2, -9.2, 43.2, groundY(-11, 43.2), 202);
  addHedge(ne, 14.8, 23.6, 11.2, 23.6, groundY(13, 23.6), 203);
  addHedge(midE, 16.0, 49.4, 22.0, 49.4, groundY(19, 49.4), 204);
  addHedge(sw, -11.4, 74.6, -6.2, 74.6, groundY(-8.8, 74.6), 205);
  addHedge(se, 11.2, 74.8, 13.8, 74.8, groundY(12.5, 74.8), 206);
  addHedge(farm, 12.0, 97.6, 14.0, 97.6, groundY(13, 97.6), 207);

  // --- Hand-written clusters around each house & gap ---
  // Bath house surroundings (NW)
  place(nw, -6.1, 25.4, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.34, 0.66));
  place(nw, -6.1, 30.8, (b, x, y, z) => addBenchWithTea(b, x, y, z, Math.PI / 2, true, C.cedar));
  place(nw, -13.9, 26.5, (b, x, y, z) => addFirewood(b, x, y, z, 4, 5, Math.PI / 2));
  place(nw, -13.9, 28.4, (b, x, y, z) => addFirewood(b, x, y, z, 3, 4, Math.PI / 2));
  place(nw, -5.8, 31.8, (b, x, y, z) => addPottedPine(b, x, y, z, 1.15));
  place(nw, -6.2, 26.6, (b, x, y, z) => addUmbrella(b, x, y, z, false, C.indigo, 0.4));
  place(nw, -6.2, 29.4, (b, x, y, z) => addBroom(b, x, y, z, 0.18, -0.3));
  place(nw, -5.9, 24.7, (b, x, y, z) => addClayJar(b, x, y, z, 0.22, 0.42, C.cupTeal));
  place(nw, -6.3, 24.2, (b, x, y, z) => addClayJar(b, x, y, z, 0.17, 0.32, C.cupClay));
  place(nw, -9.2, 32.0, (b, x, y, z) => addCrate(b, x, y, z, 0.56, 0.42, 0.48, 0.1, true));
  place(nw, -8.5, 32.1, (b, x, y, z) => addBasket(b, x, y, z, 0.22, 0.2, 'persimmon', 401));
  place(nw, -12.2, 31.8, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.3, 0.58));
  place(nw, -11.5, 45.2, (b, x, y, z) => addBenchWithTea(b, x, y, z, 0, true, C.timberWarm));
  place(nw, -13.2, 43.8, (b, x, y, z) => addClayJar(b, x, y, z, 0.24, 0.46, C.cupClay));
  place(nw, -12.6, 46.2, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerPink, 1.1));
  addSteppingStones(nw, [[-5.7, 28.0, 1.1], [-4.9, 28.0, 1.0], [-4.1, 28.0, 0.95]]);

  // Inn surroundings (NE)
  place(ne, 7.6, 25.0, (b, x, y, z) => addPottedPine(b, x, y, z, 1.25));
  place(ne, 7.6, 30.0, (b, x, y, z) => addPottedPine(b, x, y, z, 1.25));
  place(ne, 7.2, 26.1, (b, x, y, z) => addBenchWithTea(b, x, y, z, -Math.PI / 2, true, C.vermilionLit));
  place(ne, 7.4, 28.9, (b, x, y, z) => addUmbrella(b, x, y, z, true, C.vermilion, 0.1));
  place(ne, 7.2, 24.4, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.32, 0.62));
  place(ne, 15.2, 29.8, (b, x, y, z) => addLadder(b, x, y, z, 3.8, 0.22, Math.PI / 2));
  place(ne, 14.4, 31.8, (b, x, y, z) => addFirewood(b, x, y, z, 3, 5, 0));
  place(ne, 7.5, 31.0, (b, x, y, z) => addClayJar(b, x, y, z, 0.22, 0.4, C.cupTeal));
  place(ne, 7.8, 31.4, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerWhite, 1.05));
  place(ne, 6.4, 27.5, (b, x, y, z) => addSandals(b, x, y, z, Math.PI / 2));
  place(ne, 10.6, 31.6, (b, x, y, z) => addCrate(b, x, y, z, 0.56, 0.4, 0.46, 0.08, false));
  place(ne, 11.4, 31.6, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, 0.1));
  addSteppingStones(ne, [[7.0, 27.5, 1.1], [6.2, 27.5, 1.0], [5.6, 27.5, 0.9]]);

  // Sake brewery & mid-east surroundings
  place(midE, 14.9, 51.8, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, 0.15));
  place(midE, 14.9, 52.5, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, -0.05));
  place(midE, 14.9, 52.15, (b, x, y, z) => addRiceSack(b, x, y + 0.57, z, 0.04));
  place(midE, 15.1, 56.8, (b, x, y, z) => addBarrel(b, x, y, z, 0.3, 0.62, [0, 0, 0], true, true));
  place(midE, 15.1, 57.5, (b, x, y, z) => addBarrel(b, x, y, z, 0.28, 0.58, [0, 0, 0], true, false));
  place(midE, 18.8, 59.0, (b, x, y, z) => addLadder(b, x, y, z, 3.6, 0.24, Math.PI));
  place(midE, 22.8, 53.0, (b, x, y, z) => addFirewood(b, x, y, z, 3, 4, Math.PI / 2));
  place(midE, 13.6, 52.8, (b, x, y, z) => addBenchWithTea(b, x, y, z, -Math.PI / 2, true, C.timberWarm));
  place(midE, 11.4, 59.0, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerGold, 1.1));
  place(midE, 10.8, 49.0, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.34, 0.66));
  place(midE, 12.0, 49.0, (b, x, y, z) => addClayJar(b, x, y, z, 0.2, 0.38, C.cupClay));
  place(midE, 12.5, 49.2, (b, x, y, z) => addBroom(b, x, y, z, -0.2, 0.3));
  addSteppingStones(midE, [[14.2, 54.5, 1.0], [13.2, 54.5, 0.95], [12.3, 54.5, 0.9], [11.5, 54.5, 0.9]]);

  // Fishmonger surroundings (SW)
  place(sw, -5.6, 68.8, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.32, 0.6));
  place(sw, -5.6, 73.2, (b, x, y, z) => addCrate(b, x, y, z, 0.56, 0.38, 0.48, -0.15, true));
  place(sw, -5.6, 72.5, (b, x, y, z) => addBasket(b, x, y, z, 0.24, 0.2, 'mixed', 402));
  place(sw, -11.4, 69.5, (b, x, y, z) => addFirewood(b, x, y, z, 3, 4, Math.PI / 2));
  place(sw, -11.4, 72.2, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.3, 0.58));
  place(sw, -6.2, 74.0, (b, x, y, z) => addBroom(b, x, y, z, 0.22, -0.4));
  place(sw, -6.6, 68.2, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerPink, 1.0));
  place(sw, -5.5, 70.1, (b, x, y, z) => addUmbrella(b, x, y, z, false, C.teal, -0.25));
  place(sw, -8.5, 67.2, (b, x, y, z) => addClayJar(b, x, y, z, 0.2, 0.36, C.cupTeal));
  place(sw, -10.2, 67.2, (b, x, y, z) => addBenchWithTea(b, x, y, z, 0, true, C.cedar));
  addSteppingStones(sw, [[-5.0, 71.0, 1.0], [-4.2, 71.0, 0.95]]);

  // Vegetable stand surroundings (SE)
  place(se, 6.6, 71.2, (b, x, y, z) => addBasket(b, x, y, z, 0.26, 0.24, 'persimmon', 403));
  place(se, 6.5, 74.6, (b, x, y, z) => addBasket(b, x, y, z, 0.26, 0.24, 'cabbage', 404));
  place(se, 10.0, 71.5, (b, x, y, z) => addCrate(b, x, y, z, 0.58, 0.42, 0.48, 0.14, true));
  place(se, 10.0, 72.3, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, 0.12));
  place(se, 10.0, 73.8, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.3, 0.56));
  place(se, 7.2, 75.0, (b, x, y, z) => addPottedPine(b, x, y, z, 0.95));
  place(se, 9.2, 75.0, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerGold, 1.0));
  place(se, 6.4, 72.8, (b, x, y, z) => addSandals(b, x, y, z, Math.PI / 2));
  place(se, 6.8, 70.6, (b, x, y, z) => addBroom(b, x, y, z, -0.2, 0.25));
  addSteppingStones(se, [[6.0, 73.0, 0.95], [5.6, 73.0, 0.9]]);

  // Farmhouse surroundings (outside gate)
  place(farm, 11.2, 91.8, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.34, 0.64));
  place(farm, 11.4, 89.2, (b, x, y, z) => addBasket(b, x, y, z, 0.25, 0.22, 'radish', 405));
  place(farm, 11.0, 90.0, (b, x, y, z) => addBasket(b, x, y, z, 0.24, 0.2, 'carrot', 406));
  place(farm, 13.8, 96.4, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, 0.2));
  place(farm, 14.5, 96.4, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, -0.1));
  place(farm, 14.15, 96.4, (b, x, y, z) => addRiceSack(b, x, y + 0.57, z, 0.05));
  place(farm, 17.5, 86.2, (b, x, y, z) => addBenchWithTea(b, x, y, z, -0.35, true, C.timberWarm));
  place(farm, 11.5, 92.8, (b, x, y, z) => addClayJar(b, x, y, z, 0.22, 0.42, C.cupClay));
  place(farm, 11.9, 93.4, (b, x, y, z) => addClayJar(b, x, y, z, 0.17, 0.32, C.cupTeal));
  place(farm, 10.6, 86.4, (b, x, y, z) => addPottedFlowers(b, x, y, z, C.flowerWhite, 1.1));
  place(farm, 11.4, 94.8, (b, x, y, z) => addBroom(b, x, y, z, 0.2, -0.2));
  place(farm, 12.2, 87.2, (b, x, y, z) => addUmbrella(b, x, y, z, false, C.clothOchre, 0.5));
  addSteppingStones(farm, [[11.0, 92.0, 1.1], [10.0, 91.6, 1.0], [9.0, 91.3, 0.95], [8.0, 91.2, 0.9], [7.0, 91.1, 0.9], [6.0, 91.0, 0.9]]);

  // Camp surroundings
  place(camp, -15.4, 88.2, (b, x, y, z) => addCrate(b, x, y, z, 0.52, 0.38, 0.44, 0.4, false));
  place(camp, -15.9, 89.0, (b, x, y, z) => addWaterBarrel(b, x, y, z, 0.3, 0.58));
  place(camp, -10.8, 88.5, (b, x, y, z) => addFirewood(b, x, y, z, 3, 4, 0.5));
  place(camp, -11.6, 93.6, (b, x, y, z) => addBasket(b, x, y, z, 0.24, 0.22, 'mixed', 407));
  place(camp, -14.2, 86.6, (b, x, y, z) => addClayJar(b, x, y, z, 0.2, 0.36, C.cupClay));
  place(camp, -13.6, 86.2, (b, x, y, z) => addClayJar(b, x, y, z, 0.16, 0.3, C.cupTeal));
  place(camp, -16.8, 92.2, (b, x, y, z) => addRiceSack(b, x, y + 0.21, z, 0.3));
  place(camp, -8.5, 92.8, (b, x, y, z) => addBenchWithTea(b, x, y, z, -0.8, false, C.timberWarm));

  // --- Seeded scatter along zone margins so total pieces > 220 ---
  const zones = [
    { block: nw, x0: -15.5, x1: -4.2, z0: 24.5, z1: 45.5, count: 22 },
    { block: ne, x0: 6.2, x1: 15.8, z0: 23.5, z1: 32.0, count: 16 },
    { block: midE, x0: 6.2, x1: 23.0, z0: 48.0, z1: 63.0, count: 24 },
    { block: sw, x0: -13.0, x1: -4.2, z0: 66.5, z1: 75.5, count: 18 },
    { block: se, x0: 6.2, x1: 13.5, z0: 70.5, z1: 75.5, count: 14 },
    { block: farm, x0: 7.0, x1: 22.0, z0: 81.5, z1: 98.0, count: 26 },
    { block: camp, x0: -19.5, x1: -6.2, z0: 83.0, z1: 97.0, count: 22 },
  ];
  const fills = ['persimmon', 'cabbage', 'radish', 'carrot', 'eggplant', 'tomato', 'mixed'];
  const flowerCols = [C.flowerPink, C.flowerGold, C.flowerWhite];

  for (const zn of zones) {
    let placed = 0;
    let tries = 0;
    while (placed < zn.count && tries < zn.count * 6) {
      tries++;
      const x = zn.x0 + rand() * (zn.x1 - zn.x0);
      const z = zn.z0 + rand() * (zn.z1 - zn.z0);
      if (inLane(x, z, 0.35)) continue;
      if (!clearOfRoads(x, z, 2.2)) continue;
      const y = groundY(x, z);
      const pick = rand();
      if (pick < 0.16) {
        addClayJar(zn.block, x, y, z, 0.14 + rand() * 0.08, 0.24 + rand() * 0.16, rand() < 0.5 ? C.cupClay : C.cupTeal);
      } else if (pick < 0.30) {
        addBasket(zn.block, x, y, z, 0.18 + rand() * 0.07, 0.16 + rand() * 0.08, fills[Math.floor(rand() * fills.length)], Math.floor(rand() * 9999));
      } else if (pick < 0.44) {
        addPottedFlowers(zn.block, x, y, z, flowerCols[Math.floor(rand() * flowerCols.length)], 0.85 + rand() * 0.35);
      } else if (pick < 0.56) {
        addPottedPine(zn.block, x, y, z, 0.78 + rand() * 0.4);
      } else if (pick < 0.68) {
        addCrate(zn.block, x, y, z, 0.38 + rand() * 0.18, 0.26 + rand() * 0.14, 0.34 + rand() * 0.16, rand() * Math.PI, false);
      } else if (pick < 0.78) {
        addRiceSack(zn.block, x, y + 0.21, z, rand() * Math.PI);
      } else if (pick < 0.88) {
        addSteppingStones(zn.block, [[x, z, 0.75 + rand() * 0.4]], 0.28, y);
      } else {
        addFirewood(zn.block, x, y, z, 2, 3, rand() * Math.PI);
      }
      placed++;
    }
  }
}

// ============================================================
// MOVING LIFE: 5 chickens, 3 cats, 6 dragonflies
// ============================================================

function createMovingLife() {
  const moving = new THREE.Group();
  moving.name = 'townMoving';
  const rand = rng(8888);

  // --- 5 chickens pecking near (12, 88) ---
  const chickens = [];
  const chickenCols = [C.chickenWhite, C.chickenBrown, C.chickenBuff, C.chickenWhite, C.chickenBrown];
  for (let i = 0; i < 5; i++) {
    const root = new THREE.Group();
    const homeX = 12 + (i - 2) * 0.95 + (rand() - 0.5) * 0.4;
    const homeZ = 88 + (rand() - 0.5) * 1.8;
    root.position.set(homeX, groundY(homeX, homeZ), homeZ);

    const bodyKit = new Kit();
    const col = chickenCols[i];
    add(bodyKit, new THREE.SphereGeometry(0.18, 6, 5), { color: col, id: ID.BODY, pos: [0, 0.24, 0], scale: [0.85, 0.9, 1.25], solid: false });
    add(bodyKit, new THREE.ConeGeometry(0.1, 0.16, 4), { color: col, id: ID.BODY, pos: [0, 0.3, -0.22], rot: [-0.85, 0, 0], solid: false });
    for (const sx of [-0.06, 0.06]) {
      cyl(bodyKit, 0.015, 0.015, 0.14, 4, { color: C.beak, id: ID.BODY, pos: [sx, 0.07, 0.01], solid: false });
    }
    const bodyMesh = buildSurfaceMesh(bodyKit);
    root.add(bodyMesh);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.3, 0.14);
    const headKit = new Kit();
    add(headKit, new THREE.SphereGeometry(0.095, 6, 5), { color: col, id: ID.BODY, pos: [0, 0.08, 0.04], solid: false });
    add(headKit, new THREE.ConeGeometry(0.032, 0.09, 4), { color: C.beak, id: ID.BODY, pos: [0, 0.07, 0.15], rot: [Math.PI * 0.5, 0, 0], solid: false });
    box(headKit, 0.03, 0.07, 0.09, { color: C.comb, id: ID.BODY, pos: [0, 0.18, 0.04], solid: false });
    headPivot.add(buildSurfaceMesh(headKit));
    root.add(headPivot);

    moving.add(root);
    chickens.push({
      root, headPivot, bodyMesh,
      homeX, homeZ,
      x: homeX, z: homeZ,
      yaw: rand() * Math.PI * 2,
      targetX: homeX, targetZ: homeZ,
      timer: rand() * 2,
      phase: rand() * Math.PI * 2,
      fleeing: false,
    });
  }

  // --- 3 cats ---
  function makeCatParts(coat, accent = null) {
    const bodyKit = new Kit();
    // Torso & legs
    add(bodyKit, new THREE.SphereGeometry(0.14, 6, 5), { color: coat, id: ID.BODY, pos: [0, 0.16, 0], scale: [0.85, 0.8, 1.55], solid: false });
    for (const [lx, lz] of [[-0.06, 0.11], [0.06, 0.11], [-0.06, -0.11], [0.06, -0.11]]) {
      cyl(bodyKit, 0.024, 0.02, 0.14, 5, { color: coat, id: ID.BODY, pos: [lx, 0.07, lz], solid: false });
    }
    if (accent) {
      add(bodyKit, new THREE.SphereGeometry(0.09, 5, 4), { color: accent, id: ID.BODY, pos: [0.04, 0.2, 0.04], scale: [0.9, 0.7, 1.0], solid: false });
    }
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.18, -0.2);
    const tailKit = new Kit();
    cyl(tailKit, 0.025, 0.032, 0.34, 5, { color: coat, id: ID.BODY, pos: [0, 0.14, -0.08], rot: [-0.55, 0, 0], solid: false });
    tailPivot.add(buildSurfaceMesh(tailKit));

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.24, 0.18);
    const headKit = new Kit();
    add(headKit, new THREE.SphereGeometry(0.1, 6, 5), { color: coat, id: ID.BODY, pos: [0, 0.04, 0.04], solid: false });
    for (const sx of [-0.06, 0.06]) {
      add(headKit, new THREE.ConeGeometry(0.035, 0.08, 4), { color: coat, id: ID.BODY, pos: [sx, 0.13, 0.04], solid: false });
    }
    headPivot.add(buildSurfaceMesh(headKit));

    const pawPivot = new THREE.Group();
    pawPivot.position.set(0.07, 0.14, 0.15);
    const pawKit = new Kit();
    cyl(pawKit, 0.028, 0.026, 0.16, 5, { color: accent || coat, id: ID.BODY, pos: [0, -0.05, 0.02], solid: false });
    pawPivot.add(buildSurfaceMesh(pawKit));

    return { body: buildSurfaceMesh(bodyKit), headPivot, tailPivot, pawPivot };
  }

  // Cat 1: asleep curled up on fishmonger lower front eave edge
  const cat1Root = new THREE.Group();
  const c1y = groundY(-8.3, 71) + 0.24 + 2.9 - 0.16;
  cat1Root.position.set(-5.3, c1y, 72.1);
  cat1Root.rotation.set(0, 0.35, -0.34);
  const c1Kit = new Kit();
  add(c1Kit, new THREE.SphereGeometry(0.16, 7, 5), { color: C.catGinger, id: ID.BODY, pos: [0, 0.09, 0], scale: [1.18, 0.58, 1.0], solid: false });
  add(c1Kit, new THREE.SphereGeometry(0.095, 6, 5), { color: C.catCream, id: ID.BODY, pos: [0.1, 0.1, 0.09], solid: false });
  for (const sx of [0.06, 0.14]) {
    add(c1Kit, new THREE.ConeGeometry(0.028, 0.065, 4), { color: C.catGinger, id: ID.BODY, pos: [sx, 0.18, 0.1], solid: false });
  }
  const cat1Body = buildSurfaceMesh(c1Kit);
  cat1Root.add(cat1Body);
  const c1Tail = new THREE.Group();
  c1Tail.position.set(-0.14, 0.07, -0.04);
  const c1tk = new Kit();
  cyl(c1tk, 0.025, 0.028, 0.24, 5, { color: C.catGinger, id: ID.BODY, pos: [-0.06, 0, 0.1], rot: [Math.PI * 0.5, 0, -0.45], solid: false });
  c1Tail.add(buildSurfaceMesh(c1tk));
  cat1Root.add(c1Tail);
  moving.add(cat1Root);

  // Cat 2: walking along top of the plaster garden wall at x=15.6, z=59.5..63.9
  const cat2Root = new THREE.Group();
  const c2BaseY = groundY(15.6, 61.7) + 1.63;
  cat2Root.position.set(15.6, c2BaseY, 61.7);
  const cat2 = makeCatParts(C.catDark, C.clothWhite);
  cat2Root.add(cat2.body, cat2.headPivot, cat2.tailPivot, cat2.pawPivot);
  moving.add(cat2Root);

  // Cat 3: sitting and washing on the bath-house side bench near (-6.1, 30.8), clear of tea tray
  const cat3Root = new THREE.Group();
  cat3Root.position.set(-6.1, groundY(-6.1, 30.8) + 0.46, 31.2);
  cat3Root.rotation.y = Math.PI * 0.45;
  const cat3 = makeCatParts(C.catCream, C.catGinger);
  cat3.body.rotation.x = -0.35;
  cat3.body.position.set(0, 0.05, -0.04);
  cat3.headPivot.position.set(0, 0.31, 0.08);
  cat3.pawPivot.position.set(0.06, 0.22, 0.1);
  cat3Root.add(cat3.body, cat3.headPivot, cat3.tailPivot, cat3.pawPivot);
  moving.add(cat3Root);

  // --- 6 dragonflies over the pond ---
  const dragonflies = [];
  const dfCols = [C.dfTeal, C.dfAmber, C.dfBlue, C.dfTeal, C.dfAmber, C.dfBlue];
  for (let i = 0; i < 6; i++) {
    const root = new THREE.Group();
    const bk = new Kit();
    cyl(bk, 0.014, 0.01, 0.28, 4, { color: dfCols[i], id: ID.BODY, pos: [0, 0, -0.04], rot: [Math.PI * 0.5, 0, 0], solid: false });
    add(bk, new THREE.SphereGeometry(0.026, 5, 4), { color: dfCols[i], id: ID.BODY, pos: [0, 0, 0.11], solid: false });
    root.add(buildSurfaceMesh(bk));

    const leftWing = new THREE.Group();
    const lwk = new Kit();
    box(lwk, 0.22, 0.008, 0.052, { color: C.dfWing, id: ID.BODY, pos: [-0.11, 0, 0.04], solid: false });
    box(lwk, 0.18, 0.008, 0.042, { color: C.dfWing, id: ID.BODY, pos: [-0.09, 0, -0.03], solid: false });
    leftWing.add(buildSurfaceMesh(lwk));

    const rightWing = new THREE.Group();
    const rwk = new Kit();
    box(rwk, 0.22, 0.008, 0.052, { color: C.dfWing, id: ID.BODY, pos: [0.11, 0, 0.04], solid: false });
    box(rwk, 0.18, 0.008, 0.042, { color: C.dfWing, id: ID.BODY, pos: [0.09, 0, -0.03], solid: false });
    rightWing.add(buildSurfaceMesh(rwk));

    root.add(leftWing, rightWing);
    moving.add(root);

    dragonflies.push({
      root, leftWing, rightWing,
      cx: POND.x + (rand() - 0.5) * 6.5,
      cz: POND.z + (rand() - 0.5) * 9.0,
      rx: 2.0 + rand() * 3.0,
      rz: 2.2 + rand() * 3.5,
      baseY: POND.level + 0.72 + rand() * 0.95,
      speed: 0.55 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
    });
  }

  let lastTime = null;
  function update(time = 0, hero = null) {
    const t = Number.isFinite(time) ? time : 0;
    const dt = lastTime === null ? 0.016 : clamp(t - lastTime, 0, 0.1);
    lastTime = t;

    // Update chickens
    const hasHero = hero && Number.isFinite(hero.x) && Number.isFinite(hero.z);
    for (const ch of chickens) {
      let speed = 0.55;
      ch.fleeing = false;
      if (hasHero) {
        const hx = ch.x - hero.x;
        const hz = ch.z - hero.z;
        const hd = Math.hypot(hx, hz);
        if (hd < 2.2 && hd > 1e-4) {
          ch.fleeing = true;
          speed = 2.6;
          ch.targetX = clamp(ch.x + (hx / hd) * 2.8, 9.2, 15.2);
          ch.targetZ = clamp(ch.z + (hz / hd) * 2.8, 85.4, 90.8);
        }
      }
      const dx = ch.targetX - ch.x;
      const dz = ch.targetZ - ch.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        const step = Math.min(dist, speed * dt);
        ch.x += (dx / dist) * step;
        ch.z += (dz / dist) * step;
        ch.yaw = Math.atan2(dx, dz);
        ch.headPivot.rotation.x = ch.fleeing ? -0.25 : Math.sin(t * 9 + ch.phase) * 0.22;
        ch.bodyMesh.position.y = Math.abs(Math.sin(t * (ch.fleeing ? 18 : 10) + ch.phase)) * 0.04;
      } else {
        ch.bodyMesh.position.y = 0;
        ch.headPivot.rotation.x = Math.max(0, Math.sin(t * 5.2 + ch.phase)) * 0.72;
        ch.timer -= dt;
        if (ch.timer <= 0) {
          const a = t * 1.3 + ch.phase;
          ch.targetX = clamp(ch.homeX + Math.cos(a) * 1.8, 9.4, 14.8);
          ch.targetZ = clamp(ch.homeZ + Math.sin(a * 1.3) * 1.8, 85.8, 90.4);
          ch.timer = 1.6 + Math.abs(Math.sin(ch.phase + t * 0.7)) * 2.2;
        }
      }
      ch.root.position.set(ch.x, groundY(ch.x, ch.z), ch.z);
      ch.root.rotation.y = ch.yaw;
    }

    // Cat 1: gentle breathing & tail tip twitch
    cat1Body.scale.set(1 + Math.sin(t * 1.9) * 0.03, 1 + Math.sin(t * 1.9) * 0.07, 1);
    c1Tail.rotation.y = Math.sin(t * 1.1) * 0.22;

    // Cat 2: paces back and forth along wall
    const pace = Math.sin(t * 0.42);
    const dir = Math.cos(t * 0.42);
    cat2Root.position.z = 61.7 + pace * 2.15;
    cat2Root.position.y = c2BaseY + Math.abs(Math.sin(t * 5.0)) * 0.015;
    cat2Root.rotation.y = dir >= 0 ? 0 : Math.PI;
    cat2.tailPivot.rotation.z = Math.sin(t * 2.4) * 0.35;
    cat2.headPivot.rotation.x = Math.sin(t * 1.7) * 0.08;

    // Cat 3: sitting and washing face with paw
    const wash = Math.max(0, Math.sin(t * 3.1));
    cat3.pawPivot.rotation.x = -0.35 - wash * 1.05;
    cat3.headPivot.rotation.z = Math.sin(t * 3.1) * 0.25;
    cat3.headPivot.rotation.x = 0.12 + wash * 0.18;
    cat3.tailPivot.rotation.y = Math.sin(t * 1.5) * 0.28;

    // Dragonflies: darting Lissajous paths & fast wingbeat
    for (const df of dragonflies) {
      const u = t * df.speed + df.phase;
      const nx = df.cx + Math.sin(u) * df.rx;
      const nz = df.cz + Math.sin(u * 2.0 + 0.6) * df.rz * 0.65;
      const ny = df.baseY + Math.sin(u * 2.7) * 0.24;
      const vx = Math.cos(u) * df.rx;
      const vz = Math.cos(u * 2.0 + 0.6) * df.rz * 1.3;
      df.root.position.set(nx, ny, nz);
      df.root.rotation.y = Math.atan2(vx, vz);
      const flap = Math.sin(t * 42 + df.phase) * 0.55;
      df.leftWing.rotation.z = flap;
      df.rightWing.rotation.z = -flap;
    }
  }

  update(0, null);
  return { moving, update };
}

// ============================================================
// PUBLIC EXPORTS: createTown & createFestival
// ============================================================

export function createTown() {
  const blocks = Array.from({ length: 8 }, () => new Kit());
  const lights = [];

  buildBathHouse(blocks[0], lights);
  buildInn(blocks[1], lights);
  buildSakeBrewery(blocks[2], lights);
  buildFishmonger(blocks[3], lights);
  buildVegetableStand(blocks[4], lights);
  buildFarmhouse(blocks[5], lights);
  buildCamp(blocks[6], lights);
  buildFishingPier(blocks[7], lights);

  populateProps(blocks, lights);

  const built = blocks.map(finalizeBlock).filter(Boolean);
  const { moving, update } = createMovingLife();

  return {
    blocks: built,
    lights: lights.slice(0, 14),
    moving,
    update,
  };
}

export function createFestival() {
  const group = new THREE.Group();
  group.name = 'festival';
  group.visible = false;

  const mainKit = new Kit();
  const swayGroup = new THREE.Group();
  const lights = [];

  // Helper for paper flowers (layered rosette clusters)
  const addPaperFlower = (kit, x, y, z, col = C.flowerPink, scale = 1) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(kit, new THREE.OctahedronGeometry(0.11 * scale, 0), {
        color: col, id: ID.LEAF,
        pos: [x + Math.cos(a) * 0.08 * scale, y + Math.sin(a) * 0.08 * scale, z],
        scale: [1, 1, 0.55], solid: false,
      });
    }
    add(kit, new THREE.SphereGeometry(0.055 * scale, 5, 4), { color: C.clothGold, id: ID.WOOD, pos: [x, y, z], solid: false });
  };

  // --- Drum tower (yagura) at (8.5, 22), 3 m high deck with big taiko drum ---
  const yx = 8.5, yz = 22, yy = groundY(yx, yz);
  const deckY = yy + 3.0;
  for (const sx of [-1.75, 1.75]) {
    for (const sz of [-1.75, 1.75]) {
      cyl(mainKit, 0.11, 0.13, 5.4, 7, { color: C.timber, id: ID.WOOD, pos: [yx + sx, yy + 2.7, yz + sz], solid: false });
    }
  }
  box(mainKit, 3.85, 0.2, 3.85, { color: C.timberWarm, id: ID.WOOD, pos: [yx, deckY, yz], solid: false });
  // Alternating red/white festival bunting cloth (kohaku-maku)
  for (let i = 0; i < 6; i++) {
    const off = -1.5 + i * 0.6;
    const col = i % 2 === 0 ? C.vermilionLit : C.clothWhite;
    box(mainKit, 0.58, 0.92, 0.04, { color: col, id: ID.WOOD, pos: [yx + off, deckY - 0.52, yz + 1.88], solid: false });
    box(mainKit, 0.58, 0.92, 0.04, { color: col, id: ID.WOOD, pos: [yx + off, deckY - 0.52, yz - 1.88], solid: false });
    box(mainKit, 0.04, 0.92, 0.58, { color: col, id: ID.WOOD, pos: [yx - 1.88, deckY - 0.52, yz + off], solid: false });
    box(mainKit, 0.04, 0.92, 0.58, { color: col, id: ID.WOOD, pos: [yx + 1.88, deckY - 0.52, yz + off], solid: false });
  }
  // Railings & paper flowers
  for (const s of [-1.85, 1.85]) {
    box(mainKit, 3.8, 0.09, 0.09, { color: C.vermilion, id: ID.WOOD, pos: [yx, deckY + 0.92, yz + s], solid: false });
    box(mainKit, 0.09, 0.09, 3.8, { color: C.vermilion, id: ID.WOOD, pos: [yx + s, deckY + 0.92, yz], solid: false });
    addPaperFlower(mainKit, yx + s * 0.72, deckY + 0.98, yz + 1.9, C.flowerPink, 1.15);
    addPaperFlower(mainKit, yx + s * 0.72, deckY + 0.98, yz - 1.9, C.flowerGold, 1.15);
  }
  // Tower roof canopy
  add(mainKit, curvedRoof(5.4, 5.4, 1.45, 0.38, 6), { color: C.roofDark, id: ID.ROOF, pos: [yx, yy + 5.35, yz], solid: false });
  // Wooden ladder to deck
  addLadder(mainKit, yx, yy, yz + 2.35, 3.25, -0.22, 0);
  // Big taiko drum on stand
  for (const sx of [-0.55, 0.55]) {
    box(mainKit, 0.14, 0.72, 0.95, { color: C.timber, id: ID.WOOD, pos: [yx + sx, deckY + 0.42, yz], solid: false });
  }
  cyl(mainKit, 0.76, 0.76, 1.08, 12, { color: C.vermilion, id: ID.WOOD, pos: [yx, deckY + 1.18, yz], rot: [Math.PI * 0.5, 0, 0], solid: false });
  for (const sz of [-0.56, 0.56]) {
    cyl(mainKit, 0.7, 0.7, 0.05, 12, { color: C.clothWhite, id: ID.WOOD, pos: [yx, deckY + 1.18, yz + sz], rot: [Math.PI * 0.5, 0, 0], solid: false });
  }
  for (const sx of [-0.25, 0.25]) {
    cyl(mainKit, 0.025, 0.025, 0.56, 5, { color: C.cedarLight, id: ID.WOOD, pos: [yx + sx, deckY + 1.95, yz + 0.28], rot: [0.4, 0, sx > 0 ? -0.3 : 0.3], solid: false });
  }
  // Tower lanterns
  for (const sx of [-1.8, 1.8]) {
    addHangingLantern(mainKit, yx + sx, yy + 4.45, yz + 1.9, 0.22, 0.9, 0.36, C.paperRed);
    lights.push({ x: yx + sx, y: yy + 4.45, z: yz + 1.9, strength: 0.85 });
  }

  // --- 5 strings of 9 lanterns across the street at z 36, 44, 52, 60, 68 at y ~4.6 ---
  const stringZs = [36, 44, 52, 60, 68];
  const streamerColors = [C.paperRed, C.clothGold, C.clothSakura, C.indigoLit, C.clothWhite];
  const lanternMeshes = [];

  stringZs.forEach((sz, row) => {
    const x0 = -4.2, x1 = 6.2;
    const yEnd = 5.15, sag = 0.35;
    const pt = (t) => [x0 + (x1 - x0) * t, yEnd - sag * Math.sin(t * Math.PI), sz];
    // Support poles
    for (const px of [x0, x1]) {
      const py = groundY(px, sz);
      cyl(mainKit, 0.06, 0.075, yEnd - py + 0.2, 6, { color: C.timber, id: ID.WOOD, pos: [px, py + (yEnd - py) * 0.5, sz], solid: false });
    }
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      addPostBetween(mainKit, pt(i / segs), pt((i + 1) / segs), 0.028, { color: C.rope, id: ID.WOOD, solid: false }, 4);
    }
    // 9 lanterns + swaying paper streamers
    const lKit = new Kit();
    for (let i = 1; i <= 9; i++) {
      const t = i / 10;
      const [lx, ly, lz] = pt(t);
      const col = i % 3 === 0 ? C.paperRed : i % 3 === 1 ? C.paperCream : C.paper;
      addHangingLantern(lKit, lx, ly - 0.22, lz, 0.19, 0.9, 0.1, col);
      // Swaying paper streamer between lanterns
      if (i < 9) {
        const sc = streamerColors[(i + row) % streamerColors.length];
        add(lKit, new THREE.BoxGeometry(0.11, 0.58, 0.02, 1, 4, 1), {
          color: sc, id: ID.WOOD, pos: [lx + 0.52, ly - 0.34, lz], solid: false,
          sway: (_vx, vy) => 0.48 * clamp((ly - 0.05 - vy) / 0.58),
        });
      }
    }
    const lm = buildSurfaceMesh(lKit);
    swayGroup.add(lm);
    lanternMeshes.push({ mesh: lm, phase: row * 1.1 });

    // 1 light at center lantern of each string
    lights.push({ x: 1.0, y: yEnd - sag - 0.22, z: sz, strength: 0.8 });
  });

  // --- 4 small food stalls (yatai) with awnings at x=5.4 and x=-3.6 around z=33 and z=57 ---
  const stallSpecs = [
    { x: -3.6, z: 33, rot: Math.PI / 2, col1: C.vermilionLit, col2: C.clothWhite, type: 'dango' },
    { x: 5.4, z: 33, rot: -Math.PI / 2, col1: C.indigoLit, col2: C.clothWhite, type: 'ramen' },
    { x: -3.6, z: 57, rot: Math.PI / 2, col1: C.clothGold, col2: C.vermilion, type: 'masks' },
    { x: 5.4, z: 57, rot: -Math.PI / 2, col1: C.teal, col2: C.clothWhite, type: 'goldfish' },
  ];
  for (const st of stallSpecs) {
    const sk = new Kit();
    const sy = groundY(st.x, st.z);
    // Stall frame
    for (const lx of [-1.25, 1.25]) {
      for (const lz of [-0.62, 0.62]) {
        cyl(sk, 0.055, 0.06, 2.32, 5, { color: C.timber, id: ID.WOOD, pos: [lx, 1.16, lz], solid: false });
      }
    }
    box(sk, 2.55, 0.82, 0.92, { color: C.timberWarm, id: ID.WOOD, pos: [0, 0.41, 0.12], solid: false });
    box(sk, 2.68, 0.08, 1.08, { color: C.cedarLight, id: ID.WOOD, pos: [0, 0.85, 0.16], solid: false });
    // Striped sloping awning + noren + paper flowers
    for (let i = 0; i < 5; i++) {
      box(sk, 0.56, 0.06, 1.85, {
        color: i % 2 === 0 ? st.col1 : st.col2, id: ID.WOOD,
        pos: [-1.12 + i * 0.56, 2.26, 0.08], rot: [0.22, 0, 0], solid: false,
      });
    }
    addNoren(sk, 0, 2.02, 0.72, 2.3, 0.36, 4, st.col1, st.col2);
    addPaperFlower(sk, -1.18, 2.16, 0.96, C.flowerPink, 0.85);
    addPaperFlower(sk, 1.18, 2.16, 0.96, C.flowerGold, 0.85);
    // Stall goods
    if (st.type === 'goldfish') {
      box(sk, 1.85, 0.12, 0.72, { color: C.waterLight, id: ID.WATER, pos: [0, 0.95, 0.16], solid: false });
      for (let i = 0; i < 5; i++) {
        add(sk, new THREE.SphereGeometry(0.04, 5, 4), { color: C.paperRed, id: ID.FISH, pos: [-0.6 + i * 0.3, 1.02, 0.1 + (i % 2) * 0.18], solid: false });
      }
    } else if (st.type === 'masks') {
      for (let i = 0; i < 5; i++) {
        add(sk, new THREE.SphereGeometry(0.11, 6, 5), {
          color: i % 2 === 0 ? C.clothWhite : C.vermilionLit, id: ID.WOOD,
          pos: [-0.85 + i * 0.42, 1.56, -0.45], scale: [1, 1.18, 0.45], solid: false,
        });
      }
    } else {
      for (let i = 0; i < 4; i++) {
        cyl(sk, 0.11, 0.075, 0.12, 7, { color: i % 2 === 0 ? C.clothWhite : C.vermilion, id: ID.STONE, pos: [-0.75 + i * 0.5, 0.95, 0.15], solid: false });
      }
    }
    addHangingLantern(sk, 0, 1.62, 0.88, 0.17, 0.9, 0.24, C.paper);
    mergePlaced(mainKit, sk, { x: st.x, y: sy, z: st.z, rot: st.rot });
    lights.push({ ...localToWorld({ x: st.x, y: sy, z: st.z, rot: st.rot }, 0, 1.62, 0.88), strength: 0.7 });
  }

  group.add(buildSurfaceMesh(mainKit));
  group.add(swayGroup);

  function update(time = 0) {
    const t = Number.isFinite(time) ? time : 0;
    for (const lm of lanternMeshes) {
      lm.mesh.position.x = Math.sin(t * 1.15 + lm.phase) * 0.045;
      lm.mesh.rotation.z = Math.sin(t * 0.9 + lm.phase) * 0.008;
    }
  }

  return { group, lights: lights.slice(0, 14), update };
}
