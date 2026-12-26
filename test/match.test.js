import assert from 'node:assert/strict';
import test from 'node:test';
import { make } from './sim.mjs';

const begin = () => { const g = make(); for (const s of [g.a, g.b]) for (const c of s.cloths) c.update = () => {}; g.duel.open(null); g.duel.quick(); return g; };
const until = (g, state, most = 600) => { let n = 0; while (g.duel.state !== state && n++ < most) g.step(); return g.duel.state; };
const run = (g, seconds) => { for (let i = 0; i < seconds * 60; i++) g.step(); };
const frozen = (g) => [g.p.frozen, g.q.frozen];

test('buttons pressed during the countdown are forgotten', () => {
  const g = begin(); g.step(); assert.equal(g.duel.state, 'ready');
  g.P[0].taps = 64 | 128; // cross and circle together: Phantom star
  assert.equal(until(g, 'fight'), 'fight'); for (let i = 0; i < 90; i++) { g.step(); assert.equal(g.a.attacking, false, `picture ${i}: ${g.a.sword.move}`); }
  assert.deepEqual(g.duel.men.map((m) => m.health), [180, 180]);
  g.P[0].taps = 16; g.step(); g.step(); assert.ok(g.a.attacking); // and afterwards they work
});

test('a phone lost between two rounds holds the next one until it is back', () => {
  const g = begin(); until(g, 'fight'); g.duel.men[1].health = 0; assert.equal(until(g, 'down'), 'down');
  g.lose(1); assert.equal(until(g, 'ready'), 'ready'); run(g, 5);
  assert.equal(g.duel.state, 'ready'); assert.deepEqual(frozen(g), [true, true]); assert.ok(g.log.includes('Paused'));
  g.find(1); assert.equal(until(g, 'fight', 120), 'fight'); g.step(); assert.deepEqual(frozen(g), [false, false]);
});

test('two lost phones: the fight waits for both', () => {
  const g = begin(); until(g, 'fight'); g.lose(0); g.lose(1); g.find(1); run(g, 1); assert.deepEqual(frozen(g), [true, true]);
  g.find(0); assert.deepEqual(frozen(g), [false, false]);
});

test('a phone lost during a finale holds the fight when the finale is over', () => {
  const g = begin(); until(g, 'fight'); g.duel.finale = { start() {}, cut() {}, bloom() {}, update() {} };
  g.duel.begin(...g.duel.men, { name: 'Four winds', kanji: '四風' }); run(g, 0.5); g.lose(1); let n = 0; while (g.duel.special && n++ < 600) g.step();
  assert.equal(g.duel.special, null); run(g, 1); assert.deepEqual(frozen(g), [true, true]);
  g.find(1); g.step(); assert.deepEqual(frozen(g), [false, false]);
});
