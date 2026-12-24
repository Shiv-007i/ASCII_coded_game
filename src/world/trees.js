import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp, lerp, smooth } from '../kit.js';
import { surface } from '../surface.js';
import { createImpostors } from './impostor.js';
import { height, inStreet, pondDistance, roadDistance, n2, PLACES, START } from './terrain.js';

function makeTaperedTube(points, rStart, rEnd, tubSeg = 6, radSeg = 5, flare = 0, seedPhase = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const count = tubSeg + 1;
  const positions = new Float32Array(count * radSeg * 3);
  const normals = new Float32Array(count * radSeg * 3);
  const indices = [];

  const tangents = [];
  const pts = [];
  for (let i = 0; i < count; i++) {
    const t = i / tubSeg;
    pts.push(curve.getPoint(t));
    tangents.push(curve.getTangent(t).normalize());
  }

  const ref = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(tangents[0], ref).normalize();
  const v = new THREE.Vector3().crossVectors(tangents[0], u).normalize();
  const axis = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const t = i / tubSeg;
    if (i > 0) {
      axis.crossVectors(tangents[i - 1], tangents[i]);
      const len = axis.length();
      if (len > 1e-6) {
        axis.divideScalar(len);
        const angle = Math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1, 1));
        u.applyAxisAngle(axis, angle);
      }
      u.addScaledVector(tangents[i], -u.dot(tangents[i])).normalize();
      v.crossVectors(tangents[i], u).normalize();
    }

    const r = Math.max(lerp(rStart, rEnd, t), 0.032);
    const tFlare = flare > 0 ? Math.pow(Math.max(0, 1 - t / 0.24), 2.0) : 0;
    const p = pts[i];
    for (let j = 0; j < radSeg; j++) {
      const a = (j / radSeg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      nrm.set(
        u.x * ca + v.x * sa,
        u.y * ca + v.y * sa,
        u.z * ca + v.z * sa
      ).normalize();
      const lobe = 0.5 + 0.35 * Math.sin(a * 4 + seedPhase) + 0.20 * Math.cos(a * 3 - seedPhase * 1.3);
      const rFinal = r * (1 + flare * tFlare * (0.45 + 0.75 * lobe));
      const yDrop = tFlare > 0 ? -0.14 * tFlare * (0.4 + 0.6 * lobe) : 0;
      const idx = (i * radSeg + j) * 3;
      positions[idx] = p.x + nrm.x * rFinal;
      positions[idx + 1] = p.y + nrm.y * rFinal + yDrop;
      positions[idx + 2] = p.z + nrm.z * rFinal;
      normals[idx] = nrm.x;
      normals[idx + 1] = nrm.y;
      normals[idx + 2] = nrm.z;
    }
  }

  for (let i = 0; i < tubSeg; i++) {
    for (let j = 0; j < radSeg; j++) {
      const jNext = (j + 1) % radSeg;
      const a = i * radSeg + j;
      const b = i * radSeg + jNext;
      const c = (i + 1) * radSeg + j;
      const d = (i + 1) * radSeg + jNext;
      indices.push(a, b, c, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

function addRootFlares(kit, rand, baseR, barkCol, trunkSway, count = 4) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.6;
    const reach = baseR * (2.0 + rand() * 0.9);
    const startY = 0.24 + rand() * 0.18;
    const midX = Math.cos(a) * reach * 0.52;
    const midZ = Math.sin(a) * reach * 0.52;
    const endX = Math.cos(a + (rand() - 0.5) * 0.3) * reach;
    const endZ = Math.sin(a + (rand() - 0.5) * 0.3) * reach;
    kit.add(makeTaperedTube([
      new THREE.Vector3(Math.cos(a) * baseR * 0.35, startY, Math.sin(a) * baseR * 0.35),
      new THREE.Vector3(midX, 0.08, midZ),
      new THREE.Vector3(endX, -0.14, endZ),
    ], baseR * 0.42, 0.038, 3, 4), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  }
}

function buildClusterGeometry(rx, ry, rz, cardCount, rand, droop = 0) {
  const positions = new Float32Array(cardCount * 6 * 3);
  const normals = new Float32Array(cardCount * 6 * 3);
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const cardN = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0, 1);
  const alignQ = new THREE.Quaternion();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn1 = new THREE.Vector3();
  const fn2 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();

  // Irregular sub-lobes break up spherical outlines and leave small natural gaps
  const lobeCount = 4;
  const lobes = [];
  for (let l = 0; l < lobeCount; l++) {
    const la = (l / lobeCount) * Math.PI * 2 + (rand() - 0.5) * 0.9;
    const lr = 0.28 + rand() * 0.28;
    lobes.push({
      ox: Math.cos(la) * rx * lr,
      oy: (rand() - 0.45) * ry * 0.42,
      oz: Math.sin(la) * rz * lr,
      sx: rx * (0.50 + rand() * 0.26),
      sy: ry * (0.56 + rand() * 0.26),
      sz: rz * (0.50 + rand() * 0.26),
    });
  }

  const corners = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];

  for (let i = 0; i < cardCount; i++) {
    const lobe = lobes[i % lobeCount];
    const u = 1 - 2 * ((i + 0.5) / cardCount);
    const rXZ = Math.sqrt(Math.max(0, 1 - u * u));
    const phi = i * 2.3999632297 + (rand() - 0.5) * 0.55;
    const dx = Math.cos(phi) * rXZ;
    const dz = Math.sin(phi) * rXZ;
    const shell = 0.28 + Math.pow(rand(), 0.65) * 0.78;

    const cx = lobe.ox + dx * lobe.sx * shell;
    const cz = lobe.oz + dz * lobe.sz * shell;
    const hDist2 = (cx * cx) / Math.max(rx * rx, 0.01) + (cz * cz) / Math.max(rz * rz, 0.01);
    const cy = lobe.oy + u * lobe.sy * shell - droop * Math.min(hDist2, 1.3);

    cardN.set(cx / Math.max(rx, 0.1), (cy + droop * 0.45) / Math.max(ry, 0.1) + 0.18, cz / Math.max(rz, 0.1)).normalize();

    const len = 0.16 + rand() * 0.16;
    const wid = len * (0.62 + rand() * 0.28);
    const fold = wid * (0.14 + rand() * 0.12);

    alignQ.setFromUnitVectors(up, cardN);
    euler.set(
      (rand() - 0.5) * 1.45 + droop * 0.35 * rXZ,
      (rand() - 0.5) * 1.45,
      rand() * Math.PI * 2
    );
    quat.setFromEuler(euler).premultiply(alignQ);

    // Folded slightly along the central spine (corners 0 to 3)
    corners[0].set(0, len * 0.5, 0);
    corners[1].set(-wid * 0.5, 0, -fold);
    corners[2].set(wid * 0.5, 0, -fold);
    corners[3].set(0, -len * 0.5, 0);

    for (let k = 0; k < 4; k++) {
      corners[k].applyQuaternion(quat);
      corners[k].x += cx;
      corners[k].y += cy;
      corners[k].z += cz;
    }

    // Two triangles sharing the middle crease: (0, 1, 3) and (0, 3, 2)
    e1.subVectors(corners[1], corners[0]);
    e2.subVectors(corners[3], corners[0]);
    fn1.crossVectors(e1, e2).normalize();
    n1.copy(fn1).multiplyScalar(0.42).addScaledVector(cardN, 0.58).normalize();

    e1.subVectors(corners[3], corners[0]);
    e2.subVectors(corners[2], corners[0]);
    fn2.crossVectors(e1, e2).normalize();
    n2.copy(fn2).multiplyScalar(0.42).addScaledVector(cardN, 0.58).normalize();

    const verts = [corners[0], corners[1], corners[3], corners[0], corners[3], corners[2]];
    const vNorms = [n1, n1, n1, n2, n2, n2];
    const base = i * 18;
    for (let k = 0; k < 6; k++) {
      positions[base + k * 3] = verts[k].x;
      positions[base + k * 3 + 1] = verts[k].y;
      positions[base + k * 3 + 2] = verts[k].z;
      normals[base + k * 3] = vNorms[k].x;
      normals[base + k * 3 + 1] = vNorms[k].y;
      normals[base + k * 3 + 2] = vNorms[k].z;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

function addLeafCluster(kit, { cx, cy, cz, rx, ry, rz, cards, rand, baseColor, altColor, warmColor, treeH, maxR, droop = 0 }) {
  const geo = buildClusterGeometry(rx, ry, rz, cards, rand, droop);
  const cBase = new THREE.Color(baseColor);
  const cAlt = altColor ? new THREE.Color(altColor) : cBase;
  const cWarm = new THREE.Color(warmColor || altColor || baseColor);
  const clusterMix = rand();

  const colorFn = (x, y, z) => {
    const dx = (x - cx) / Math.max(rx, 0.1);
    const dy = (y - cy + droop * 0.25) / Math.max(ry, 0.1);
    const dz = (z - cz) / Math.max(rz, 0.1);
    const rClump = Math.hypot(dx, dy, dz);
    const depthOcc = smooth(0.16, 0.90, rClump);
    const localH = smooth(-0.95, 0.85, dy);
    const treeH01 = clamp(y / treeH, 0, 1);

    const occ = lerp(0.28, 1.0, depthOcc * 0.68 + localH * 0.32) * lerp(0.74, 1.0, treeH01);
    const mottling = 0.5 + 0.5 * Math.sin(x * 1.9 + z * 1.5 + clusterMix * 6.283);
    const mid = cBase.clone().lerp(cAlt, clamp(clusterMix * 0.6 + mottling * 0.4, 0, 1));
    const outerTop = smooth(0.52, 1.0, rClump) * smooth(0.15, 0.90, localH) * (0.52 + 0.48 * treeH01);

    return mid.multiplyScalar(occ).lerp(cWarm, outerTop * 0.55);
  };

  const swayFn = (x, y, z) => {
    const up = clamp(y / treeH, 0, 1);
    const out = clamp(Math.hypot(x, z) / maxR, 0, 1);
    return clamp(0.12 + 0.13 * up + 0.10 * out, 0.12, 0.35);
  };

  kit.add(geo, { id: ID.LEAF, color: colorFn, sway: swayFn, pos: [cx, cy, cz] });
}

function trunkColor(hex, baseHex = '#241b15', variation = 0.14) {
  const base = new THREE.Color(hex);
  const darkBase = new THREE.Color(baseHex);
  return (x, y, z) => {
    const grain = 0.5 + 0.5 * Math.sin(x * 15.0 + z * 13.0 + Math.sin(y * 2.1) * 1.4);
    const streak = 0.5 + 0.5 * Math.cos(x * 9.0 - z * 11.0 + y * 0.9);
    const hShade = lerp(0.70, 1.12, smooth(0.0, 4.5, y));
    const col = base.clone().lerp(darkBase, smooth(0.95, 0.0, y) * 0.5);
    const k = hShade * (1 - variation + variation * 1.6 * (grain * 0.65 + streak * 0.35));
    return col.multiplyScalar(k);
  };
}

function buildPineVariant(seed, leanX, leanZ, heightTarget, padSpecs) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#453227', '#261c16', 0.14);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.05 + (Math.hypot(x, z) / 4.5) * 0.03, 0, 0.07);

  // Curving, leaning trunk with flared irregular roots
  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.35, heightTarget * 0.28, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.85, heightTarget * 0.58, leanZ * 0.65),
    new THREE.Vector3(leanX * 0.62, heightTarget * 0.82, leanZ * 0.95),
    new THREE.Vector3(leanX * 0.92, heightTarget * 0.95, leanZ * 0.88),
  ];
  kit.add(makeTaperedTube(trunkPts, 0.34, 0.07, 9, 6, 0.38, seed * 0.13), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  addRootFlares(kit, rand, 0.34, barkCol, trunkSway, 4);

  const curve = new THREE.CatmullRomCurve3(trunkPts);
  let maxR = 2.2;
  for (const p of padSpecs) maxR = Math.max(maxR, Math.hypot(p.x, p.z) + p.rx);

  for (const p of padSpecs) {
    const anchor = curve.getPoint(p.t);
    const mid = new THREE.Vector3(
      lerp(anchor.x, p.x, 0.52) + (rand() - 0.5) * 0.25,
      lerp(anchor.y, p.y, 0.42) - 0.18,
      lerp(anchor.z, p.z, 0.52) + (rand() - 0.5) * 0.25
    );
    const end = new THREE.Vector3(p.x, p.y - p.ry * 0.28, p.z);
    kit.add(makeTaperedTube([anchor, mid, end], p.r0, 0.048, 5, 5), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

    // Exposed secondary twig fork visible below/beside the pad
    const forkA = Math.atan2(p.z - anchor.z, p.x - anchor.x) + (rand() < 0.5 ? 0.65 : -0.65);
    const forkTip = new THREE.Vector3(
      mid.x + Math.cos(forkA) * p.rx * 0.72,
      p.y - p.ry * 0.15,
      mid.z + Math.sin(forkA) * p.rz * 0.72
    );
    kit.add(makeTaperedTube([mid, lerpVec(mid, forkTip, 0.55), forkTip], p.r0 * 0.55, 0.035, 3, 4), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

    addLeafCluster(kit, {
      cx: p.x, cy: p.y, cz: p.z,
      rx: p.rx, ry: p.ry, rz: p.rz,
      cards: p.cards, rand,
      baseColor: '#364724', altColor: '#475b30', warmColor: '#67783b',
      treeH: heightTarget, maxR,
    });
  }

  return kit.build();
}

function lerpVec(a, b, t) {
  return new THREE.Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

function buildMapleVariant(seed, heightTarget, palette, clusterSpecs) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#43342c', '#251c17', 0.13);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.05 + (Math.hypot(x, z) / 3.5) * 0.03, 0, 0.07);

  // Short trunk with flared roots splitting into visible forks
  const forkY = heightTarget * 0.29;
  kit.add(makeTaperedTube([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rand() - 0.5) * 0.16, forkY * 0.5, (rand() - 0.5) * 0.16),
    new THREE.Vector3(0, forkY, 0),
  ], 0.28, 0.17, 5, 6, 0.36, seed * 0.17), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  addRootFlares(kit, rand, 0.28, barkCol, trunkSway, 4);

  const forkBase = new THREE.Vector3(0, forkY - 0.08, 0);
  let maxR = 2.0;
  for (const c of clusterSpecs) maxR = Math.max(maxR, Math.hypot(c.x, c.z) + c.rx);

  // Forked boughs and secondary limbs visible in the gaps between clumps
  const boughs = clusterSpecs.filter((c) => c.branch);
  for (const b of boughs) {
    const mid = new THREE.Vector3(b.x * 0.46, lerp(forkY, b.y, 0.42), b.z * 0.46);
    const tip = new THREE.Vector3(b.x * 0.90, b.y - b.ry * 0.25, b.z * 0.90);
    kit.add(makeTaperedTube([forkBase, mid, tip], 0.13, 0.048, 4, 5), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  }
  for (const c of clusterSpecs) {
    if (c.branch) continue;
    const parent = boughs.reduce((best, b) =>
      Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z) ? b : best, boughs[0]);
    const start = new THREE.Vector3(parent.x * 0.62, lerp(forkY, parent.y, 0.65), parent.z * 0.62);
    const tip = new THREE.Vector3(c.x * 0.88, c.y - c.ry * 0.22, c.z * 0.88);
    kit.add(makeTaperedTube([start, lerpVec(start, tip, 0.5), tip], 0.075, 0.036, 3, 4), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  }

  for (const c of clusterSpecs) {
    addLeafCluster(kit, {
      cx: c.x, cy: c.y, cz: c.z,
      rx: c.rx, ry: c.ry, rz: c.rz,
      cards: c.cards, rand,
      baseColor: palette.base, altColor: palette.alt, warmColor: palette.warm,
      treeH: heightTarget, maxR,
    });
  }

  return kit.build();
}

function buildCedarVariant(seed, heightTarget, tierCount, cardsPerTier) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#3e2c22', '#221812', 0.14);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.04, 0, 0.05);

  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rand() - 0.5) * 0.12, heightTarget * 0.35, (rand() - 0.5) * 0.12),
    new THREE.Vector3((rand() - 0.5) * 0.15, heightTarget * 0.7, (rand() - 0.5) * 0.15),
    new THREE.Vector3(0, heightTarget * 0.97, 0),
  ];
  kit.add(makeTaperedTube(trunkPts, 0.36, 0.06, 10, 6, 0.40, seed * 0.19), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  addRootFlares(kit, rand, 0.36, barkCol, trunkSway, 4);

  const startY = heightTarget * 0.30;
  const maxR = 2.1;

  for (let i = 0; i < tierCount; i++) {
    const f = i / Math.max(1, tierCount - 1);
    const y = lerp(startY, heightTarget * 0.95, f);
    const radius = lerp(1.85, 0.56, Math.pow(f, 0.85));
    const ry = lerp(0.68, 0.44, f);
    const ang = i * 2.1 + rand() * 0.5;
    const offR = f < 0.85 ? 0.25 : 0.05;
    const cx = Math.cos(ang) * offR;
    const cz = Math.sin(ang) * offR;

    // Drooping branches visible between tiers
    if (i < tierCount - 1) {
      for (let b = 0; b < 2; b++) {
        const ba = ang + b * Math.PI + (rand() - 0.5) * 0.55;
        const bx = Math.cos(ba) * radius * 0.76;
        const bz = Math.sin(ba) * radius * 0.76;
        kit.add(makeTaperedTube([
          new THREE.Vector3(0, y + 0.08, 0),
          new THREE.Vector3(bx * 0.55, y - 0.10, bz * 0.55),
          new THREE.Vector3(bx, y - 0.34, bz),
        ], 0.085, 0.038, 3, 4), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
      }
    }

    addLeafCluster(kit, {
      cx, cy: y, cz,
      rx: radius, ry, rz: radius * (0.9 + rand() * 0.2),
      cards: cardsPerTier, rand,
      baseColor: '#2c371d', altColor: '#3a4726', warmColor: '#546333',
      treeH: heightTarget, maxR, droop: lerp(0.42, 0.14, f),
    });
  }

  return kit.build();
}

function createTreeGeometries() {
  // 2 old Japanese pines (6 to 9 m)
  const pine1 = buildPineVariant(101, 1.35, -0.55, 7.4, [
    { t: 0.45, x: -1.65, y: 3.7, z: 0.85, rx: 1.48, ry: 0.44, rz: 1.28, r0: 0.12, cards: 320 },
    { t: 0.58, x: 2.15, y: 4.5, z: -0.95, rx: 1.65, ry: 0.48, rz: 1.38, r0: 0.13, cards: 350 },
    { t: 0.70, x: -0.85, y: 5.5, z: -1.85, rx: 1.38, ry: 0.42, rz: 1.28, r0: 0.11, cards: 300 },
    { t: 0.82, x: 1.85, y: 6.2, z: 1.15, rx: 1.42, ry: 0.42, rz: 1.20, r0: 0.10, cards: 300 },
    { t: 0.92, x: -1.15, y: 6.9, z: 0.45, rx: 1.28, ry: 0.40, rz: 1.15, r0: 0.09, cards: 280 },
    { t: 0.99, x: 1.15, y: 7.5, z: -0.45, rx: 1.52, ry: 0.44, rz: 1.32, r0: 0.08, cards: 330 },
  ]);

  const pine2 = buildPineVariant(202, -1.6, 0.7, 8.6, [
    { t: 0.42, x: 1.75, y: 4.0, z: -0.95, rx: 1.55, ry: 0.46, rz: 1.32, r0: 0.12, cards: 285 },
    { t: 0.54, x: -2.25, y: 4.9, z: 1.25, rx: 1.72, ry: 0.48, rz: 1.42, r0: 0.13, cards: 310 },
    { t: 0.65, x: 0.65, y: 5.8, z: 1.95, rx: 1.42, ry: 0.42, rz: 1.28, r0: 0.11, cards: 265 },
    { t: 0.75, x: -2.45, y: 6.6, z: -0.75, rx: 1.52, ry: 0.44, rz: 1.32, r0: 0.10, cards: 275 },
    { t: 0.85, x: 0.95, y: 7.4, z: -1.55, rx: 1.32, ry: 0.40, rz: 1.20, r0: 0.09, cards: 260 },
    { t: 0.93, x: -1.85, y: 8.1, z: 0.95, rx: 1.38, ry: 0.40, rz: 1.24, r0: 0.08, cards: 260 },
    { t: 0.99, x: -1.35, y: 8.7, z: 0.45, rx: 1.55, ry: 0.44, rz: 1.36, r0: 0.07, cards: 295 },
  ]);

  // 2 autumn maples (5 to 6 m, wide crown, deep red-orange clearly more orange than pure red scarf)
  const maple1 = buildMapleVariant(303, 5.4, { base: '#c64812', alt: '#df6b1a', warm: '#f0922a' }, [
    { x: -1.52, y: 3.05, z: 0.88, rx: 1.18, ry: 0.74, rz: 1.12, cards: 245, branch: true },
    { x: 1.60, y: 3.25, z: 0.68, rx: 1.22, ry: 0.74, rz: 1.16, cards: 245, branch: true },
    { x: -0.88, y: 3.50, z: -1.45, rx: 1.14, ry: 0.72, rz: 1.14, cards: 235, branch: true },
    { x: 1.15, y: 3.68, z: -1.18, rx: 1.12, ry: 0.72, rz: 1.08, cards: 235, branch: true },
    { x: -1.10, y: 4.32, z: -0.15, rx: 1.10, ry: 0.70, rz: 1.10, cards: 230, branch: false },
    { x: 0.98, y: 4.44, z: 0.25, rx: 1.10, ry: 0.70, rz: 1.08, cards: 230, branch: false },
    { x: -0.12, y: 4.18, z: 1.28, rx: 1.08, ry: 0.68, rz: 1.05, cards: 225, branch: false },
    { x: 0.06, y: 4.92, z: -0.15, rx: 1.22, ry: 0.74, rz: 1.18, cards: 255, branch: false },
  ]);

  const maple2 = buildMapleVariant(404, 5.8, { base: '#cf5314', alt: '#e4791e', warm: '#f39c30' }, [
    { x: -1.70, y: 3.15, z: -0.45, rx: 1.16, ry: 0.72, rz: 1.12, cards: 215, branch: true },
    { x: 1.65, y: 3.38, z: 0.88, rx: 1.18, ry: 0.72, rz: 1.10, cards: 215, branch: true },
    { x: 0.16, y: 3.28, z: 1.60, rx: 1.14, ry: 0.70, rz: 1.10, cards: 210, branch: true },
    { x: -0.45, y: 3.58, z: -1.60, rx: 1.14, ry: 0.70, rz: 1.10, cards: 210, branch: true },
    { x: 1.28, y: 4.14, z: -0.88, rx: 1.08, ry: 0.68, rz: 1.08, cards: 205, branch: false },
    { x: -1.18, y: 4.32, z: 0.98, rx: 1.10, ry: 0.68, rz: 1.08, cards: 205, branch: false },
    { x: 0.56, y: 4.72, z: 0.66, rx: 1.06, ry: 0.68, rz: 1.04, cards: 205, branch: false },
    { x: -0.68, y: 4.82, z: -0.46, rx: 1.06, ry: 0.68, rz: 1.04, cards: 205, branch: false },
    { x: 0.10, y: 5.32, z: 0.05, rx: 1.14, ry: 0.72, rz: 1.14, cards: 225, branch: false },
  ]);

  // 2 tall narrow cedars (11 to 15 m)
  const cedar1 = buildCedarVariant(505, 11.8, 9, 230);
  const cedar2 = buildCedarVariant(606, 14.2, 10, 205);

  // Sakura: wide, low crowns, almost white where the light falls.
  const blossom = { base: '#d9417f', alt: '#ee74a8', warm: '#ffb9d6' };
  const sakura1 = buildMapleVariant(707, 6.2, blossom, [
    { x: -1.9, y: 3.3, z: 0.9, rx: 1.6, ry: 0.85, rz: 1.45, cards: 300, branch: true },
    { x: 1.95, y: 3.5, z: 0.7, rx: 1.65, ry: 0.85, rz: 1.5, cards: 300, branch: true },
    { x: -0.9, y: 3.7, z: -1.8, rx: 1.55, ry: 0.85, rz: 1.45, cards: 280, branch: true },
    { x: 1.3, y: 4.0, z: -1.5, rx: 1.45, ry: 0.8, rz: 1.35, cards: 260, branch: true },
    { x: 0.1, y: 4.1, z: 1.7, rx: 1.45, ry: 0.8, rz: 1.35, cards: 260, branch: false },
    { x: -0.9, y: 4.8, z: 0.1, rx: 1.55, ry: 0.85, rz: 1.45, cards: 280, branch: false },
    { x: 0.9, y: 5.1, z: 0.1, rx: 1.5, ry: 0.85, rz: 1.4, cards: 280, branch: false },
  ]);
  const sakura2 = buildMapleVariant(808, 5.6, blossom, [
    { x: -2.3, y: 2.9, z: -0.4, rx: 1.55, ry: 0.75, rz: 1.4, cards: 280, branch: true },
    { x: 1.7, y: 3.2, z: 1.3, rx: 1.6, ry: 0.8, rz: 1.45, cards: 290, branch: true },
    { x: 1.5, y: 3.4, z: -1.6, rx: 1.5, ry: 0.8, rz: 1.4, cards: 270, branch: true },
    { x: -0.7, y: 3.7, z: 1.6, rx: 1.45, ry: 0.78, rz: 1.35, cards: 260, branch: false },
    { x: -0.8, y: 4.2, z: -0.9, rx: 1.55, ry: 0.82, rz: 1.45, cards: 280, branch: false },
    { x: 0.7, y: 4.5, z: 0.2, rx: 1.5, ry: 0.82, rz: 1.4, cards: 280, branch: false },
  ]);
  // Three for the ghosts: an old giant, a weeping cherry, and one that died and still holds a few leaves.
  const giant = buildMapleVariant(909, 9.6, blossom, [[-3.4, 5.2, 1.2, 2.3], [3.3, 5.6, 0.9, 2.4], [-1.4, 5.9, -3.1, 2.2], [2.2, 6.3, -2.6, 2.2], [0.3, 6.1, 3.1, 2.3], [-2.0, 7.6, -0.3, 2.3], [1.8, 7.9, 0.5, 2.3], [0, 8.8, -0.2, 2.1]].map(([x, y, z, r], i) => ({ x, y, z, rx: r, ry: 1.15, rz: r * 0.92, cards: 250, branch: i < 5 })));
  const weeping = buildMapleVariant(1010, 6.6, blossom, [[-1.9, 3.7, 0.6], [1.9, 3.9, 0.4], [-0.6, 4.1, -1.9], [0.5, 4.0, 1.9], [0, 5.4, 0]].map(([x, y, z], i) => ({ x, y, z, rx: 1.35, ry: 1.75, rz: 1.3, cards: 330, branch: i < 4 })));
  const dead = buildMapleVariant(1111, 6.4, blossom, [[-2.1, 4.0, 0.8], [2.2, 4.4, 0.3], [-0.8, 4.7, -2.0], [0.9, 5.0, 1.8], [-1.0, 5.8, 0.2], [0.8, 6.2, -0.5]].map(([x, y, z], i) => ({ x, y, z, rx: 0.8, ry: 0.5, rz: 0.8, cards: 7, branch: i < 4 })));
  return [pine1, pine2, maple1, maple2, cedar1, cedar2, sakura1, sakura2, giant, weeping, dead];
}

function createRockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Deterministic displacement from vertex position so shared vertices move identically
    const d = 0.82
      + 0.16 * Math.sin(x * 3.1 + y * 2.4 - z * 1.9)
      + 0.10 * Math.cos(y * 4.7 + z * 3.3 + x * 1.5);
    const flatY = y < 0 ? y * 0.72 : y * 0.92;
    p.setXYZ(i, x * d, flatY * d, z * d);
  }
  geo.computeVertexNormals();

  const base = new THREE.Color('#77756e');
  const kit = new Kit();
  kit.add(geo, {
    id: ID.STONE,
    color: (x, y, z) => {
      const shade = 0.78 + 0.28 * smooth(-0.7, 0.7, y) + 0.06 * Math.sin(x * 4.1 + z * 3.7);
      return base.clone().multiplyScalar(shade);
    },
  });
  return kit.build();
}

function distToViewLine(x, z) {
  const ax = START.x, az = START.z;
  const dx = PLACES.hall.x - ax, dz = PLACES.hall.z - az;
  const len2 = dx * dx + dz * dz;
  const t = ((x - ax) * dx + (z - az) * dz) / len2;
  if (t < 0 || t > 1) return Infinity;
  const px = ax + dx * t, pz = az + dz * t;
  return Math.hypot(x - px, z - pz);
}

function isValidTreePos(x, z, placed, minDist = 4.5, checkWedge = true) {
  if (inStreet(x, z, 2)) return false;
  // Keep the evening sun whole when seen from the start.
  const sunSide = Math.atan2(x - START.x, START.z - z);
  if (sunSide > 0.02 && sunSide < 0.36 && Math.hypot(x - START.x, z - START.z) < 105) return false;
  if (roadDistance(x, z) < 4.2 || pondDistance(x, z) < 1.45) return false;
  if (Math.hypot(x - START.x, z - START.z) < 7) return false;
  for (const p of Object.values(PLACES)) {
    if (Math.hypot(x - p.x, z - p.z) < p.flat + 3) return false;
  }
  // Gap behind the hall so the evening sun shows through
  if (z < -76 && x >= 11 && x <= 25) return false;

  if (checkWedge) {
    const viewDist = distToViewLine(x, z);
    if (viewDist < 7) return false;
  }

  const min2 = minDist * minDist;
  for (let i = 0; i < placed.length; i++) {
    const dx = x - placed[i].x, dz = z - placed[i].z;
    if (dx * dx + dz * dz < min2) return false;
  }
  return true;
}

// Far version of a tree: one leaf card in four, twice as wide. Same outline, a fraction of the work.
function simplify(geometry) {
  const CARD = 6, keep = [], { position, aMat } = geometry.attributes;
  for (let i = 0, leaf = 0; i < position.count; ) {
    if (aMat.getX(i) !== ID.LEAF) { keep.push([i, 3, 1]); i += 3; continue; }
    if (leaf++ % 4 === 0) keep.push([i, CARD, 2]);
    i += CARD;
  }
  const out = new THREE.BufferGeometry(), total = keep.reduce((n, k) => n + k[1], 0);
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const data = new Float32Array(total * attr.itemSize); let n = 0;
    for (const [from, count, grow] of keep) {
      const middle = [0, 1, 2].map((k) => { let sum = 0; for (let i = 0; i < count; i++) sum += attr.array[(from + i) * 3 + k]; return sum / count; });
      for (let i = 0; i < count; i++) for (let k = 0; k < attr.itemSize; k++) {
        const value = attr.array[(from + i) * attr.itemSize + k];
        data[n++] = name === 'position' ? middle[k] + (value - middle[k]) * grow : value;
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, attr.itemSize));
  }
  return out;
}

export function createTrees() {
  const rand = rng(90421);
  const group = new THREE.Group();
  const colliders = [];

  const treeGeos = createTreeGeometries();
  const placements = treeGeos.map(() => []);
  const placed = [];

  const addTree = (variant, x, z, rotY, scale, tint = null) => {
    const y = height(x, z) - 0.15;
    placements[variant].push({ x, y, z, rotY, scale, tint });
    placed.push({ x, z });
    colliders.push({ x, z, r: 0.45 });
  };

  const hue = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, WHITE = hue('#ece6f4'), LILAC = hue('#b7a2dc'), GOLD = hue('#f2b52c'), CRIMSON = hue('#c22a33'), ASH = hue('#9c9fb0'), JADE = hue('#8fc9bd');
  // Sakura first, so everything else makes room: a ring around the arena, some along the southern road, the pond and the shrines.
  const sakura = [], bloom = (x, z) => {
    if (roadDistance(x, z) < 3.3 || pondDistance(x, z) < 1.25 || Math.hypot(x - START.x, z - START.z) < 6) return;
    if (Object.values(PLACES).some((p) => Math.hypot(x - p.x, z - p.z) < p.flat + 1.5) || placed.some((q) => Math.hypot(x - q.x, z - q.z) < 4.6)) return;
    const scale = 0.95 + rand() * 0.35;
    const n = sakura.length, tint = z < 18 ? null : n % 4 === 1 ? WHITE : n % 7 === 3 ? GOLD : null; // the street: pink, with a white or a golden one between
    addTree(6 + (n % 2), x, z, rand() * Math.PI * 2, scale, tint); sakura.push({ x, y: height(x, z), z, scale, tint });
  };
  const { arena } = PLACES;
  for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2 + 0.1; if (Math.abs(Math.sin(a)) > 0.42) { const far = arena.flat + 3 + rand() * 3; bloom(arena.x + Math.sin(a) * far, arena.z + Math.cos(a) * far); } }
  for (const [x, z] of [[-6, 27], [8, 26], [-3.6, 44.2], [5.6, 48.2], [-3.6, 56.2], [5.6, 60.4], [-3.6, 68.4], [5.6, 72.6], [-15, 41], [-16, 52], [-15, 64], [15, 56], [16, 68], [-9, 80], [11, 80], [-13, 21], [-11.5, -2], [-34, 22], [-36, -3], [-16, 25], [12, -40], [-13, -42], [15, -52], [44, -14], [58, -12], [-54, -10], [-40, -30], [16, 22], [33, 24], [36, -22]]) bloom(x, z);

  // Frame the road near the start with two big pines, one on each side
  addTree(0, -6.5, 14.8, rand() * Math.PI * 2, 1.16);
  addTree(1, 8.4, 12.6, rand() * Math.PI * 2, 1.20);

  // Groves behind the hall (z < -76) for a dark backdrop, leaving x = 11..25 open
  let backdropCount = 0;
  for (let tries = 0; tries < 900 && backdropCount < 20; tries++) {
    const x = -72 + rand() * 144;
    const z = -104 + rand() * 28; // -104 to -76
    if (Math.hypot(x, z) > 105) continue;
    const grove = n2(x / 18, z / 18, 7) * 0.65 + n2(x / 8, z / 8, 11) * 0.35;
    if (rand() > smooth(-0.28, 0.25, grove)) continue;
    if (!isValidTreePos(x, z, placed)) continue;

    // Mostly pines and tall cedars for a dark silhouette backdrop
    const r = rand();
    const variant = r < 0.45 ? (rand() < 0.5 ? 0 : 1) : r < 0.88 ? (rand() < 0.5 ? 4 : 5) : (rand() < 0.5 ? 2 : 3);
    addTree(variant, x, z, rand() * Math.PI * 2, 0.92 + rand() * 0.33);
    backdropCount++;
  }

  // Dense in the heart (dist < 62)
  let heartCount = 0;
  for (let tries = 0; tries < 3200 && heartCount < 115; tries++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 61.5;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;

    const viewDist = distToViewLine(x, z);
    if (viewDist < 7) continue;
    if (viewDist < 12 && rand() > 0.22) continue;

    const grove = n2(x / 17, z / 17, 7) * 0.65 + n2(x / 7.5, z / 7.5, 11) * 0.35;
    if (rand() > smooth(-0.18, 0.32, grove)) continue;
    if (!isValidTreePos(x, z, placed)) continue;

    const pick = rand();
    const variant = pick < 0.38 ? (rand() < 0.5 ? 0 : 1) : pick < 0.72 ? (rand() < 0.5 ? 2 : 3) : (rand() < 0.5 ? 4 : 5);
    addTree(variant, x, z, rand() * Math.PI * 2, 0.85 + rand() * 0.4);
    heartCount++;
  }

  // Thinner ring from 62 to 105
  let midCount = 0;
  for (let tries = 0; tries < 1800 && midCount < 30; tries++) {
    const ang = rand() * Math.PI * 2;
    const dist = lerp(62, 105, Math.sqrt(rand()));
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;

    const grove = n2(x / 20, z / 20, 7) * 0.65 + n2(x / 9, z / 9, 11) * 0.35;
    if (rand() > smooth(-0.12, 0.36, grove)) continue;
    if (!isValidTreePos(x, z, placed)) continue;

    const pick = rand();
    const variant = pick < 0.45 ? (rand() < 0.5 ? 0 : 1) : pick < 0.75 ? (rand() < 0.5 ? 4 : 5) : (rand() < 0.5 ? 2 : 3);
    addTree(variant, x, z, rand() * Math.PI * 2, 0.85 + rand() * 0.4);
    midCount++;
  }

  // Only 3 lonely trees beyond 105 up to 125
  let lonelyCount = 0;
  for (let tries = 0; tries < 400 && lonelyCount < 3; tries++) {
    const ang = rand() * Math.PI * 2;
    const dist = lerp(106, 125, rand());
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (!isValidTreePos(x, z, placed, 14, false)) continue;

    const variant = lonelyCount === 1 ? 4 : (lonelyCount % 2);
    addTree(variant, x, z, rand() * Math.PI * 2, 0.88 + rand() * 0.32);
    lonelyCount++;
  }

  // ---- the ghost forest ----
  // Colours come in groves, as if somebody had walked through with a brush: white, pale violet, gold, crimson, ash.
  const grove = (x, z) => { const n = n2(x / 27, z / 27, 21) + n2(x / 9, z / 9, 23) * 0.22, m = n2(x / 40, z / 40, 25); return n < -0.3 ? WHITE : n < -0.14 ? LILAC : n < 0.04 ? (m > 0 ? GOLD : null) : n < 0.2 ? (m > 0.05 ? WHITE : CRIMSON) : n < 0.34 ? GOLD : m > 0 ? JADE : ASH; };
  // Single ones with a place of their own.
  for (const [kind, x, z, scale, tint] of [[9, -13.6, 20.6, 1.1, WHITE], [9, -33.5, 3.2, 1.15, WHITE], [9, -34.5, 16.5, 1, LILAC], [8, 26.5, 52.5, 0.95, GOLD], [8, -21.5, -26.5, 1.05, WHITE], [8, 19.5, -38.5, 0.95, GOLD], [8, -16.5, 71, 0.8, WHITE], [8, 19.5, 77.5, 0.85, CRIMSON], [10, -19.6, 50.6, 1, ASH], [10, -27, 43.6, 1.1, ASH], [10, 34.5, 63, 1, ASH], [10, 27.6, 57.6, 0.9, ASH], [10, -10.5, 93, 1.1, ASH], [10, 11.5, 97, 1.2, ASH], [10, -13, 116, 1.1, ASH], [9, 12.6, 88, 1.05, WHITE], [9, -11.8, 86.5, 1, LILAC], [8, 41, 31, 0.9, GOLD], [9, 50.5, -8.5, 1.1, WHITE], [9, -51, -27, 1.1, WHITE]]) if (roadDistance(x, z) > 2.6 && !placed.some((q) => Math.hypot(q.x - x, q.z - z) < 2.6)) { addTree(kind, x, z, rand() * 6.28, scale, tint); if (kind !== 10) sakura.push({ x, y: height(x, z), z, scale: scale * (kind === 8 ? 1.5 : 1.1), tint }); }
  const spread = (count, tries, from, to, gap) => { for (let n = 0; tries-- && n < count; ) {
    const a = rand() * Math.PI * 2, far = lerp(from, to, Math.sqrt(rand())), x = Math.cos(a) * far, z = Math.sin(a) * far; if (rand() > smooth(-0.4, 0.15, n2(x / 15, z / 15, 31)) || !isValidTreePos(x, z, placed, gap)) continue;
    const tint = grove(x, z), r = rand(), kind = !tint ? [0, 1, 4, 5][Math.floor(r * 4)] : tint === ASH ? (r < 0.6 ? 10 : 4 + Math.floor(rand() * 2)) : r < 0.3 ? 2 + Math.floor(rand() * 2) : r < 0.62 ? 6 + Math.floor(rand() * 2) : r < 0.78 ? 9 : r < 0.88 ? 8 : 4 + Math.floor(rand() * 2);
    addTree(kind, x, z, rand() * 6.28, 0.8 + rand() * 0.5, tint); n++; } };
  spread(150, 5000, 24, 64, 4.1); spread(620, 9000, 58, 138, 3.7);

  const dummy = new THREE.Object3D();
  const stands = [], pictures = createImpostors(treeGeos, 1600);
  for (let v = 0; v < treeGeos.length; v++) {
    const list = placements[v];
    if (!list.length) continue;
    const trees = list.map((p) => {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rotY, 0); dummy.scale.setScalar(p.scale); dummy.updateMatrix();
      return { ...p, matrix: dummy.matrix.clone() };
    });
    const make = (geo, layer) => {
      const mesh = new THREE.InstancedMesh(geo, surface, list.length);
      mesh.frustumCulled = false; mesh.layers.set(layer); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (layer === 0) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      return mesh;
    };
    const simple = simplify(treeGeos[v]);
    treeGeos[v].computeBoundingSphere();
    stands.push({ kind: v, trees, radius: treeGeos[v].boundingSphere.radius, middle: treeGeos[v].boundingSphere.center.y, near: make(treeGeos[v], 0), far: make(simple, 0), shade: make(simple, 1) });
  }

  // About 40 rocks in one InstancedMesh, some lonely ones out to 130
  const rockGeo = createRockGeometry();
  const rockList = [];
  for (let tries = 0; tries < 1000 && rockList.length < 40; tries++) {
    const lonely = rockList.length >= 34;
    const ang = rand() * Math.PI * 2;
    const dist = lonely ? lerp(95, 130, rand()) : lerp(8, 95, Math.sqrt(rand()));
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;

    if (roadDistance(x, z) < 3.1) continue;
    if (Math.hypot(x - START.x, z - START.z) < 5.5) continue;
    let nearPlace = false;
    for (const p of Object.values(PLACES)) {
      if (Math.hypot(x - p.x, z - p.z) < p.flat + 2) { nearPlace = true; break; }
    }
    if (nearPlace) continue;

    let tooClose = false;
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(x - placed[i].x, z - placed[i].z) < 2.2) { tooClose = true; break; }
    }
    if (!tooClose) {
      for (let i = 0; i < rockList.length; i++) {
        if (Math.hypot(x - rockList[i].x, z - rockList[i].z) < 3.5) { tooClose = true; break; }
      }
    }
    if (tooClose) continue;

    const s = 0.3 + rand() * 1.1; // 0.3 to 1.4 m
    const sx = s * (0.85 + rand() * 0.3);
    const sy = s * (0.55 + rand() * 0.35);
    const sz = s * (0.85 + rand() * 0.3);
    rockList.push({ x, y: height(x, z) - sy * 0.35, z, sx, sy, sz, rotX: rand() * 0.4, rotY: rand() * Math.PI * 2, rotZ: rand() * 0.4, s });
  }

  const rocks = [];
  const rockMesh = new THREE.InstancedMesh(rockGeo, surface, rockList.length);
  rockMesh.frustumCulled = false;
  for (let i = 0; i < rockList.length; i++) {
    const r = rockList[i];
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(r.rotX, r.rotY, r.rotZ);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    rocks.push(new THREE.BufferGeometry().setAttribute('position', rockGeo.getAttribute('position').clone()).applyMatrix4(dummy.matrix));
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  rockMesh.layers.enable(1);
  group.add(rockMesh);

  // Trunks are round posts; rocks are real shapes the player can stand on.
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere();
  // Each frame: full trees close by, simple ones further off, nothing outside the view, shadows only around the player.
  // Sorting 900 trees and sending them to the card costs time, so it happens only when the view has really changed; each tree gets a margin for that.
  const from = new THREE.Vector3(Infinity, 0, 0), turned = new THREE.Quaternion(), last = { x: Infinity, z: 0, zoom: 0, wide: 0 };
  function update(camera, hero) {
    const e = camera.projectionMatrix.elements;
    if (from.distanceTo(camera.position) < 0.7 && turned.angleTo(camera.quaternion) < 0.03 && Math.hypot(hero.x - last.x, hero.z - last.z) < 2 && Math.abs(e[0] / last.wide - 1) < 0.02 && Math.abs(e[5] / last.zoom - 1) < 0.02) return;
    from.copy(camera.position); turned.copy(camera.quaternion); last.x = hero.x; last.z = hero.z; last.wide = e[0]; last.zoom = e[5];
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position, NEAR = 21 * reach, FAR = 40 * reach; pictures.begin(); // beyond FAR a tree is a picture of itself: two triangles
    for (const { kind, trees, radius, middle, near, far, shade } of stands) {
      near.count = far.count = shade.count = 0;
      for (const p of trees) {
        const away = Math.hypot(p.x - eye.x, p.z - eye.z); ball.center.set(p.x, p.y + middle * p.scale, p.z); ball.radius = radius * p.scale + 1.5 + away * 0.05;
        if (Math.hypot(p.x - hero.x, p.z - hero.z) < 54) shade.setMatrixAt(shade.count++, p.matrix);
        if (!frustum.intersectsSphere(ball)) continue;
        if (away > FAR) { pictures.push(kind, p, p.tint); continue; }
        const mesh = away < NEAR ? near : far, n = mesh.count++; mesh.setMatrixAt(n, p.matrix); if (p.tint) mesh.instanceColor.set(p.tint, n * 3); else mesh.instanceColor.array.fill(0, n * 3, n * 3 + 3);
      }
      for (const mesh of [near, far, shade]) { for (const a of [mesh.instanceMatrix, mesh.instanceColor]) if (a && mesh.count) { a.clearUpdateRanges(); a.addUpdateRange(0, mesh.count * a.itemSize); a.needsUpdate = true; } mesh.visible = mesh.count > 0; }
    }
    pictures.end();
  }
  group.add(pictures.mesh); let reach = 1;
  // reach: how far real trees go before pictures take over. bake: takes the pictures, once.
  return { group, update, setQuality: (q) => { reach = lerp(0.6, 1, clamp(q)); from.x = Infinity; }, bake: (renderer) => pictures.bake(renderer), sakura, trunks: colliders, solid: mergeGeometries(rocks) };
}
