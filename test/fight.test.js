import assert from 'node:assert/strict';
import test from 'node:test';
import { make, pick, start } from './sim.mjs';
import { PLAN } from '../src/duel.js';

const still = (g) => { for (const s of [g.a, g.b]) for (const c of s.cloths) c.update = () => {}; return g; }; // cloth changes nothing here, and is slow

test('every attack that begins within 2.4 metres connects, for both fighters alike', () => {
  for (const who of [0, 1]) {
    const g = still(make()), A = g.duel.men[who], B = g.duel.men[1 - who], side = who ? 1 : -1; let touched = 0;
    assert.equal(start(g), 'fight');
    for (const name of ['wound', 'clash']) { const f = g.fx[name].bind(g.fx); g.fx[name] = (...x) => { touched++; f(...x); }; }
    for (const name of Object.keys(PLAN)) {
      for (const m of g.duel.men) { m.health = 180; m.combo = 0; m.pull = null; m.push.set(0, 0, 0); m.player.reset(); m.body.suffer('wary'); }
      A.body.position.x = side * 1.2; B.body.position.x = -side * 1.2; A.body.position.z = B.body.position.z = -9; A.body.yaw = -side * Math.PI / 2; B.body.yaw = side * Math.PI / 2;
      for (let i = 0; i < 4; i++) g.step();
      touched = 0; A.body.attack(name, true); for (let i = 0; i < 75; i++) g.step();
      assert.ok(touched > 0, `${A.look.name} ${name}`);
    }
  }
});

test('the camera never loses a fighter, on wide and narrow screens', () => {
  for (const aspect of [2.2, 1.3]) {
    const g = still(make(aspect)), wait = [0, 0]; start(g); const v = g.a.position.clone();
    for (let n = 0; n < 5000; n++) {
      for (const i of [0, 1]) if (--wait[i] <= 0) { const [bits, k] = g.P[i].bits & 240 ? [0, 5] : pick(); g.P[i].bits = bits; wait[i] = k; }
      g.step(); if (g.duel.state !== 'fight') continue;
      for (const m of g.duel.men) for (const h of [0.05, 1.85]) { v.copy(m.body.position); v.y += h + Math.max(0, m.body.sword.body.hop); v.project(g.cam); assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1); }
    }
  }
});

test('the same buttons, or the same push of the stick, call the same attack with the same damage on both sides', () => {
  const tries = [[8, 16], [4, 16], [8, 32], [4, 32], [2, 32], [2, 16], [1, 16], [0, 16], [0, 32]], sticks = [[1, 0], [-1, 0], [0, 1]];
  const strike = (who, way, button, walk) => {
    const g = still(make()), A = g.duel.men[who], B = g.duel.men[1 - who], side = who ? 1 : -1; start(g);
    for (const m of g.duel.men) { m.player.reset(); m.push.set(0, 0, 0); }
    A.body.position.x = side * 0.9; B.body.position.x = -side * 0.9; Object.defineProperty(B.player, 'instinct', { get: () => null });
    for (let i = 0; i < 5; i++) g.step();
    const press = (bits, n) => { g.P[who].bits = bits; g.P[who].walk = walk; for (let i = 0; i < n; i++) g.step(); };
    press(way, 2); press(way | button, 3); const move = A.body.sword.move.replace(/Left|Right/, ''); g.P[who].walk = null; walk = null; press(0, 70);
    return `${move} ${180 - B.health}`;
  };
  for (const [way, button] of tries) { const a = strike(0, way, button); assert.equal(a, strike(1, way, button), `${way}+${button}`); if (way !== 2) assert.ok(!a.endsWith(' 0'), a); }
  for (const s of sticks) { const bits = (s[0] > 0 && 8) | (s[0] < 0 && 4) | (s[1] > 0 && 2); assert.equal(strike(0, bits, 32, s), strike(1, bits, 32, s), `stick ${s}`); }
});
