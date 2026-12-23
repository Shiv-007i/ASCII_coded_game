import assert from 'node:assert/strict';
import test from 'node:test';
import { B } from '../src/buttons.js';
import { COMBOS, Combos } from '../src/combos.js';
import { buttonBits, padBits } from '../src/play.js';
import { MOVES } from '../src/sword.js';

const SIGN = { S: B.square, T: B.triangle, X: B.cross, O: B.circle };
// Presses a combo the way a thumb would, and returns the moves and combos that come out.
function play(steps, { gap = 0.4 } = {}) {
  const c = new Combos(), moves = []; let t = 10, last = null;
  const first = steps[0], [where, button] = first.includes('+') ? first.split('+') : ['', first];
  const at = { air: where === 'a', roll: where === 'r', guard: where === 'g', busy: false };
  let held = { u: B.up, d: B.down, h: B.left, q: B.right, uu: B.up }[where] ?? 0;
  if (where === 'q') { c.way(B.down, t - 0.2); c.way(B.right, t - 0.1); } if (where === 'uu') { c.way(B.up, t - 0.3); c.way(B.up, t - 0.1); }
  const push = (bit) => { const hit = c.press(bit, held | bit, t, at); if (hit) { moves.push(hit.move); last = hit.combo; } };
  if (button.length === 2) { held |= SIGN[button[0]]; push(SIGN[button[0]]); t += 0.03; push(SIGN[button[1]]); return { moves: moves.slice(-1), last }; }
  push(SIGN[button]); at.busy = true; at.guard = at.roll = at.air = false;
  for (const step of steps.slice(1)) { t += gap; push(SIGN[step]); }
  return { moves, last };
}

test('every combo in the list can be played and does what it says', () => {
  for (const combo of COMBOS) {
    const { moves, last } = play(combo.steps, { gap: combo.quick ? 0.2 : 0.4 });
    assert.deepEqual(moves, combo.moves.map((m) => m.replace('~', 'Left')), combo.name);
    assert.equal(last, combo, combo.name);
  }
});
test('every move a combo asks for exists', () => {
  for (const { moves } of COMBOS) for (const m of moves) for (const side of ['Left', 'Right']) assert.ok(MOVES[m.replace('~', side)], m);
});
test('combos that begin alike share their first moves', () => {
  for (const a of COMBOS) for (const b of COMBOS) for (let i = 0; i < Math.min(a.steps.length, b.steps.length) && a.steps[i] === b.steps[i]; i++) assert.equal(a.moves[i], b.moves[i], `${a.name} / ${b.name}`);
});
test('waiting too long starts again', () => {
  const c = new Combos(), at = { busy: false };
  assert.equal(c.press(B.square, B.square, 1, at).move, 'slant');
  assert.equal(c.press(B.square, B.square, 9, at).move, 'slant');
});
test('the phone turns thumbs into buttons', () => {
  assert.equal(padBits(0, 0, 0), 0);
  for (const [x, y, want] of [[0, -0.8, B.up], [0, 0.8, B.down], [-0.8, 0, B.left], [0.8, 0, B.right], [0.6, -0.6, B.up | B.right]]) assert.equal(padBits(x, y, 0), want);
  assert.equal(typeof buttonBits, 'function');
});
