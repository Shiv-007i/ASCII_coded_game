import * as THREE from 'three';
import { Kit, ID, rng, clamp, smooth } from '../kit.js';
import { PLACES } from './terrain.js';

const C = {
  stone: '#a89c88',
  stoneStep: '#998d79',
  stoneJoint: '#736959',
  stoneDark: '#42454a',
  indigo: '#232a45',
  nobori: '#28335c',
  gold: '#cfa84e',
  vermilion: '#a8553a',
  blackCap: '#202226',
  stud: '#1d1f24',
  straw: '#c9a86a',
  shide: '#f2ede2',
  bronze: '#5d6852',
  ember: '#ff8a24',
  flameOuter: '#ff942e',
  flameCore: '#ffcf6b',
  woodDark: '#3b2a1e',
  poleWood: '#4a3527',
  drumWood: '#5a3622',
  drumSkin: '#dfd3b8',
};

// Metres from the middle to the rim. The roads leave through gaps between the posts (degrees from the sides).
const RADIUS = 17;
const POSTS = { 1: [-58, -44, -30, -9, 5, 19, 32, 45, 58], [-1]: [-58, -45, -32, -19, -5, 15, 30, 44, 58] };
const BOWLS = { 1: [-64, -37, 12, 38, 64], [-1]: [-64, -38, -12, 22, 64] };

function localToWorld(place, lx, ly, lz) {
  const c = Math.cos(place.rot);
  const s = Math.sin(place.rot);
  return {
    x: place.x + lx * c + lz * s,
    y: place.y + ly,
    z: place.z - lx * s + lz * c,
  };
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
  kit.add(new THREE.BoxGeometry(w, len, w), {
    ...opts,
    pos: [mid.x, mid.y, mid.z],
    rot: [e.x, e.y, e.z],
  });
}

// Flat circular mesh in XZ at y = yTop with explicit radial ring radii and upward normals.
function createRingDiscGeometry(radii, segments, yTop = 0) {
  const pos = [];
  const norm = [];
  const push = (x, y, z) => {
    pos.push(x, y, z);
    norm.push(0, 1, 0);
  };

  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const rFirst = radii[1];
    push(0, yTop, 0);
    push(rFirst * c1, yTop, rFirst * s1);
    push(rFirst * c0, yTop, rFirst * s0);

    for (let k = 1; k < radii.length - 1; k++) {
      const r0 = radii[k];
      const r1 = radii[k + 1];
      push(r0 * c0, yTop, r0 * s0);
      push(r1 * c1, yTop, r1 * s1);
      push(r1 * c0, yTop, r1 * s0);

      push(r0 * c0, yTop, r0 * s0);
      push(r0 * c1, yTop, r0 * s1);
      push(r1 * c1, yTop, r1 * s1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return geo;
}

// Signed coverage [0..1] for a three-comma mitsudomoe centered at (0, 0) within radius R.
function mitsudomoeMask(px, pz, R) {
  const u = px / R;
  const v = pz / R;
  if (u * u + v * v > 1.0) return 0;

  let minD = Infinity;
  const steps = 16;
  for (let k = 0; k < 3; k++) {
    const phi = (k * Math.PI * 2) / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = phi + t * 1.92;
      const sc = 0.42 + 0.36 * (t * t * (3 - 2 * t));
      const w = 0.25 * Math.pow(1 - t, 0.72);
      const d = Math.hypot(u - sc * Math.cos(a), v - sc * Math.sin(a)) - w;
      if (d < minD) minD = d;
    }
  }
  return smooth(0.035, -0.025, minD);
}

// Gold wave (seigaiha) mask [0..1] inside dark rim band [rIn, rOut].
function seigaihaGoldMask(r, theta, rIn, rOut) {
  const v = clamp((r - rIn) / (rOut - rIn));
  const waves = 48;
  const uBase = (((theta / (Math.PI * 2)) % 1) + 1) % 1 * waves;

  // Border gold rings framing the dark band
  if (r < rIn + 0.08 || r > rOut - 0.08) return 1;

  // Two staggered rows of overlapping wave scales drawn front-to-back from inner to outer
  const rows = [
    { vc: 0.75, shift: 0.5 },
    { vc: 0.25, shift: 0.0 },
  ];
  for (const row of rows) {
    const colCenter = Math.round(uBase - row.shift);
    for (let dc = -1; dc <= 1; dc++) {
      const uc = colCenter + dc + row.shift;
      let du = uBase - uc;
      if (du > waves * 0.5) du -= waves;
      if (du < -waves * 0.5) du += waves;
      const dv = v - row.vc;
      const d = Math.hypot(du * 1.35, dv * 1.55);
      if (d <= 0.76) {
        const outerArc = smooth(0.76, 0.70, d) * smooth(0.54, 0.60, d);
        const innerArc = smooth(0.42, 0.36, d) * smooth(0.20, 0.26, d);
        return Math.max(outerArc, innerArc);
      }
    }
  }
  return 0;
}

function buildFloor(kit, rand) {
  const stoneCol = new THREE.Color(C.stone);
  const stepCol = new THREE.Color(C.stoneStep);
  const jointCol = new THREE.Color(C.stoneJoint);
  const indigoCol = new THREE.Color(C.indigo);
  const goldCol = new THREE.Color(C.gold);

  // Build ring radii (33 rings) tuned to resolve centre mitsudomoe, thin gold ring, and rim seigaiha
  const radii = [0];
  for (let i = 1; i <= 12; i++) radii.push((i / 12) * 2.38);
  radii.push(2.48, 2.58, 2.68);
  for (let i = 1; i <= 7; i++) radii.push(2.68 + (i / 7) * (6.70 - 2.68));
  for (let i = 1; i <= 22; i++) radii.push(6.70 + (i / 22) * (7.92 - 6.70));
  radii.push(8.04, 8.14);

  const topGeo = createRingDiscGeometry(radii, 432, 0.30);
  const slabNoise = Array.from({ length: 24 }, () => (rand() - 0.5) * 0.03);

  kit.add(topGeo, {
    id: ID.STONE,
    solid: false, // finely cut for its colours only: see the slab in createArena
    color: (x, _y, z) => {
      const r = Math.hypot(x, z);
      const theta = Math.atan2(z, x);
      const normTheta = (((theta / (Math.PI * 2)) % 1) + 1) % 1;

      // Centre medallion + mitsudomoe (r <= 2.6 m)
      if (r <= 2.68) {
        const ringT = smooth(0.09, 0.02, Math.abs(r - 2.58));
        if (ringT > 0.01) {
          return stoneCol.clone().lerp(goldCol, ringT);
        }
        const m = mitsudomoeMask(x, z, 2.22);
        return stoneCol.clone().lerp(indigoCol, m);
      }

      // Dark band near the rim with gold seigaiha waves
      if (r >= 6.66 && r <= 7.96) {
        const bandT = smooth(6.66, 6.72, r) * smooth(7.96, 7.90, r);
        const waveT = seigaihaGoldMask(r, theta, 6.70, 7.92);
        const darkOrGold = indigoCol.clone().lerp(goldCol, waveT);
        return stoneCol.clone().lerp(darkOrGold, bandT);
      }

      // Pale warm stone slabs with thin darker radial & concentric joints
      const sectorCount = r < 4.5 ? 12 : 24;
      const offset = r < 4.5 ? 0 : 0.5 / sectorCount;
      const phase = ((normTheta + offset) * sectorCount) % 1;
      const distAngle = Math.min(phase, 1 - phase) * ((Math.PI * 2 * r) / sectorCount);
      const radialJoint = smooth(0.09, 0.02, distAngle);
      const ringJoint = smooth(0.08, 0.02, Math.abs(r - 4.50));
      const j = Math.max(radialJoint, ringJoint);

      const idx = Math.floor(normTheta * 24) % 24;
      const base = stoneCol.clone().offsetHSL(0, 0, slabNoise[idx]);
      return base.lerp(jointCol, j);
    },
  });

  // Bevelled edge & side of the 8.2 m stone disc
  const innerRimProfile = [
    new THREE.Vector2(8.14, 0.30),
    new THREE.Vector2(8.20, 0.24),
    new THREE.Vector2(8.20, -0.20),
    new THREE.Vector2(8.14, -0.20),
  ];
  const innerRimGeo = new THREE.LatheGeometry(innerRimProfile, 96);
  innerRimGeo.computeVertexNormals();
  kit.add(innerRimGeo, {
    id: ID.STONE,
    solid: true,
    color: (x, _y, z) => {
      const normTheta = (((Math.atan2(z, x) / (Math.PI * 2)) % 1) + 1) % 1;
      const phase = (normTheta * 24) % 1;
      const distAngle = Math.min(phase, 1 - phase) * ((Math.PI * 2 * 8.17) / 24);
      return stoneCol.clone().lerp(jointCol, smooth(0.09, 0.02, distAngle));
    },
  });

  // Outer ring step: radius 8.9 m, top at y = 0.15, bevelled edge
  const outerStepProfile = [
    new THREE.Vector2(8.14, 0.15),
    new THREE.Vector2(8.84, 0.15),
    new THREE.Vector2(8.90, 0.09),
    new THREE.Vector2(8.90, -0.20),
    new THREE.Vector2(8.14, -0.20),
  ];
  const outerStepGeo = new THREE.LatheGeometry(outerStepProfile, 96);
  outerStepGeo.computeVertexNormals();
  kit.add(outerStepGeo, {
    id: ID.STONE,
    solid: true,
    color: (x, _y, z) => {
      const normTheta = (((Math.atan2(z, x) / (Math.PI * 2)) % 1) + 1) % 1;
      const phase = ((normTheta + 0.5 / 24) * 24) % 1;
      const distAngle = Math.min(phase, 1 - phase) * ((Math.PI * 2 * 8.55) / 24);
      return stepCol.clone().lerp(jointCol, smooth(0.09, 0.02, distAngle));
    },
  });
}

function addShide(kit, px, py, pz, tangentAngle) {
  const stepY = 0.115;
  const stepT = 0.042;
  const tx = Math.cos(tangentAngle);
  const tz = Math.sin(tangentAngle);
  for (let i = 0; i < 4; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const cx = px + tx * (dir * stepT);
    const cz = pz + tz * (dir * stepT);
    const cy = py - 0.07 - i * stepY;
    const swayAmt = 0.06 + i * 0.04;
    kit.add(new THREE.BoxGeometry(0.12, 0.145, 0.065), {
      color: C.shide,
      id: ID.WOOD,
      pos: [cx, cy, cz],
      rot: [0, -tangentAngle, dir * 0.42],
      solid: false,
      sway: swayAmt,
    });
  }
}

function buildPostsAndRopes(kit) {
  const postRadius = RADIUS + 0.45;

  for (const side of [-1, 1]) {
    const groupPosts = [], degrees = POSTS[side];
    for (const a of degrees.map((deg) => (deg * Math.PI) / 180)) {
      const px = side * postRadius * Math.cos(a);
      const pz = postRadius * Math.sin(a);
      groupPosts.push([px, pz]);

      // Plinth & main vermilion post (3.2 m tall, radius 0.13, top y = 3.35)
      kit.add(new THREE.CylinderGeometry(0.17, 0.19, 0.16, 12), {
        color: C.stoneDark, id: ID.STONE, pos: [px, 0.15, pz],
      });
      kit.add(new THREE.CylinderGeometry(0.13, 0.13, 3.20, 14), {
        color: C.vermilion, id: ID.WOOD, pos: [px, 1.75, pz],
      });
      // Black base sleeve & top cap
      kit.add(new THREE.CylinderGeometry(0.144, 0.150, 0.28, 14), {
        color: C.blackCap, id: ID.STEEL, pos: [px, 0.29, pz],
      });
      kit.add(new THREE.CylinderGeometry(0.145, 0.145, 0.28, 14), {
        color: C.blackCap, id: ID.STEEL, pos: [px, 3.25, pz],
      });
      kit.add(new THREE.CylinderGeometry(0.06, 0.145, 0.10, 14), {
        color: C.blackCap, id: ID.STEEL, pos: [px, 3.44, pz],
      });
      kit.add(new THREE.SphereGeometry(0.065, 10, 8), {
        color: C.blackCap, id: ID.STEEL, pos: [px, 3.51, pz],
      });
      // Gold ring below cap
      kit.add(new THREE.CylinderGeometry(0.148, 0.148, 0.085, 14), {
        color: C.gold, id: ID.STEEL, pos: [px, 3.06, pz],
      });
    }

    // Sagging thick straw rope + white zigzag paper strips between neighbours of each group
    const ropeY = 2.68;
    const sag = 0.44;
    for (let i = 0; i < groupPosts.length - 1; i++) {
      if (degrees[i + 1] - degrees[i] > 16) continue; // a road leaves here
      const [x0, z0] = groupPosts[i];
      const [x1, z1] = groupPosts[i + 1];
      const pts = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        const drop = 4 * t * (1 - t) * sag;
        pts.push(new THREE.Vector3(
          x0 + (x1 - x0) * t,
          ropeY - drop,
          z0 + (z1 - z0) * t,
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const ropeGeo = new THREE.TubeGeometry(curve, 14, 0.055, 8, false);
      kit.add(ropeGeo, {
        color: C.straw,
        id: ID.WOOD,
        solid: false,
        sway: (vx, _vy, vz) => {
          const midX = (x0 + x1) * 0.5;
          const midZ = (z0 + z1) * 0.5;
          const span = Math.hypot(x1 - x0, z1 - z0) || 1;
          const d = Math.hypot(vx - midX, vz - midZ);
          return 0.06 * clamp(1 - (2 * d) / span);
        },
      });

      const tangentAngle = Math.atan2(z1 - z0, x1 - x0);
      for (const t of [0.26, 0.50, 0.74]) {
        const drop = 4 * t * (1 - t) * sag;
        addShide(kit, x0 + (x1 - x0) * t, ropeY - drop - 0.04, z0 + (z1 - z0) * t, tangentAngle);
      }
    }
  }
}

function buildFireBowls(kit, lights) {
  const bowlRadius = RADIUS + 1.7;

  const bowlProfile = [
    new THREE.Vector2(0.00, 0.14),
    new THREE.Vector2(0.20, 0.14),
    new THREE.Vector2(0.36, 0.20),
    new THREE.Vector2(0.42, 0.34),
    new THREE.Vector2(0.50, 0.34),
    new THREE.Vector2(0.48, 0.28),
    new THREE.Vector2(0.38, 0.12),
    new THREE.Vector2(0.24, 0.00),
    new THREE.Vector2(0.00, 0.00),
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlProfile, 14);
  bowlGeo.computeVertexNormals();

  for (const side of [-1, 1]) {
    for (const a of BOWLS[side].map((deg) => (deg * Math.PI) / 180)) {
      const bx = side * bowlRadius * Math.cos(a);
      const bz = bowlRadius * Math.sin(a);

      // Base stone pad
      kit.add(new THREE.CylinderGeometry(0.42, 0.48, 0.18, 10), {
        color: C.stoneDark, id: ID.STONE, pos: [bx, -0.01, bz],
      });

      // 3 bronze legs + support ring
      for (let k = 0; k < 3; k++) {
        const la = (k * Math.PI * 2) / 3 + (side > 0 ? 0 : Math.PI);
        const ca = Math.cos(la);
        const sa = Math.sin(la);
        addPostBetween(
          kit,
          [bx + ca * 0.35, 0.04, bz + sa * 0.35],
          [bx + ca * 0.27, 0.74, bz + sa * 0.27],
          0.11,
          { color: C.bronze, id: ID.STEEL },
        );
      }
      kit.add(new THREE.CylinderGeometry(0.29, 0.29, 0.09, 12), {
        color: C.bronze, id: ID.STEEL, pos: [bx, 0.42, bz],
      });

      // Bronze fire bowl
      kit.add(bowlGeo, {
        color: C.bronze, id: ID.STEEL, pos: [bx, 0.68, bz],
      });

      // Glowing ember bed
      kit.add(new THREE.CylinderGeometry(0.34, 0.22, 0.10, 10), {
        color: C.ember, id: ID.LIGHT, emissive: 0.90, pos: [bx, 0.90, bz], solid: false,
      });

      // Crossed tapering flame tongues (all diameters >= 0.07 m)
      const flames = [
        { dx: 0, dz: 0, rTop: 0.04, rBot: 0.12, h: 0.52, rx: 0.06, rz: -0.05, col: C.flameCore, em: 0.95 },
        { dx: 0.08, dz: 0.05, rTop: 0.035, rBot: 0.105, h: 0.42, rx: -0.22, rz: 0.24, col: C.flameOuter, em: 0.88 },
        { dx: -0.08, dz: 0.06, rTop: 0.035, rBot: 0.105, h: 0.40, rx: 0.20, rz: 0.22, col: C.flameOuter, em: 0.88 },
        { dx: 0.06, dz: -0.08, rTop: 0.035, rBot: 0.105, h: 0.44, rx: 0.24, rz: -0.18, col: C.flameOuter, em: 0.90 },
        { dx: -0.07, dz: -0.07, rTop: 0.035, rBot: 0.100, h: 0.36, rx: -0.24, rz: -0.20, col: C.flameCore, em: 0.92 },
      ];
      for (const f of flames) {
        kit.add(new THREE.CylinderGeometry(f.rTop, f.rBot, f.h, 6), {
          color: f.col,
          id: ID.LIGHT,
          emissive: f.em,
          pos: [bx + f.dx, 0.92 + f.h * 0.45, bz + f.dz],
          rot: [f.rx, 0, f.rz],
          solid: false,
          sway: (_vx, vy) => 0.08 * clamp((vy - 0.92) / 0.5),
        });
      }

      const wLight = localToWorld(PLACES.arena, bx, 1.18, bz);
      lights.push({ x: wLight.x, y: wLight.y, z: wLight.z, strength: 0.9 });
    }
  }
}

function buildTaikoDrums(kit) {
  const drumDist = RADIUS + 2.4;
  // Placed at -25 deg (shrine side of 0 deg) so they never overlap the 0 deg fire bowls at 9.6 m
  const skinCol = new THREE.Color(C.drumSkin);
  const indigoCol = new THREE.Color(C.indigo);

  const barrelProfile = [
    new THREE.Vector2(0.00, 0.48),
    new THREE.Vector2(0.55, 0.48),
    new THREE.Vector2(0.62, 0.32),
    new THREE.Vector2(0.68, 0.12),
    new THREE.Vector2(0.69, 0.00),
    new THREE.Vector2(0.68, -0.12),
    new THREE.Vector2(0.62, -0.32),
    new THREE.Vector2(0.55, -0.48),
    new THREE.Vector2(0.00, -0.48),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelProfile, 24);
  barrelGeo.rotateX(Math.PI * 0.5);
  barrelGeo.computeVertexNormals();

  const skinRadii = [0];
  for (let i = 1; i <= 10; i++) skinRadii.push((i / 10) * 0.55);
  const skinGeo = createRingDiscGeometry(skinRadii, 40, 0);
  skinGeo.rotateX(Math.PI * 0.5); // faces +Z in drum local space

  for (const side of [-1, 1]) {
    const angle = (side * 25 * Math.PI) / 180; // clear of the side roads
    const dx = side * drumDist * Math.cos(angle);
    const dz = drumDist * Math.sin(angle);
    const yaw = Math.atan2(-dx, -dz); // +Z_drum points to centre (0, 0, 0)
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const toWorldPos = (lx, ly, lz) => [
      dx + lx * cosY + lz * sinY,
      ly,
      dz - lx * sinY + lz * cosY,
    ];

    const placePart = (geo, lx, ly, lz, opts) => {
      const [wx, wy, wz] = toWorldPos(lx, ly, lz);
      const rotY = yaw + (opts.rotY ?? 0);
      kit.add(geo, {
        ...opts,
        pos: [wx, wy, wz],
        rot: [opts.rotX ?? 0, rotY, opts.rotZ ?? 0],
      });
    };

    // Dark wooden stand
    for (const sx of [-0.52, 0.52]) {
      placePart(new THREE.BoxGeometry(0.16, 0.18, 1.32), sx, 0.04, 0, {
        color: C.woodDark, id: ID.WOOD,
      });
      addPostBetween(kit, toWorldPos(sx, 0.08, 0.48), toWorldPos(sx, 1.25, 0.20), 0.15, {
        color: C.woodDark, id: ID.WOOD,
      });
      addPostBetween(kit, toWorldPos(sx, 0.08, -0.48), toWorldPos(sx, 1.25, -0.20), 0.15, {
        color: C.woodDark, id: ID.WOOD,
      });
      placePart(new THREE.BoxGeometry(0.16, 0.14, 0.72), sx, 0.74, 0, {
        color: C.woodDark, id: ID.WOOD,
      });
    }
    for (const sz of [-0.30, 0.30]) {
      placePart(new THREE.BoxGeometry(1.18, 0.14, 0.14), 0, 0.34, sz, {
        color: C.woodDark, id: ID.WOOD,
      });
    }
    placePart(new THREE.BoxGeometry(1.16, 0.14, 0.22), 0, 0.72, 0, {
      color: C.woodDark, id: ID.WOOD,
    });

    // Drum barrel
    const cy = 1.38;
    placePart(barrelGeo, 0, cy, 0, {
      color: C.drumWood, id: ID.WOOD,
    });

    // Pale drum skins with vertex-color mitsudomoe on both faces
    for (const faceSign of [-1, 1]) {
      const skinZ = faceSign * 0.49;
      placePart(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 24), 0, cy, faceSign * 0.445, {
        color: C.drumSkin, id: ID.WOOD, rotX: Math.PI * 0.5,
      });
      placePart(skinGeo, 0, cy, skinZ, {
        id: ID.WOOD,
        rotY: faceSign > 0 ? 0 : Math.PI,
        color: (wx, wy, wz) => {
          // Project world delta onto drum-local skin plane
          const rx = wx - dx;
          const rz = wz - dz;
          const localU = rx * cosY - rz * sinY;
          const localV = wy - cy;
          const r = Math.hypot(localU, localV);
          if (r > 0.47) {
            return skinCol.clone().lerp(indigoCol, smooth(0.47, 0.50, r));
          }
          return skinCol.clone().lerp(indigoCol, mitsudomoeMask(localU, localV, 0.43));
        },
      });

      // Black studs around the rim
      for (let i = 0; i < 16; i++) {
        const sa = (i / 16) * Math.PI * 2;
        placePart(new THREE.SphereGeometry(0.036, 6, 4), Math.cos(sa) * 0.56, cy + Math.sin(sa) * 0.56, faceSign * 0.43, {
          color: C.stud, id: ID.STEEL,
        });
      }
    }
  }
}

function buildNoboriBanners(kit) {
  const bannerDist = RADIUS + 3.8;
  // Two banners behind each drum (-25 deg) at -32 deg and -18 deg
  const indigoCol = new THREE.Color(C.nobori);
  const goldCol = new THREE.Color(C.gold);

  const clothW = 0.76;
  const clothH = 3.15;

  for (const side of [-1, 1]) {
    for (let idx = 0; idx < 2; idx++) {
      const a = (side * [30, 20][idx] * Math.PI) / 180;
      const poleX = side * bannerDist * Math.cos(a);
      const poleZ = bannerDist * Math.sin(a);
      const yaw = Math.atan2(-poleX, -poleZ); // +Z faces centre
      // Tangential direction along which cloth extends away from drum center
      const dirSign = idx === 0 ? -1 : 1;
      const tanX = Math.cos(yaw) * dirSign;
      const tanZ = -Math.sin(yaw) * dirSign;

      // Tall wooden pole + top crossbar
      kit.add(new THREE.CylinderGeometry(0.055, 0.065, 4.75, 8), {
        color: C.poleWood, id: ID.WOOD, pos: [poleX, 2.30, poleZ],
      });
      const armLen = 0.86;
      const armGeo = new THREE.CylinderGeometry(0.045, 0.045, armLen, 6);
      armGeo.rotateZ(Math.PI * 0.5);
      kit.add(armGeo, {
        color: C.poleWood,
        id: ID.WOOD,
        pos: [poleX + tanX * armLen * 0.5, 4.55, poleZ + tanZ * armLen * 0.5],
        rot: [0, yaw, 0],
      });

      // Cloth banner: deep indigo #28335c with gold crest, solid: false, sway 0.5 growing away from pole
      const cx = poleX + tanX * (0.04 + clothW * 0.5);
      const cy = 4.50 - clothH * 0.5;
      const cz = poleZ + tanZ * (0.04 + clothW * 0.5);
      const clothGeo = new THREE.BoxGeometry(clothW, clothH, 0.08, 10, 26, 1);

      kit.add(clothGeo, {
        id: ID.WOOD,
        pos: [cx, cy, cz],
        rot: [0, yaw, 0],
        solid: false,
        sway: (vx, _vy, vz) => {
          const d = Math.abs((vx - poleX) * tanX + (vz - poleZ) * tanZ);
          return 0.5 * clamp((d - 0.04) / clothW);
        },
        color: (vx, vy, vz) => {
          const u = ((vx - poleX) * tanX + (vz - poleZ) * tanZ - 0.04) / clothW; // 0..1 from pole
          const v = (vy - (cy - clothH * 0.5)) / clothH; // 0..1 bottom to top
          const du = (u - 0.5) * clothW;
          const dv = (v - 0.66) * clothH;
          const dr = Math.hypot(du, dv);
          const ring = smooth(0.27, 0.23, dr) * smooth(0.16, 0.20, dr);
          const diamond = smooth(0.13, 0.09, Math.abs(du) + Math.abs(dv));
          const crest = Math.max(ring, diamond);
          return indigoCol.clone().lerp(goldCol, crest);
        },
      });
    }
  }
}

export function createArena() {
  const kit = new Kit();
  const rand = rng(404);
  const lights = [];

  // The floor is drawn at its first size and then spread out; everything standing on it keeps its own size.
  const floor = new Kit();
  buildFloor(floor, rand);
  const slab = new Kit(); slab.add(createRingDiscGeometry([0, 8.14], 96, 0.30)); floor.parts.push(slab.parts[0]); // to walk on: flat, so a few large triangles do
  floor.solids.push(slab.parts[0]);
  for (const part of floor.parts) { part.scale(RADIUS / 8.2, 1, RADIUS / 8.2); if (part !== slab.parts[0]) kit.parts.push(part); }
  kit.solids.push(...floor.solids);
  buildPostsAndRopes(kit);
  buildFireBowls(kit, lights);
  buildTaikoDrums(kit);
  buildNoboriBanners(kit);

  const settled = kit.settle(PLACES.arena);
  return {
    geometry: settled.geometry,
    solid: settled.solid,
    lights,
  };
}
