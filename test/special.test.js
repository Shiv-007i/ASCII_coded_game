import assert from 'node:assert/strict';
import test from 'node:test';
import { COMBOS } from '../src/combos.js';
import { make, start } from './sim.mjs';

// A player presses the buttons of a string in rhythm, as a real one would. him: what the other one does. Did the special move come?
function play(steps, him) {
  const g = make(), B = { S: 16, T: 32 }; let shown = 0; start(g); g.duel.begin = () => { shown++; }; g.a.position.x = -0.8; g.b.position.x = 0.8; for (let i = 0; i < 4; i++) g.step(); him(g);
  const run = (n) => { for (let i = 0; i < n; i++) { g.step(); if (g.p.combo) { g.duel.named(0, g.p.combo); g.p.combo = null; } } };
  for (const s of steps) { g.P[0].bits = B[s]; run(2); g.P[0].bits = 0; run(16); } run(80); return shown;
}
const strings = COMBOS.filter((c) => c.group === 'Strings').map((c) => c.steps);

test('special moves can really be reached: some against a man who just stands there, most against one who is open, none against a held guard', () => {
  const count = (him) => strings.filter((s) => play(s, him) > 0).length;
  assert.ok(count(() => {}) >= 3); assert.ok(count((g) => { g.P[1].bits = 4; }) >= 6); assert.equal(count((g) => { g.P[1].bits = 128; }), 0);
});
