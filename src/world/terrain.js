import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { clamp, lerp, smooth } from '../kit.js';

// Pure functions only: this file decides where everything is, and draws nothing.
export const WORLD = 340;      // side of the ground, metres
export const EDGE = 150;       // the samurai is turned back around here
export const START = { x: 0.6, z: 17 };

// rot turns the front (local +Z) towards the arriving road.
export const PLACES = {
  hall:   { x: 0,   z: -58, y: 6.2, flat: 13, rot: 0 },
  pagoda: { x: 55,  z: -26, y: 3.4, flat: 9,  rot: -1.15 },
  gate:   { x: -46, z: -18, y: 1.6, flat: 7,  rot: 1.25 },
};

const ROADS = [
  [[7, 118], [-5, 84], [4, 52], [0, 26], [1, 6], [-3, -12], [1, -30], [0, -46]],
  [[-3, -11], [14, -15], [32, -13], [47, -21]],
  [[-2, -9], [-16, -7], [-29, -15], [-40, -16]],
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

export function roadDistance(x, z) {
  let best = Infinity;
  for (const line of roadLines) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const dx = line[i + 1][0] - ax, dz = line[i + 1][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best;
}

export function height(x, z) {
  let h = n2(x / 42, z / 42) * 3.2 + n2(x / 15, z / 15, 1) * 0.7;
  for (const p of Object.values(PLACES)) {
    const d = Math.hypot(x - p.x, z - p.z);
    h = lerp(h, p.y, smooth(p.flat + 20, p.flat, d));
  }
  return h;
}

// 1 on the road, 0 off it. The southern road crumbles as it leaves the heart.
export function road(x, z) {
  const wobble = n2(x / 3, z / 3, 2) * 0.55;
  return smooth(2.1, 1.25, roadDistance(x, z) + wobble) * smooth(118, 55, z);
}

export const emptiness = (x, z) => smooth(62, 142, Math.hypot(x, z));

export function grassDensity(x, z) {
  let d = clamp(1.05 + n2(x / 11, z / 11, 3) * 1.1) * (1 - road(x, z));
  for (const p of Object.values(PLACES)) d *= smooth(p.flat - 4, p.flat + 1, Math.hypot(x - p.x, z - p.z));
  return d * (1 - emptiness(x, z)) ** 1.6;
}
