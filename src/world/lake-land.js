import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, smooth, clamp, lerp } from '../kit.js';
import { torii, curvedRoof } from './shrines.js';

const WATER_Y = 0.1;
const CX = 0;
const CZ = -9;

const C = {
  rockDeep: new THREE.Color('#15161f'),
  rockMid: new THREE.Color('#20222f'),
  rockLight: new THREE.Color('#2a2c3a'),
  foamLow: new THREE.Color('#8c99a8'),
  foamMid: new THREE.Color('#4a5464'),
  woodDark: new THREE.Color('#2a1512'),
  woodWet: new THREE.Color('#1b0e0c'),
  woodWarm: new THREE.Color('#3c1f19'),
  roof: new THREE.Color('#161822'),
  roofEdge: new THREE.Color('#222534'),
  lacquerDark: new THREE.Color('#7e1a14'),
  lacquerMid: new THREE.Color('#992018'),
  lacquerBright: new THREE.Color('#b3261b'),
  bronzeDark: new THREE.Color('#33261b'),
  bronze: new THREE.Color('#533d29'),
  lightRed: new THREE.Color('#ff4a22'),
  lightMid: new THREE.Color('#ff6a2e'),
  lightWarm: new THREE.Color('#ff8a3c'),
};

const _tmp = new THREE.Color();

function finalize(geo) {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function flatRock(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function rockColor(baseMin, baseMax, y, ny = 0, wetTop = 0.9) {
  const wet = smooth(-0.2, wetTop, y);
  const top = clamp(ny * 0.55 + 0.15);
  return _tmp.copy(baseMin).lerp(baseMax, clamp(wet * 0.65 + top * 0.45)).clone();
}

function addKitTransformed(target, sourceKit, matrix) {
  for (const part of sourceKit.parts) {
    const g = part.clone();
    g.applyMatrix4(matrix);
    target.parts.push(g);
  }
}

// Reuses shrines.js torii() and remaps its palette to night lacquer/dark rock/dark roof.
function addDarkTorii(kit, width, height, { x = 0, y = 0, z = 0, rot = [0, 0, 0] } = {}) {
  const g = torii(width, height);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  const p = g.attributes.position;
  const col = g.attributes.color;
  const mat = g.attributes.aMat;
  for (let i = 0; i < p.count; i++) {
    const id = mat.getX(i);
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    if (id === ID.STONE) {
      const k = smooth(-0.4, 1.0, vy);
      _tmp.copy(C.rockDeep).lerp(C.rockLight, k * 0.72);
    } else if (id === ID.ROOF) {
      _tmp.copy(C.roof);
    } else if (col.getX(i) < 0.15) {
      _tmp.copy(C.woodDark);
    } else {
      const wet = smooth(0.0, 1.5, vy);
      const vary = 0.5 + 0.5 * Math.sin(vx * 0.55 + vy * 0.32 + vz * 0.48);
      _tmp.copy(C.lacquerDark).lerp(C.lacquerBright, clamp(vary * 0.5 + wet * 0.42));
    }
    _tmp.toArray(col.array, i * 3);
  }
  col.needsUpdate = true;
  kit.parts.push(g);
}

// Broken leaning torii built in local space; singlePillar leaves one column + snapped beam.
function addBrokenTorii(kit, width, h, { x, y, z, rot, singlePillar = false, rand }) {
  const local = new Kit();
  const halfSpan = width * 0.34;
  const postR = Math.max(0.18, h * 0.05);
  const postH = h * 0.94;
  const lean = 0.06;
  const lacquer = (vx, vy) =>
    C.lacquerDark.clone().lerp(C.lacquerMid, clamp(smooth(-1.0, h, vy) * 0.7 + 0.2));

  // Left pillar (always present)
  local.add(new THREE.CylinderGeometry(postR * 0.85, postR * 1.05, postH + 1.2, 8), {
    color: lacquer,
    id: ID.WOOD,
    pos: [-halfSpan + Math.sin(lean) * (postH * 0.5), postH * 0.5 - 0.6, 0],
    rot: [0, 0, -lean],
  });

  if (singlePillar) {
    // Jagged broken lower beam (nuki) extending partway across
    const nukiY = h * 0.72;
    local.add(new THREE.BoxGeometry(width * 0.46, Math.max(0.28, h * 0.062), Math.max(0.22, h * 0.048)), {
      color: lacquer,
      id: ID.WOOD,
      pos: [-halfSpan * 0.55, nukiY - 0.25, 0],
      rot: [0, 0, -0.22],
    });
    // Snapped upper lintel (kasagi) stub jutting past the single pillar
    const topLen = width * 0.52;
    local.add(new THREE.BoxGeometry(topLen, Math.max(0.32, h * 0.072), Math.max(0.36, h * 0.08)), {
      color: lacquer,
      id: ID.WOOD,
      pos: [-halfSpan * 0.52, h * 0.93 - 0.12, 0],
      rot: [0, 0, -0.14],
    });
    local.add(new THREE.BoxGeometry(topLen * 1.02, Math.max(0.16, h * 0.03), Math.max(0.42, h * 0.095)), {
      color: C.roof,
      id: ID.ROOF,
      pos: [-halfSpan * 0.52, h * 0.975 - 0.12, 0],
      rot: [0, 0, -0.14],
    });
    // Dark wood splinter block on wedge joint
    local.add(new THREE.BoxGeometry(postR * 3.0, Math.max(0.34, h * 0.078), Math.max(0.28, h * 0.06)), {
      color: C.woodDark,
      id: ID.WOOD,
      pos: [-halfSpan + Math.sin(lean) * nukiY, nukiY + 0.06, 0],
      rot: [0, 0, -0.08],
    });
    // Fallen second pillar stump emerging from the lake nearby
    local.add(new THREE.CylinderGeometry(postR * 0.88, postR, postH * 0.52, 8), {
      color: C.lacquerDark,
      id: ID.WOOD,
      pos: [halfSpan * 0.95, 0.35, 1.8],
      rot: [0.35, 0.25, 1.18],
    });
  } else {
    // Two pillars, one snapped shorter with broken tilted upper beams
    const rightScale = 0.62 + rand() * 0.25;
    local.add(new THREE.CylinderGeometry(postR * 0.86, postR * 1.05, postH * rightScale + 1.2, 8), {
      color: lacquer,
      id: ID.WOOD,
      pos: [halfSpan - Math.sin(lean) * (postH * rightScale * 0.5), postH * rightScale * 0.5 - 0.6, 0],
      rot: [0, 0, lean],
    });
    const nukiY = h * 0.72;
    const beamTilt = -0.18 - rand() * 0.14;
    local.add(new THREE.BoxGeometry(width * 0.72, Math.max(0.26, h * 0.06), Math.max(0.20, h * 0.045)), {
      color: lacquer,
      id: ID.WOOD,
      pos: [-width * 0.08, nukiY - 0.22, 0],
      rot: [0, 0, beamTilt],
    });
    local.add(new THREE.BoxGeometry(width * 0.64, Math.max(0.30, h * 0.068), Math.max(0.32, h * 0.075)), {
      color: lacquer,
      id: ID.WOOD,
      pos: [-width * 0.14, h * 0.92 - 0.18, 0],
      rot: [0, 0, beamTilt * 1.08],
    });
    local.add(new THREE.BoxGeometry(width * 0.66, Math.max(0.15, h * 0.028), Math.max(0.38, h * 0.088)), {
      color: C.roof,
      id: ID.ROOF,
      pos: [-width * 0.14, h * 0.96 - 0.18, 0],
      rot: [0, 0, beamTilt * 1.08],
    });
    local.add(new THREE.BoxGeometry(postR * 2.9, Math.max(0.34, h * 0.075), Math.max(0.26, h * 0.055)), {
      color: C.woodDark,
      id: ID.WOOD,
      pos: [-halfSpan + Math.sin(lean) * nukiY, nukiY + 0.04, 0],
      rot: [0, 0, beamTilt * 0.4],
    });
  }

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(1, 1, 1),
  );
  addKitTransformed(kit, local, m);
}

// ---------------------------------------------------------------------------
// NORTH: Lantern avenue, 4 standing torii, 5 broken torii (clear view x in [-4, 4])
// ---------------------------------------------------------------------------

function buildNorth(lights, rand) {
  const kit = new Kit();

  // 9 pairs of square lantern posts 3.4 m high with roof & 0.75 m glowing red paper box
  const roofGeo = curvedRoof(1.58, 1.58, 0.56, 0.18, 4);
  const postBaseGeo = flatRock(new THREE.CylinderGeometry(0.46, 0.58, 0.95, 6));
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const z = -29 - i * 6;
    const xAbs = lerp(7.5, 6.0, t);
    for (const side of [-1, 1]) {
      const x = side * xAbs;
      kit.add(postBaseGeo, {
        color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy),
        id: ID.STONE,
        pos: [x, -0.02, z],
        rot: [0, (i * 0.6) % (Math.PI * 2), 0],
      });
      // Square post rising to ~3.4 m (main shaft + cap platform holding the box)
      kit.add(new THREE.BoxGeometry(0.36, 2.75, 0.36), {
        color: (_, vy) => C.woodWet.clone().lerp(C.woodDark, smooth(0.0, 2.2, vy)),
        id: ID.WOOD,
        pos: [x, 1.48, z],
      });
      kit.add(new THREE.BoxGeometry(0.92, 0.16, 0.92), {
        color: C.woodDark,
        id: ID.WOOD,
        pos: [x, 2.86, z],
      });
      // Big 0.75 m glowing red paper lantern box
      const lanternCol = i % 2 === 0 ? C.lightRed : C.lightMid;
      kit.add(new THREE.BoxGeometry(0.75, 0.78, 0.75), {
        color: lanternCol,
        id: ID.LIGHT,
        emissive: 1.38,
        pos: [x, 3.32, z],
        solid: false,
      });
      // Corner mullions for strong crisp frame
      for (const sx of [-0.36, 0.36]) {
        for (const sz of [-0.36, 0.36]) {
          kit.add(new THREE.BoxGeometry(0.08, 0.84, 0.08), {
            color: C.woodDark,
            id: ID.WOOD,
            pos: [x + sx, 3.32, z + sz],
            solid: false,
          });
        }
      }
      // Little upturned roof + finial
      kit.add(roofGeo, {
        color: C.roof,
        id: ID.ROOF,
        pos: [x, 3.74, z],
      });
      kit.add(new THREE.CylinderGeometry(0.09, 0.15, 0.28, 6), {
        color: C.bronzeDark,
        id: ID.METAL,
        pos: [x, 4.35, z],
        solid: false,
      });

      // 6 real lights along the avenue (pairs 0, 3, 6)
      if (i === 0 || i === 3 || i === 6) {
        const strength = i === 0 ? 1.15 : i === 3 ? 0.95 : 0.78;
        lights.push({ x, y: 3.32, z, strength });
      }
    }
  }

  // 4 standing torii gates in the water along the avenue
  const gates = [
    { z: -34, w: 9.0 },
    { z: -48, w: 11.0 },
    { z: -64, w: 13.5 },
    { z: -84, w: 17.0 },
  ];
  for (const g of gates) {
    addDarkTorii(kit, g.w, g.w * 0.85, { x: 0, y: -0.35, z: g.z });
  }

  // 5 broken torii beside the avenue (|x| 17..38, z -36..-75, leaning 12..25 deg, half sunk)
  const brokenSpecs = [
    { x: -19.5, y: -1.65, z: -39, w: 8.6, rot: [0.06, 0.42, 0.26], singlePillar: false },   // ~15 deg
    { x: -26.5, y: -1.45, z: -54, w: 9.6, rot: [-0.05, -0.36, -0.35], singlePillar: true }, // ~20 deg, single pillar
    { x: -33.5, y: -2.05, z: -70, w: 10.6, rot: [0.08, 0.65, 0.42], singlePillar: false },  // ~24 deg
    { x: 21.5, y: -1.55, z: -43, w: 9.0, rot: [-0.04, -0.48, -0.24], singlePillar: false }, // ~14 deg
    { x: 30.5, y: -1.95, z: -66, w: 11.0, rot: [0.05, 0.30, 0.36], singlePillar: false },   // ~21 deg
  ];
  for (const spec of brokenSpecs) {
    addBrokenTorii(kit, spec.w, spec.w * 0.85, {
      x: spec.x,
      y: spec.y,
      z: spec.z,
      rot: spec.rot,
      singlePillar: spec.singlePillar,
      rand,
    });
  }

  return kit;
}

// ---------------------------------------------------------------------------
// WEST: Angular black cliff columns, 3 waterfalls, foam rocks, sakura spur & ledges
// ---------------------------------------------------------------------------

function makeCliffColumnGeometry(rTop, rBot, h, sides, rand) {
  const segsY = 4;
  const g = new THREE.CylinderGeometry(rTop, rBot, h, sides, segsY, false);
  const p = g.attributes.position;
  const ledgeRow = 1 + Math.floor(rand() * (segsY - 1));
  const phase = rand() * Math.PI * 2;
  const sideBias = Array.from({ length: sides }, () => 0.78 + rand() * 0.42);
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    const t = (vy + h * 0.5) / h; // 0 bottom, 1 top
    const dist = Math.hypot(vx, vz);
    if (dist > 0.05) {
      const ang = Math.atan2(vz, vx);
      const bucket = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * sides) % sides;
      let radial = sideBias[bucket];
      // Crisp horizontal shelf/ledge step
      const rowApprox = t * segsY;
      if (Math.abs(rowApprox - ledgeRow) < 0.35) radial *= 1.16;
      else if (rowApprox > ledgeRow + 0.35 && rowApprox < ledgeRow + 1.15) radial *= 0.86;
      // Subtle top crown flare or bevel
      if (t > 0.92) radial *= 0.92 + 0.14 * Math.sin(ang * 2 + phase);
      p.setX(i, vx * radial);
      p.setZ(i, vz * radial);
    } else if (vy > 0) {
      // Slight tilted faceted mesa cap
      p.setY(i, vy + (rand() - 0.5) * 1.1);
    }
    if (t > 0.1 && t < 0.98) {
      const yStep = Math.sin(Math.atan2(vz, vx) * 2 + phase + t * 5.0) * 0.55;
      p.setY(i, vy + yStep);
    }
  }
  return flatRock(g);
}

function makeRockBoulder(rx, ry, rz, rand, flattenTop = false) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const phase = rand() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const n = 0.80 + 0.22 * Math.sin(x * 3.1 + y * 2.4 + phase) + 0.12 * Math.cos(z * 3.7 - x * 1.9 + phase);
    x *= rx * n;
    z *= rz * n;
    if (flattenTop && y > 0.45) y = 0.48 + (y - 0.45) * 0.15;
    if (y < 0) y *= 0.65;
    y *= ry * (flattenTop && y > 0.4 ? 1.0 : n);
    p.setXYZ(i, x, y, z);
  }
  return flatRock(g);
}

function buildWaterfallSheetGeometry(wx, topY, wz, width, reach) {
  const cols = 6;
  const rows = 10;
  const pos = [];
  const uv = [];
  const idx = [];
  const footY = WATER_Y - 0.08;
  const fallH = topY - footY;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 at top, 1 at foot
    const y = topY - v * fallH;
    const outX = Math.pow(v, 1.38) * reach;
    const w = width * lerp(0.92, 1.12, v);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const z = wz + (u - 0.5) * w;
      // Gentle outward belly across sheet width
      const belly = Math.sin(u * Math.PI) * (0.28 + 0.35 * v);
      pos.push(wx + outX + belly, y, z);
      uv.push(u, v);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      // Facing +X (outward toward fighters): (b - a) x (e - a) = +Z x (-Y,+X) -> +X
      idx.push(a, b, e, a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const nonIdx = geo.toNonIndexed();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function buildWest(places, rand) {
  const kit = new Kit();

  // 18 angular black cliff columns (x -34 to -75, z -50 to 25, heights 14 to 38 m)
  // Arranged with 3 clear vertical gaps for the waterfalls at z ≈ -33, -13, +8
  const columns = [
    // Front ridge (sheer dark silhouettes framing the 3 falls)
    { x: -42, z: -45, h: 24, rTop: 4.8, rBot: 6.4, sides: 7 },
    { x: -41, z: -25, h: 28, rTop: 5.2, rBot: 6.9, sides: 6 },
    { x: -40, z: -20, h: 19, rTop: 4.2, rBot: 5.6, sides: 7 },
    { x: -42, z: -3,  h: 31, rTop: 5.6, rBot: 7.4, sides: 8 },
    { x: -41, z: 16,  h: 22, rTop: 4.6, rBot: 6.2, sides: 6 },
    { x: -45, z: 23,  h: 15, rTop: 4.4, rBot: 5.8, sides: 7 },
    // Back spire wall (dramatic tall heights 26..38 m)
    { x: -56, z: -48, h: 32, rTop: 6.2, rBot: 8.6, sides: 7 },
    { x: -54, z: -35, h: 29, rTop: 6.8, rBot: 8.8, sides: 8 }, // backs fall 1
    { x: -60, z: -26, h: 37, rTop: 6.5, rBot: 9.2, sides: 6 },
    { x: -53, z: -13, h: 33, rTop: 7.4, rBot: 9.6, sides: 7 }, // backs fall 2
    { x: -62, z: -4,  h: 38, rTop: 6.2, rBot: 8.8, sides: 8 },
    { x: -55, z: 8,   h: 27, rTop: 6.6, rBot: 8.8, sides: 7 }, // backs fall 3
    { x: -60, z: 18,  h: 31, rTop: 5.8, rBot: 8.2, sides: 6 },
    // Outer deep flank spires
    { x: -70, z: -39, h: 26, rTop: 5.6, rBot: 8.0, sides: 6 },
    { x: -71, z: -18, h: 34, rTop: 6.4, rBot: 9.0, sides: 7 },
    { x: -69, z: 3,   h: 29, rTop: 5.9, rBot: 8.2, sides: 7 },
    { x: -48, z: -39, h: 17, rTop: 4.5, rBot: 5.8, sides: 6 }, // lip rock fall 1
    { x: -47, z: 2,   h: 14, rTop: 4.1, rBot: 5.2, sides: 7 },
  ];

  for (const col of columns) {
    const baseY = -2.2;
    const geo = makeCliffColumnGeometry(col.rTop, col.rBot, col.h + 2.2, col.sides, rand);
    const tiltX = (rand() - 0.5) * 0.11;
    const tiltZ = (rand() - 0.5) * 0.10 - 0.02;
    const yaw = rand() * Math.PI * 2;
    const yMid = baseY + (col.h + 2.2) * 0.5;
    kit.add(geo, {
      color: (vx, vy) => {
        const heightT = clamp((vy - WATER_Y) / col.h);
        const strata = Math.sin(vy * 0.52 + vx * 0.15) * 0.5 + 0.5;
        return C.rockDeep.clone().lerp(C.rockLight, clamp(heightT * 0.52 + strata * 0.34));
      },
      id: ID.STONE,
      pos: [col.x, yMid, col.z],
      rot: [tiltX, yaw, tiltZ],
    });
  }

  // Waterfall lip ledges so sheets pour naturally out of rock clefts
  const fallSpecs = [
    { wx: -41.5, topY: 21.0, wz: -33.0, width: 5.2, reach: 3.1 },
    { wx: -40.5, topY: 26.2, wz: -13.0, width: 6.6, reach: 3.6 },
    { wx: -42.0, topY: 19.6, wz: 8.0,   width: 4.6, reach: 2.8 },
  ];

  const fallGeos = [];
  for (const f of fallSpecs) {
    // Dark rock spillway block right behind the waterfall top lip
    kit.add(makeCliffColumnGeometry(f.width * 0.72, f.width * 0.92, f.topY + 2.0, 6, rand), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy, 0.2),
      id: ID.STONE,
      pos: [f.wx - 4.4, (f.topY - 2.0) * 0.5, f.wz],
    });
    fallGeos.push(buildWaterfallSheetGeometry(f.wx, f.topY, f.wz, f.width, f.reach));

    // Foam-pale rimmed boulders at the foot of each waterfall
    const splashX = f.wx + f.reach;
    const boulderCount = 5;
    for (let b = 0; b < boulderCount; b++) {
      const bz = f.wz + lerp(-f.width * 0.68, f.width * 0.68, b / Math.max(1, boulderCount - 1)) + (rand() - 0.5) * 0.7;
      const bx = splashX + (b % 2 === 0 ? 1.1 : -0.4) + (rand() - 0.5) * 1.1;
      const ry = 0.85 + rand() * 1.15;
      const rx = 1.1 + rand() * 1.3;
      const rz = 1.1 + rand() * 1.4;
      kit.add(makeRockBoulder(rx, ry, rz, rand, false), {
        color: (_, vy) => {
          const foam = 1.0 - smooth(WATER_Y - 0.05, WATER_Y + 0.68, vy);
          return rockColor(C.rockDeep, C.rockLight, vy, 0.25).lerp(C.foamLow, foam * 0.85);
        },
        id: ID.STONE,
        pos: [bx, WATER_Y + ry * 0.22 - 0.25, bz],
        rot: [(rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25],
      });
    }
  }

  // Rock spur reaching to (-23, z -24), top y = 2.6 (2.2..3.4), ~8 m wide, for the giant sakura
  const spurTop = 2.6;
  kit.add(makeCliffColumnGeometry(4.4, 5.4, spurTop + 1.8, 8, rand), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(spurTop - 0.6, spurTop, vy)),
    id: ID.STONE,
    pos: [-23.4, (spurTop - 1.8) * 0.5, -24.0],
  });
  // Connecting rocky ridge back towards the west cliffs
  const spurLinks = [
    { x: -29.0, z: -24.5, h: 3.1, rTop: 4.1, rBot: 5.2, sides: 7 },
    { x: -34.8, z: -25.0, h: 4.4, rTop: 4.8, rBot: 6.1, sides: 7 },
    { x: -25.5, z: -20.0, h: 1.5, rTop: 2.6, rBot: 3.5, sides: 6 },
    { x: -26.5, z: -28.0, h: 1.8, rTop: 2.8, rBot: 3.8, sides: 6 },
  ];
  for (const s of spurLinks) {
    kit.add(makeCliffColumnGeometry(s.rTop, s.rBot, s.h + 1.8, s.sides, rand), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(s.h - 0.5, s.h, vy)),
      id: ID.STONE,
      pos: [s.x, (s.h - 1.8) * 0.5, s.z],
      rot: [0, rand() * Math.PI * 2, 0],
    });
  }
  // Exact flat cap slab right under the giant sakura so trunk never floats
  kit.add(flatRock(new THREE.CylinderGeometry(4.0, 4.3, 0.55, 8)), {
    color: (_, vy) => rockColor(C.rockMid, C.rockLight, vy, 0.6),
    id: ID.STONE,
    pos: [-23.0, spurTop - 0.275, -24.0],
  });

  // Two more west cliff ledges for sakura trees
  const ledges = [
    { x: -35.8, y: 8.6, z: -4.2, rTop: 3.8, rBot: 4.9, size: 1.45 },
    { x: -36.5, y: 10.0, z: -28.5, rTop: 4.0, rBot: 5.2, size: 1.55 },
  ];
  for (const l of ledges) {
    kit.add(makeCliffColumnGeometry(l.rTop, l.rBot, l.y + 2.0, 7, rand), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(l.y - 0.8, l.y, vy)),
      id: ID.STONE,
      pos: [l.x, (l.y - 2.0) * 0.5, l.z],
    });
  }

  // Record west sakura places (giant sakura at index 0)
  places.sakura.push(
    { x: -23.0, y: spurTop, z: -24.0, size: 2.4 },
    { x: ledges[0].x, y: ledges[0].y, z: ledges[0].z, size: ledges[0].size },
    { x: ledges[1].x, y: ledges[1].y, z: ledges[1].z, size: ledges[1].size },
  );

  const fallsGeo = finalize(mergeGeometries(fallGeos));
  return { kit, fallsGeo };
}

// ---------------------------------------------------------------------------
// EAST: Arched red lacquer bridge, bank, water mill, water wheel, maple & bamboo
// ---------------------------------------------------------------------------

function archedBeam(x0, x1, segs, zMin, zMax, yBotFn, yTopFn) {
  const positions = [];
  const indices = [];
  const rings = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = lerp(x0, x1, u);
    const yb = yBotFn(u);
    const yt = yTopFn(u);
    const base = positions.length / 3;
    positions.push(
      x, yt, zMin,
      x, yt, zMax,
      x, yb, zMin,
      x, yb, zMax,
    );
    rings.push(base);
  }
  for (let i = 0; i < segs; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0); // top
    indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3); // bottom
    indices.push(a + 3, b + 3, b + 1, a + 3, b + 1, a + 1); // +Z
    indices.push(a + 2, b + 0, b + 2, a + 2, a + 0, b + 0); // -Z
  }
  const s = rings[0];
  const e = rings[segs];
  indices.push(s + 2, s + 3, s + 1, s + 2, s + 1, s + 0);
  indices.push(e + 2, e + 1, e + 3, e + 2, e + 0, e + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWaterWheelGeometry() {
  const kit = new Kit();
  const R = 4.2;
  const rInner = 3.55;
  const halfZ = 0.62;
  const segs = 16;
  const midR = (R + rInner) * 0.5;
  const rimThick = R - rInner;
  const segLen = (2 * Math.PI * midR) / segs + 0.08;

  // Double wooden rims turning around local Z axis (disc in XY plane)
  for (const sz of [-halfZ, halfZ]) {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      kit.add(new THREE.BoxGeometry(segLen, rimThick, 0.18), {
        color: i % 2 === 0 ? C.woodDark : C.woodWarm,
        id: ID.WOOD,
        pos: [Math.cos(a) * midR, Math.sin(a) * midR, sz],
        rot: [0, 0, a - Math.PI * 0.5],
        solid: false,
      });
    }
    // 8 radial spokes (4 full through-beams per rim)
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI;
      kit.add(new THREE.BoxGeometry(R * 1.92, 0.24, 0.18), {
        color: C.woodDark,
        id: ID.WOOD,
        pos: [0, 0, sz],
        rot: [0, 0, a],
        solid: false,
      });
    }
    // Iron/bronze hub flange
    kit.add(new THREE.CylinderGeometry(0.58, 0.58, 0.24, 10), {
      color: C.bronzeDark,
      id: ID.METAL,
      pos: [0, 0, sz],
      rot: [Math.PI * 0.5, 0, 0],
      solid: false,
    });
  }

  // 16 paddles spanning between the two rims (outer tip reaches radius 4.2)
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const pr = R - 0.30;
    kit.add(new THREE.BoxGeometry(0.62, 0.12, halfZ * 2 - 0.08), {
      color: i % 2 === 0 ? C.woodWet : C.woodDark,
      id: ID.WOOD,
      pos: [Math.cos(a) * pr, Math.sin(a) * pr, 0],
      rot: [0, 0, a + 0.18],
      solid: false,
    });
  }

  // Central axle shaft along local Z
  kit.add(new THREE.CylinderGeometry(0.26, 0.26, 2.6, 10), {
    color: C.woodWet,
    id: ID.WOOD,
    pos: [0, 0, 0],
    rot: [Math.PI * 0.5, 0, 0],
    solid: false,
  });

  return finalize(kit.build());
}

function buildEast(lights, places, rand) {
  const kit = new Kit();

  // Bridge endpoints: rock at (24, -26) to wooded bank at (47, -14) (~25.94 m long)
  const pA = { x: 24, z: -26, y: 2.0 };
  const pB = { x: 47, z: -14, y: 1.8 };
  const span = Math.hypot(pB.x - pA.x, pB.z - pA.z);
  const halfLen = span * 0.5;
  const halfW = 1.7; // 3.4 m wide
  const archH = 4.5;
  const midX = (pA.x + pB.x) * 0.5;
  const midZ = (pA.z + pB.z) * 0.5;
  const yaw = -Math.atan2(pB.z - pA.z, pB.x - pA.x);

  const archCurve = (u) => {
    const uc = clamp(u, 0, 1);
    return lerp(pA.y, pB.y, uc) + archH * (0.72 * Math.sin(uc * Math.PI) + 0.28 * 0.5 * (1 - Math.cos(uc * Math.PI * 2)));
  };

  // Build bridge in local space along X, then transform into world space
  const bKit = new Kit();
  const deck = archedBeam(
    -halfLen - 0.5,
    halfLen + 0.5,
    28,
    -halfW,
    halfW,
    (u) => archCurve(clamp((lerp(-halfLen - 0.5, halfLen + 0.5, u) + halfLen) / span, 0, 1)) - 0.44,
    (u) => archCurve(clamp((lerp(-halfLen - 0.5, halfLen + 0.5, u) + halfLen) / span, 0, 1)),
  );
  bKit.add(deck, { color: C.woodDark, id: ID.WOOD });

  // Outer arched lacquer red stringer beams
  for (const side of [-1, 1]) {
    const rz = side * (halfW + 0.12);
    const stringer = archedBeam(
      -halfLen - 0.2,
      halfLen + 0.2,
      26,
      rz - 0.14,
      rz + 0.14,
      (u) => archCurve(u) - 0.62,
      (u) => archCurve(u) + 0.08,
    );
    bKit.add(stringer, { color: C.lacquerDark, id: ID.WOOD });

    // Top curved red lacquer handrail (+1.08 m) & mid rail (+0.54 m)
    bKit.add(
      archedBeam(-halfLen - 0.1, halfLen + 0.1, 26, rz - 0.12, rz + 0.12, (u) => archCurve(u) + 0.96, (u) => archCurve(u) + 1.12),
      { color: C.lacquerBright, id: ID.WOOD },
    );
    bKit.add(
      archedBeam(-halfLen, halfLen, 26, rz - 0.08, rz + 0.08, (u) => archCurve(u) + 0.48, (u) => archCurve(u) + 0.60),
      { color: C.lacquerMid, id: ID.WOOD },
    );

    // 13 vertical posts with round bronze knobs (giboshi)
    const postCount = 13;
    const knobGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const collarGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8);
    for (let i = 0; i < postCount; i++) {
      const u = i / (postCount - 1);
      const px = lerp(-halfLen, halfLen, u);
      const py = archCurve(u);
      const isEnd = i === 0 || i === postCount - 1;
      const ph = isEnd ? 1.32 : 1.16;
      bKit.add(new THREE.BoxGeometry(isEnd ? 0.24 : 0.18, ph + 0.15, isEnd ? 0.24 : 0.18), {
        color: C.lacquerMid,
        id: ID.WOOD,
        pos: [px, py + ph * 0.5 - 0.08, rz],
      });
      if (isEnd || i % 2 === 0) {
        bKit.add(collarGeo, {
          color: C.bronzeDark,
          id: ID.METAL,
          pos: [px, py + ph + 0.06, rz],
          solid: false,
        });
        bKit.add(knobGeo, {
          color: C.bronze,
          id: ID.METAL,
          pos: [px, py + ph + 0.22, rz],
          solid: false,
        });
      }
    }
  }

  // Timber tread planks on top for strong visual rhythm
  const plankGeo = new THREE.BoxGeometry(0.42, 0.04, halfW * 2.04);
  for (let i = 0; i < 40; i++) {
    const u = (i + 0.5) / 40;
    const px = lerp(-halfLen + 0.25, halfLen - 0.25, u);
    const py = archCurve(u);
    const du = 0.006;
    const tilt = Math.atan2(archCurve(u + du) - archCurve(u - du), 2 * du * span);
    bKit.add(plankGeo, {
      color: i % 2 === 0 ? C.woodWarm : C.woodDark,
      id: ID.WOOD,
      pos: [px, py + 0.02, 0],
      rot: [0, 0, tilt],
      solid: false,
    });
  }

  // Heavy wooden pilings beneath the bridge into the lake bed
  for (const u of [0.25, 0.5, 0.75]) {
    const px = lerp(-halfLen, halfLen, u);
    const topY = archCurve(u) - 0.42;
    const ph = topY + 1.0;
    for (const sz of [-halfW * 0.85, halfW * 0.85]) {
      bKit.add(new THREE.CylinderGeometry(0.22, 0.26, ph, 8), {
        color: C.woodWet,
        id: ID.WOOD,
        pos: [px, -1.0 + ph * 0.5, sz],
      });
    }
    bKit.add(new THREE.BoxGeometry(0.28, 0.30, halfW * 2.0), {
      color: C.woodDark,
      id: ID.WOOD,
      pos: [px, topY - 0.65, 0],
    });
  }

  const bridgeMat = new THREE.Matrix4().makeRotationY(yaw).setPosition(midX, 0, midZ);
  addKitTransformed(kit, bKit, bridgeMat);

  // West rock abutment at (24, -26)
  kit.add(makeCliffColumnGeometry(3.8, 4.9, pA.y + 1.4, 7, rand), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(pA.y - 0.5, pA.y, vy)),
    id: ID.STONE,
    pos: [pA.x - 0.6, (pA.y - 1.4) * 0.5, pA.z],
  });
  kit.add(makeRockBoulder(2.4, 1.3, 2.6, rand, false), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
    id: ID.STONE,
    pos: [pA.x - 3.0, 0.35, pA.z + 2.2],
  });

  // Low wooded east banks (bridge landing, mill bank, bamboo & maple shelves)
  const bankSlabs = [
    { x: 50.5, z: -15.5, rTop: 7.5, rBot: 9.2, h: 1.8, sides: 8 }, // bridge landing
    { x: 49.0, z: 9.0,   rTop: 6.8, rBot: 7.6, h: 1.8, sides: 8 }, // water mill bank (behind wheel)
    { x: 56.0, z: -6.5,  rTop: 6.2, rBot: 8.0, h: 2.1, sides: 7 }, // rear ridge connecting banks
    { x: 43.0, z: -32.0, rTop: 5.5, rBot: 7.2, h: 1.5, sides: 7 }, // north-east bank
    { x: 51.5, z: -26.5, rTop: 6.0, rBot: 7.8, h: 1.7, sides: 8 }, // north-east bank 2
    { x: 42.5, z: 12.5,  rTop: 5.4, rBot: 7.0, h: 1.4, sides: 7 }, // south-east bank
    { x: 53.0, z: 14.5,  rTop: 6.0, rBot: 7.8, h: 1.6, sides: 8 }, // south-east bank 2
  ];
  for (const s of bankSlabs) {
    kit.add(makeCliffColumnGeometry(s.rTop, s.rBot, s.h + 1.5, s.sides, rand), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(s.h - 0.4, s.h, vy)),
      id: ID.STONE,
      pos: [s.x, (s.h - 1.5) * 0.5, s.z],
      rot: [0, rand() * Math.PI * 2, 0],
    });
  }

  // Extra low shore rocks along east waterline
  const eastRocks = [
    { x: 37.5, z: -35.5, rx: 2.4, ry: 1.1, rz: 2.2 },
    { x: 38.0, z: 16.0,  rx: 2.6, ry: 1.0, rz: 2.3 },
    { x: 34.5, z: 8.5,   rx: 1.9, ry: 0.9, rz: 1.8 },
    { x: 55.5, z: -21.0, rx: 3.1, ry: 1.5, rz: 2.9 },
  ];
  for (const r of eastRocks) {
    kit.add(makeRockBoulder(r.rx, r.ry, r.rz, rand, false), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy),
      id: ID.STONE,
      pos: [r.x, 0.25, r.z],
      rot: [0, rand() * Math.PI * 2, 0],
    });
  }

  // Water mill house on the bank behind the wheel (+Z side of wheel)
  const wheelX = 46.8;
  const wheelY = 3.2;
  const wheelZ = 0.2;
  const millX = 47.0;
  const millY = 1.8;
  const millZ = 5.5;

  // Dark stone foundation plinth
  kit.add(new THREE.BoxGeometry(8.6, 2.4, 6.8), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
    id: ID.STONE,
    pos: [millX, 1.0, millZ],
  });
  // Main timber walls
  kit.add(new THREE.BoxGeometry(8.0, 4.4, 6.4), {
    color: C.woodDark,
    id: ID.WOOD,
    pos: [millX, millY + 2.6, millZ],
  });
  // Corner framing posts & horizontal eave beam
  for (const sx of [-4.02, 4.02]) {
    for (const sz of [-3.22, 3.22]) {
      kit.add(new THREE.BoxGeometry(0.36, 4.7, 0.36), {
        color: C.woodWet,
        id: ID.WOOD,
        pos: [millX + sx, millY + 2.65, millZ + sz],
      });
    }
  }
  kit.add(new THREE.BoxGeometry(8.4, 0.28, 6.8), {
    color: C.woodWet,
    id: ID.WOOD,
    pos: [millX, millY + 4.82, millZ],
  });
  // Warm glowing shoji windows facing west (toward fighters) & north (toward bridge/wheel)
  const addMillWindow = (wx, wy, wz, w, h, rotY = 0) => {
    kit.add(new THREE.BoxGeometry(w, h, 0.16), {
      color: C.lightWarm,
      id: ID.LIGHT,
      emissive: 1.08,
      pos: [wx, wy, wz],
      rot: [0, rotY, 0],
      solid: false,
    });
    for (const dy of [-h * 0.5, 0, h * 0.5]) {
      kit.add(new THREE.BoxGeometry(w + 0.18, 0.12, 0.24), {
        color: C.woodWet,
        id: ID.WOOD,
        pos: [wx, wy + dy, wz],
        rot: [0, rotY, 0],
        solid: false,
      });
    }
  };
  addMillWindow(millX - 4.05, millY + 2.75, millZ - 1.2, 2.0, 1.55, Math.PI * 0.5);
  addMillWindow(millX - 4.05, millY + 2.75, millZ + 1.4, 1.8, 1.55, Math.PI * 0.5);
  addMillWindow(millX - 2.2,  millY + 2.85, millZ - 3.25, 1.9, 1.45, 0);
  addMillWindow(millX + 2.2,  millY + 2.85, millZ - 3.25, 1.7, 1.45, 0);
  addMillWindow(millX + 4.05, millY + 2.75, millZ,        2.2, 1.55, Math.PI * 0.5);

  // Curved gabled dark roof
  kit.add(curvedRoof(10.8, 8.8, 3.35, 0.72, 10), {
    color: C.roof,
    id: ID.ROOF,
    pos: [millX, millY + 4.88, millZ],
  });
  kit.add(new THREE.BoxGeometry(5.6, 0.42, 0.52), {
    color: C.roofEdge,
    id: ID.ROOF,
    pos: [millX, millY + 8.32, millZ],
  });
  // Crossed ridge gable finials
  for (const sx of [-2.4, 2.4]) {
    for (const s of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.18, 1.55, 0.20), {
        color: C.woodWarm,
        id: ID.WOOD,
        pos: [millX + sx, millY + 8.55, millZ + s * 0.18],
        rot: [s * 0.68, 0, 0],
        solid: false,
      });
    }
  }

  // Front porch lantern on west wall + 2 lights for the mill
  kit.add(new THREE.BoxGeometry(0.55, 0.75, 0.55), {
    color: C.lightRed,
    id: ID.LIGHT,
    emissive: 1.32,
    pos: [millX - 4.75, millY + 3.0, millZ - 0.1],
    solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.85, 0.12, 0.85), {
    color: C.woodWet,
    id: ID.WOOD,
    pos: [millX - 4.75, millY + 3.45, millZ - 0.1],
    solid: false,
  });
  lights.push({ x: millX - 4.85, y: millY + 3.0, z: millZ - 0.1, strength: 1.15 });
  lights.push({ x: millX - 2.2, y: millY + 2.85, z: millZ - 3.65, strength: 0.92 });

  // Outer bearing pier in the water supporting the -Z end of the water wheel axle
  const pierZ = wheelZ - 1.15;
  kit.add(flatRock(new THREE.BoxGeometry(1.4, 2.2, 1.2)), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
    id: ID.STONE,
    pos: [wheelX, 0.3, pierZ],
  });
  kit.add(new THREE.BoxGeometry(0.42, 2.2, 0.42), {
    color: C.woodDark,
    id: ID.WOOD,
    pos: [wheelX, 2.25, pierZ],
  });
  kit.add(new THREE.BoxGeometry(0.76, 0.32, 0.58), {
    color: C.bronzeDark,
    id: ID.METAL,
    pos: [wheelX, wheelY, pierZ],
  });
  // Connecting drive-shaft sleeve between wheel axle and mill front wall
  kit.add(new THREE.CylinderGeometry(0.24, 0.24, 1.6, 8), {
    color: C.woodWet,
    id: ID.WOOD,
    pos: [wheelX, wheelY, wheelZ + 1.6],
    rot: [Math.PI * 0.5, 0, 0],
    solid: false,
  });

  // Wooden overhead flume feeding the top of the wheel from the east side
  kit.add(new THREE.BoxGeometry(7.8, 0.24, 1.12), {
    color: C.woodDark,
    id: ID.WOOD,
    pos: [wheelX + 4.6, 7.95, wheelZ],
    rot: [0, 0, -0.04],
  });
  for (const sz of [-0.52, 0.52]) {
    kit.add(new THREE.BoxGeometry(7.8, 0.48, 0.14), {
      color: C.woodWet,
      id: ID.WOOD,
      pos: [wheelX + 4.6, 8.20, wheelZ + sz],
      rot: [0, 0, -0.04],
    });
  }

  // East maple (3) & bamboo (8) places on low banks/rocks
  places.maple.push(
    { x: 51.0, y: 1.7, z: -24.5, size: 1.4 },
    { x: 55.0, y: 2.1, z: -6.5, size: 1.55 },
    { x: 43.2, y: 1.4, z: 12.8, size: 1.3 },
  );
  places.bamboo.push(
    { x: 42.2, y: 1.5, z: -31.0 },
    { x: 44.5, y: 1.5, z: -33.2 },
    { x: 49.2, y: 1.7, z: -28.0 },
    { x: 53.5, y: 1.7, z: -25.8 },
    { x: 53.8, y: 1.8, z: -13.5 },
    { x: 51.2, y: 1.6, z: 12.2 },
    { x: 54.0, y: 1.6, z: 15.6 },
    { x: 40.8, y: 1.4, z: 13.8 },
  );

  return {
    kit,
    wheel: {
      geometry: buildWaterWheelGeometry(),
      x: wheelX,
      y: wheelY,
      z: wheelZ,
    },
  };
}

// ---------------------------------------------------------------------------
// SOUTH: Stone terrace island, stairs, 6 big stone lanterns, 2 small torii
// ---------------------------------------------------------------------------

function addBigStoneLantern(kit, x, y0, z, lights, strength) {
  kit.add(flatRock(new THREE.CylinderGeometry(0.66, 0.84, 0.48, 8)), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
    id: ID.STONE,
    pos: [x, y0 + 0.24, z],
  });
  kit.add(flatRock(new THREE.CylinderGeometry(0.28, 0.36, 1.35, 8)), {
    color: (_, vy) => rockColor(C.rockMid, C.rockLight, vy),
    id: ID.STONE,
    pos: [x, y0 + 1.15, z],
  });
  kit.add(flatRock(new THREE.CylinderGeometry(0.68, 0.42, 0.32, 8)), {
    color: C.rockLight,
    id: ID.STONE,
    pos: [x, y0 + 1.98, z],
  });
  // Firebox pillars + big glowing red-orange box
  for (const sx of [-0.30, 0.30]) {
    for (const sz of [-0.30, 0.30]) {
      kit.add(new THREE.BoxGeometry(0.16, 0.62, 0.16), {
        color: C.rockLight,
        id: ID.STONE,
        pos: [x + sx, y0 + 2.45, z + sz],
      });
    }
  }
  kit.add(new THREE.BoxGeometry(0.46, 0.56, 0.46), {
    color: C.lightMid,
    id: ID.LIGHT,
    emissive: 1.36,
    pos: [x, y0 + 2.45, z],
    solid: false,
  });
  // Broad stone cap + finial
  kit.add(curvedRoof(1.78, 1.78, 0.56, 0.16, 4), {
    color: C.rockMid,
    id: ID.STONE,
    pos: [x, y0 + 2.82, z],
  });
  kit.add(new THREE.CylinderGeometry(0.13, 0.22, 0.36, 8), {
    color: C.rockDeep,
    id: ID.STONE,
    pos: [x, y0 + 3.48, z],
    solid: false,
  });
  lights.push({ x, y: y0 + 2.45, z, strength });
}

function buildSouth(lights, places, rand) {
  const kit = new Kit();
  const topY = 1.6;
  const islZ = 37; // spans z = 28..46 (depth 18), x = -13..13 (width 26)
  const islW = 26;
  const islD = 18;

  // Lower submerged base step
  kit.add(new THREE.BoxGeometry(islW + 1.8, 1.8, islD + 1.8), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
    id: ID.STONE,
    pos: [0, -0.35, islZ],
  });
  // Main stone terrace body
  kit.add(new THREE.BoxGeometry(islW, topY + 0.2, islD), {
    color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, smooth(topY - 0.5, topY, vy)),
    id: ID.STONE,
    pos: [0, (topY - 0.2) * 0.5, islZ],
  });
  // Crisp cornice lip around the top edge
  kit.add(new THREE.BoxGeometry(islW + 0.7, 0.24, islD + 0.7), {
    color: C.rockLight,
    id: ID.STONE,
    pos: [0, topY - 0.12, islZ],
  });

  // Flanking corner boulders anchoring the island in the lake
  const corners = [
    { x: -13.6, z: 28.2, rx: 2.3, ry: 1.2, rz: 2.1 },
    { x: 13.6,  z: 28.2, rx: 2.4, ry: 1.3, rz: 2.2 },
    { x: -14.2, z: 45.8, rx: 2.8, ry: 1.5, rz: 2.6 },
    { x: 14.2,  z: 45.8, rx: 2.7, ry: 1.4, rz: 2.5 },
  ];
  for (const c of corners) {
    kit.add(makeRockBoulder(c.rx, c.ry, c.rz, rand, false), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy),
      id: ID.STONE,
      pos: [c.x, 0.35, c.z],
      rot: [0, rand() * Math.PI * 2, 0],
    });
  }

  // Wide north stairs facing the fighters (from z = 28 down to water at z = 22.0)
  const stairW = 7.4;
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps;
    const stepTop = t * topY;
    const sz = lerp(22.3, 27.6, i / (steps - 1));
    kit.add(new THREE.BoxGeometry(stairW, stepTop + 0.6, 1.05), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy, 0.4),
      id: ID.STONE,
      pos: [0, (stepTop - 0.6) * 0.5, sz],
    });
  }
  // Stepped stone cheek walls along both sides of the stairs
  for (const sx of [-stairW * 0.5 - 0.42, stairW * 0.5 + 0.42]) {
    kit.add(new THREE.BoxGeometry(0.84, 2.2, 6.2), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy),
      id: ID.STONE,
      pos: [sx, 0.55, 25.0],
    });
  }

  // Two small torii on the stairs
  addDarkTorii(kit, 6.4, 5.4, { x: 0, y: 0.35, z: 23.6 });
  addDarkTorii(kit, 6.0, 5.1, { x: 0, y: topY - 0.05, z: 27.5 });

  // Two waterline stone piers supporting the front pair of big lanterns
  for (const sx of [-5.2, 5.2]) {
    kit.add(flatRock(new THREE.BoxGeometry(2.2, 1.9, 2.2)), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockMid, vy),
      id: ID.STONE,
      pos: [sx, 0.05, 22.8],
    });
    addBigStoneLantern(kit, sx, 1.0, 22.8, lights, 1.25);
  }
  // Middle pair at top of stairs + outer pair flanking the shrine
  addBigStoneLantern(kit, -5.6, topY, 29.4, lights, 1.1);
  addBigStoneLantern(kit, 5.6, topY, 29.4, lights, 1.1);
  addBigStoneLantern(kit, -8.8, topY, 37.2, lights, 0.95);
  addBigStoneLantern(kit, 8.8, topY, 37.2, lights, 0.95);

  // Shrine placement on the terrace, front (local +Z) facing C = (0, -9)
  const shrineZ = 38.5;
  places.shrine = {
    x: 0,
    y: topY,
    z: shrineZ,
    rot: Math.atan2(CX - 0, CZ - shrineZ),
  };

  // 3 pine & 2 sakura places on south terrace island
  places.pine.push(
    { x: -10.2, y: topY, z: 43.2, size: 1.45 },
    { x: 0.0,   y: topY, z: 44.2, size: 1.6 },
    { x: 10.2,  y: topY, z: 43.0, size: 1.4 },
  );
  places.sakura.push(
    { x: -10.0, y: topY, z: 31.8, size: 1.35 },
    { x: 10.0,  y: topY, z: 31.8, size: 1.35 },
  );

  return kit;
}

// ---------------------------------------------------------------------------
// RING: 8 bronze fire bowls at 20.5 m from C + low dark rocks at 22 to 30 m
// ---------------------------------------------------------------------------

function buildRing(lights, rand) {
  const kit = new Kit();

  // 8 bronze fire bowls on short posts evenly spread at radius 20.5 m from C
  const bowlR = 20.5;
  const postGeo = new THREE.CylinderGeometry(0.19, 0.29, 1.55, 8);
  const bowlGeo = new THREE.CylinderGeometry(0.72, 0.30, 0.42, 10);
  const rimGeo = new THREE.TorusGeometry(0.70, 0.075, 6, 12);
  const flameBig = new THREE.ConeGeometry(0.32, 0.88, 5);
  const flameMid = new THREE.ConeGeometry(0.24, 0.72, 5);
  const flameSmall = new THREE.ConeGeometry(0.19, 0.54, 5);

  for (let i = 0; i < 8; i++) {
    const theta = (i + 0.5) * (Math.PI / 4);
    const x = CX + Math.sin(theta) * bowlR;
    const z = CZ - Math.cos(theta) * bowlR;

    kit.add(postGeo, {
      color: (_, vy) => C.bronzeDark.clone().lerp(C.bronze, smooth(0.0, 0.9, vy)),
      id: ID.METAL,
      pos: [x, 0.22, z],
    });
    kit.add(bowlGeo, {
      color: C.bronze,
      id: ID.METAL,
      pos: [x, 1.04, z],
    });
    kit.add(rimGeo, {
      color: C.bronzeDark,
      id: ID.METAL,
      pos: [x, 1.24, z],
      rot: [Math.PI * 0.5, 0, 0],
      solid: false,
    });
    // Flame of 3 emissive cones
    kit.add(flameBig, {
      color: C.lightRed,
      id: ID.LIGHT,
      emissive: 1.52,
      sway: 0.22,
      pos: [x, 1.58, z],
      rot: [0.06, i * 0.9, -0.05],
      solid: false,
    });
    kit.add(flameMid, {
      color: C.lightMid,
      id: ID.LIGHT,
      emissive: 1.42,
      sway: 0.28,
      pos: [x + Math.cos(i * 1.7) * 0.17, 1.52, z + Math.sin(i * 1.7) * 0.17],
      rot: [-0.14, i * 1.3, 0.16],
      solid: false,
    });
    kit.add(flameSmall, {
      color: C.lightWarm,
      id: ID.LIGHT,
      emissive: 1.58,
      sway: 0.32,
      pos: [x - Math.cos(i * 1.3) * 0.16, 1.44, z - Math.sin(i * 1.3) * 0.16],
      rot: [0.18, i * 2.1, -0.14],
      solid: false,
    });

    // Add 4 cardinal-diagonal bowls to real lights (keeps total lights in 12..20)
    if (i === 0 || i === 3 || i === 4 || i === 7) {
      lights.push({ x, y: 1.62, z, strength: 0.85 });
    }
  }

  // Low dark rocks around the circle at 22 to 30 m (leaving avenue, moon corridor & stairs clear)
  let placed = 0;
  let attempts = 0;
  while (placed < 14 && attempts < 180) {
    attempts++;
    const a = rand() * Math.PI * 2;
    const d = lerp(22.5, 29.8, rand());
    const x = CX + Math.sin(a) * d;
    const z = CZ - Math.cos(a) * d;
    // Keep north lantern avenue & moon corridor clear
    if (z < -21 && Math.abs(x) < 12.5) continue;
    // Keep south stairs approach clear
    if (z > 14 && Math.abs(x) < 7.5) continue;
    // Keep east bridge rock abutment & west sakura spur clear
    if (Math.hypot(x - 24, z + 26) < 6.0) continue;
    if (Math.hypot(x + 23, z + 24) < 6.8) continue;

    const rx = 1.1 + rand() * 1.6;
    const ry = 0.65 + rand() * 0.95;
    const rz = 1.1 + rand() * 1.6;
    kit.add(makeRockBoulder(rx, ry, rz, rand, false), {
      color: (_, vy) => rockColor(C.rockDeep, C.rockLight, vy),
      id: ID.STONE,
      pos: [x, WATER_Y + ry * 0.16 - 0.32, z],
      rot: [(rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25],
    });
    placed++;
  }

  return kit;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function createLakeLand() {
  const rand = rng(20261226);
  const lights = [];
  const places = {
    sakura: [],
    maple: [],
    pine: [],
    bamboo: [],
    shrine: { x: 0, y: 1.6, z: 38.5, rot: Math.PI },
  };

  const northKit = buildNorth(lights, rand);
  const { kit: westKit, fallsGeo } = buildWest(places, rand);
  const { kit: eastKit, wheel } = buildEast(lights, places, rand);
  const southKit = buildSouth(lights, places, rand);
  const ringKit = buildRing(lights, rand);

  const blocks = [
    { geometry: finalize(northKit.build()) },
    { geometry: finalize(westKit.build()) },
    { geometry: finalize(eastKit.build()) },
    { geometry: finalize(southKit.build()) },
    { geometry: finalize(ringKit.build()) },
  ];

  return {
    blocks,
    lights,
    wheel,
    falls: { geometry: fallsGeo },
    places,
  };
}
