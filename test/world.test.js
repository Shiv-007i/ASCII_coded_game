import assert from 'node:assert/strict';
import test from 'node:test';
import { createShrines } from '../src/world/shrines.js';
import { EDGE, emptiness, grassDensity, height, PLACES, road, roadLines, START } from '../src/world/terrain.js';
import { createTrees } from '../src/world/trees.js';

const shrines = createShrines(), trees = createTrees();
const solid = [...shrines.colliders, ...trees.colliders];

test('the world empties towards the edge', () => {
  assert.equal(emptiness(0, 0), 0);
  assert.equal(emptiness(0, EDGE), 1);
  assert.ok(grassDensity(0, EDGE) === 0);
  assert.ok(Number.isFinite(height(EDGE, -EDGE)));
});
test('the samurai starts on the road, clear of obstacles', () => {
  assert.ok(road(START.x, START.z) > 0.5);
  assert.ok(solid.every((c) => Math.hypot(c.x - START.x, c.z - START.z) > c.r + 0.4));
});
test('every road can be walked up to its shrine', () => {
  for (const line of roadLines) for (const [x, z] of line) {
    // The last steps lead onto the shrine itself.
    if (Object.values(PLACES).some((p) => Math.hypot(x - p.x, z - p.z) < 10.5)) continue;
    const hit = solid.find((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.32);
    assert.equal(hit, undefined, `blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});
test('shrine geometry is valid and lit by at most 8 lanterns', () => {
  assert.ok(shrines.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(shrines.lights.length > 0 && shrines.lights.length <= 8);
});
