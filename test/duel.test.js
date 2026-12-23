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
test('standing still blocks high and middle cuts by itself, but not low ones, and a heavy blow breaks it', () => {
  const calm = { ...open, guard: 'high', auto: true };
  assert.equal(judge('slant', 'cut', calm).result, 'block');
  assert.equal(judge('sweep', 'cut', calm).result, 'hit');
  assert.equal(judge('skyfall', 'quake', calm).broken, true);
  assert.equal(judge('skyfall', 'quake', { ...calm, auto: false }).broken, false);
});
test('a tap that was over before the game looked still counts once', async () => {
  globalThis.WebSocket = class { readyState = 1; send() {} }; globalThis.location = { protocol: 'http:', host: 'x' };
  const timer = globalThis.setInterval; globalThis.setInterval = () => 0;
  const { PhoneHost } = await import('../kit/host.js'); const host = new PhoneHost({ players: 2 }); globalThis.setInterval = timer;
  const say = (m) => host.ws.onmessage({ data: JSON.stringify(m) }), none = Array(12).fill(0), one = none.with(4, 1);
  say({ t: 'join', seat: 1 }); say({ t: 'in', seat: 1, n: 1, x: 0, y: 0, b: 0, k: 0, c: none, l: [0, 0] }); host.input(1);
  say({ t: 'in', seat: 1, n: 2, x: 0, y: 0, b: 16, k: 0, c: one, l: [0.1, 0] }); say({ t: 'in', seat: 1, n: 3, x: 0, y: 0, b: 0, k: 0, c: one, l: [0.25, 0] });
  const seen = host.input(1); assert.equal(seen.buttons, 0); assert.equal(seen.tapped, 16); assert.equal(seen.drag[0], 0.25);
  assert.equal(host.input(1).tapped, 0);
});
test('the help an attacker gets is worked out for every move, and is a real number', async () => {
  globalThis.matchMedia = () => ({ matches: false });
  const { PLAN } = await import('../src/duel.js');
  for (const [name, p] of Object.entries(PLAN)) assert.ok(p.when > 0.05 && p.when < 1.2 && Number.isFinite(p.far), name);
});
