import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// What the curtain can recognise. Written to the alpha channel of the hidden image.
export const ID = {
  SKY: 0, GROUND: 1, ROAD: 2, GRASS: 3, LEAF: 4, TRUNK: 5, WOOD: 6, ROOF: 7,
  STONE: 8, LIGHT: 9, BODY: 10, SCARF: 11, STEEL: 12, MOTE: 13, SUN: 14, RIDGE: 15, WATER: 16, FISH: 17, METAL: 18, // METAL: steel and bronze that belong to the land. STEEL is only what the fighters carry
};

// Collects small geometries and merges them into one, so a whole shrine is a single draw call.
// Every vertex carries a color and aMat = (id, emissive, windSway).
export class Kit {
  parts = [];
  solids = [];

  // options: { color, id, emissive, sway, pos:[x,y,z], rot:[x,y,z], scale:number|[x,y,z], solid }
  // solid: false lets the player pass through it (cloth, ropes, paper, leaves, small clutter).
  // color is anything THREE.Color accepts, or (x, y, z) => THREE.Color using the placed position.
  add(geometry, { color = '#888', id = ID.WOOD, emissive = 0, sway = 0, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, solid = true } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const s = Array.isArray(scale) ? scale : [scale, scale, scale];
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...s)));
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const mats = new Float32Array(p.count * 3);
    const fixed = typeof color === 'function' ? null : new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      (fixed ?? color(p.getX(i), p.getY(i), p.getZ(i))).toArray(colors, i * 3);
      mats.set([id, emissive, typeof sway === 'function' ? sway(p.getX(i), p.getY(i), p.getZ(i)) : sway], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(mats, 3));
    this.parts.push(g);
    if (solid) this.solids.push(g);
    return this;
  }

  build() {
    return mergeGeometries(this.parts);
  }

  // Moves a finished building to its place in the world: { geometry, solid }. solid is what the player bumps into.
  settle({ x, y, z, rot = 0 }) {
    const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    return { geometry: this.build().applyMatrix4(m), solid: mergeGeometries(this.solids).applyMatrix4(m) };
  }
}

// Seeded random, so the world is the same every visit.
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- bones ----
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
// Puts a bone at a, pointing at b, with its front turned towards `front`.
export function aim(bone, a, b, front) {
  Y.subVectors(b, a).normalize(); Z.copy(front).addScaledVector(Y, -front.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.y, Y.z, Y.x).addScaledVector(Y, -(Y.y * Y.x + Y.z * Y.y + Y.x * Y.z));
  Z.normalize(); X.crossVectors(Y, Z); bone.position.copy(a); bone.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}

