import assert from 'node:assert/strict';
import test from 'node:test';
import { COMBOS } from '../src/combos.js';
import { HEALTH, HITS, judge } from '../src/rules.js';
import { MOVES } from '../src/sword.js';

const open = { rolling: false, down: false, parrying: false, guard: null, facing: true, attacking: false, high: 0, combo: 0 };
const pseudo = { flash: 'dash' }; // the flash draw is judged along its path

test('every hit in the table really happens in its move', () => {
  for (const [name, h] of Object.entries(HITS)) for (const at of Object.keys(h.at)) assert.ok(MOVES[name].events.some(([, e]) => e === (pseudo[at] ?? at)), `${name} ${at}`);
  for (const [name, h] of Object.entries(HITS)) if (h.heavy) assert.ok(h.at[h.heavy], name);
});
test('every attack a combo can call has a strength', () => {
  const calm = new Set(['coil']);
  for (const c of COMBOS) for (const move of c.moves) for (const name of move.endsWith('~') ? [move.slice(0, -1) + 'Left', move.slice(0, -1) + 'Right'] : [move]) assert.ok(calm.has(name) || HITS[name] || name === 'comet', name);
});
test('high, mid, low: each guard has its answer', () => {
  assert.equal(judge('slant', 'cut', { ...open, guard: 'high' }).result, 'block');
  assert.equal(judge('slant', 'cut', { ...open, guard: 'low' }).result, 'miss');
  assert.equal(judge('rise', 'cut', { ...open, guard: 'low' }).result, 'hit');
  assert.equal(judge('sweep', 'cut', { ...open, guard: 'high' }).result, 'hit');
  assert.equal(judge('sweep', 'cut', { ...open, guard: 'low' }).result, 'block');
  assert.equal(judge('rise', 'cut', { ...open, guard: 'high', facing: false }).result, 'hit');
  assert.equal(judge('rise', 'cut', { ...open, rolling: true }).result, 'miss');
  assert.equal(judge('rise', 'cut', { ...open, parrying: true }).result, 'parry');
});
test('no single combo takes more than half of the health, and a hit always hurts', () => {
  for (const c of COMBOS) {
    let taken = 0, combo = 0;
    for (const move of c.moves) { const name = move.replace('~', 'Left').replace('comet', 'impact'), h = HITS[name]; if (!h) continue; for (const [, e] of MOVES[name].events) if (h.at[e]) { const v = judge(name, e, { ...open, combo }); assert.ok(v.damage >= 1); taken += v.damage; combo++; } }
    assert.ok(taken < HEALTH / 2, `${c.name} ${taken}`);
  }
});
