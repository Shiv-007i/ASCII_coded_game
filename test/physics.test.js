import assert from 'node:assert/strict';
import test from 'node:test';
const { robot, solid, seen, height } = await import('../tools/robot.mjs');
// A small part of what tools/sweep.mjs does for the whole valley. Run that one after changing buildings or movement: node tools/sweep.mjs 3
const PLACES = [[0, -5], [1, 60], [1, 30], [1, 92], [16, 40], [28, -22], [-30, 3], [57, 4], [7.5, 57], [4, 44], [-3, 62], [17.6, 1.5], [-9, -31], [-44, 9], [6, 65], [58, 30]];
test('running, jumping and rolling into everything never leads through a wall, under the floor or into a trap', () => {
  const r = robot(), { s } = r, look = seen();
  PLACES.forEach(([x, z], n) => {
    for (let d = 0; d < 16; d++) {
      const dt = [1 / 60, 0.05, 1 / 30][(d + n) % 3], act = [null, 'jump', 'roll'][(d + n) % 3]; r.put(x, z, height(x, z) + 1); let ghost = 0;
      for (let f = 0; f < 1.8 / dt; f++) { const bad = r.step(dt, d * 0.3927, act && f === Math.round(0.45 / dt) ? act : null); assert.deepEqual(bad, [], `${x}, ${z}, direction ${d}, ${act}: ${bad} at ${s.position.toArray().map((v) => v.toFixed(1))}`); if (s.grounded) ghost = Math.max(ghost, r.inside(look, 0.12)); }
      assert.ok(ghost < 0.3, `${x}, ${z}, direction ${d}: stood inside something one can see, ${ghost.toFixed(2)} m at ${s.position.toArray().map((v) => v.toFixed(1))}`);
      for (let f = 0; f < 120 && !s.grounded; f++) r.step(1 / 60, null, null); assert.ok(s.grounded, 'he lands');
    }
  });
});
test('the terrace hill is closed on all sides', () => {
  const r = robot(), { s } = r;
  for (const [x, z] of [[60.3, 11.3], [62.5, 9.9], [64.2, 9.5], [60, 32], [63, 33]]) for (let d = 0; d < 12; d++) { r.put(x, z, 2.4); for (let f = 0; f < 90; f++) r.step(1 / 60, d * 0.5236, null); const p = s.position; assert.ok(!(p.x > 53 && p.x < 70 && p.z > 14 && p.z < 28 && solid.floor(p.x, p.z, 9) - p.y > 0.7), `inside the hill at ${p.toArray()}`); }
});
