// The whole solid world without a screen, and a robot that runs, jumps and rolls into everything while independent rays check what happened.
import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';
globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }), set: () => true }) }) };
const { Player, Solid } = await import('../src/player.js');
const load = async (n) => import(`../src/world/${n}.js`);
const { createArena } = await load('arena'), { createShrines } = await load('shrines'), { createVillage } = await load('village'), { createPond } = await load('pond'), { createStreet } = await load('street'), { createScenery } = await load('scenery'), { createGhosts } = await load('ghosts'), { createTrees } = await load('trees'), { createTown } = await load('town'), { createGrove } = await load('grove');
export const { height, PLACES, POND, EDGE, pondDistance } = await load('terrain');
import { B } from '../src/buttons.js';
const parts = { arena: createArena(), shrines: createShrines(), village: createVillage(), pond: createPond(), street: createStreet(), scenery: createScenery(), ghosts: createGhosts(), trees: createTrees() };
const town = createTown(), blocks = [...town.blocks, ...parts.street.blocks, ...parts.scenery.statics, ...parts.ghosts.statics];
const { forgotten } = await load('hard'), marked = [parts.arena.solid, parts.shrines.solid, parts.village.solid, parts.pond.solid, parts.trees.solid, ...blocks.map((b) => b.solid).filter(Boolean)], world = new Solid(marked);
if (!process.env.OLD) world.add([forgotten([parts.arena, parts.shrines, parts.village, ...blocks].map((b) => b.geometry), marked, world)]);
export const solid = world;
export const trunks = parts.trees.trunks;
// Everything one can see and expects to bump into: still, not leaves, not light effects.
const SOFT = new Set([3, 4, 13, 14, 15, 16, 17]);
export function seen() {
  const tree = new Octree(), pos = [];
  for (const { geometry: g } of [parts.arena, parts.shrines, parts.village, ...blocks]) {
    const h = g.index ? g.toNonIndexed() : g, p = h.attributes.position, m = h.attributes.aMat;
    for (let i = 0; i < p.count; i += 3) { if (SOFT.has(Math.round(m.getX(i))) || m.getZ(i) > 0 || m.getZ(i + 1) > 0 || m.getZ(i + 2) > 0) continue; for (let k = 0; k < 3; k++) pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); }
  }
  tree.fromGraphNode(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)))); return tree;
}
// A body without cloth and face: only what the physics asks for.
class Body {
  position = new THREE.Vector3(); drift = new THREE.Vector3(); yaw = 0; speed = 0; turn = 0; lunge = 0; slide = 0; resting = false; attacking = false; guarding = false; hurt = false; grounded = true; #roll = 0;
  sword = { move: null, t: 0, body: { hop: 0 } }; get rolling() { return this.#roll > 0; }
  roll() { if (!this.grounded || this.rolling) return false; this.#roll = 0.6; return true; } land() {} guard() {} parry() {} attack() {} coil() {} release() {} toggleRest() {} suffer() {} tick(dt) { this.#roll = Math.max(0, this.#roll - dt); }
}
const D = new THREE.Vector3(), cap = new Capsule();
export function robot() {
  const s = new Body(), read = { bits: 0, taps: 0, walk: null, look: [0, 0], drag: [0, 0] }, cam = new THREE.PerspectiveCamera();
  const p = new Player(null, cam, s, solid, trunks, { read: () => { const r = { ...read }; read.taps = 0; return r; }, who: () => ({ keys: false }) }); p.stage = 0; const mood = { shake: 0, dim: 0, rush: 0, punch: 0 };
  return {
    s, p, put(x, z, from) { s.position.set(x, solid.floor(x, z, from), z); s.speed = 0; s.turn = 0; p.reset(); s.grounded = true; },
    // go: direction in the world or null. act: 'jump', 'roll' or nothing. Returns what went wrong.
    step(dt, go, act) {
      const was = s.position.clone(), air = !s.grounded; read.bits = 0; p.yaw = go ?? p.yaw; read.walk = go === null ? null : [0, -1];
      if (act === 'jump') read.bits = B.cross; if (act === 'roll') read.bits = B.up | B.cross; // the real buttons
      s.tick(dt); p.update(dt, dt, mood); const q = s.position, out = [];
      if (![q.x, q.y, q.z].every(Number.isFinite)) out.push('NaN');
      const moved = Math.hypot(q.x - was.x, q.z - was.z), far = was.distanceTo(q);
      if (far > 0.02) for (const h of [0.75, 1.25]) { D.subVectors(q, was).divideScalar(far); if (solid.cast(was.x, was.y + h, was.z, D, far) < far) { out.push('through'); break; } }
      if (q.y < height(q.x, q.z) - 0.06) out.push('underground');
      if (q.y - was.y > 0.4 && !air && act !== 'jump') out.push('popped');
      return out;
    },
    // How deep the body is inside something solid.
    inside(tree = solid, r = 0.2) { const q = s.position; cap.start.set(q.x, q.y + 0.36 + r + 0.05, q.z); cap.end.set(q.x, q.y + 1.4, q.z); cap.radius = r; const hit = tree.push ? tree.push(cap) : tree.capsuleIntersect(cap); return hit ? hit.depth : 0; },
  };
}
