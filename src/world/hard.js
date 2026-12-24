import * as THREE from 'three';
import { ID } from '../kit.js';

// What one can see must also stop one. Builders mark walls and floors as solid by hand and forget crates, screens and posts,
// so this looks through everything visible and returns the hard triangles at body height that nobody made solid yet.
const HARD = new Set([ID.TRUNK, ID.WOOD, ID.ROOF, ID.STONE, ID.LIGHT, ID.METAL, ID.ROAD]);
const LOW = 0.4, OVERHEAD = 3; // lower things are stepped over, higher ones he cannot reach even with a jump
// Too low to stand in: above the counter of the food stall and above the tea bench, both under an umbrella; the well under its roof; a corner by the inn. [x, z, width, depth, bottom, top]
const SHUT = [[6.97, 54.4, 0.85, 6, 0.8, 4.3], [6, 69, 1.05, 1.15, 0.8, 4.3], [-15, 45, 1.9, 1.9, 0.6, 4], [7.55, 29.35, 0.9, 0.9, 0.8, 4]];
export function forgotten(visible, marked, solid) {
  const key = (p, i) => { let k = 0; for (let j = 0; j < 9; j++) k = (k * 31 + Math.round(p[i + j] * 500)) | 0; return k; }, known = new Set(), out = [], floors = new Map();
  for (const g of marked) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) known.add(key(p, i)); }
  for (const g of visible) {
    const p = g.attributes.position.array, m = g.attributes.aMat.array;
    for (let i = 0; i < p.length; i += 9) {
      if (!HARD.has(m[i]) || m[i + 2] || m[i + 5] || m[i + 8]) continue; // what sways in the wind is soft
      const y0 = Math.min(p[i + 1], p[i + 4], p[i + 7]), y1 = Math.max(p[i + 1], p[i + 4], p[i + 7]); if (Math.max(y1 - y0, Math.abs(p[i] - p[i + 3]), Math.abs(p[i] - p[i + 6]), Math.abs(p[i + 2] - p[i + 5]), Math.abs(p[i + 2] - p[i + 8])) < 0.09 || known.has(key(p, i))) continue; // crumbs stop nobody
      const x = Math.round((p[i] + p[i + 3] + p[i + 6]) / 0.9) * 0.3, z = Math.round((p[i + 2] + p[i + 5] + p[i + 8]) / 0.9) * 0.3, y = Math.ceil((y0 + y1) / 0.8) * 0.4 + 0.05, at = `${x},${y},${z}`; let floor = floors.get(at); if (floor === undefined) floors.set(at, floor = solid.floor(x, z, y));
      if (y1 - floor > LOW && y0 - floor < OVERHEAD) for (let k = 0; k < 9; k++) out.push(p[i + k]);
    }
  }
  for (const [x, z, w, d, y0, y1] of SHUT) out.push(...new THREE.BoxGeometry(w, y1 - y0, d).translate(x, (y0 + y1) / 2, z).toNonIndexed().attributes.position.array);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}
