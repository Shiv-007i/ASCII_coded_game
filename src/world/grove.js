import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ID, rng, clamp, lerp, smooth } from '../kit.js';
import { surface } from '../surface.js';
import { height, roadDistance, pondDistance, PLACES, inStreet } from './terrain.js';

const CHUNK = 25;
const LOD_DIST2 = 38 * 38;
const TARGET_CULMS = 900;
const TARGET_BOULDERS = 60;

function makeBuffer(pos, nrm, col, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(mat), 3));
  return g;
}

function buildTube(points, radii, colors, sways, radSeg, id = ID.TRUNK) {
  const count = points.length;
  const tangents = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(count - 1, i + 1)];
    return new THREE.Vector3().subVectors(b, a).normalize();
  });
  const ref = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(tangents[0], ref).normalize();
  const v = new THREE.Vector3().crossVectors(tangents[0], u).normalize();
  const axis = new THREE.Vector3();

  const rings = [];
  const ringNorms = [];
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      axis.crossVectors(tangents[i - 1], tangents[i]);
      const len = axis.length();
      if (len > 1e-6) {
        axis.divideScalar(len);
        u.applyAxisAngle(axis, Math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1, 1)));
      }
      u.addScaledVector(tangents[i], -u.dot(tangents[i])).normalize();
      v.crossVectors(tangents[i], u).normalize();
    }
    const i0 = Math.max(0, i - 1), i1 = Math.min(count - 1, i + 1);
    const dy = Math.max(points[i0].distanceTo(points[i1]), 1e-4);
    const dr = (radii[i1] - radii[i0]) / dy;
    const p = points[i], r = radii[i], tng = tangents[i];
    const pts = [], nms = [];
    for (let j = 0; j < radSeg; j++) {
      const a = (j / radSeg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const rad = new THREE.Vector3(u.x * ca + v.x * sa, u.y * ca + v.y * sa, u.z * ca + v.z * sa).normalize();
      pts.push(new THREE.Vector3(p.x + rad.x * r, p.y + rad.y * r, p.z + rad.z * r));
      nms.push(rad.clone().addScaledVector(tng, -dr).normalize());
    }
    rings.push(pts);
    ringNorms.push(nms);
  }

  const pos = [], nrm = [], col = [], mat = [];
  const push = (i, j) => {
    const p = rings[i][j], n = ringNorms[i][j], c = colors[i];
    pos.push(p.x, p.y, p.z);
    nrm.push(n.x, n.y, n.z);
    col.push(c.r, c.g, c.b);
    mat.push(id, 0, sways[i]);
  };
  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < radSeg; j++) {
      const jn = (j + 1) % radSeg;
      push(i, j); push(i, jn); push(i + 1, j);
      push(i, jn); push(i + 1, jn); push(i + 1, j);
    }
  }
  return makeBuffer(pos, nrm, col, mat);
}

function pushLeafBlade(pos, nrm, col, mat, origin, dir, len, wid, droop, cBase, cTip, swayFn) {
  const fwd = dir.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(up, fwd);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const perp = new THREE.Vector3().crossVectors(fwd, side).normalize();

  const p0 = origin.clone();
  const mid = origin.clone().addScaledVector(fwd, len * 0.44).addScaledVector(perp, len * 0.04);
  const p1 = mid.clone().addScaledVector(side, -wid * 0.5);
  const p2 = mid.clone().addScaledVector(side, wid * 0.5);
  const p3 = origin.clone().addScaledVector(fwd, len).addScaledVector(up, -len * droop);

  const fn1 = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
  const fn2 = new THREE.Vector3().subVectors(p3, p1).cross(new THREE.Vector3().subVectors(p2, p1)).normalize();
  const n1 = fn1.addScaledVector(up, 0.7).normalize();
  const n2 = fn2.addScaledVector(up, 0.7).normalize();

  const emit = (p, n, c) => {
    pos.push(p.x, p.y, p.z);
    nrm.push(n.x, n.y, n.z);
    col.push(c.r, c.g, c.b);
    mat.push(ID.LEAF, 0, swayFn(p.y));
  };
  const cMid = cBase.clone().lerp(cTip, 0.5);
  emit(p0, n1, cBase); emit(p1, n1, cMid); emit(p2, n1, cMid);
  emit(p1, n2, cMid); emit(p3, n2, cTip); emit(p2, n2, cMid);
}

function buildBambooVariant(seed, h, r0, bowX, bowZ, nodeTs, twigCount, bladeTarget, palette) {
  const rand = rng(seed);
  const swayAt = (y) => Math.pow(clamp(y / h, 0, 1), 1.25) * 0.9;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(bowX * 0.18, h * 0.30, bowZ * 0.18),
    new THREE.Vector3(bowX * 0.58, h * 0.64, bowZ * 0.55),
    new THREE.Vector3(bowX, h, bowZ),
  ]);

  const cRoot = new THREE.Color(palette.root);
  const cMid = new THREE.Color(palette.mid);
  const cTop = new THREE.Color(palette.top);
  const cRing = new THREE.Color(palette.ring);
  const cShade = new THREE.Color(palette.shade);
  const culmCol = (t) => t < 0.45 ? cRoot.clone().lerp(cMid, t / 0.45) : cMid.clone().lerp(cTop, (t - 0.45) / 0.55);
  const culmRad = (t) => r0 * lerp(1.0, 0.34, Math.pow(t, 0.95));

  // Near culm: 6 nodes * 3 rings + base + tip = 20 loops (19 * 5 * 2 = 190 tris)
  const pts = [], rads = [], cols = [], sws = [];
  const addLoop = (t, rMul, c) => {
    const p = curve.getPoint(clamp(t, 0, 1));
    pts.push(p);
    rads.push(culmRad(t) * rMul);
    cols.push(c);
    sws.push(swayAt(p.y));
  };
  addLoop(0, 1.08, cRoot);
  for (const nt of nodeTs) {
    addLoop(nt - 0.011, 0.96, cShade);
    addLoop(nt, 1.25, cRing);
    addLoop(nt + 0.011, 1.0, culmCol(nt));
  }
  addLoop(1, 1.0, cTop);

  const nearParts = [buildTube(pts, rads, cols, sws, 5, ID.TRUNK)];

  // Far culm: 4 segments, 4 sides = 32 tris
  const fPts = [], fRads = [], fCols = [], fSws = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const p = curve.getPoint(t);
    fPts.push(p);
    fRads.push(culmRad(t) * 1.12);
    fCols.push(i > 0 && i < 4 ? culmCol(t).lerp(cRing, 0.35) : culmCol(t));
    fSws.push(swayAt(p.y));
  }
  const farParts = [buildTube(fPts, fRads, fCols, fSws, 4, ID.TRUNK)];

  // Twigs and upper-half leaf sprays
  const lBase = new THREE.Color(palette.leafDark);
  const lMid = new THREE.Color(palette.leafMid);
  const lTip = new THREE.Color(palette.leafTip);
  const sprays = [];

  for (let i = 0; i < twigCount; i++) {
    const t = lerp(0.50, 0.93, i / Math.max(1, twigCount - 1));
    const anchor = curve.getPoint(t);
    const ang = i * 2.39996 + rand() * 0.55;
    const reach = lerp(0.55, 0.85, rand()) * lerp(1.1, 0.72, (t - 0.5) / 0.45);
    const dir = new THREE.Vector3(Math.cos(ang), 0.32 + rand() * 0.25, Math.sin(ang)).normalize();
    const tip = anchor.clone().addScaledVector(dir, reach);
    const c = culmCol(t).lerp(cShade, 0.3);
    nearParts.push(buildTube([anchor, tip], [0.015, 0.006], [c, c], [swayAt(anchor.y), swayAt(tip.y)], 3, ID.TRUNK));
    sprays.push({ pos: anchor.clone().addScaledVector(dir, reach * 0.58), dir, shade: t });
    sprays.push({ pos: tip, dir, shade: Math.min(1, t + 0.08) });
  }
  // Crown sprays at top of culm
  for (let k = 0; k < 2; k++) {
    const t = 0.96 + k * 0.03;
    const ang = rand() * Math.PI * 2;
    sprays.push({ pos: curve.getPoint(t), dir: new THREE.Vector3(Math.cos(ang) * 0.7, 0.65, Math.sin(ang) * 0.7).normalize(), shade: 1 });
  }

  const nPos = [], nNrm = [], nCol = [], nMat = [];
  const perSpray = Math.floor(bladeTarget / sprays.length);
  const extra = bladeTarget - perSpray * sprays.length;
  for (let s = 0; s < sprays.length; s++) {
    const sp = sprays[s];
    const count = perSpray + (s < extra ? 1 : 0);
    const baseYaw = Math.atan2(sp.dir.z, sp.dir.x);
    for (let b = 0; b < count; b++) {
      const spread = ((b / Math.max(1, count - 1)) - 0.5) * 2.1 + (rand() - 0.5) * 0.45;
      const yaw = baseYaw + spread;
      const pitch = -0.18 + (rand() - 0.35) * 0.72;
      const d = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
      const len = 0.42 + rand() * 0.28;
      const wid = 0.068 + rand() * 0.032;
      const droop = 0.22 + rand() * 0.28;
      const cb = lBase.clone().lerp(lMid, clamp(sp.shade * 0.65 + rand() * 0.25));
      const ct = lMid.clone().lerp(lTip, clamp(sp.shade * 0.6 + rand() * 0.4));
      pushLeafBlade(nPos, nNrm, nCol, nMat, sp.pos, d, len, wid, droop, cb, ct, swayAt);
    }
  }
  nearParts.push(makeBuffer(nPos, nNrm, nCol, nMat));

  // Far leaves: 24 wider drooping blades (48 tris -> total 80 tris < 90)
  const fPos = [], fNrm = [], fCol = [], fMat = [];
  const farCount = 24;
  for (let b = 0; b < farCount; b++) {
    const sp = sprays[Math.floor((b / farCount) * sprays.length)];
    const yaw = Math.atan2(sp.dir.z, sp.dir.x) + (rand() - 0.5) * 2.4;
    const pitch = -0.14 + (rand() - 0.35) * 0.68;
    const d = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    const len = 0.62 + rand() * 0.30;
    const wid = 0.14 + rand() * 0.06;
    const droop = 0.22 + rand() * 0.26;
    const cb = lBase.clone().lerp(lMid, clamp(sp.shade * 0.65 + rand() * 0.25));
    const ct = lMid.clone().lerp(lTip, clamp(sp.shade * 0.6 + rand() * 0.4));
    pushLeafBlade(fPos, fNrm, fCol, fMat, sp.pos, d, len, wid, droop, cb, ct, swayAt);
  }
  farParts.push(makeBuffer(fPos, fNrm, fCol, fMat));

  const near = mergeGeometries(nearParts);
  const far = mergeGeometries(farParts);
  near.computeBoundingSphere();
  far.computeBoundingSphere();
  return { near, far, baseH: h, baseR: r0 };
}

function createBoulderGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.5, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = 0.84 + 0.15 * Math.sin(x * 6.2 + y * 4.8 - z * 3.8) + 0.09 * Math.cos(y * 8.6 + z * 6.4 + x * 3.2);
    p.setXYZ(i, x * d, (y < 0 ? y * 0.68 : y * 0.86) * d, z * d);
  }
  geo.computeVertexNormals();
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const np = nonIdx.attributes.position;
  const nn = nonIdx.attributes.normal;
  const stoneDark = new THREE.Color('#4a4c45');
  const stoneLight = new THREE.Color('#706f66');
  const mossDark = new THREE.Color('#3b4e24');
  const mossLight = new THREE.Color('#5a7132');
  const cols = new Float32Array(np.count * 3);
  const mats = new Float32Array(np.count * 3);
  for (let i = 0; i < np.count; i++) {
    const x = np.getX(i), y = np.getY(i), z = np.getZ(i);
    const ny = nn.getY(i);
    const patch = 0.5 + 0.5 * Math.sin(x * 7.5 + z * 6.1 + y * 3.0);
    const moss = smooth(0.32, 0.72, ny + patch * 0.22 - 0.08);
    const stone = stoneDark.clone().lerp(stoneLight, smooth(-0.35, 0.35, y) * 0.7 + patch * 0.3);
    const green = mossDark.clone().lerp(mossLight, patch * 0.7 + smooth(0.05, 0.45, y) * 0.3);
    stone.lerp(green, moss * 0.92).toArray(cols, i * 3);
    mats.set([ID.STONE, 0, 0], i * 3);
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  nonIdx.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  for (const name of Object.keys(nonIdx.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'color' && name !== 'aMat') nonIdx.deleteAttribute(name);
  }
  nonIdx.computeBoundingSphere();
  return nonIdx;
}

function blocked(x, z) {
  if (roadDistance(x, z) < 3.2 || pondDistance(x, z) < 1.25 || inStreet(x, z, 0)) return true;
  for (const p of Object.values(PLACES)) {
    if (Math.hypot(x - p.x, z - p.z) < p.flat + 1) return true;
  }
  return false;
}

// A few thick stands of bamboo at given places, for the lake.
export function buildBamboo(places, rand) {
  const palette = { root: '#1d3527', mid: '#2f5a3e', top: '#4d7d50', ring: '#9fbf98', shade: '#1a2c22', leafDark: '#183226', leafMid: '#2c5a40', leafTip: '#5f9468' };
  const kinds = [buildBambooVariant(11, 8.6, 0.052, 0.55, -0.22, [0.13, 0.26, 0.39, 0.53, 0.67, 0.81], 5, 84, palette), buildBambooVariant(23, 9.2, 0.056, -0.45, 0.48, [0.12, 0.25, 0.38, 0.52, 0.66, 0.8], 6, 84, palette)];
  const group = new THREE.Group(), o = new THREE.Object3D(), spots = kinds.map(() => []);
  for (const p of places) for (let i = 0; i < 26; i++) { const a = rand() * 6.283, r = Math.sqrt(rand()) * 4.2; spots[i % 2].push([p.x + Math.cos(a) * r, p.y - 0.2, p.z + Math.sin(a) * r, rand() * 6.283, 1.05 + rand() * 0.55, (rand() - 0.5) * 0.1]); }
  kinds.forEach((k, j) => { const mesh = new THREE.InstancedMesh(k.near, surface, spots[j].length); spots[j].forEach(([x, y, z, turn, size, tilt], i) => { o.position.set(x, y, z); o.rotation.set(tilt, turn, tilt); o.scale.set(size * 1.7, size * 1.35, size * 1.7); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.layers.enable(1); mesh.frustumCulled = false; group.add(mesh); });
  return group;
}

export function createGrove(line) {
  const group = new THREE.Group();
  if (!line || line.length < 2) return { group, update() {} };

  const segs = [];
  let totalLen = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) continue;
    const tx = dx / len, tz = dz / len;
    // Left of walking direction (dx, dz) is (dz, -dx)
    segs.push({ ax, az, dx, dz, len, invLen2: 1 / (len * len), nx: tz, nz: -tx, tx, tz, start: totalLen });
    totalLen += len;
  }
  if (totalLen < 1e-3) return { group, update() {} };

  const sampleAt = (s) => {
    const cs = clamp(s, 0, totalLen);
    let seg = segs[segs.length - 1];
    for (let i = 0; i < segs.length; i++) {
      if (cs <= segs[i].start + segs[i].len) { seg = segs[i]; break; }
    }
    const f = (cs - seg.start) / seg.len;
    return { x: seg.ax + seg.dx * f, z: seg.az + seg.dz * f, nx: seg.nx, nz: seg.nz, tx: seg.tx, tz: seg.tz };
  };

  const distToLine = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const px = x - s.ax, pz = z - s.az;
      const t = clamp((px * s.dx + pz * s.dz) * s.invLen2, 0, 1);
      const u = px - s.dx * t, v = pz - s.dz * t;
      const d = u * u + v * v;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  const rand = rng(44109);
  const variants = [
    buildBambooVariant(11, 8.6, 0.052, 0.55, -0.22, [0.13, 0.26, 0.39, 0.53, 0.67, 0.81], 5, 84, {
      root: '#31421d', mid: '#5d732c', top: '#83983a', ring: '#bfc582', shade: '#33401a',
      leafDark: '#2f451d', leafMid: '#4e6c28', leafTip: '#7d9336',
    }),
    buildBambooVariant(23, 9.2, 0.056, -0.45, 0.48, [0.12, 0.25, 0.38, 0.52, 0.66, 0.80], 6, 84, {
      root: '#37481e', mid: '#6b7e30', top: '#94a23e', ring: '#c8cc88', shade: '#38461c',
      leafDark: '#344c20', leafMid: '#56742b', leafTip: '#899b3a',
    }),
    buildBambooVariant(37, 9.7, 0.058, 0.32, 0.62, [0.14, 0.27, 0.41, 0.55, 0.69, 0.83], 5, 88, {
      root: '#2c3d1b', mid: '#536928', top: '#798e35', ring: '#b6bd7a', shade: '#2f3c18',
      leafDark: '#2a401b', leafMid: '#486526', leafTip: '#738933',
    }),
  ];
  const boulderGeo = createBoulderGeometry();

  const chunks = new Map();
  const getChunk = (x, z) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let c = chunks.get(key);
    if (!c) {
      c = { culms: variants.map(() => []), boulders: [], sumX: 0, sumY: 0, sumZ: 0, n: 0, near: [], far: [], isNear: null };
      chunks.set(key, c);
    }
    return c;
  };

  const culmPts = [];
  const tryCulm = (s, off) => {
    if (off < 0.5 || off > 7.0) return false;
    const p = sampleAt(s);
    const x = p.x + p.nx * off;
    const z = p.z + p.nz * off;
    if (distToLine(x, z) < 0.48 || blocked(x, z)) return false;
    const vIdx = Math.floor(rand() * variants.length);
    const v = variants[vIdx];
    const targetH = lerp(7, 11, rand());
    const targetR = lerp(0.04, 0.07, rand());
    const sy = targetH / v.baseH;
    const sr = targetR / v.baseR;
    const y = height(x, z) - 0.16;
    const ch = getChunk(x, z);
    ch.culms[vIdx].push({ x, y, z, sr, sy, rotY: rand() * Math.PI * 2, tiltX: (rand() - 0.5) * 0.09, tiltZ: (rand() - 0.5) * 0.09 });
    ch.sumX += x; ch.sumY += y + targetH * 0.45; ch.sumZ += z; ch.n++;
    culmPts.push({ x, z });
    return true;
  };

  // Clumped bamboo pass
  const clumpCount = 132;
  for (let i = 0; i < clumpCount && culmPts.length < TARGET_CULMS; i++) {
    const cs = ((i + rand() * 0.85) / clumpCount) * totalLen;
    const co = lerp(1.1, 6.2, Math.pow(rand(), 0.85));
    const per = 5 + Math.floor(rand() * 6);
    const spread = 0.45 + rand() * 0.75;
    for (let k = 0; k < per * 2 && culmPts.length < TARGET_CULMS; k++) {
      if (k >= per && rand() < 0.65) break;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * spread;
      tryCulm(cs + Math.cos(a) * r, co + Math.sin(a) * r);
    }
  }
  // Top up to ~900 culms where exclusions skipped earlier clumps
  for (let tries = 0; tries < 5000 && culmPts.length < TARGET_CULMS; tries++) {
    tryCulm(rand() * totalLen, lerp(0.5, 7.0, rand()));
  }

  // About 60 mossy boulders scattered between the bamboo
  const placedRocks = [];
  for (let tries = 0; tries < 2200 && placedRocks.length < TARGET_BOULDERS; tries++) {
    const s = rand() * totalLen;
    const off = lerp(0.65, 6.5, Math.pow(rand(), 0.9));
    const p = sampleAt(s);
    const x = p.x + p.nx * off;
    const z = p.z + p.nz * off;
    if (distToLine(x, z) < 0.5 || blocked(x, z)) continue;
    let tooClose = false;
    for (let i = 0; i < placedRocks.length; i++) {
      const r = placedRocks[i];
      if (Math.hypot(x - r.x, z - r.z) < 1.25) { tooClose = true; break; }
    }
    if (tooClose) continue;
    const size = lerp(0.5, 1.6, Math.pow(rand(), 1.15));
    const sx = size * lerp(0.82, 1.18, rand());
    const sy = size * lerp(0.58, 0.95, rand());
    const sz = size * lerp(0.82, 1.18, rand());
    const y = height(x, z) - sy * 0.22;
    const ch = getChunk(x, z);
    ch.boulders.push({ x, y, z, sx, sy, sz, rotX: (rand() - 0.5) * 0.4, rotY: rand() * Math.PI * 2, rotZ: (rand() - 0.5) * 0.4 });
    if (!ch.n) { ch.sumX += x; ch.sumY += y + sy * 0.4; ch.sumZ += z; ch.n++; }
    placedRocks.push({ x, z });
  }

  // Build one InstancedMesh per chunk and variant (near + far for bamboo, single for boulders)
  const dummy = new THREE.Object3D();
  const chunkList = [];
  for (const ch of chunks.values()) {
    if (!ch.n) continue;
    ch.center = new THREE.Vector3(ch.sumX / ch.n, ch.sumY / ch.n, ch.sumZ / ch.n);
    for (let vIdx = 0; vIdx < variants.length; vIdx++) {
      const list = ch.culms[vIdx];
      if (!list.length) continue;
      const near = new THREE.InstancedMesh(variants[vIdx].near, surface, list.length);
      const far = new THREE.InstancedMesh(variants[vIdx].far, surface, list.length);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(it.tiltX, it.rotY, it.tiltZ);
        dummy.scale.set(it.sr, it.sy, it.sr);
        dummy.updateMatrix();
        near.setMatrixAt(i, dummy.matrix);
        far.setMatrixAt(i, dummy.matrix);
      }
      for (const mesh of [near, far]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.frustumCulled = true;
        mesh.layers.set(0);
        group.add(mesh);
      }
      far.visible = false;
      ch.near.push(near);
      ch.far.push(far);
    }
    if (ch.boulders.length) {
      const rockMesh = new THREE.InstancedMesh(boulderGeo, surface, ch.boulders.length);
      for (let i = 0; i < ch.boulders.length; i++) {
        const b = ch.boulders[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rotX, b.rotY, b.rotZ);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(i, dummy.matrix);
      }
      rockMesh.instanceMatrix.needsUpdate = true;
      rockMesh.computeBoundingSphere();
      rockMesh.frustumCulled = true;
      rockMesh.layers.set(0);
      group.add(rockMesh);
    }
    ch.isNear = true;
    chunkList.push(ch);
  }

  function update(camera) {
    const camPos = camera.position;
    for (let i = 0; i < chunkList.length; i++) {
      const ch = chunkList[i];
      const showNear = ch.center.distanceToSquared(camPos) < LOD_DIST2;
      if (showNear === ch.isNear) continue;
      ch.isNear = showNear;
      for (let j = 0; j < ch.near.length; j++) {
        ch.near[j].visible = showNear;
        ch.far[j].visible = !showNear;
      }
    }
  }

  return { group, update };
}
