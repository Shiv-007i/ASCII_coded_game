import * as THREE from 'three';
import { ID, Kit, rng } from '../kit.js';

const PI = Math.PI;
// Every prop part is non-solid so film staging never blocks movement.
const put = (k, g, o = {}) => k.add(g, { ...o, solid: false });

// Shared rounded-top grave tablet geometry (0.055 x 0.17 x 0.014 m, standing on a tiny foot).
function tabletBody() {
  const sh = new THREE.Shape();
  sh.moveTo(-0.0275, 0);
  sh.lineTo(0.0275, 0);
  sh.lineTo(0.0275, 0.1225);
  sh.absarc(0, 0.1225, 0.0275, 0, PI, false);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false, curveSegments: 8 });
  return g.translate(0, 0.02, -0.007);
}

function addTablet(k, x, z, yaw, tilt, fresh) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0));
  const at = (lx, ly, lz) => {
    const v = new THREE.Vector3(lx, ly, lz).applyQuaternion(q);
    return [x + v.x, v.y, z + v.z];
  };
  const wood = fresh ? '#dfc595' : '#7b6f60';
  const foot = fresh ? '#cbb07f' : '#655a4d';
  const ink = fresh ? '#231b14' : '#322921';
  const rot = [tilt, yaw, 0];
  put(k, new THREE.BoxGeometry(0.068, 0.022, 0.028), { color: foot, id: ID.WOOD, pos: at(0, 0.011, 0), rot });
  put(k, tabletBody(), { color: wood, id: ID.WOOD, pos: at(0, 0, 0), rot });
  // Three tiny dark vertical brush strokes on the front (+Z).
  for (const [sx, sy, h] of [[-0.013, 0.086, 0.044], [0, 0.092, 0.058], [0.013, 0.084, 0.038]]) {
    put(k, new THREE.BoxGeometry(0.0045, h, 0.0022), { color: ink, id: ID.WOOD, pos: at(sx, sy, 0.0078), rot });
  }
}

export function tablets(n, { gap = 0.2, perRow = 9, pale = -1 } = {}) {
  const k = new Kit();
  const r = rng(1103);
  const rows = Math.max(1, Math.ceil(n / perRow));
  const rowGap = gap * 1.25;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const cols = Math.min(perRow, n - row * perRow);
    const x = (col - (cols - 1) / 2) * gap + (r() - 0.5) * 0.012;
    const z = (row - (rows - 1) / 2) * rowGap + (r() - 0.5) * 0.012;
    addTablet(k, x, z, (r() - 0.5) * 0.06, (r() - 0.5) * 0.03, i === pale);
  }
  return k;
}

export function tablet() {
  const k = new Kit();
  addTablet(k, 0, 0, 0, 0, false);
  return k;
}

// Flared temple bell profile spun around Y (height 1, max radius ~0.38, bottom at y = 0).
function bellProfile(h, rMax, segs = 12) {
  const pts = [
    new THREE.Vector2(rMax * 0.88, 0),
    new THREE.Vector2(rMax, h * 0.03),
    new THREE.Vector2(rMax * 0.96, h * 0.14),
    new THREE.Vector2(rMax * 0.86, h * 0.45),
    new THREE.Vector2(rMax * 0.72, h * 0.78),
    new THREE.Vector2(rMax * 0.46, h * 0.94),
    new THREE.Vector2(rMax * 0.18, h),
    new THREE.Vector2(0, h),
  ];
  return new THREE.LatheGeometry(pts, segs);
}

export function bells(n) {
  const k = new Kit();
  const r = rng(2207);
  const ys = [2.4, 2.9, 3.3];
  const zs = [1.35, 0, -1.35];
  const beamW = 5.0;
  const postX = 2.32;
  const darkWood = '#543c28';
  const beamWood = '#6c4f35';
  const bronzeSet = ['#5e4c32', '#6e5a38', '#4d412d', '#77623d', '#585a44'];

  // Three horizontal wooden beams on posts spanning ~5 x 4 m.
  for (let b = 0; b < 3; b++) {
    const by = ys[b];
    const bz = zs[b];
    put(k, new THREE.BoxGeometry(beamW, 0.13, 0.14), { color: beamWood, id: ID.WOOD, pos: [0, by, bz] });
    for (const s of [-1, 1]) {
      const px = s * postX;
      put(k, new THREE.BoxGeometry(0.14, by + 0.14, 0.14), { color: darkWood, id: ID.WOOD, pos: [px, (by + 0.14) / 2, bz] });
      put(k, new THREE.BoxGeometry(0.24, 0.08, 0.78), { color: darkWood, id: ID.WOOD, pos: [px, 0.04, bz] });
      put(k, new THREE.BoxGeometry(0.08, 0.56, 0.08), { color: darkWood, id: ID.WOOD, pos: [px - s * 0.2, by - 0.25, bz], rot: [0, 0, s * 0.76] });
    }
  }
  // Low side tie-rails linking the three racks so the 5 x 4 m frame reads as one structure.
  for (const s of [-1, 1]) {
    put(k, new THREE.BoxGeometry(0.09, 0.1, 3.0), { color: darkWood, id: ID.WOOD, pos: [s * postX, 0.42, 0] });
  }

  // Distribute n bronze bells across the three beams.
  const buckets = [[], [], []];
  for (let i = 0; i < n; i++) buckets[i % 3].push(i);
  for (let b = 0; b < 3; b++) {
    const list = buckets[b];
    const by = ys[b];
    const bz = zs[b];
    for (let j = 0; j < list.length; j++) {
      const t = list.length === 1 ? 0.5 : j / (list.length - 1);
      const x = (t - 0.5) * 4.0 + (list.length > 1 ? (r() - 0.5) * 0.16 : 0);
      const h = 0.09 + Math.pow(r(), 0.78) * 0.36; // small door bells up to 0.45 m temple bells
      const rad = h * (0.37 + r() * 0.08);
      const drop = 0.18 + r() * 0.42;
      const topY = by - 0.06 - drop;
      const bellY = topY - h;
      const bronze = bronzeSet[Math.floor(r() * bronzeSet.length)];
      const yaw = r() * PI * 2;
      const tiltZ = (r() - 0.5) * 0.07;

      // Rope tied over the beam down to the bell crown.
      put(k, new THREE.TorusGeometry(0.09, 0.012, 5, 10), { color: '#9a7e53', id: ID.WOOD, pos: [x, by, bz], rot: [0, PI / 2, 0] });
      put(k, new THREE.CylinderGeometry(0.008, 0.008, drop + 0.06, 5), { color: '#9a7e53', id: ID.WOOD, pos: [x, by - 0.04 - drop / 2, bz] });
      put(k, new THREE.TorusGeometry(rad * 0.24, rad * 0.07, 5, 8), { color: bronze, id: ID.METAL, pos: [x, topY + rad * 0.08, bz], rot: [0, yaw, 0] });

      // Bell body.
      put(k, bellProfile(h, rad, h > 0.26 ? 12 : 9), { color: bronze, id: ID.METAL, pos: [x, bellY, bz], rot: [0, yaw, tiltZ] });

      // Pale cloth wrapping partway around the bell, held by thin hemp ropes.
      const clothH = h * (0.28 + r() * 0.12);
      const clothY = bellY + h * 0.24;
      const clothArc = PI * (0.95 + r() * 0.65);
      const rIn = rad * 0.92;
      const rOut = rad * 0.98;
      const csh = new THREE.Shape();
      csh.absarc(0, 0, rOut, 0, clothArc, false);
      csh.absarc(0, 0, rIn, clothArc, 0, true);
      csh.closePath();
      const clothGeo = new THREE.ExtrudeGeometry(csh, { depth: clothH, bevelEnabled: false, curveSegments: 9 });
      clothGeo.rotateX(-PI / 2);
      put(k, clothGeo, {
        color: r() > 0.5 ? '#e2d8c5' : '#d5cab4', id: ID.WOOD, pos: [x, clothY, bz], rot: [0, yaw, tiltZ],
      });
      put(k, new THREE.TorusGeometry(rOut + 0.004, Math.max(0.006, rad * 0.042), 5, 12), {
        color: '#9e8154', id: ID.WOOD, pos: [x, clothY + clothH * 0.56, bz], rot: [PI / 2, 0, tiltZ],
      });
      if (h > 0.24) {
        put(k, new THREE.TorusGeometry(rOut + 0.004, rad * 0.036, 5, 12), {
          color: '#8f7248', id: ID.WOOD, pos: [x, clothY + clothH * 0.24, bz], rot: [PI / 2, 0, tiltZ],
        });
      }
    }
  }
  return k;
}

export function doorBell({ lit = false } = {}) {
  const k = new Kit();
  const postZ = -0.1;
  // Ground collar and short wooden post (2.1 m high).
  put(k, new THREE.BoxGeometry(0.24, 0.08, 0.24), { color: '#6b6760', id: ID.STONE, pos: [0, 0.04, postZ] });
  put(k, new THREE.BoxGeometry(0.11, 2.1, 0.11), { color: '#5d422b', id: ID.WOOD, pos: [0, 1.05, postZ] });
  put(k, new THREE.BoxGeometry(0.16, 0.05, 0.16), { color: '#3b291b', id: ID.WOOD, pos: [0, 2.1, postZ] });

  // Wrought iron bracket and curved hook facing +Z.
  const iron = '#2c2927';
  put(k, new THREE.BoxGeometry(0.135, 0.055, 0.135), { color: iron, id: ID.METAL, pos: [0, 1.97, postZ] });
  put(k, new THREE.BoxGeometry(0.022, 0.026, 0.36), { color: iron, id: ID.METAL, pos: [0, 1.97, 0.09] });
  put(k, new THREE.BoxGeometry(0.022, 0.24, 0.022), { color: iron, id: ID.METAL, pos: [0, 1.88, 0.04], rot: [-0.88, 0, 0] });
  put(k, new THREE.TorusGeometry(0.036, 0.01, 6, 10, PI * 1.25), { color: iron, id: ID.METAL, pos: [0, 1.94, 0.265], rot: [0, PI / 2, PI * 0.85] });

  // Small bronze bell suspended from the hook.
  const lz = 0.265;
  put(k, new THREE.CylinderGeometry(0.005, 0.005, 0.09, 5), { color: '#9c8056', id: ID.WOOD, pos: [0, 1.89, lz] });
  put(k, bellProfile(0.135, 0.062, 10), { color: '#6f5937', id: ID.METAL, pos: [0, 1.72, lz] });
  put(k, new THREE.CylinderGeometry(0.008, 0.012, 0.045, 6), { color: '#4c3c24', id: ID.METAL, pos: [0, 1.71, lz] });

  // Paper lantern beneath the bell with a vermilion band.
  put(k, new THREE.CylinderGeometry(0.004, 0.004, 0.17, 5), { color: '#3b2b1e', id: ID.WOOD, pos: [0, 1.62, lz] });
  const paperColor = lit ? '#ffcf8a' : '#93918c';
  const paperEm = lit ? 0.95 : 0.0;
  put(k, new THREE.CylinderGeometry(0.105, 0.105, 0.32, 12), { color: paperColor, id: ID.LIGHT, emissive: paperEm, pos: [0, 1.38, lz] });
  put(k, new THREE.CylinderGeometry(0.108, 0.108, 0.072, 12), {
    color: lit ? '#d43a24' : '#9f3a2a', id: ID.LIGHT, emissive: lit ? 0.65 : 0.0, pos: [0, 1.38, lz],
  });
  for (const cy of [1.215, 1.545]) {
    put(k, new THREE.CylinderGeometry(0.075, 0.075, 0.028, 12), { color: '#261a14', id: ID.WOOD, pos: [0, cy, lz] });
  }
  put(k, new THREE.CylinderGeometry(0.004, 0.004, 0.09, 5), { color: '#261a14', id: ID.WOOD, pos: [0, 1.16, lz] });
  return k;
}

export function striker() {
  const k = new Kit();
  const beamWood = '#61462d';
  const trestleWood = '#765839';
  const bronze = '#6d5938';
  const rope = '#9f8254';
  const beamY = 0.64;

  // Two wooden trestles cradling the beam.
  for (const tx of [-0.46, 0.46]) {
    put(k, new THREE.BoxGeometry(0.11, 0.075, 0.48), { color: trestleWood, id: ID.WOOD, pos: [tx, 0.525, 0] });
    for (const sz of [-1, 1]) {
      put(k, new THREE.BoxGeometry(0.07, 0.56, 0.07), { color: trestleWood, id: ID.WOOD, pos: [tx, 0.275, sz * 0.21], rot: [-sz * 0.22, 0, 0] });
      // Cradle chocks on top.
      put(k, new THREE.BoxGeometry(0.09, 0.08, 0.055), { color: beamWood, id: ID.WOOD, pos: [tx, 0.59, sz * 0.088], rot: [sz * 0.35, 0, 0] });
    }
    put(k, new THREE.BoxGeometry(0.05, 0.05, 0.44), { color: trestleWood, id: ID.WOOD, pos: [tx, 0.24, 0] });
  }

  // Heavy bronze-bound wooden striker beam (1.5 m long, 0.16 m thick).
  put(k, new THREE.CylinderGeometry(0.08, 0.08, 1.5, 12), { color: beamWood, id: ID.WOOD, pos: [0, beamY, 0], rot: [0, 0, PI / 2] });
  for (const ex of [-0.73, 0.73]) {
    put(k, new THREE.CylinderGeometry(0.084, 0.084, 0.07, 12), { color: bronze, id: ID.METAL, pos: [ex, beamY, 0], rot: [0, 0, PI / 2] });
  }
  put(k, new THREE.CylinderGeometry(0.07, 0.07, 0.018, 12), { color: '#4d3f28', id: ID.METAL, pos: [0.768, beamY, 0], rot: [0, 0, PI / 2] });
  for (const hx of [-0.54, 0, 0.54]) {
    put(k, new THREE.CylinderGeometry(0.084, 0.084, 0.042, 12), { color: bronze, id: ID.METAL, pos: [hx, beamY, 0], rot: [0, 0, PI / 2] });
  }

  // Hanging hemp ropes tied around the beam and coiled onto the ground.
  for (const rx of [-0.34, 0.34]) {
    for (const dx of [-0.016, 0, 0.016]) {
      put(k, new THREE.TorusGeometry(0.086, 0.012, 6, 12), { color: rope, id: ID.WOOD, pos: [rx + dx, beamY, 0], rot: [0, PI / 2, 0] });
    }
    put(k, new THREE.CylinderGeometry(0.011, 0.011, 0.58, 6), { color: rope, id: ID.WOOD, pos: [rx, 0.35, 0.095], rot: [0.06, 0, 0.05] });
  }
  put(k, new THREE.TorusGeometry(0.11, 0.013, 6, 12), { color: rope, id: ID.WOOD, pos: [0.34, 0.013, 0.14], rot: [PI / 2, 0, 0.2] });
  put(k, new THREE.TorusGeometry(0.075, 0.012, 6, 10), { color: rope, id: ID.WOOD, pos: [0.36, 0.025, 0.16], rot: [PI / 2, 0, -0.3] });
  put(k, new THREE.CylinderGeometry(0.01, 0.01, 0.48, 6), { color: rope, id: ID.WOOD, pos: [-0.22, 0.011, 0.18], rot: [0, 0.25, PI / 2] });
  return k;
}

export function anvilWork() {
  const k = new Kit();
  const hot = (x) => {
    const t = Math.min(1, Math.max(0, (x + 0.45) / 0.9));
    return new THREE.Color('#ff8e2b').lerp(new THREE.Color('#d94b18'), Math.pow(Math.abs(t - 0.32) * 1.45, 1.2));
  };
  // Glowing iron rod 0.9 m long lying at height 0.86.
  put(k, new THREE.CylinderGeometry(0.015, 0.013, 0.9, 8), { color: hot, id: ID.LIGHT, emissive: 0.9, pos: [0, 0.86, 0], rot: [0, 0, PI / 2] });
  put(k, new THREE.BoxGeometry(0.24, 0.016, 0.036), { color: '#ff9634', id: ID.LIGHT, emissive: 0.9, pos: [-0.32, 0.86, 0] });
  return k;
}

export function seedPit() {
  const k = new Kit();
  const r = rng(4409);
  const earthDark = '#302217';
  const earthMid = '#3f2d1f';
  const earthLit = '#4c3726';

  // Damp pit floor and raised 1.6 m wide ring of turned dark earth.
  put(k, new THREE.CylinderGeometry(0.56, 0.62, 0.02, 18), { color: '#261b12', id: ID.WOOD, pos: [0, 0.01, 0] });
  put(k, new THREE.TorusGeometry(0.62, 0.18, 8, 22), { color: earthMid, id: ID.WOOD, pos: [0, 0.074, 0], rot: [PI / 2, 0, 0], scale: [1, 1, 0.42] });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * PI * 2 + (r() - 0.5) * 0.2;
    const rad = 0.55 + r() * 0.18;
    const s = 0.06 + r() * 0.06;
    put(k, new THREE.DodecahedronGeometry(s, 0), {
      color: [earthDark, earthMid, earthLit][i % 3], id: ID.WOOD,
      pos: [Math.cos(a) * rad, 0.07 + r() * 0.06, Math.sin(a) * rad],
      rot: [r() * 3, r() * 3, r() * 3], scale: [1.2, 0.62, 1.0],
    });
  }

  // Hundreds of small pale seeds scattered across the pit.
  const seedGeo = new THREE.OctahedronGeometry(0.0125, 0);
  const seedColors = ['#ece2c4', '#dfd1aa', '#f2ead2', '#d6c59a'];
  for (let i = 0; i < 240; i++) {
    const a = r() * PI * 2;
    const dist = i < 210 ? Math.sqrt(r()) * 0.49 : 0.48 + r() * 0.2;
    const sy = dist < 0.48 ? 0.026 + r() * 0.008 : 0.105 + r() * 0.03;
    put(k, seedGeo, {
      color: seedColors[i % seedColors.length], id: ID.WOOD,
      pos: [Math.cos(a) * dist, sy, Math.sin(a) * dist],
      rot: [r() * 0.6, r() * PI * 2, r() * 0.6],
      scale: [0.75 + r() * 0.25, 0.55, 1.3 + r() * 0.3],
    });
  }

  // Spade standing firmly in the dug earth.
  const sx = 0.46, sz = -0.22;
  const srot = [0.16, -0.5, -0.22];
  const sq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...srot));
  const spat = (lx, ly, lz) => {
    const v = new THREE.Vector3(lx, ly, lz).applyQuaternion(sq);
    return [sx + v.x, 0.12 + v.y, sz + v.z];
  };
  put(k, new THREE.BoxGeometry(0.18, 0.24, 0.014), { color: '#47433e', id: ID.METAL, pos: spat(0, 0.04, 0), rot: srot });
  put(k, new THREE.CylinderGeometry(0.022, 0.026, 0.12, 7), { color: '#3b3733', id: ID.METAL, pos: spat(0, 0.18, 0), rot: srot });
  put(k, new THREE.CylinderGeometry(0.017, 0.019, 0.92, 7), { color: '#8f6b44', id: ID.WOOD, pos: spat(0, 0.62, 0), rot: srot });
  put(k, new THREE.CylinderGeometry(0.016, 0.016, 0.14, 7), { color: '#7c5b38', id: ID.WOOD, pos: spat(0, 1.07, 0), rot: [srot[0], srot[1], srot[2] + PI / 2] });

  // Small bronze bell wrapped partly in pale cloth on the front rim.
  const bx = -0.35, bz = 0.46;
  put(k, new THREE.DodecahedronGeometry(0.082, 1), { color: '#e2d8c5', id: ID.WOOD, pos: [bx, 0.145, bz], rot: [0.3, 0.8, 0.2], scale: [1.15, 0.72, 1.0] });
  put(k, new THREE.CylinderGeometry(0.042, 0.056, 0.075, 10), { color: '#745d3a', id: ID.METAL, pos: [bx + 0.036, 0.145, bz + 0.03], rot: [1.05, 0.5, -0.35] });
  put(k, new THREE.TorusGeometry(0.068, 0.008, 5, 12), { color: '#9e8052', id: ID.WOOD, pos: [bx, 0.15, bz], rot: [0.55, 0.6, 0.25] });
  return k;
}

export function waterDrops() {
  const k = new Kit();
  const r = rng(5501);
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const z = (t - 0.5) * 9.0;
    const x = Math.sin(t * PI * 2.4 + 0.35) * 0.34 + (r() - 0.5) * 0.14;
    const rad = 0.095 + r() * 0.11;
    const sx = 0.88 + r() * 0.28;
    const sz = 0.88 + r() * 0.28;
    const shade = ['#18293d', '#1d3249', '#142334'][i % 3];
    put(k, new THREE.CylinderGeometry(rad, rad * 1.08, 0.009, 12), { color: shade, id: ID.WATER, pos: [x, 0.0045, z], scale: [sx, 1, sz] });
    // Subtle dark-blue surface glint offset from centre.
    put(k, new THREE.CylinderGeometry(rad * 0.42, rad * 0.42, 0.004, 10), {
      color: '#5f87ab', id: ID.WATER, emissive: 0.14,
      pos: [x + rad * 0.2, 0.0095, z - rad * 0.16], scale: [sx * 0.72, 1, sz * 0.46],
    });
  }
  return k;
}

// Helper for the child's wooden sword (0.62 m total, upright from y = 0 along Y).
function addWoodenSword(k, x, y, z, rot = [0, 0, 0]) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
  const at = (lx, ly, lz) => {
    const v = new THREE.Vector3(lx, ly, lz).applyQuaternion(q);
    return [x + v.x, y + v.y, z + v.z];
  };
  const combine = (rx, ry, rz) => {
    const e = new THREE.Euler().setFromQuaternion(
      q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz))),
    );
    return [e.x, e.y, e.z];
  };
  // Handle, pommel, guard.
  put(k, new THREE.BoxGeometry(0.022, 0.014, 0.03), { color: '#45301f', id: ID.WOOD, pos: at(0, 0.007, 0), rot });
  put(k, new THREE.BoxGeometry(0.021, 0.165, 0.031), { color: '#614328', id: ID.WOOD, pos: at(0, 0.092, 0), rot });
  put(k, new THREE.CylinderGeometry(0.038, 0.038, 0.012, 10), { color: '#3b281b', id: ID.WOOD, pos: at(0, 0.178, 0), rot, scale: [0.82, 1, 1.08] });
  // Gently curved tapered wooden blade up to 0.62 m.
  const segs = [
    [0.23, 0.11, -0.001, 0.031, 0.02, -0.02],
    [0.34, 0.115, -0.005, 0.029, 0.019, -0.045],
    [0.45, 0.115, -0.012, 0.027, 0.017, -0.075],
    [0.55, 0.095, -0.022, 0.023, 0.015, -0.105],
    [0.602, 0.038, -0.029, 0.014, 0.011, -0.14],
  ];
  for (const [sy, len, sz, d, w, rx] of segs) {
    put(k, new THREE.BoxGeometry(w, len, d), { color: '#a87d4e', id: ID.WOOD, pos: at(0, sy, sz), rot: combine(rx, 0, 0) });
  }
}

export function woodenSword() {
  const k = new Kit();
  addWoodenSword(k, 0, 0, 0);
  return k;
}

export function room() {
  const k = new Kit();
  const W = 4.2, D = 3.8, H = 2.5, floorY = 0.06;
  const plaster = '#dfd4bc';
  const timber = '#4d3524';
  const cedar = '#6d4a2d';

  // Wooden floor frame and tatami mats (6 mats with dark cloth borders).
  put(k, new THREE.BoxGeometry(W + 0.14, floorY, D + 0.14), { color: timber, id: ID.WOOD, pos: [0, floorY / 2, 0] });
  const cols = 3, rows = 2;
  const mw = W / cols, md = D / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const mx = (c - (cols - 1) / 2) * mw;
      const mz = (r - (rows - 1) / 2) * md;
      put(k, new THREE.BoxGeometry(mw - 0.04, 0.014, md - 0.04), {
        color: (r + c) % 2 === 0 ? '#b7ac76' : '#aca16c', id: ID.WOOD, pos: [mx, floorY + 0.007, mz],
      });
      // Thin dark cloth tatami border.
      put(k, new THREE.BoxGeometry(mw, 0.009, md), { color: '#2b2822', id: ID.WOOD, pos: [mx, floorY + 0.0045, mz] });
    }
  }
  const topY = floorY + 0.014;

  // Back wall (-Z) with a cut-out round window on the right side.
  const winX = 1.02, winY = 1.4, winR = 0.5;
  const bw = new THREE.Shape();
  bw.moveTo(-W / 2, 0); bw.lineTo(W / 2, 0); bw.lineTo(W / 2, H); bw.lineTo(-W / 2, H); bw.closePath();
  const hole = new THREE.Path();
  hole.absarc(winX, winY, winR, 0, PI * 2, true);
  bw.holes.push(hole);
  const backGeo = new THREE.ExtrudeGeometry(bw, { depth: 0.1, bevelEnabled: false, curveSegments: 20 });
  put(k, backGeo, { color: plaster, id: ID.WOOD, pos: [0, 0, -D / 2 - 0.05] });

  // Round window wooden rim and delicate vertical bamboo bars.
  put(k, new THREE.TorusGeometry(winR, 0.036, 8, 24), { color: timber, id: ID.WOOD, pos: [winX, winY, -D / 2] });
  for (const dx of [-0.3, -0.15, 0, 0.15, 0.3]) {
    const barH = Math.sqrt(Math.max(0.01, winR * winR - dx * dx)) * 2;
    put(k, new THREE.CylinderGeometry(0.01, 0.01, barH, 6), { color: '#8f7248', id: ID.WOOD, pos: [winX + dx, winY, -D / 2] });
  }
  put(k, new THREE.CylinderGeometry(0.011, 0.011, winR * 2, 6), { color: '#8f7248', id: ID.WOOD, pos: [winX, winY, -D / 2], rot: [0, 0, PI / 2] });

  // Left and right walls (open toward +Z).
  for (const s of [-1, 1]) {
    const wx = s * (W / 2);
    put(k, new THREE.BoxGeometry(0.1, H, D), { color: plaster, id: ID.WOOD, pos: [wx, H / 2, 0] });
    // Corner posts and horizontal wall rails.
    for (const pz of [-D / 2, 0, D / 2]) {
      put(k, new THREE.BoxGeometry(0.13, H + 0.06, 0.13), { color: timber, id: ID.WOOD, pos: [wx, (H + 0.06) / 2, pz] });
    }
    put(k, new THREE.BoxGeometry(0.125, 0.09, D + 0.12), { color: timber, id: ID.WOOD, pos: [wx, H, 0] });
    put(k, new THREE.BoxGeometry(0.12, 0.06, D + 0.08), { color: timber, id: ID.WOOD, pos: [wx, 0.14, 0] });
  }
  put(k, new THREE.BoxGeometry(W + 0.16, 0.1, 0.13), { color: timber, id: ID.WOOD, pos: [0, H, -D / 2] });
  put(k, new THREE.BoxGeometry(W + 0.1, 0.06, 0.12), { color: timber, id: ID.WOOD, pos: [0, 0.14, -D / 2] });

  // Low writing desk with inkstone, brushes, and paper.
  const dx = -0.22, dz = -0.56, deskH = 0.32;
  const dtY = topY + deskH;
  put(k, new THREE.BoxGeometry(1.04, 0.042, 0.54), { color: cedar, id: ID.WOOD, pos: [dx, dtY - 0.021, dz] });
  for (const lx of [-0.44, 0.44]) {
    put(k, new THREE.BoxGeometry(0.055, deskH - 0.03, 0.44), { color: timber, id: ID.WOOD, pos: [dx + lx, topY + (deskH - 0.03) / 2, dz] });
  }
  put(k, new THREE.BoxGeometry(0.88, 0.05, 0.04), { color: timber, id: ID.WOOD, pos: [dx, topY + 0.16, dz - 0.16] });
  // Paper sheets with faint brush marks.
  put(k, new THREE.BoxGeometry(0.32, 0.008, 0.24), { color: '#f2ebdc', id: ID.WOOD, pos: [dx - 0.08, dtY + 0.004, dz + 0.03], rot: [0, 0.05, 0] });
  put(k, new THREE.BoxGeometry(0.3, 0.006, 0.22), { color: '#ece3cf', id: ID.WOOD, pos: [dx - 0.1, dtY + 0.009, dz + 0.02], rot: [0, -0.06, 0] });
  put(k, new THREE.BoxGeometry(0.012, 0.003, 0.1), { color: '#241f1b', id: ID.WOOD, pos: [dx - 0.12, dtY + 0.013, dz + 0.01], rot: [0, 0.08, 0] });
  put(k, new THREE.BoxGeometry(0.01, 0.003, 0.065), { color: '#241f1b', id: ID.WOOD, pos: [dx - 0.07, dtY + 0.013, dz + 0.04], rot: [0, -0.1, 0] });
  // Inkstone and dark ink pool.
  put(k, new THREE.BoxGeometry(0.13, 0.022, 0.19), { color: '#25272b', id: ID.STONE, pos: [dx + 0.26, dtY + 0.011, dz - 0.05] });
  put(k, new THREE.BoxGeometry(0.09, 0.008, 0.12), { color: '#0d0f14', id: ID.WATER, pos: [dx + 0.26, dtY + 0.022, dz - 0.07] });
  // Two brushes resting on the desk.
  for (const [bx, bz, ry] of [[0.18, 0.13, 0.42], [0.29, 0.14, 0.62]]) {
    put(k, new THREE.CylinderGeometry(0.006, 0.005, 0.2, 6), { color: '#bfa671', id: ID.WOOD, pos: [dx + bx, dtY + 0.007, dz + bz], rot: [0, ry, PI / 2] });
    put(k, new THREE.ConeGeometry(0.009, 0.036, 6), { color: '#1b1815', id: ID.WOOD, pos: [dx + bx - Math.cos(ry) * 0.11, dtY + 0.008, dz + bz + Math.sin(ry) * 0.11], rot: [0, ry, PI / 2] });
  }

  // Washing bowl with black water.
  const wx = 1.05, wz = 0.45;
  const bowlPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.16, 0),
    new THREE.Vector2(0.22, 0.06),
    new THREE.Vector2(0.235, 0.115),
    new THREE.Vector2(0.205, 0.115),
    new THREE.Vector2(0.185, 0.045),
    new THREE.Vector2(0, 0.035),
  ];
  put(k, new THREE.LatheGeometry(bowlPts, 16), { color: '#4c4640', id: ID.STONE, pos: [wx, topY, wz] });
  put(k, new THREE.CylinderGeometry(0.205, 0.205, 0.012, 14), { color: '#0c0e13', id: ID.WATER, pos: [wx, topY + 0.092, wz] });

  // Folded white and red shrine dancer robe on a wooden stand.
  const rx = -1.36, rz = -0.78;
  put(k, new THREE.BoxGeometry(0.68, 0.032, 0.36), { color: cedar, id: ID.WOOD, pos: [rx, topY + 0.22, rz] });
  for (const lx of [-0.28, 0.28]) {
    put(k, new THREE.BoxGeometry(0.045, 0.24, 0.34), { color: timber, id: ID.WOOD, pos: [rx + lx, topY + 0.12, rz] });
    put(k, new THREE.BoxGeometry(0.045, 0.62, 0.045), { color: timber, id: ID.WOOD, pos: [rx + lx, topY + 0.53, rz - 0.1] });
  }
  put(k, new THREE.BoxGeometry(0.76, 0.042, 0.048), { color: timber, id: ID.WOOD, pos: [rx, topY + 0.84, rz - 0.1] });
  // Folded white kosode on lower tray and draped red hakama over the bar.
  put(k, new THREE.BoxGeometry(0.52, 0.075, 0.3), { color: '#eee8da', id: ID.WOOD, pos: [rx, topY + 0.275, rz + 0.02] });
  put(k, new THREE.BoxGeometry(0.46, 0.055, 0.26), { color: '#f4efe3', id: ID.WOOD, pos: [rx + 0.01, topY + 0.335, rz + 0.01] });
  put(k, new THREE.BoxGeometry(0.54, 0.052, 0.28), { color: '#b83024', id: ID.WOOD, pos: [rx - 0.01, topY + 0.382, rz + 0.02] });
  put(k, new THREE.BoxGeometry(0.54, 0.42, 0.045), { color: '#b83024', id: ID.WOOD, pos: [rx, topY + 0.64, rz - 0.07] });
  put(k, new THREE.BoxGeometry(0.52, 0.34, 0.036), { color: '#9e261c', id: ID.WOOD, pos: [rx, topY + 0.67, rz - 0.13] });

  // Child's wooden sword hanging horizontally on the back wall at height 1.5 m.
  for (const px of [-0.88, -0.5]) {
    put(k, new THREE.CylinderGeometry(0.014, 0.014, 0.075, 6), { color: timber, id: ID.WOOD, pos: [px, 1.48, -D / 2 + 0.07], rot: [PI / 2, 0, 0] });
  }
  addWoodenSword(k, -0.99, 1.5, -D / 2 + 0.095, [0, 0, -PI / 2]);

  // Shelf with two small cups on the back wall below the sword.
  const sx = -0.68, sy = 1.04, sz = -D / 2 + 0.14;
  put(k, new THREE.BoxGeometry(0.76, 0.03, 0.18), { color: cedar, id: ID.WOOD, pos: [sx, sy, sz] });
  for (const bx of [-0.26, 0.26]) {
    put(k, new THREE.BoxGeometry(0.032, 0.11, 0.14), { color: timber, id: ID.WOOD, pos: [sx + bx, sy - 0.065, sz - 0.02] });
  }
  for (const [cx, col] of [[-0.14, '#cfc1aa'], [0.1, '#a2927d']]) {
    put(k, new THREE.CylinderGeometry(0.038, 0.027, 0.064, 10), { color: col, id: ID.STONE, pos: [sx + cx, sy + 0.047, sz + 0.01] });
    put(k, new THREE.CylinderGeometry(0.031, 0.031, 0.008, 10), { color: '#2b241e', id: ID.WATER, pos: [sx + cx, sy + 0.076, sz + 0.01] });
  }

  // Paper lamp (andon) emitting warm light (0.8).
  const lx = 0.54, lz = -0.92;
  put(k, new THREE.BoxGeometry(0.28, 0.04, 0.28), { color: timber, id: ID.WOOD, pos: [lx, topY + 0.02, lz] });
  for (const px of [-0.11, 0.11]) for (const pz of [-0.11, 0.11]) {
    put(k, new THREE.BoxGeometry(0.028, 0.58, 0.028), { color: timber, id: ID.WOOD, pos: [lx + px, topY + 0.31, lz + pz] });
  }
  put(k, new THREE.BoxGeometry(0.27, 0.026, 0.27), { color: timber, id: ID.WOOD, pos: [lx, topY + 0.58, lz] });
  put(k, new THREE.BoxGeometry(0.21, 0.4, 0.21), { color: '#ffd594', id: ID.LIGHT, emissive: 0.8, pos: [lx, topY + 0.34, lz] });
  return k;
}

export function blankLantern({ lit = false, name = false } = {}) {
  const k = new Kit();
  const pz = -0.14;
  // Pole (1.7 m high) and stone base.
  put(k, new THREE.BoxGeometry(0.24, 0.07, 0.24), { color: '#736e66', id: ID.STONE, pos: [0, 0.035, pz] });
  put(k, new THREE.CylinderGeometry(0.026, 0.033, 1.7, 8), { color: '#5c4129', id: ID.WOOD, pos: [0, 0.85, pz] });
  put(k, new THREE.BoxGeometry(0.036, 0.038, 0.34), { color: '#4d3622', id: ID.WOOD, pos: [0, 1.66, 0.01] });
  put(k, new THREE.CylinderGeometry(0.005, 0.005, 0.14, 5), { color: '#2b1e16', id: ID.WOOD, pos: [0, 1.59, 0.14] });

  // Tall white paper lantern.
  const lz = 0.14, ly = 1.24;
  put(k, new THREE.CylinderGeometry(0.145, 0.145, 0.56, 12), {
    color: lit ? '#f6efe0' : '#ece8df', id: ID.LIGHT, emissive: lit ? 0.95 : 0.0, pos: [0, ly, lz],
  });
  for (const cy of [ly - 0.285, ly + 0.285]) {
    put(k, new THREE.CylinderGeometry(0.105, 0.105, 0.03, 12), { color: '#271b14', id: ID.WOOD, pos: [0, cy, lz] });
  }
  for (let i = -2; i <= 2; i++) {
    put(k, new THREE.TorusGeometry(0.146, 0.004, 4, 14), { color: '#cfc8b8', id: ID.WOOD, pos: [0, ly + i * 0.095, lz], rot: [PI / 2, 0, 0] });
  }

  // Black calligraphy-like brush strokes on the front (+Z) if name is true.
  if (name) {
    const strokes = [
      [0, 0.16, 0.075, 0.013, 0.08],
      [-0.018, 0.1, 0.014, 0.095, -0.05],
      [0.02, 0.095, 0.013, 0.085, 0.08],
      [0, 0.02, 0.068, 0.013, -0.06],
      [0, -0.05, 0.014, 0.1, 0.03],
      [-0.008, -0.15, 0.06, 0.013, 0.12],
      [0.004, -0.2, 0.044, 0.012, -0.04],
    ];
    for (const [sx, sy, sw, sh, rz] of strokes) {
      put(k, new THREE.BoxGeometry(sw, sh, 0.004), { color: '#1b1613', id: ID.WOOD, pos: [sx, ly + sy, lz + 0.147], rot: [0, 0, rz] });
    }
  }
  return k;
}

export function grave() {
  const k = new Kit();
  // Small weathered stone grave marker.
  put(k, new THREE.BoxGeometry(0.38, 0.065, 0.3), { color: '#6b675f', id: ID.STONE, pos: [0, 0.0325, -0.04] });
  put(k, new THREE.BoxGeometry(0.24, 0.38, 0.15), { color: '#7d7970', id: ID.STONE, pos: [0, 0.255, -0.04] });
  put(k, new THREE.DodecahedronGeometry(0.118, 0), { color: '#76726a', id: ID.STONE, pos: [0, 0.44, -0.04], scale: [1.02, 0.62, 0.64], rot: [0.1, 0.4, 0.12] });

  // Cup set before the stone.
  put(k, new THREE.CylinderGeometry(0.036, 0.026, 0.064, 10), { color: '#cac0aa', id: ID.STONE, pos: [0.05, 0.032, 0.22] });
  put(k, new THREE.CylinderGeometry(0.03, 0.03, 0.008, 10), { color: '#27313b', id: ID.WATER, pos: [0.05, 0.06, 0.22] });

  // Sprig of cherry blossoms lying beside the cup.
  const twig = '#4f3526';
  put(k, new THREE.CylinderGeometry(0.006, 0.009, 0.28, 6), { color: twig, id: ID.WOOD, pos: [-0.07, 0.018, 0.21], rot: [0, 0.38, PI / 2 - 0.08] });
  put(k, new THREE.CylinderGeometry(0.004, 0.006, 0.12, 5), { color: twig, id: ID.WOOD, pos: [-0.11, 0.032, 0.17], rot: [0.12, -0.42, PI / 2 - 0.22] });
  const blooms = [
    [-0.17, 0.038, 0.18, 0.024], [-0.13, 0.046, 0.15, 0.021], [-0.1, 0.036, 0.2, 0.026],
    [-0.06, 0.044, 0.18, 0.02], [-0.02, 0.036, 0.22, 0.023], [-0.15, 0.05, 0.22, 0.019],
    [-0.08, 0.05, 0.14, 0.018], [0.01, 0.032, 0.24, 0.017],
  ];
  const pink = ['#f4c6d0', '#f9dde3', '#e8a8b7'];
  blooms.forEach(([bx, by, bz, br], i) => {
    put(k, new THREE.DodecahedronGeometry(br, 0), { color: pink[i % pink.length], id: ID.LEAF, pos: [bx, by, bz], scale: [1.1, 0.55, 1.1], rot: [0.3, i, 0.2] });
  });
  return k;
}

export function riceField(w, d) {
  const k = new Kit();
  const r = rng(7717);
  // Build all rice blades into one merged triangle buffer (3 vertices per blade, <= 8700 verts).
  const bladesPerClump = 5;
  const maxBlades = 2900;
  const clumps = Math.min(Math.floor(maxBlades / bladesPerClump), Math.max(40, Math.round(w * d * 18)));
  const totalBlades = clumps * bladesPerClump;
  const pos = new Float32Array(totalBlades * 9);
  const cols = new Float32Array(totalBlades * 9);
  const mats = new Float32Array(totalBlades * 9);
  const baseCol = new THREE.Color();
  const tipCol = new THREE.Color();
  let p = 0;

  for (let c = 0; c < clumps; c++) {
    const cx = (r() - 0.5) * w;
    const cz = (r() - 0.5) * d;
    const patch = 0.5 + 0.5 * Math.sin(cx * 0.7 + cz * 0.55);
    const clumpH = 0.38 + r() * 0.38;
    for (let b = 0; b < bladesPerClump; b++) {
      const a = r() * PI * 2;
      const off = r() * 0.09;
      const bx = cx + Math.cos(a) * off;
      const bz = cz + Math.sin(a) * off;
      const bw = 0.022 + r() * 0.018;
      const h = clumpH * (0.72 + r() * 0.42);
      const lean = 0.1 + r() * 0.26;
      const px = -Math.sin(a) * bw;
      const pz = Math.cos(a) * bw;
      const tx = bx + Math.cos(a) * lean;
      const tz = bz + Math.sin(a) * lean;

      pos[p] = bx - px; pos[p + 1] = 0; pos[p + 2] = bz - pz;
      pos[p + 3] = bx + px; pos[p + 4] = 0; pos[p + 5] = bz + pz;
      pos[p + 6] = tx; pos[p + 7] = h; pos[p + 8] = tz;

      baseCol.set('#2f5d24').lerp(new THREE.Color('#47782e'), patch * 0.65 + r() * 0.35);
      tipCol.set('#6da13d').lerp(new THREE.Color('#95c452'), patch * 0.5 + r() * 0.5);
      baseCol.toArray(cols, p);
      baseCol.toArray(cols, p + 3);
      tipCol.toArray(cols, p + 6);

      // Keep roots anchored (sway 0) and let tips sway with amplitude 0.5.
      mats.set([ID.LEAF, 0, 0, ID.LEAF, 0, 0, ID.LEAF, 0, 0.5], p);
      p += 9;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
  g.computeVertexNormals();
  // Push straight into Kit so per-vertex colors and tip sway are preserved intact.
  k.parts.push(g);
  return k;
}

export function markPost(marks) {
  const k = new Kit();
  const r = rng(8803);
  // Wooden pillar 0.24 x 2.6 x 0.24.
  put(k, new THREE.BoxGeometry(0.24, 2.6, 0.24), { color: '#6b4b30', id: ID.WOOD, pos: [0, 1.3, 0] });

  // 30 pale knife marks clustered along height 1.28 m on the front (+Z).
  for (let i = 0; i < 30; i++) {
    const mx = (r() - 0.5) * 0.15;
    const my = 1.28 + (r() - 0.5) * 0.014;
    const mw = 0.026 + r() * 0.04;
    put(k, new THREE.BoxGeometry(mw, 0.005, 0.004), {
      color: r() > 0.4 ? '#e5d0a8' : '#d6be92', id: ID.WOOD,
      pos: [mx, my, 0.1218], rot: [0, 0, (r() - 0.5) * 0.08],
    });
  }
  // If marks > 1, one single separate pale mark 0.035 m above them.
  if (marks > 1) {
    put(k, new THREE.BoxGeometry(0.11, 0.007, 0.005), { color: '#f1e1bf', id: ID.WOOD, pos: [0, 1.28 + 0.035, 0.1225] });
  }
  return k;
}

export function wagon() {
  const k = new Kit();
  const wood = '#7b5838';
  const darkWood = '#563c25';
  const iron = '#322f2c';
  const bedY = 0.56;
  const wheelY = 0.454;
  const wheelZ = -0.1;

  // Two spoked wooden wheels with iron rims.
  for (const s of [-1, 1]) {
    const wx = s * 0.68;
    put(k, new THREE.TorusGeometry(0.41, 0.034, 7, 18), { color: darkWood, id: ID.WOOD, pos: [wx, wheelY, wheelZ], rot: [0, PI / 2, 0] });
    put(k, new THREE.TorusGeometry(0.442, 0.012, 5, 18), { color: iron, id: ID.METAL, pos: [wx, wheelY, wheelZ], rot: [0, PI / 2, 0] });
    put(k, new THREE.CylinderGeometry(0.082, 0.082, 0.14, 10), { color: darkWood, id: ID.WOOD, pos: [wx, wheelY, wheelZ], rot: [0, 0, PI / 2] });
    put(k, new THREE.CylinderGeometry(0.036, 0.036, 0.17, 8), { color: iron, id: ID.METAL, pos: [wx, wheelY, wheelZ], rot: [0, 0, PI / 2] });
    for (let sp = 0; sp < 8; sp++) {
      const a = (sp / 8) * PI * 2;
      put(k, new THREE.BoxGeometry(0.032, 0.74, 0.032), { color: wood, id: ID.WOOD, pos: [wx, wheelY, wheelZ], rot: [a, 0, 0] });
    }
  }
  put(k, new THREE.BoxGeometry(1.42, 0.085, 0.085), { color: darkWood, id: ID.WOOD, pos: [0, wheelY, wheelZ] });

  // Cart bed, planks, low side rails, and pulling shafts towards +Z.
  put(k, new THREE.BoxGeometry(1.16, 0.075, 1.66), { color: wood, id: ID.WOOD, pos: [0, bedY, -0.1] });
  for (let i = -3; i <= 3; i++) {
    put(k, new THREE.BoxGeometry(0.145, 0.02, 1.62), { color: i % 2 === 0 ? '#85603e' : '#735334', id: ID.WOOD, pos: [i * 0.155, bedY + 0.042, -0.1] });
  }
  for (const s of [-1, 1]) {
    put(k, new THREE.BoxGeometry(0.06, 0.065, 2.55), { color: darkWood, id: ID.WOOD, pos: [s * 0.56, bedY - 0.02, 0.36], rot: [0.02, 0, 0] });
    // Low slatted side rails.
    for (const ry of [bedY + 0.22, bedY + 0.38]) {
      put(k, new THREE.BoxGeometry(0.04, 0.05, 1.62), { color: wood, id: ID.WOOD, pos: [s * 0.55, ry, -0.1] });
    }
    // Four corner posts supporting the straw roof.
    for (const cz of [-0.88, 0.68]) {
      put(k, new THREE.BoxGeometry(0.065, 1.0, 0.065), { color: darkWood, id: ID.WOOD, pos: [s * 0.55, bedY + 0.52, cz] });
    }
  }
  // Rear rail, front handle crossbar, and front parking rest legs.
  put(k, new THREE.BoxGeometry(1.14, 0.06, 0.045), { color: wood, id: ID.WOOD, pos: [0, bedY + 0.28, -0.9] });
  put(k, new THREE.CylinderGeometry(0.026, 0.026, 1.16, 7), { color: darkWood, id: ID.WOOD, pos: [0, bedY - 0.04, 1.58], rot: [0, 0, PI / 2] });
  for (const s of [-1, 1]) {
    put(k, new THREE.BoxGeometry(0.048, bedY - 0.02, 0.048), { color: darkWood, id: ID.WOOD, pos: [s * 0.52, (bedY - 0.02) / 2, 0.72] });
  }

  // Straw roof.
  const roofY = bedY + 1.0;
  for (const s of [-1, 1]) {
    put(k, new THREE.BoxGeometry(0.84, 0.11, 1.92), {
      color: s < 0 ? '#bfa264' : '#ae9054', id: ID.ROOF,
      pos: [s * 0.35, roofY + 0.2, -0.1], rot: [0, 0, -s * 0.44],
    });
    // Uneven eaves fringe of straw.
    put(k, new THREE.BoxGeometry(0.14, 0.075, 1.96), {
      color: '#c9ae72', id: ID.ROOF,
      pos: [s * 0.73, roofY + 0.03, -0.1], rot: [0, 0, -s * 0.48],
    });
  }
  put(k, new THREE.CylinderGeometry(0.075, 0.075, 1.96, 8), { color: '#8f723c', id: ID.ROOF, pos: [0, roofY + 0.37, -0.1], rot: [PI / 2, 0, 0] });
  return k;
}
