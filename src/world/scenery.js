import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp, lerp } from '../kit.js';
import { surface } from '../surface.js';
import { PLACES, POND, height, n2 } from './terrain.js';
import { curvedRoof } from './shrines.js';

const C = {
  // Towers
  stoneBase: new THREE.Color('#736976'),
  stoneWarm: new THREE.Color('#84747e'),
  stoneCool: new THREE.Color('#5a5465'),
  stoneDark: new THREE.Color('#474252'),
  ochre: new THREE.Color('#a37d53'),
  ochreDeep: new THREE.Color('#866341'),
  moss: new THREE.Color('#566f3b'),
  mossTop: new THREE.Color('#6f8545'),
  pineBark: '#4d3a2e',
  pineDark: '#314729',
  pineMid: '#405a33',
  pineLight: '#506c3c',
  vine: '#3f5732',
  waterFall: '#d4ecfb',
  waterDrop: '#e0f4ff',
  toriiRed: '#a84733',
  roofDark: '#2f3842',

  // Terraces
  fieldStone: ['#706e67', '#827e74', '#5f5d57', '#6c6f5c'],
  bundEarth: '#695c46',
  pathEarth: '#7d6649',
  stepStone: '#86837a',
  terraceWater: '#86b4cf',
  straw: '#cfa854',
  strawDark: '#b38c3e',
  rope: '#6c5636',
  scarecrowCloth: '#485263',
  scarecrowHead: '#d8ceb6',
  riceBase: new THREE.Color('#c89234'),
  riceMid: new THREE.Color('#d9a441'),
  riceHigh: new THREE.Color('#f0c869'),

  // Mill
  millStone: '#7b7870',
  millStoneDark: '#626059',
  timberDark: '#3e2b20',
  timberWarm: '#654630',
  timberWet: '#423023',
  plaster: '#d5cab2',
  thatch: '#695338',
  ironDark: '#393d42',
  lanternGlow: '#ffc475',
  streamWater: '#a8d6f0',
};

function ensureGeometry(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function finalizeBounds(geo) {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function applyColorAttr(geo, colorFn, id, emissive = 0, sway = 0) {
  const g = ensureGeometry(geo);
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  const mats = new Float32Array(p.count * 3);
  const fixed = typeof colorFn === 'function' ? null : new THREE.Color(colorFn);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    (fixed ?? colorFn(x, y, z, nx, ny, nz)).toArray(colors, i * 3);
    mats.set([id, emissive, typeof sway === 'function' ? sway(x, y, z) : sway], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  return g;
}

function addPostBetween(kit, p0, p1, w, opts) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  if (len < 1e-4) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const mid = v0.add(v1).multiplyScalar(0.5);
  kit.add(new THREE.BoxGeometry(w, len, w), { ...opts, pos: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] });
}

function addStoneLantern(kit, x, y0, z, lights, strength = 1.1) {
  kit.add(new THREE.CylinderGeometry(0.36, 0.45, 0.30, 8), { color: C.millStoneDark, id: ID.STONE, pos: [x, y0 + 0.05, z] });
  kit.add(new THREE.CylinderGeometry(0.15, 0.19, 0.88, 8), { color: C.millStone, id: ID.STONE, pos: [x, y0 + 0.62, z] });
  kit.add(new THREE.CylinderGeometry(0.36, 0.23, 0.22, 8), { color: C.millStone, id: ID.STONE, pos: [x, y0 + 1.14, z] });
  for (const sx of [-0.15, 0.15]) {
    for (const sz of [-0.15, 0.15]) {
      kit.add(new THREE.BoxGeometry(0.11, 0.36, 0.11), { color: C.millStone, id: ID.STONE, pos: [x + sx, y0 + 1.41, z + sz] });
    }
  }
  kit.add(new THREE.BoxGeometry(0.19, 0.25, 0.19), { color: C.lanternGlow, id: ID.LIGHT, emissive: 1.0, pos: [x, y0 + 1.41, z], solid: false });
  kit.add(curvedRoof(1.06, 1.06, 0.34, 0.09, 4), { color: C.millStone, id: ID.STONE, pos: [x, y0 + 1.72, z] });
  kit.add(new THREE.CylinderGeometry(0.10, 0.14, 0.20, 8), { color: C.millStoneDark, id: ID.STONE, pos: [x, y0 + 2.12, z], solid: false });
  if (lights) lights.push({ x, y: y0 + 1.45, z, strength });
}

function addHangingLantern(kit, x, y, z, size = 0.34, emissive = 0.85) {
  kit.add(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6), { color: C.timberDark, id: ID.WOOD, pos: [x, y + size * 0.6 + 0.22, z], solid: false });
  kit.add(new THREE.BoxGeometry(size * 1.12, 0.09, size * 1.12), { color: C.timberDark, id: ID.WOOD, pos: [x, y + size * 0.64, z], solid: false });
  kit.add(new THREE.BoxGeometry(size, size * 1.25, size), { color: C.lanternGlow, id: ID.LIGHT, emissive, pos: [x, y, z], solid: false });
  kit.add(new THREE.BoxGeometry(size * 1.12, 0.09, size * 1.12), { color: C.timberDark, id: ID.WOOD, pos: [x, y - size * 0.64, z], solid: false });
}

// ---------------------------------------------------------------------------
// (1) STONE TOWERS (karst pillars)
// ---------------------------------------------------------------------------

// Crooked pine anchored at local y = 0 (kept small in local Y for surface.js wind sway).
function makePineVariant(seed) {
  const rand = rng(seed);
  const kit = new Kit();
  const leanX = (rand() - 0.35) * 1.2;
  const leanZ = (rand() - 0.5) * 0.9;
  const h = 2.6 + rand() * 1.0;
  const pts = [
    [0, -0.25, 0],
    [leanX * 0.25, h * 0.30, leanZ * 0.2],
    [leanX * 0.85, h * 0.62, leanZ * 0.65],
    [leanX * 0.55 + (rand() - 0.5) * 0.5, h, leanZ * 0.9],
  ];
  const radii = [0.24, 0.18, 0.13, 0.08];
  for (let i = 0; i < 3; i++) {
    const a = new THREE.Vector3(...pts[i]);
    const b = new THREE.Vector3(...pts[i + 1]);
    const dir = b.clone().sub(a);
    const len = dir.length();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    kit.add(new THREE.CylinderGeometry(radii[i + 1], radii[i], len + 0.12, 5), {
      color: C.pineBark, id: ID.TRUNK, pos: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z], solid: false,
    });
  }
  const padCount = 3 + (rand() > 0.4 ? 1 : 0);
  const padColors = [C.pineDark, C.pineMid, C.pineLight];
  for (let i = 0; i < padCount; i++) {
    const t = i / (padCount - 1);
    const anchor = pts[i === padCount - 1 ? 3 : Math.min(2, i + 1)];
    const px = anchor[0] + (i === padCount - 1 ? 0 : (rand() - 0.5) * 1.15);
    const py = anchor[1] + (i === padCount - 1 ? 0.1 : -0.1 + rand() * 0.35);
    const pz = anchor[2] + (i === padCount - 1 ? 0 : (rand() - 0.5) * 1.05);
    const rx = (i === padCount - 1 ? 1.25 : 0.95 + rand() * 0.55);
    const ry = 0.28 + rand() * 0.14;
    const rz = rx * (0.78 + rand() * 0.3);
    const padGeo = new THREE.ConeGeometry(1, 1, 7, 1);
    padGeo.scale(rx, ry, rz);
    kit.add(padGeo, {
      color: padColors[Math.min(2, Math.floor(t * 2.5 + rand() * 0.4))],
      id: ID.LEAF,
      pos: [px, py, pz],
      rot: [(rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.2],
      solid: false,
    });
  }
  return finalizeBounds(kit.build());
}

// Hanging vine strip anchored at local y = 0, drooping down to y = -1.0 (scaled per instance).
function makeVineGeometry() {
  const pos = [];
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const w0 = lerp(0.18, 0.05, t0);
    const w1 = lerp(0.18, 0.05, t1);
    const y0 = -t0;
    const y1 = -t1;
    const z0 = Math.sin(t0 * Math.PI) * 0.08;
    const z1 = Math.sin(t1 * Math.PI) * 0.08;
    pos.push(
      -w0, y0, z0, w0, y0, z0, w1, y1, z1,
      -w0, y0, z0, w1, y1, z1, -w1, y1, z1,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return finalizeBounds(applyColorAttr(g, C.vine, ID.LEAF, 0, 0.05));
}

function addSummitTorii(kit, x, topY, z, yaw) {
  const local = new Kit();
  const w = 4.6, h = 4.0;
  for (const s of [-1, 1]) {
    local.add(new THREE.CylinderGeometry(0.18, 0.24, h * 0.96, 7), { color: C.toriiRed, id: ID.WOOD, pos: [s * w * 0.34, h * 0.45, 0], rot: [0, 0, s * 0.06], solid: false });
  }
  local.add(new THREE.BoxGeometry(w * 0.86, 0.26, 0.22), { color: C.toriiRed, id: ID.WOOD, pos: [0, h * 0.72, 0], solid: false });
  local.add(new THREE.BoxGeometry(w * 1.06, 0.32, 0.32), { color: C.toriiRed, id: ID.WOOD, pos: [0, h * 0.92, 0], solid: false });
  local.add(new THREE.BoxGeometry(w * 1.12, 0.16, 0.38), { color: C.roofDark, id: ID.ROOF, pos: [0, h * 1.0, 0], solid: false });
  local.add(new THREE.BoxGeometry(0.45, 0.65, 0.26), { color: C.timberDark, id: ID.WOOD, pos: [0, h * 0.82, 0], solid: false });
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, topY - 0.15, z);
  kit.parts.push(local.build().applyMatrix4(m));
}

function addSummitShrine(kit, x, topY, z, yaw) {
  const local = new Kit();
  local.add(new THREE.BoxGeometry(2.8, 0.75, 2.5), { color: C.millStone, id: ID.STONE, pos: [0, 0.25, 0], solid: false });
  local.add(new THREE.BoxGeometry(2.0, 1.85, 1.8), { color: C.timberWarm, id: ID.WOOD, pos: [0, 1.55, 0], solid: false });
  local.add(new THREE.BoxGeometry(0.65, 0.95, 0.16), { color: C.lanternGlow, id: ID.LIGHT, emissive: 0.9, pos: [0, 1.45, 0.88], solid: false });
  local.add(curvedRoof(3.4, 3.1, 1.35, 0.38, 6), { color: C.roofDark, id: ID.ROOF, pos: [0, 2.48, 0], solid: false });
  local.add(new THREE.BoxGeometry(1.5, 0.22, 0.24), { color: C.toriiRed, id: ID.WOOD, pos: [0, 3.82, 0], solid: false });
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, topY - 0.2, z);
  kit.parts.push(local.build().applyMatrix4(m));
}

function addWaterfall(kit, wx, baseY, topY, wz, dirX, dirZ, rand) {
  const lipY = baseY + (topY - baseY) * 0.82;
  const fallH = lipY - baseY;
  const segs = 10;
  const sideX = -dirZ, sideZ = dirX;
  const pos = [];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const y0 = lipY - t0 * fallH;
    const y1 = lipY - t1 * fallH;
    const out0 = Math.sqrt(t0) * 1.4 + t0 * 0.5;
    const out1 = Math.sqrt(t1) * 1.4 + t1 * 0.5;
    const w0 = lerp(0.55, 1.05, t0) + (rand() - 0.5) * 0.08;
    const w1 = lerp(0.55, 1.05, t1) + (rand() - 0.5) * 0.08;
    const cx0 = wx + dirX * out0, cz0 = wz + dirZ * out0;
    const cx1 = wx + dirX * out1, cz1 = wz + dirZ * out1;
    pos.push(
      cx0 - sideX * w0, y0, cz0 - sideZ * w0,
      cx0 + sideX * w0, y0, cz0 + sideZ * w0,
      cx1 + sideX * w1, y1, cz1 + sideZ * w1,
      cx0 - sideX * w0, y0, cz0 - sideZ * w0,
      cx1 + sideX * w1, y1, cz1 + sideZ * w1,
      cx1 - sideX * w1, y1, cz1 - sideZ * w1,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  kit.parts.push(applyColorAttr(g, C.waterFall, ID.WATER, 0.16, 0));
  // Subtle foam splash disc at the foot of the fall
  const splashGeo = new THREE.CylinderGeometry(1.4, 2.2, 0.45, 7);
  kit.add(splashGeo, {
    color: C.waterFall, id: ID.WATER, emissive: 0.18, sway: 0,
    pos: [wx + dirX * 1.9, baseY + 0.18, wz + dirZ * 1.9], solid: false,
  });
}

function buildTower(kit, cfg, pinePlacements, vinePlacements) {
  const { x, z, h, thick, seed, crown, waterfall } = cfg;
  const rand = rng(seed);
  const groundY = height(x, z);
  const baseY = groundY - 4.5;
  const totalH = h + 4.5;
  const baseR = thick * 0.5;
  const radial = 14;
  const tiers = 10;

  // Vertical cracks (2 or 3 sharp inward flutes running most of the pillar height)
  const crackCount = 2 + (rand() > 0.45 ? 1 : 0);
  const cracks = Array.from({ length: crackCount }, (_, i) => (i / crackCount) * Math.PI * 2 + (rand() - 0.5) * 0.8);
  // Ledge heights along normalized t in (0, 1)
  const ledge1 = 0.34 + rand() * 0.10;
  const ledge2 = 0.64 + rand() * 0.10;
  const driftX = (rand() - 0.5) * 1.8;
  const driftZ = (rand() - 0.5) * 1.8;
  const bandPhase = rand() * 10;

  const rings = [];
  for (let iy = 0; iy <= tiers; iy++) {
    const t = iy / tiers;
    const y = baseY + t * totalH;
    // Slight karst taper, pinched neck below top, then overhanging crown flare.
    let profile = 1.0 - t * 0.16;
    if (t < 0.14) profile *= lerp(1.18, 1.0, t / 0.14);
    if (Math.abs(t - ledge1) < 0.065) profile += (ledge1 > t ? 0.16 : -0.06);
    if (Math.abs(t - ledge2) < 0.065) profile += (ledge2 > t ? 0.14 : -0.05);
    if (t > 0.72 && t < 0.90) profile *= lerp(1.0, 0.84, Math.sin(((t - 0.72) / 0.18) * Math.PI));
    if (t >= 0.88) profile *= lerp(0.92, 1.18 + rand() * 0.10, (t - 0.88) / 0.12);

    const ring = [];
    const cx = x + driftX * Math.sin(t * Math.PI * 0.85);
    const cz = z + driftZ * Math.sin(t * Math.PI * 0.75);
    for (let ia = 0; ia < radial; ia++) {
      const a = (ia / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let crack = 0;
      for (const ca0 of cracks) {
        const da = Math.abs(Math.atan2(Math.sin(a - ca0), Math.cos(a - ca0)));
        if (da < 0.34) crack = Math.max(crack, (1 - da / 0.34) * 0.28);
      }
      const n = n2(ca * 1.4 + seed * 0.17, t * 2.8 + sa * 1.1, seed % 13);
      const r = baseR * profile * (1 + n * 0.20 - crack) * (ia % 2 === 0 ? 1.04 : 0.96);
      const yJit = (iy > 0 && iy < tiers) ? n2(ca + iy, sa - iy, 4) * 0.55 : (iy === tiers ? n * 1.1 : 0);
      ring.push([cx + ca * r, y + yJit, cz + sa * r, crack, t]);
    }
    rings.push({ cx, cz, y, ring, t });
  }

  // Assemble non-indexed triangles so normals read as big carved flat planes.
  const pos = [];
  const crackAttr = [];
  const pushTri = (p0, p1, p2) => {
    pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    const cAvg = (p0[3] + p1[3] + p2[3]) / 3;
    crackAttr.push(cAvg, cAvg, cAvg);
  };

  for (let iy = 0; iy < tiers; iy++) {
    const r0 = rings[iy].ring;
    const r1 = rings[iy + 1].ring;
    for (let ia = 0; ia < radial; ia++) {
      const ib = (ia + 1) % radial;
      pushTri(r0[ia], r1[ib], r0[ib]);
      pushTri(r0[ia], r1[ia], r1[ib]);
    }
  }
  // Slightly domed mesa crown cap
  const topRing = rings[tiers];
  const crownPeak = [topRing.cx, topRing.y + 0.9 + rand() * 0.7, topRing.cz, 0, 1];
  for (let ia = 0; ia < radial; ia++) {
    const ib = (ia + 1) % radial;
    pushTri(topRing.ring[ia], crownPeak, topRing.ring[ib]);
  }

  const rockGeo = new THREE.BufferGeometry();
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rockGeo.computeVertexNormals();
  const nArr = rockGeo.attributes.normal.array;
  const pArr = rockGeo.attributes.position.array;
  const colors = new Float32Array(pArr.length);
  const mats = new Float32Array(pArr.length);
  const tmp = new THREE.Color();

  for (let i = 0; i < pArr.length; i += 9) {
    const cx = (pArr[i] + pArr[i + 3] + pArr[i + 6]) / 3;
    const cy = (pArr[i + 1] + pArr[i + 4] + pArr[i + 7]) / 3;
    const cz = (pArr[i + 2] + pArr[i + 5] + pArr[i + 8]) / 3;
    const ny = (nArr[i + 1] + nArr[i + 4] + nArr[i + 7]) / 3;
    const t = clamp((cy - baseY) / totalH);
    const crack = crackAttr[i / 3];

    // Warm grey-violet stone base with subtle facet variation
    tmp.copy(C.stoneBase).lerp(C.stoneWarm, clamp(n2(cx * 0.14, cy * 0.12, seed) * 0.7 + 0.5));
    // Cool slate-violet crevices inside vertical cracks
    tmp.lerp(C.stoneCool, clamp(crack * 2.1));
    if (crack > 0.18) tmp.lerp(C.stoneDark, 0.45);
    // Horizontal ochre sedimentary bands
    const band = Math.sin(cy * 0.44 + bandPhase + n2(cx * 0.1, cz * 0.1, 2) * 1.8);
    if (band > 0.35 && t > 0.12 && t < 0.94) {
      tmp.lerp(band > 0.7 ? C.ochre : C.ochreDeep, (band - 0.35) * 0.85);
    }
    // Base contact darkening
    tmp.multiplyScalar(lerp(0.76, 1.04, clamp(t * 2.2)));
    // Moss on upward-facing ledges and crowns
    if (ny > 0.40) {
      const mAmt = clamp((ny - 0.40) / 0.42);
      tmp.lerp(t > 0.88 ? C.mossTop : C.moss, mAmt * (0.72 + 0.25 * n2(cx * 0.3, cz * 0.3, 6)));
    }
    for (let k = 0; k < 3; k++) {
      tmp.toArray(colors, i + k * 3);
      mats[i + k * 3] = ID.STONE;
      mats[i + k * 3 + 1] = 0;
      mats[i + k * 3 + 2] = 0;
    }
  }
  rockGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  rockGeo.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  kit.parts.push(rockGeo);

  // Face direction back toward valley origin
  const toOriginYaw = Math.atan2(-x, -z);
  const topY = topRing.y + 0.5;
  if (crown === 'torii') addSummitTorii(kit, topRing.cx, topY, topRing.cz, toOriginYaw);
  if (crown === 'shrine') addSummitShrine(kit, topRing.cx, topY, topRing.cz, toOriginYaw);

  // Waterfall ribbon facing valley origin
  if (waterfall) {
    const dirLen = Math.hypot(-x, -z) || 1;
    const dirX = -x / dirLen, dirZ = -z / dirLen;
    const sideX = -dirZ, sideZ = dirX;
    const latOffset = (rand() - 0.5) * 1.4;
    const wx = topRing.cx + dirX * (baseR * 0.90) + sideX * latOffset;
    const wz = topRing.cz + dirZ * (baseR * 0.90) + sideZ * latOffset;
    addWaterfall(kit, wx, groundY - 0.2, topRing.y, wz, dirX, dirZ, rand);
  }

  // Record 4 to 9 crooked pine placements on top rim and cliff ledges
  const pineCount = 4 + Math.floor(rand() * 6);
  for (let i = 0; i < pineCount; i++) {
    const onTop = i < Math.ceil(pineCount * 0.55);
    if (onTop) {
      const a = (i / Math.ceil(pineCount * 0.55)) * Math.PI * 2 + rand() * 0.65;
      const dist = baseR * (crown ? 0.58 + rand() * 0.34 : 0.30 + rand() * 0.62);
      pinePlacements.push({
        x: topRing.cx + Math.cos(a) * dist,
        y: topRing.y - 0.15,
        z: topRing.cz + Math.sin(a) * dist,
        yaw: rand() * Math.PI * 2,
        scale: 0.78 + rand() * 0.55,
        variant: Math.floor(rand() * 3),
      });
    } else {
      const lr = rings[rand() > 0.5 ? Math.round(ledge1 * tiers) : Math.round(ledge2 * tiers)];
      const ia = Math.floor(rand() * radial);
      const pt = lr.ring[ia];
      pinePlacements.push({
        x: pt[0], y: pt[1] - 0.25, z: pt[2],
        yaw: Math.atan2(pt[0] - lr.cx, pt[2] - lr.cz) + (rand() - 0.5) * 0.6,
        scale: 0.62 + rand() * 0.42,
        variant: Math.floor(rand() * 3),
      });
    }
  }

  // Hanging vines off overhanging rim & upper ledges
  const vineCount = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < vineCount; i++) {
    const lr = i < 2 ? topRing : rings[Math.max(4, tiers - 2 - (i % 3))];
    const pt = lr.ring[Math.floor(rand() * radial)];
    vinePlacements.push({
      x: pt[0], y: pt[1] - 0.1, z: pt[2],
      yaw: Math.atan2(pt[0] - lr.cx, pt[2] - lr.cz),
      len: 2.8 + rand() * 3.6,
    });
  }
}

function buildTowers(moving) {
  // theta = atan2(x, -z); skip sunset corridor [-0.15, 0.75]
  const towerGroups = [
    // East / South-East
    [
      { theta: 0.92, r: 96,  h: 46, thick: 10.6, seed: 11, crown: null,     waterfall: false },
      { theta: 1.38, r: 104, h: 35, thick: 9.2,  seed: 12, crown: 'torii',  waterfall: false },
      { theta: 1.88, r: 102, h: 49, thick: 11.4, seed: 13, crown: null,     waterfall: true  },
      { theta: 2.38, r: 116, h: 56, thick: 12.2, seed: 14, crown: null,     waterfall: false },
    ],
    // South / South-West
    [
      { theta: 2.86,  r: 108, h: 39, thick: 8.8,  seed: 21, crown: null, waterfall: false },
      { theta: -2.90, r: 114, h: 52, thick: 11.8, seed: 22, crown: null, waterfall: false },
      { theta: -2.35, r: 98,  h: 31, thick: 8.0,  seed: 23, crown: null, waterfall: false },
      { theta: -1.82, r: 120, h: 58, thick: 12.5, seed: 24, crown: null, waterfall: false },
    ],
    // West / North-West
    [
      { theta: -1.28, r: 104, h: 44, thick: 10.4, seed: 31, crown: null,     waterfall: true  },
      { theta: -0.78, r: 95,  h: 34, thick: 9.0,  seed: 32, crown: 'shrine', waterfall: false },
      { theta: -0.36, r: 112, h: 28, thick: 7.6,  seed: 33, crown: null,     waterfall: false },
    ],
  ];

  const statics = [];
  const pinePlacements = [];
  const vinePlacements = [];

  for (const group of towerGroups) {
    const kit = new Kit();
    for (const spec of group) {
      const x = spec.r * Math.sin(spec.theta);
      const z = -spec.r * Math.cos(spec.theta);
      const ang = Math.atan2(x, -z);
      if (ang >= -0.15 && ang <= 0.75) continue;
      buildTower(kit, { ...spec, x, z }, pinePlacements, vinePlacements);
    }
    statics.push({ geometry: finalizeBounds(kit.build()), solid: null });
  }

  // Place pines & vines inside `moving` as InstancedMeshes so local position.y stays tiny for wind sway.
  const dummy = new THREE.Object3D();
  for (let v = 0; v < 3; v++) {
    const list = pinePlacements.filter((p) => p.variant === v);
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(makePineVariant(200 + v * 17), surface, list.length);
    list.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = true;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    moving.add(im);
  }

  if (vinePlacements.length) {
    const vines = new THREE.InstancedMesh(makeVineGeometry(), surface, vinePlacements.length);
    vinePlacements.forEach((v, idx) => {
      dummy.position.set(v.x, v.y, v.z);
      dummy.rotation.set(0, v.yaw, 0);
      dummy.scale.set(1, v.len, 1);
      dummy.updateMatrix();
      vines.setMatrixAt(idx, dummy.matrix);
    });
    vines.instanceMatrix.needsUpdate = true;
    vines.frustumCulled = true;
    vines.computeBoundingBox();
    vines.computeBoundingSphere();
    moving.add(vines);
  }

  return statics;
}

// ---------------------------------------------------------------------------
// (2) GOLDEN TERRACES at PLACES.terrace
// ---------------------------------------------------------------------------

function addArcSlab(kit, xc, cz, rIn, rOut, halfAng, yBot, yTop, segs, color, id, solid, emissive = 0) {
  const pos = [];
  const a0 = Math.PI - halfAng;
  const a1 = Math.PI + halfAng;
  const pt = (r, a, y) => [xc + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  const quad = (p0, p1, p2, p3) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };
  for (let i = 0; i < segs; i++) {
    const t0 = lerp(a0, a1, i / segs);
    const t1 = lerp(a0, a1, (i + 1) / segs);
    const oB0 = pt(rOut, t0, yBot), oB1 = pt(rOut, t1, yBot);
    const oT0 = pt(rOut, t0, yTop), oT1 = pt(rOut, t1, yTop);
    const iB0 = pt(rIn, t0, yBot),  iB1 = pt(rIn, t1, yBot);
    const iT0 = pt(rIn, t0, yTop),  iT1 = pt(rIn, t1, yTop);
    // Top face
    quad(oT0, iT0, iT1, oT1);
    // Front curved retaining wall (facing west / valley)
    quad(oB0, oT0, oT1, oB1);
    // Back curved wall (facing east)
    quad(iB1, iT1, iT0, iB0);
  }
  // End caps closing the crescent horns
  quad(pt(rOut, a0, yBot), pt(rIn, a0, yBot), pt(rIn, a0, yTop), pt(rOut, a0, yTop));
  quad(pt(rIn, a1, yBot), pt(rOut, a1, yBot), pt(rOut, a1, yTop), pt(rIn, a1, yTop));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  kit.add(g, { color, id, emissive, solid });
}

function addTerraceProps(kit, tiers, xc, cz, baseY, lights) {
  // Scarecrow on tier 2 (south of center path)
  const scT = tiers[2];
  const scR = (scT.rIn + scT.rOut) * 0.52;
  const scA = Math.PI + 0.14;
  const sx = xc + Math.cos(scA) * scR;
  const sz = cz + Math.sin(scA) * scR;
  const sy = scT.yTop;
  kit.add(new THREE.CylinderGeometry(0.055, 0.065, 1.9, 6), { color: C.timberDark, id: ID.WOOD, pos: [sx, sy + 0.82, sz], solid: false });
  kit.add(new THREE.CylinderGeometry(0.045, 0.045, 1.45, 6), { color: C.timberDark, id: ID.WOOD, pos: [sx, sy + 1.18, sz], rot: [Math.PI * 0.5, 0.25, 0], solid: false });
  kit.add(new THREE.CylinderGeometry(0.18, 0.30, 0.72, 7), { color: C.scarecrowCloth, id: ID.WOOD, pos: [sx, sy + 0.98, sz], solid: false });
  kit.add(new THREE.BoxGeometry(0.28, 0.26, 0.92), { color: C.straw, id: ID.ROOF, pos: [sx, sy + 1.16, sz], rot: [0, 0.25, 0], solid: false });
  kit.add(new THREE.OctahedronGeometry(0.16, 1), { color: C.scarecrowHead, id: ID.WOOD, pos: [sx, sy + 1.48, sz], solid: false });
  kit.add(new THREE.ConeGeometry(0.56, 0.28, 9), { color: C.straw, id: ID.ROOF, pos: [sx, sy + 1.66, sz], solid: false });

  // Two rice straw stacks (wara-bocchi)
  const stackSpots = [
    { tier: tiers[1], ang: Math.PI - 0.16, rFrac: 0.45 },
    { tier: tiers[3], ang: Math.PI + 0.17, rFrac: 0.50 },
  ];
  for (const st of stackSpots) {
    const r = lerp(st.tier.rIn, st.tier.rOut, st.rFrac);
    const px = xc + Math.cos(st.ang) * r;
    const pz = cz + Math.sin(st.ang) * r;
    const py = st.tier.yTop;
    kit.add(new THREE.CylinderGeometry(0.42, 0.62, 1.25, 9), { color: C.strawDark, id: ID.ROOF, pos: [px, py + 0.60, pz], solid: false });
    kit.add(new THREE.CylinderGeometry(0.56, 0.56, 0.10, 9), { color: C.rope, id: ID.WOOD, pos: [px, py + 0.65, pz], solid: false });
    kit.add(new THREE.ConeGeometry(0.58, 0.52, 9), { color: C.straw, id: ID.ROOF, pos: [px, py + 1.42, pz], solid: false });
  }

  // Little wooden field shrine (hokora) on top tier 5, north of path
  const shT = tiers[5];
  const shR = (shT.rIn + shT.rOut) * 0.45;
  const shA = Math.PI - 0.19;
  const hx = xc + Math.cos(shA) * shR;
  const hz = cz + Math.sin(shA) * shR;
  const hy = shT.yTop;
  const shKit = new Kit();
  shKit.add(new THREE.BoxGeometry(1.05, 0.45, 0.98), { color: C.millStone, id: ID.STONE, pos: [0, 0.22, 0], solid: false });
  shKit.add(new THREE.BoxGeometry(0.80, 0.85, 0.72), { color: C.timberWarm, id: ID.WOOD, pos: [0, 0.85, 0], solid: false });
  shKit.add(new THREE.BoxGeometry(0.32, 0.44, 0.10), { color: C.lanternGlow, id: ID.LIGHT, emissive: 0.75, pos: [0, 0.82, 0.34], solid: false });
  shKit.add(curvedRoof(1.48, 1.32, 0.52, 0.15, 6), { color: C.roofDark, id: ID.ROOF, pos: [0, 1.28, 0], solid: false });
  const sm = new THREE.Matrix4().makeRotationY(-Math.PI * 0.5).setPosition(hx, hy, hz);
  kit.parts.push(shKit.build().applyMatrix4(sm));

  // One stone lantern with warm light at foot of terrace path
  const lx = xc - tiers[0].rOut - 1.35;
  const lz = cz - 2.0;
  addStoneLantern(kit, lx, height(lx, lz), lz, lights, 1.15);
  void baseY;
}

function buildRiceGeometry(tiers, xc, cz) {
  const rand = rng(707);
  // 2200 crossed tufts * 2 blades * 3 tris = 13,200 tris (< 16,000), 39,600 verts.
  const pos = [];
  const norms = [];
  const cols = [];
  const mats = [];
  const cTmp = new THREE.Color();

  const tierAreas = tiers.slice(1).map((t) => (t.halfAng * 2 * (t.rOut + t.rIn) * 0.5 - 2.3) * 2.65);
  const totalArea = tierAreas.reduce((a, b) => a + b, 0);
  const targetTufts = 2200;

  tiers.slice(1).forEach((t, ti) => {
    const count = Math.round((tierAreas[ti] / totalArea) * targetTufts);
    for (let i = 0; i < count; i++) {
      const a = Math.PI + (rand() * 2 - 1) * (t.halfAng - 0.015);
      const r = lerp(t.rIn + 0.32, t.rOut - 0.36, rand());
      const px = xc + Math.cos(a) * r;
      const pz = cz + Math.sin(a) * r;
      // Leave narrow central earth path clear
      if (Math.abs(pz - cz) < 1.15) continue;
      const py = t.yTop - 0.04;
      const baseYaw = rand() * Math.PI;
      const tuftH = 0.78 + rand() * 0.28;
      const bw = 0.11 + rand() * 0.05;
      const tone = rand();

      for (let b = 0; b < 2; b++) {
        const yaw = baseYaw + b * (Math.PI * 0.5) + (rand() - 0.5) * 0.35;
        const sx = Math.cos(yaw) * bw, sz = Math.sin(yaw) * bw;
        const lx = -Math.sin(yaw), lz = Math.cos(yaw);
        const lean = 0.16 + rand() * 0.26;
        const hMid = tuftH * 0.56;
        const mx = px + lx * lean * 0.35, mz = pz + lz * lean * 0.35;
        const tx = px + lx * lean, tz = pz + lz * lean;
        const ty = py + tuftH;
        const my = py + hMid;

        // 3 triangles per blade: lower quad + drooping tip triangle
        pos.push(
          px - sx, py, pz - sz,  px + sx, py, pz + sz,  mx + sx * 0.65, my, mz + sz * 0.65,
          px - sx, py, pz - sz,  mx + sx * 0.65, my, mz + sz * 0.65,  mx - sx * 0.65, my, mz - sz * 0.65,
          mx - sx * 0.65, my, mz - sz * 0.65,  mx + sx * 0.65, my, mz + sz * 0.65,  tx, ty, tz,
        );
        const ny = 0.88, nnx = lx * 0.35, nnz = lz * 0.35;
        for (let k = 0; k < 9; k++) norms.push(nnx, ny, nnz);

        const swayMid = 0.28;
        const swayTip = 0.60;
        const vCols = [
          [C.riceBase, 0], [C.riceBase, 0], [C.riceMid, swayMid],
          [C.riceBase, 0], [C.riceMid, swayMid], [C.riceMid, swayMid],
          [C.riceMid, swayMid], [C.riceMid, swayMid], [C.riceHigh, swayTip],
        ];
        for (const [col, sw] of vCols) {
          cTmp.copy(col).lerp(C.riceHigh, tone * 0.28);
          cols.push(cTmp.r, cTmp.g, cTmp.b);
          mats.push(ID.GRASS, 0, sw);
        }
      }
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setAttribute('aMat', new THREE.Float32BufferAttribute(mats, 3));
  return finalizeBounds(geo);
}

function buildTerraces(lights) {
  const place = PLACES.terrace;
  const cx = place.x, cz = place.z, baseY = place.y;
  const xc = cx + 26;
  const rand = rng(505);
  const kit = new Kit();

  const halfWidths = [11.4, 11.0, 10.4, 9.6, 8.6, 7.4];
  const tiers = [];
  for (let i = 0; i < 6; i++) {
    const rOut = 35.6 - i * 3.2;
    const rIn = rOut - 3.2;
    const rMid = (rOut + rIn) * 0.5;
    const yTop = baseY + 0.25 + i * 0.75;
    const yBot = i === 0 ? baseY - 0.35 : baseY + 0.25 + (i - 1) * 0.75 - 0.15;
    tiers.push({ i, rIn, rOut, rMid, halfAng: halfWidths[i] / rMid, yBot, yTop });
  }

  for (const t of tiers) {
    const segs = 12;
    // Solid retaining step, all the way down: nobody may walk in under the hill from the side
    addArcSlab(kit, xc, cz, t.rIn, t.rOut, t.halfAng, baseY - 0.35, t.yTop, segs, C.bundEarth, ID.STONE, true);
    // Low stone bund lip along front crescent rim
    addArcSlab(kit, xc, cz, t.rOut - 0.30, t.rOut + 0.04, t.halfAng, t.yTop - 0.04, t.yTop + 0.12, segs, C.fieldStone[t.i % 4], ID.STONE, false);
    // Staggered decorative stacked field stones across the curved front retaining wall
    const wallH = t.yTop - t.yBot;
    const rows = Math.max(2, Math.round(wallH / 0.36));
    const colsCount = Math.round((t.halfAng * 2 * t.rOut) / 1.45);
    for (let row = 0; row < rows; row++) {
      const sy = t.yBot + (row + 0.5) * (wallH / rows);
      for (let col = 0; col < colsCount; col++) {
        const u = (col + (row % 2 ? 0.5 : 0)) / colsCount;
        const a = Math.PI + (u * 2 - 1) * (t.halfAng - 0.02);
        const sx = xc + Math.cos(a) * (t.rOut + 0.06);
        const sz = cz + Math.sin(a) * (t.rOut + 0.06);
        if (Math.abs(sz - cz) < 1.05) continue; // clear for path steps
        kit.add(new THREE.BoxGeometry(0.28 + rand() * 0.14, 0.30 + rand() * 0.10, 0.95 + rand() * 0.48), {
          color: C.fieldStone[Math.floor(rand() * C.fieldStone.length)],
          id: ID.STONE,
          pos: [sx, sy, sz],
          rot: [(rand() - 0.5) * 0.08, -a, (rand() - 0.5) * 0.06],
          solid: false,
        });
      }
    }
  }

  // Water glint on the lowest crescent terrace
  const t0 = tiers[0];
  addArcSlab(kit, xc, cz, t0.rIn + 0.25, t0.rOut - 0.28, t0.halfAng - 0.02, t0.yTop - 0.02, t0.yTop + 0.05, 14, C.terraceWater, ID.WATER, false, 0.18);

  // Narrow earth path + solid stone steps climbing straight through the middle (z = cz)
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const prevTop = i === 0 ? baseY : tiers[i - 1].yTop;
    const rise = t.yTop - prevTop;
    const stepCount = Math.max(2, Math.round(rise / 0.22));
    for (let s = 0; s < stepCount; s++) {
      const top = prevTop + ((s + 1) / stepCount) * rise;
      const sx = xc - t.rOut - 0.85 + (s / stepCount) * 0.85;
      kit.add(new THREE.BoxGeometry(0.42, top - (prevTop - 0.25), 1.65), {
        color: C.stepStone, id: ID.STONE,
        pos: [sx, (top + prevTop - 0.25) * 0.5, cz],
        solid: true,
      });
    }
    // Flat earth tread strip across this terrace level
    kit.add(new THREE.BoxGeometry(2.85, 0.08, 1.52), {
      color: C.pathEarth, id: ID.STONE,
      pos: [xc - t.rMid, t.yTop + 0.03, cz],
      solid: false,
    });
  }

  addTerraceProps(kit, tiers, xc, cz, baseY, lights);

  const solidGeo = finalizeBounds(mergeGeometries(kit.solids));
  const structGeo = finalizeBounds(kit.build());
  const riceGeo = buildRiceGeometry(tiers, xc, cz);

  return [
    { geometry: structGeo, solid: solidGeo },
    { geometry: riceGeo, solid: null },
  ];
}

// ---------------------------------------------------------------------------
// (3) WATER MILL at PLACES.mill
// ---------------------------------------------------------------------------

function buildWheelGeometry() {
  const kit = new Kit();
  const R = 2.1;
  const rInner = 1.72;
  const halfW = 0.39;
  const rimThick = 0.11;
  const segs = 16;

  // Double rims (16 wooden arc planks per side)
  const segLen = 2 * Math.PI * ((R + rInner) * 0.5) / segs + 0.06;
  const rimRad = R - rInner;
  for (const sx of [-halfW, halfW]) {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const midR = (R + rInner) * 0.5;
      kit.add(new THREE.BoxGeometry(rimThick, rimRad, segLen), {
        color: i % 2 ? C.timberWarm : C.timberWet,
        id: ID.WOOD,
        pos: [sx, Math.sin(a) * midR, Math.cos(a) * midR],
        rot: [-a, 0, 0],
        solid: false,
      });
    }
    // 8 through-timber spokes per side
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI;
      kit.add(new THREE.BoxGeometry(0.11, R * 1.94, 0.15), {
        color: C.timberDark, id: ID.WOOD, pos: [sx, 0, 0], rot: [a, 0, 0], solid: false,
      });
    }
    // Hub flange
    kit.add(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 8), {
      color: C.ironDark, id: ID.WOOD, pos: [sx, 0, 0], rot: [0, 0, Math.PI * 0.5], solid: false,
    });
  }

  // 16 paddles spanning between the double rims
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const pr = R - 0.18;
    kit.add(new THREE.BoxGeometry(halfW * 2 - 0.04, 0.07, 0.44), {
      color: C.timberWet,
      id: ID.WOOD,
      pos: [0, Math.sin(a) * pr, Math.cos(a) * pr],
      rot: [-a - 0.25, 0, 0],
      solid: false,
    });
  }

  // Central wooden axle shaft along local X (connects mill wall to outer bearing pier)
  kit.add(new THREE.CylinderGeometry(0.15, 0.15, 1.88, 8), {
    color: C.timberDark, id: ID.WOOD, pos: [-0.02, 0, 0], rot: [0, 0, Math.PI * 0.5], solid: false,
  });

  return finalizeBounds(kit.build());
}

function buildWaterMill(lights, moving) {
  const place = PLACES.mill; // { x:-24, z:28, y:1.0, rot:Math.PI }
  const kit = new Kit();

  // Mill house in local space (width 5.6 m, depth 5.0 m; front +Z faces pond north -Z)
  kit.add(new THREE.BoxGeometry(5.8, 0.96, 5.2), { color: C.millStoneDark, id: ID.STONE, pos: [0, 0.08, 0] });
  kit.add(new THREE.BoxGeometry(5.6, 1.10, 5.0), { color: C.timberWarm, id: ID.WOOD, pos: [0, 1.10, 0] });
  kit.add(new THREE.BoxGeometry(5.55, 1.75, 4.95), { color: C.plaster, id: ID.WOOD, pos: [0, 2.52, 0] });

  // Corner timber posts & horizontal tie beams
  for (const px of [-2.78, 2.78]) {
    for (const pz of [-2.48, 2.48]) {
      kit.add(new THREE.BoxGeometry(0.24, 2.95, 0.24), { color: C.timberDark, id: ID.WOOD, pos: [px, 1.98, pz] });
    }
  }
  kit.add(new THREE.BoxGeometry(5.78, 0.22, 5.18), { color: C.timberDark, id: ID.WOOD, pos: [0, 3.36, 0] });
  kit.add(new THREE.BoxGeometry(5.72, 0.16, 5.12), { color: C.timberDark, id: ID.WOOD, pos: [0, 1.66, 0] });

  // Front porch, door & glowing shoji window (facing pond +Z)
  kit.add(new THREE.BoxGeometry(4.2, 0.28, 1.05), { color: C.timberDark, id: ID.WOOD, pos: [0.65, 0.42, 3.00] });
  kit.add(new THREE.BoxGeometry(1.8, 0.30, 0.50), { color: C.millStone, id: ID.STONE, pos: [0.65, 0.12, 3.70] });
  kit.add(new THREE.BoxGeometry(1.35, 2.25, 0.18), { color: C.timberDark, id: ID.WOOD, pos: [0.65, 1.68, 2.52] });
  kit.add(new THREE.BoxGeometry(0.96, 1.10, 0.14), { color: C.lanternGlow, id: ID.LIGHT, emissive: 0.72, pos: [0.65, 2.05, 2.58], solid: false });
  // Side shoji window facing pond (+Z)
  kit.add(new THREE.BoxGeometry(1.25, 1.05, 0.14), { color: C.lanternGlow, id: ID.LIGHT, emissive: 0.62, pos: [-1.15, 2.40, 2.50], solid: false });
  kit.add(new THREE.BoxGeometry(1.38, 0.12, 0.18), { color: C.timberDark, id: ID.WOOD, pos: [-1.15, 2.94, 2.53], solid: false });
  kit.add(new THREE.BoxGeometry(1.38, 0.12, 0.18), { color: C.timberDark, id: ID.WOOD, pos: [-1.15, 1.86, 2.53], solid: false });
  // West wall glowing window (+X local)
  kit.add(new THREE.BoxGeometry(0.14, 1.05, 1.55), { color: C.lanternGlow, id: ID.LIGHT, emissive: 0.55, pos: [2.80, 2.38, 0], solid: false });

  // Roof shifted slightly away from the wheel (east side local -X) so eaves stay clear
  kit.add(curvedRoof(6.3, 6.7, 2.30, 0.42, 10), { color: C.thatch, id: ID.ROOF, pos: [0.22, 3.40, 0] });
  kit.add(new THREE.BoxGeometry(0.38, 0.36, 2.2), { color: C.timberDark, id: ID.ROOF, pos: [0.22, 5.72, 0] });
  for (const rz of [-0.6, 0, 0.6]) {
    for (const s of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.12, 0.95, 0.12), { color: C.timberDark, id: ID.WOOD, pos: [0.22 + s * 0.16, 5.76, rz], rot: [0, 0, -s * 0.65], solid: false });
    }
  }

  // Porch lantern beside mill door
  addHangingLantern(kit, 1.72, 2.65, 2.92, 0.34, 0.88);
  lights.push({ x: place.x - 1.72, y: place.y + 2.65, z: place.z - 2.92, strength: 1.15 });

  // Barrels on porch / beside door
  kit.add(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 8), { color: C.timberWarm, id: ID.WOOD, pos: [2.25, 0.90, 2.92] });
  kit.add(new THREE.CylinderGeometry(0.25, 0.25, 0.65, 8), { color: C.timberWet, id: ID.WOOD, pos: [-0.45, 0.90, 2.98] });

  const settled = kit.settle(place);

  // World-space channel/flume, trestles, outer bearing pier, and water stream feeding the wheel
  const wKit = new Kit();
  const wx = -20.4;
  const wzWheel = 23.2;
  const wyWheel = 2.35;

  // Outer stone & timber bearing pier supporting the east end of the wheel axle
  const px = wx + 0.88;
  wKit.add(new THREE.BoxGeometry(0.75, 1.35, 0.95), { color: C.millStoneDark, id: ID.STONE, pos: [px, 0.25, wzWheel] });
  wKit.add(new THREE.BoxGeometry(0.28, 1.80, 0.34), { color: C.timberDark, id: ID.WOOD, pos: [px, 1.65, wzWheel] });
  wKit.add(new THREE.BoxGeometry(0.36, 0.24, 0.44), { color: C.timberWarm, id: ID.WOOD, pos: [px, wyWheel, wzWheel] });

  // Wooden flume trough running from behind the mill (z=32.0, y=5.10) to lip above wheel (z=23.85, y=4.74)
  const zStart = 32.0, yStart = 5.10;
  const zEnd = 23.85, yEnd = 4.74;
  const flumeLen = Math.hypot(zStart - zEnd, yStart - yEnd);
  const flumePitch = Math.atan2(yStart - yEnd, zStart - zEnd);
  const zMid = (zStart + zEnd) * 0.5;
  const yMid = (yStart + yEnd) * 0.5;
  wKit.add(new THREE.BoxGeometry(0.78, 0.12, flumeLen), { color: C.timberWarm, id: ID.WOOD, pos: [wx, yMid, zMid], rot: [-flumePitch, 0, 0] });
  for (const sx of [-0.36, 0.36]) {
    wKit.add(new THREE.BoxGeometry(0.10, 0.38, flumeLen), { color: C.timberDark, id: ID.WOOD, pos: [wx + sx, yMid + 0.18, zMid], rot: [-flumePitch, 0, 0] });
  }
  // Flowing water ribbon inside the flume
  wKit.add(new THREE.BoxGeometry(0.60, 0.10, flumeLen - 0.15), {
    color: C.streamWater, id: ID.WATER, emissive: 0.16, sway: 0,
    pos: [wx, yMid + 0.14, zMid], rot: [-flumePitch, 0, 0], solid: false,
  });

  // 4 wooden trestle A-frames supporting the flume
  for (const tz of [31.2, 29.1, 27.0, 25.0]) {
    const u = (zStart - tz) / (zStart - zEnd);
    const ty = lerp(yStart, yEnd, u) - 0.08;
    const gY = height(wx, tz) - 0.25;
    wKit.add(new THREE.BoxGeometry(1.15, 0.18, 0.20), { color: C.timberDark, id: ID.WOOD, pos: [wx, ty, tz] });
    for (const s of [-1, 1]) {
      addPostBetween(wKit, [wx + s * 0.62, gY, tz], [wx + s * 0.38, ty, tz], 0.16, { color: C.timberDark, id: ID.WOOD });
    }
    wKit.add(new THREE.BoxGeometry(1.12, 0.14, 0.14), { color: C.timberWarm, id: ID.WOOD, pos: [wx, lerp(gY, ty, 0.45), tz] });
  }

  // Parabolic spilling water arc from the flume lip onto the wheel's descending north paddles
  const arcPos = [];
  const arcSegs = 8;
  for (let i = 0; i < arcSegs; i++) {
    const t0 = i / arcSegs, t1 = (i + 1) / arcSegs;
    const z0 = zEnd - t0 * 2.15, z1 = zEnd - t1 * 2.15;
    const y0 = yEnd + 0.08 - t0 * t0 * 2.65, y1 = yEnd + 0.08 - t1 * t1 * 2.65;
    const hw0 = lerp(0.28, 0.40, t0), hw1 = lerp(0.28, 0.40, t1);
    arcPos.push(
      wx - hw0, y0, z0,  wx + hw0, y0, z0,  wx + hw1, y1, z1,
      wx - hw0, y0, z0,  wx + hw1, y1, z1,  wx - hw1, y1, z1,
    );
  }
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcPos, 3));
  arcGeo.computeVertexNormals();
  wKit.parts.push(applyColorAttr(arcGeo, C.waterFall, ID.WATER, 0.22, 0));

  const millGeo = finalizeBounds(mergeGeometries([settled.geometry, wKit.build()]));
  const millSolid = finalizeBounds(mergeGeometries([settled.solid, mergeGeometries(wKit.solids)]));

  // Moving wooden waterwheel
  const wheel = new THREE.Mesh(buildWheelGeometry(), surface);
  wheel.position.set(wx, wyWheel, wzWheel);
  wheel.frustumCulled = true;
  moving.add(wheel);

  // 60 animated water drops falling from the wheel
  const dropGeo = finalizeBounds(applyColorAttr(new THREE.OctahedronGeometry(0.068, 0), C.waterDrop, ID.WATER, 0.35, 0));
  const dropCount = 60;
  const drops = new THREE.InstancedMesh(dropGeo, surface, dropCount);
  drops.frustumCulled = true;
  drops.boundingBox = new THREE.Box3(new THREE.Vector3(wx - 1.4, POND.level - 0.3, wzWheel - 3.2), new THREE.Vector3(wx + 1.4, wyWheel + 3.0, wzWheel + 2.6));
  drops.boundingSphere = new THREE.Sphere(new THREE.Vector3(wx, wyWheel + 0.2, wzWheel - 0.5), 4.6);
  moving.add(drops);

  const rand = rng(909);
  const dropSpecs = Array.from({ length: dropCount }, (_, i) => {
    const mode = i < 38 ? 0 : (i < 50 ? 1 : 2); // 0: overshot fall, 1: paddle drip, 2: pond splash
    return {
      mode,
      phase: rand(),
      speed: 0.75 + rand() * 0.65,
      ox: (rand() - 0.5) * 0.86,
      oz: (rand() - 0.5) * 0.75,
      ang: mode === 0 ? lerp(0.15, 1.35, rand()) : lerp(-1.3, -0.1, rand()),
      size: 0.7 + rand() * 0.85,
    };
  });

  const dummy = new THREE.Object3D();
  function updateMill(time) {
    wheel.rotation.x = -time * 0.55;
    for (let i = 0; i < dropCount; i++) {
      const d = dropSpecs[i];
      const u = (time * d.speed + d.phase) % 1;
      let dx = wx + d.ox, dy = POND.level, dz = wzWheel;
      let sx = d.size, sy = d.size;
      if (d.mode === 0) {
        // Flung forward off the descending north rim into the pond
        const r = 2.02;
        const y0 = wyWheel + Math.cos(d.ang) * r;
        const z0 = wzWheel - Math.sin(d.ang) * r;
        dz = z0 - u * (0.45 + d.oz * 0.35);
        dy = y0 - u * u * (y0 - POND.level + 0.15);
        sy = d.size * (1.0 + u * 2.0);
        sx = d.size * lerp(1.0, 0.55, u);
      } else if (d.mode === 1) {
        // Drips falling from rising rear paddles
        const r = 1.98;
        const y0 = wyWheel + Math.sin(d.ang) * r * 0.65;
        const z0 = wzWheel + 1.55 + d.oz * 0.4;
        dz = z0;
        dy = y0 - u * u * Math.max(0.4, y0 - POND.level + 0.1);
        sy = d.size * (0.9 + u * 1.4);
      } else {
        // Splash droplets leaping at the waterline beneath the descending wheel
        dz = wzWheel - 2.0 + d.oz * 1.1 - u * 0.65;
        dy = POND.level + Math.sin(u * Math.PI) * (0.55 + d.size * 0.25);
        sx = sy = d.size * (0.75 + Math.sin(u * Math.PI) * 0.45);
      }
      dummy.position.set(dx, dy, dz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      drops.setMatrixAt(i, dummy.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  return { staticEntry: { geometry: millGeo, solid: millSolid }, updateMill };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function createScenery() {
  const moving = new THREE.Group();
  const lights = [];

  void buildTowers; // the stone pillars are gone: they looked like lumps in the sky
  const terraceStatics = buildTerraces(lights);
  const { staticEntry: millStatic, updateMill } = buildWaterMill(lights, moving);

  updateMill(0);

  return {
    statics: [...terraceStatics, millStatic],
    moving,
    update: updateMill,
    lights,
  };
}
