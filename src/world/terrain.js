import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { clamp, lerp, smooth } from '../kit.js';

// Pure functions only: this file decides where everything is, and draws nothing.
// The duel has a world of its own: a still lake, flat as a mirror (lake.js). Only the demo still walks on the old land.
export const LAKE = typeof location !== 'undefined' && !/^\/demo/.test(location.pathname);
export const WATER = 0.1;
export const WORLD = 340;      // side of the ground, metres
export const EDGE = 150;       // the samurai is turned back around here
export const START = { x: 0, z: -5 }; // in the arena, facing the main shrine

// rot turns the front (local +Z) towards the arriving road.
// The village street runs along z on the southern road. Houses stand on both sides, their fronts about 5 m from its middle.
export const STREET = { x: 1, from: 31, to: 76, half: 17, y: 1.0 };
export const inStreet = (x, z, more = 0) => Math.abs(x - STREET.x) < STREET.half + more && z > STREET.from - more && z < STREET.to + more;

export const PLACES = {
  hall:   { x: 0,   z: -58, y: 6.2, flat: 13, rot: 0 },
  pagoda: { x: 55,  z: -26, y: 3.4, flat: 9,  rot: -1.15 },
  gate:   { x: -46, z: -18, y: 1.6, flat: 7,  rot: 1.25 },
  tea:    { x: -45, z: 11,  y: 1.5, flat: 7,  rot: Math.PI / 2 },
  farm:   { x: 25,  z: 13,  y: 1.3, flat: 8,  rot: -Math.PI / 2 },
  store:  { x: 28,  z: -29, y: 2.0, flat: 6,  rot: 0 },
  bell:   { x: -24, z: -44, y: 4.2, flat: 5,  rot: 0.7 },
  genzo:  { x: 17,  z: 40,  y: 1.0, flat: 10, rot: -Math.PI / 2, blend: 8 },
  terrace:{ x: 57,  z: 21,  y: 1.6, flat: 16, rot: -Math.PI / 2 },
  mill:   { x: -24, z: 28,  y: 1.0, flat: 5,  rot: Math.PI, blend: 9 },
  hut:    { x: -6,  z: 107, y: 1.0, flat: 6,  rot: Math.PI / 2 },
  camp:   { x: -13, z: 90,  y: 1.0, flat: 7,  rot: 0, blend: 5 },
  yard:   { x: 15.5, z: 92, y: 1.0, flat: 6,  rot: -Math.PI / 2, blend: 5 },
  bath:   { x: -10, z: 28,  y: 1.0, flat: 8,  rot: Math.PI / 2, blend: 4 },
  inn:    { x: 11.5, z: 27.5, y: 1.0, flat: 8, rot: -Math.PI / 2, blend: 4 },
  arena:  { x: 0,   z: -9,  y: 0.1, flat: 19, rot: 0, blend: 4 }, // last, so no neighbouring hill reaches into it
};

// An oval pond. The bridge crosses it along x at z = POND.bridgeZ.
export const POND = { x: -24, z: 10, rx: 8.5, rz: 13, level: 0.55, depth: 0.95, bridgeZ: 9 };
// 0 at the centre, 1 at the waterline, more on land.
export const pondDistance = (x, z) => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) + n2(x / 5, z / 5, 5) * 0.09;

const ROADS = [
  [[6, 142], [3, 122], [-1, 100], [1, 80], [1, 62], [1, 44], [0, 26], [1, 6], [-3, -12], [1, -30], [0, -46]],
  [[-3, -11], [14, -15], [32, -13], [47, -21]],
  [[-2, -9], [-16, -7], [-29, -15], [-40, -16]],
  [[0, 12], [-7, 9.5], [-14.5, 9], [-33.5, 9], [-39, 10.5]],
  [[1, 21], [9, 20], [18, 14.5]],
  [[14, -15], [23, -17], [28, -23]],
  [[-1, -34], [-11, -38], [-19, -42]],
];

const noise = new ImprovedNoise();
export const n2 = (x, z, seed = 0) => noise.noise(x, seed * 7.3 + 0.5, z);

function curve(points) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let s = 0; s < 10; s++) {
      const t = s / 10;
      out.push([0, 1].map((k) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t
        + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t
        + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t * t * t)));
    }
  }
  out.push(points.at(-1));
  return out;
}
export const roadLines = ROADS.map(curve);

// Asked half a million times while the land is made, so the pieces lie ready as plain numbers: start, direction, 1 / length squared.
const pieces = new Float64Array(roadLines.flatMap((line) => line.slice(1).flatMap(([bx, bz], i) => { const [ax, az] = line[i], dx = bx - ax, dz = bz - az; return [ax, az, dx, dz, 1 / (dx * dx + dz * dz)]; })));
export function roadDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < pieces.length; i += 5) {
    const px = x - pieces[i], pz = z - pieces[i + 1], dx = pieces[i + 2], dz = pieces[i + 3];
    let t = (px * dx + pz * dz) * pieces[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const u = px - dx * t, v = pz - dz * t, d = u * u + v * v;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export function height(x, z) {
  if (LAKE) return WATER;
  let h = n2(x / 42, z / 42) * 3.2 + n2(x / 15, z / 15, 1) * 0.7;
  const level = (p) => { h = lerp(h, p.y, smooth(p.flat + (p.blend ?? 20), p.flat, Math.hypot(x - p.x, z - p.z))); };
  for (const p of Object.values(PLACES)) if (p !== PLACES.arena) level(p);
  const d = pondDistance(x, z);
  h = lerp(h, POND.level + 0.22, smooth(1.75, 1.12, d));
  h = lerp(h, POND.level - POND.depth, smooth(1.06, 0.6, d));
  h = lerp(h, STREET.y, smooth(STREET.half + 14, STREET.half - 2, Math.abs(x - STREET.x)) * smooth(STREET.from - 10, STREET.from, z) * smooth(STREET.to + 14, STREET.to + 4, z));
  level(PLACES.arena); // after everything else, so nothing reaches into it
  return h;
}

// 1 on the road, 0 off it. The southern road crumbles as it leaves the heart.
export function road(x, z) {
  const wobble = n2(x / 3, z / 3, 2) * 0.55;
  return smooth(2.1, 1.25, roadDistance(x, z) + wobble) * smooth(150, 118, z) * smooth(1, 1.15, pondDistance(x, z));
}

export const emptiness = (x, z) => smooth(62, 142, Math.hypot(x, z));

export function grassDensity(x, z) {
  let d = smooth(1.02, 1.12, pondDistance(x, z)) * clamp(1.05 + n2(x / 11, z / 11, 3) * 1.1) * (1 - road(x, z));
  for (const p of Object.values(PLACES)) d *= smooth(p.flat - 1.5, p.flat + 1, Math.hypot(x - p.x, z - p.z));
  d *= smooth(8, 11, Math.hypot(x + 1.5, z - 83)); // the clearing before the gate
  d *= 1 - smooth(13, 10, Math.abs(x - STREET.x)) * smooth(STREET.from - 3, STREET.from, z) * smooth(STREET.to + 3, STREET.to, z); // trodden bare between the houses
  return d * (1 - emptiness(x, z)) ** 1.6;
}
