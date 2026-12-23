import assert from 'node:assert/strict';
import test from 'node:test';
import { Solid } from '../src/player.js';
import { createPond } from '../src/world/pond.js';
import { createShrines } from '../src/world/shrines.js';
import { EDGE, emptiness, grassDensity, height, PLACES, POND, road, roadLines, START } from '../src/world/terrain.js';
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
test('the samurai starts on the road, clear of trees', () => {
  assert.ok(road(START.x, START.z) > 0.5);
  assert.ok(trees.trunks.every((c) => Math.hypot(c.x - START.x, c.z - START.z) > c.r + 0.4));
});
test('no tree stands on a road or in the pond', () => {
  for (const line of roadLines) for (const [x, z] of line) assert.ok(trees.trunks.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 0.32), `${x}, ${z}`);
  assert.ok(trees.trunks.every((c) => Math.hypot((c.x - POND.x) / POND.rx, (c.z - POND.z) / POND.rz) > 1));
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
