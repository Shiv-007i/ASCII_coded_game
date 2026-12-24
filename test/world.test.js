import assert from 'node:assert/strict';
import test from 'node:test';
import { Solid } from '../src/player.js';
import { createPond } from '../src/world/pond.js';
import { createShrines } from '../src/world/shrines.js';
import { EDGE, emptiness, grassDensity, height, PLACES, POND, roadLines, START } from '../src/world/terrain.js';
import { createTrees } from '../src/world/trees.js';
import { createVillage } from '../src/world/village.js';

const shrines = createShrines(), village = createVillage(), trees = createTrees(), pond = createPond();
const solid = new Solid([shrines.solid, village.solid, pond.solid, trees.solid]);

test('the world empties towards the edge', () => {
  assert.equal(emptiness(0, 0), 0);
  assert.equal(emptiness(0, EDGE), 1);
  assert.equal(grassDensity(0, EDGE), 0);
  assert.ok(Number.isFinite(height(EDGE, -EDGE)));
});
test('the samurai starts in the arena, clear of trees', () => {
  assert.ok(Math.hypot(START.x - PLACES.arena.x, START.z - PLACES.arena.z) < 6);
  assert.ok(trees.trunks.every((c) => Math.hypot(c.x - START.x, c.z - START.z) > c.r + 0.4));
});
test('no tree stands on a road or in the pond', () => {
  for (const line of roadLines) for (const [x, z] of line) assert.ok(trees.trunks.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 0.32), `${x}, ${z}`);
  assert.ok(trees.trunks.every((c) => Math.hypot((c.x - POND.x) / POND.rx, (c.z - POND.z) / POND.rz) > 1));
});
test('the arena lies flat, with no ground or grass coming through', () => {
  const { arena } = PLACES;
  for (let a = 0; a < 6.28; a += 0.2) for (const r of [0, 8, 16, 17.3]) {
    const x = arena.x + Math.sin(a) * r, z = arena.z + Math.cos(a) * r;
    assert.ok(Math.abs(height(x, z) - arena.y) < 0.02 && grassDensity(x, z) === 0, `${x}, ${z}`);
  }
});
test('every building still stands on its own level ground', () => {
  for (const [name, p] of Object.entries(PLACES)) for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (name !== 'mill' || dz >= 0) assert.ok(/* the mill leans over the water */ Math.abs(height(p.x + dx, p.z + dz) - p.y) < 0.12, name);
});
test('building geometry is valid', () => {
  for (const b of [shrines, village]) assert.ok(b.geometry.attributes.position.array.every(Number.isFinite));
});
test('floors are where feet expect them', () => {
  const { hall } = PLACES;
  assert.ok(solid.floor(hall.x, hall.z, hall.y + 2) > hall.y + 0.5, 'the hall has a raised floor');
  assert.ok(solid.floor(POND.x, POND.bridgeZ, 6) > POND.level + 0.8, 'the bridge arches over the water');
  assert.ok(solid.floor(POND.x, POND.z + 6, 6) < POND.level, 'the pond has a bottom');
});
