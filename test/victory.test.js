import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { make } from './sim.mjs';
import { Victory } from '../src/victory.js';

const FILMS = 6;
// A round won by `who`, with film number `which`. The pictures themselves are only seen in a browser: here is everything around them.
function win(who, which) {
  const g = make(), d = g.duel; d.victory = new Victory({ compileAsync() {} }, {}, {}); d.which = which; d.open(null); d.quick();
  let n = 0; while (d.state !== 'fight' && n++ < 400) g.step(); d.men[1 - who].health = 0; g.step(); return g;
}
const run = (g, seconds, each) => { for (let i = 0; i < seconds * 60; i++) { g.step(); each?.(); } };

test('each of the six films plays for either winner, keeps him in the picture, and the next round begins with both men in place', () => {
  for (const who of [0, 1]) for (let which = 0; which < FILMS; which++) {
    const g = win(who, which), d = g.duel, w = d.men[who].body; let seen = 0, inside = 0; assert.equal(d.state, 'down');
    run(g, 6, () => { if (!d.victory.playing) return; seen++; for (const s of [g.a, g.b]) assert.ok(s.position.toArray().every(Number.isFinite)); const p = w.position.clone().add(new THREE.Vector3(0, 1.1 + w.sword.body.hop, 0)).project(g.cam); if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1) inside++; });
    assert.ok(seen > 200, `film ${which} ran ${seen} pictures`); assert.ok(inside > seen * 0.95, `film ${which}: inside ${inside} of ${seen}`);
    run(g, 2.5); assert.equal(d.state, 'fight', `film ${which}`); assert.equal(d.men[who].wins, 1);
    for (const m of d.men) { assert.ok(m.body.group.visible); assert.equal(m.body.haste, 1); assert.equal(m.player.frozen, false); assert.equal(m.health, 180); assert.ok(Math.abs(m.body.position.y - m.body.floor) < 0.2); }
  }
});

test('they take turns, a button ends one early, and nobody wins a draw', () => {
  const g = win(0), d = g.duel, shown = []; for (let i = 0; i < FILMS; i++) { while (!d.victory.playing) g.step(); shown.push(d.victory.film.name); d.men[0].wins = d.men[1].wins = 0; while (d.state !== 'fight') g.step(); d.men[1].health = 0; g.step(); }
  assert.equal(new Set(shown).size, FILMS);
  const quick = win(1, 2); while (!quick.duel.victory.playing) quick.step(); run(quick, 1); quick.P[0].taps = 64; quick.step(); quick.step(); assert.equal(quick.duel.victory.playing, false); assert.equal(quick.duel.state, 'ready');
  const even = win(0, 0); even.duel.men[0].health = 0; const both = make(); both.duel.victory = new Victory({ compileAsync() {} }, {}, {}); both.duel.open(null); both.duel.quick(); while (both.duel.state !== 'fight') both.step(); for (const m of both.duel.men) m.health = 0; both.step(); run(both, 3); assert.equal(both.duel.victory.on, false);
});
