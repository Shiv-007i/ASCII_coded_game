import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp, lerp, smooth } from '../kit.js';
import { surface } from '../surface.js';
import { height, pondDistance, roadDistance, n2, PLACES, START } from './terrain.js';

const CORE_GEO = new THREE.IcosahedronGeometry(1, 1);

function makeTaperedTube(points, rStart, rEnd, tubSeg = 6, radSeg = 5) {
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

    const r = Math.max(lerp(rStart, rEnd, t), 0.055);
    const p = pts[i];
    for (let j = 0; j < radSeg; j++) {
      const a = (j / radSeg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      nrm.set(
        u.x * ca + v.x * sa,
        u.y * ca + v.y * sa,
        u.z * ca + v.z * sa
      ).normalize();
      const idx = (i * radSeg + j) * 3;
      positions[idx] = p.x + nrm.x * r;
      positions[idx + 1] = p.y + nrm.y * r;
      positions[idx + 2] = p.z + nrm.z * r;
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

function buildClusterGeometry(rx, ry, rz, cardCount, rand, droop = 0) {
  const positions = new Float32Array(cardCount * 6 * 3);
  const normals = new Float32Array(cardCount * 6 * 3);
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const cardN = new THREE.Vector3();
  const vTmp = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0, 1);
  const alignQ = new THREE.Quaternion();

  const corners = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];

  for (let i = 0; i < cardCount; i++) {
    const u = 1 - 2 * ((i + 0.5) / cardCount);
    const rXZ = Math.sqrt(Math.max(0, 1 - u * u));
    const phi = i * 2.3999632297 + (rand() - 0.5) * 0.45;
    const dx = Math.cos(phi) * rXZ;
    const dz = Math.sin(phi) * rXZ;
    const shell = 0.55 + Math.sqrt(rand()) * 0.55;

    const cx = dx * rx * shell;
    const cy = u * ry * shell - droop * (dx * dx + dz * dz);
    const cz = dz * rz * shell;

    cardN.set(cx, cy + droop * 0.35, cz).normalize();

    const len = 0.34 + rand() * 0.3;
    const wid = len * (0.55 + rand() * 0.25);

    alignQ.setFromUnitVectors(up, cardN);
    euler.set(
      (rand() - 0.5) * 1.35 + droop * 0.5 * (rXZ),
      (rand() - 0.5) * 1.35,
      rand() * Math.PI * 2
    );
    quat.setFromEuler(euler).premultiply(alignQ);

    corners[0].set(0, len * 0.5, 0);
    corners[1].set(-wid * 0.5, 0, 0);
    corners[2].set(wid * 0.5, 0, 0);
    corners[3].set(0, -len * 0.5, 0);

    for (let k = 0; k < 4; k++) {
      corners[k].applyQuaternion(quat);
      corners[k].x += cx;
      corners[k].y += cy;
      corners[k].z += cz;
    }

    // Two triangles: (top, left, right) and (bottom, right, left)
    const verts = [corners[0], corners[1], corners[2], corners[3], corners[2], corners[1]];
    const base = i * 18;
    for (let k = 0; k < 6; k++) {
      vTmp.copy(verts[k]);
      positions[base + k * 3] = vTmp.x;
      positions[base + k * 3 + 1] = vTmp.y;
      positions[base + k * 3 + 2] = vTmp.z;
      normals[base + k * 3] = cardN.x;
      normals[base + k * 3 + 1] = cardN.y;
      normals[base + k * 3 + 2] = cardN.z;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

function addLeafCluster(kit, { cx, cy, cz, rx, ry, rz, cards, rand, baseColor, altColor, treeH, maxR, droop = 0 }) {
  const geo = buildClusterGeometry(rx, ry, rz, Math.round(cards * 2.1), rand, droop);
  const cBase = new THREE.Color(baseColor);
  const cAlt = altColor ? new THREE.Color(altColor) : cBase;
  const cDark = cBase.clone().multiplyScalar(0.55);
  const cLight = cAlt.clone().multiplyScalar(1.08);
  const clusterMix = rand();

  const colorFn = (x, y, z) => {
    const h = smooth(cy - ry * 1.05 - droop * 0.5, cy + ry * 0.95, y);
    const mottling = 0.5 + 0.5 * Math.sin(x * 1.7 + z * 1.3 + clusterMix * 6.28);
    const mid = cBase.clone().lerp(cAlt, clamp(clusterMix * 0.65 + mottling * 0.35));
    return cDark.clone().lerp(mid, smooth(0, 0.72, h)).lerp(cLight, smooth(0.7, 1, h) * 0.4);
  };

  const swayFn = (x, y, z) => {
    const up = clamp(y / treeH, 0, 1);
    const out = clamp(Math.hypot(x, z) / maxR, 0, 1);
    return clamp(0.12 + 0.13 * up + 0.10 * out, 0.12, 0.35);
  };

  kit.add(geo, { id: ID.LEAF, color: colorFn, sway: swayFn, pos: [cx, cy, cz] });
  kit.add(CORE_GEO, {
    id: ID.LEAF,
    color: colorFn,
    sway: swayFn,
    pos: [cx, cy - droop * 0.25, cz],
    scale: [rx * 0.58, ry * 0.58, rz * 0.58],
  });
}

function trunkColor(hex, variation = 0.08) {
  const base = new THREE.Color(hex);
  return (x, y, z) => {
    const k = 1 - variation + variation * (0.5 + 0.5 * Math.sin(y * 1.9 + x * 2.3 - z * 1.7));
    return base.clone().multiplyScalar(k);
  };
}

function buildPineVariant(seed, leanX, leanZ, heightTarget, padSpecs) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#3a2a22', 0.12);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.05 + (Math.hypot(x, z) / 4.5) * 0.03, 0, 0.07);

  // Curving, leaning trunk
  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.35, heightTarget * 0.28, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.85, heightTarget * 0.58, leanZ * 0.65),
    new THREE.Vector3(leanX * 0.62, heightTarget * 0.82, leanZ * 0.95),
    new THREE.Vector3(leanX * 0.92, heightTarget * 0.95, leanZ * 0.88),
  ];
  kit.add(makeTaperedTube(trunkPts, 0.34, 0.08, 8, 6), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

  const curve = new THREE.CatmullRomCurve3(trunkPts);
  let maxR = 2.2;
  for (const p of padSpecs) maxR = Math.max(maxR, Math.hypot(p.x, p.z) + p.rx);

  for (const p of padSpecs) {
    const anchor = curve.getPoint(p.t);
    const mid = new THREE.Vector3(
      lerp(anchor.x, p.x, 0.52) + (rand() - 0.5) * 0.25,
      lerp(anchor.y, p.y, 0.42) - 0.15,
      lerp(anchor.z, p.z, 0.52) + (rand() - 0.5) * 0.25
    );
    const end = new THREE.Vector3(p.x, p.y - p.ry * 0.15, p.z);
    kit.add(makeTaperedTube([anchor, mid, end], p.r0, 0.06, 5, 5), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

    addLeafCluster(kit, {
      cx: p.x, cy: p.y, cz: p.z,
      rx: p.rx, ry: p.ry, rz: p.rz,
      cards: p.cards, rand,
      baseColor: '#3f4d2b', altColor: '#4c5b34',
      treeH: heightTarget, maxR,
    });
  }

  return kit.build();
}

function buildMapleVariant(seed, heightTarget, clusterSpecs) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#3a2a22', 0.1);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.05 + (Math.hypot(x, z) / 3.5) * 0.03, 0, 0.07);

  // Short trunk splitting into forks
  const forkY = heightTarget * 0.3;
  kit.add(makeTaperedTube([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rand() - 0.5) * 0.15, forkY * 0.5, (rand() - 0.5) * 0.15),
    new THREE.Vector3(0, forkY, 0),
  ], 0.28, 0.17, 4, 6), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

  const forkBase = new THREE.Vector3(0, forkY - 0.08, 0);
  let maxR = 2.0;
  for (const c of clusterSpecs) maxR = Math.max(maxR, Math.hypot(c.x, c.z) + c.rx);

  // Real forked branches reaching into crown clusters
  const boughs = clusterSpecs.filter((c) => c.branch);
  for (const b of boughs) {
    const mid = new THREE.Vector3(b.x * 0.48, lerp(forkY, b.y, 0.45), b.z * 0.48);
    const tip = new THREE.Vector3(b.x * 0.9, b.y - 0.15, b.z * 0.9);
    kit.add(makeTaperedTube([forkBase, mid, tip], 0.13, 0.06, 4, 5), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
  }

  for (const c of clusterSpecs) {
    addLeafCluster(kit, {
      cx: c.x, cy: c.y, cz: c.z,
      rx: c.rx, ry: c.ry, rz: c.rz,
      cards: c.cards, rand,
      baseColor: '#a5622b', altColor: '#c08a3c',
      treeH: heightTarget, maxR,
    });
  }

  return kit.build();
}

function buildCedarVariant(seed, heightTarget, tierCount, cardsPerTier) {
  const rand = rng(seed);
  const kit = new Kit();
  const barkCol = trunkColor('#3a2a22', 0.09);
  const trunkSway = (x, y, z) => clamp((y / heightTarget) * 0.04, 0, 0.05);

  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rand() - 0.5) * 0.12, heightTarget * 0.35, (rand() - 0.5) * 0.12),
    new THREE.Vector3((rand() - 0.5) * 0.15, heightTarget * 0.7, (rand() - 0.5) * 0.15),
    new THREE.Vector3(0, heightTarget * 0.97, 0),
  ];
  kit.add(makeTaperedTube(trunkPts, 0.36, 0.07, 9, 6), { id: ID.TRUNK, color: barkCol, sway: trunkSway });

  const startY = heightTarget * 0.32;
  const maxR = 2.1;

  for (let i = 0; i < tierCount; i++) {
    const f = i / Math.max(1, tierCount - 1);
    const y = lerp(startY, heightTarget * 0.95, f);
    const radius = lerp(1.85, 0.58, Math.pow(f, 0.85));
    const ry = lerp(0.75, 0.48, f);
    const ang = i * 2.1 + rand() * 0.5;
    const offR = f < 0.85 ? 0.25 : 0.05;
    const cx = Math.cos(ang) * offR;
    const cz = Math.sin(ang) * offR;

    // Drooping short branches inside the lower/mid tiers
    if (i < tierCount - 1 && i % 2 === 0) {
      for (let b = 0; b < 2; b++) {
        const ba = ang + b * Math.PI + (rand() - 0.5) * 0.5;
        const bx = Math.cos(ba) * radius * 0.72;
        const bz = Math.sin(ba) * radius * 0.72;
        kit.add(makeTaperedTube([
          new THREE.Vector3(0, y + 0.1, 0),
          new THREE.Vector3(bx * 0.55, y - 0.08, bz * 0.55),
          new THREE.Vector3(bx, y - 0.28, bz),
        ], 0.08, 0.055, 3, 5), { id: ID.TRUNK, color: barkCol, sway: trunkSway });
      }
    }

    addLeafCluster(kit, {
      cx, cy: y, cz,
      rx: radius, ry, rz: radius * (0.9 + rand() * 0.2),
      cards: cardsPerTier, rand,
      baseColor: '#353d22', altColor: '#3f4929',
      treeH: heightTarget, maxR, droop: lerp(0.42, 0.14, f),
    });
  }

  return kit.build();
}

function createTreeGeometries() {
  // 2 old Japanese pines (6 to 9 m)
  const pine1 = buildPineVariant(101, 1.35, -0.55, 7.4, [
    { t: 0.45, x: -1.65, y: 3.7, z: 0.85, rx: 1.55, ry: 0.52, rz: 1.35, r0: 0.12, cards: 75 },
    { t: 0.58, x: 2.15, y: 4.5, z: -0.95, rx: 1.75, ry: 0.56, rz: 1.45, r0: 0.13, cards: 82 },
    { t: 0.70, x: -0.85, y: 5.5, z: -1.85, rx: 1.45, ry: 0.50, rz: 1.35, r0: 0.11, cards: 72 },
    { t: 0.82, x: 1.85, y: 6.2, z: 1.15, rx: 1.50, ry: 0.48, rz: 1.25, r0: 0.10, cards: 72 },
    { t: 0.92, x: -1.15, y: 6.9, z: 0.45, rx: 1.35, ry: 0.46, rz: 1.20, r0: 0.09, cards: 68 },
    { t: 0.99, x: 1.15, y: 7.5, z: -0.45, rx: 1.60, ry: 0.50, rz: 1.40, r0: 0.08, cards: 78 },
  ]);

  const pine2 = buildPineVariant(202, -1.6, 0.7, 8.6, [
    { t: 0.42, x: 1.75, y: 4.0, z: -0.95, rx: 1.65, ry: 0.54, rz: 1.40, r0: 0.12, cards: 75 },
    { t: 0.54, x: -2.25, y: 4.9, z: 1.25, rx: 1.85, ry: 0.58, rz: 1.50, r0: 0.13, cards: 80 },
    { t: 0.65, x: 0.65, y: 5.8, z: 1.95, rx: 1.50, ry: 0.50, rz: 1.35, r0: 0.11, cards: 70 },
    { t: 0.75, x: -2.45, y: 6.6, z: -0.75, rx: 1.60, ry: 0.50, rz: 1.40, r0: 0.10, cards: 72 },
    { t: 0.85, x: 0.95, y: 7.4, z: -1.55, rx: 1.40, ry: 0.46, rz: 1.25, r0: 0.09, cards: 68 },
    { t: 0.93, x: -1.85, y: 8.1, z: 0.95, rx: 1.45, ry: 0.46, rz: 1.30, r0: 0.08, cards: 68 },
    { t: 0.99, x: -1.35, y: 8.7, z: 0.45, rx: 1.65, ry: 0.52, rz: 1.45, r0: 0.07, cards: 76 },
  ]);

  // 2 round maples or cherries (5 to 6 m, wide crown)
  const maple1 = buildMapleVariant(303, 5.4, [
    { x: -1.45, y: 3.1, z: 0.85, rx: 1.35, ry: 0.95, rz: 1.25, cards: 72, branch: true },
    { x: 1.55, y: 3.3, z: 0.65, rx: 1.40, ry: 0.95, rz: 1.30, cards: 72, branch: true },
    { x: -0.85, y: 3.5, z: -1.40, rx: 1.30, ry: 0.90, rz: 1.30, cards: 68, branch: true },
    { x: 1.10, y: 3.7, z: -1.15, rx: 1.25, ry: 0.90, rz: 1.20, cards: 68, branch: true },
    { x: -1.05, y: 4.3, z: -0.15, rx: 1.25, ry: 0.88, rz: 1.25, cards: 68, branch: false },
    { x: 0.95, y: 4.4, z: 0.25, rx: 1.25, ry: 0.88, rz: 1.20, cards: 68, branch: false },
    { x: -0.10, y: 4.2, z: 1.25, rx: 1.20, ry: 0.85, rz: 1.15, cards: 65, branch: false },
    { x: 0.05, y: 4.9, z: -0.15, rx: 1.35, ry: 0.92, rz: 1.30, cards: 74, branch: false },
  ]);

  const maple2 = buildMapleVariant(404, 5.8, [
    { x: -1.65, y: 3.2, z: -0.45, rx: 1.35, ry: 0.92, rz: 1.30, cards: 64, branch: true },
    { x: 1.60, y: 3.4, z: 0.85, rx: 1.35, ry: 0.92, rz: 1.25, cards: 64, branch: true },
    { x: 0.15, y: 3.3, z: 1.55, rx: 1.30, ry: 0.90, rz: 1.25, cards: 62, branch: true },
    { x: -0.45, y: 3.6, z: -1.55, rx: 1.30, ry: 0.90, rz: 1.25, cards: 62, branch: true },
    { x: 1.25, y: 4.1, z: -0.85, rx: 1.20, ry: 0.85, rz: 1.20, cards: 62, branch: false },
    { x: -1.15, y: 4.3, z: 0.95, rx: 1.25, ry: 0.85, rz: 1.20, cards: 62, branch: false },
    { x: 0.55, y: 4.7, z: 0.65, rx: 1.20, ry: 0.85, rz: 1.15, cards: 62, branch: false },
    { x: -0.65, y: 4.8, z: -0.45, rx: 1.20, ry: 0.85, rz: 1.15, cards: 62, branch: false },
    { x: 0.10, y: 5.3, z: 0.05, rx: 1.25, ry: 0.88, rz: 1.25, cards: 66, branch: false },
  ]);

  // 2 tall narrow cedars (11 to 15 m)
  const cedar1 = buildCedarVariant(505, 11.8, 9, 64);
  const cedar2 = buildCedarVariant(606, 14.2, 10, 60);

  return [pine1, pine2, maple1, maple2, cedar1, cedar2];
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

export function createTrees() {
  const rand = rng(90421);
  const group = new THREE.Group();
  const colliders = [];

  const treeGeos = createTreeGeometries();
  const placements = treeGeos.map(() => []);
  const placed = [];

  const addTree = (variant, x, z, rotY, scale) => {
    const y = height(x, z) - 0.15;
    placements[variant].push({ x, y, z, rotY, scale });
    placed.push({ x, z });
    colliders.push({ x, z, r: 0.45 });
  };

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

  const dummy = new THREE.Object3D();
  for (let v = 0; v < treeGeos.length; v++) {
    const list = placements[v];
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(treeGeos[v], surface, list.length);
    mesh.frustumCulled = false;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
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
  group.add(rockMesh);

  // Trunks are round posts; rocks are real shapes the player can stand on.
  return { group, trunks: colliders, solid: mergeGeometries(rocks) };
}
