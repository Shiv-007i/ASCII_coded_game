import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LOOKS } from '../src/looks.js';

test('every joint the sculpted fighters hang on is moved, and stays a real place', async () => {
  const { Samurai } = await import('../src/samurai.js'), s = new Samurai(0, 0, LOOKS[1]), rest = Object.fromEntries(Object.entries(s.rig.joints).map(([n, o]) => [n, o.matrix.clone()]));
  assert.equal(Object.keys(rest).length, 13); s.attack('whirl'); for (let i = 0; i < 12; i++) s.update(1 / 60, i / 60, () => 0);
  for (const [n, o] of Object.entries(s.rig.joints)) { assert.ok(o.matrix.elements.every(Number.isFinite), n); assert.ok(!o.matrix.equals(rest[n]), n); }
  for (const v of [...s.hands.flatMap((h) => h.toArray()), ...s.fists]) assert.ok(Number.isFinite(v));
});

test('in no move does an arm go through the face', async () => {
  const { Samurai } = await import('../src/samurai.js'), { MOVES } = await import('../src/sword.js'), V = THREE.Vector3;
  const s = new Samurai(0, 0, LOOKS[0]), line = new THREE.Line3(), at = new V(), face = new V();
  for (const move of Object.keys(MOVES)) {
    for (let i = 0; i < 40; i++) s.update(1 / 60, i / 60, () => 0);
    s.sword.attack(move, true);
    for (let i = 0; i < 90; i++) {
      s.update(1 / 60, i / 60, () => 0); s.head.localToWorld(face.set(0, 0.12, 0.02));
      for (const k of [0, 1]) { line.set(s.fore[k].getWorldPosition(new V()), s.root.localToWorld(s.hands[k].clone())); const far = line.closestPointToPoint(face, true, at).distanceTo(face); assert.ok(far > 0.15, `${move}, frame ${i}: ${far.toFixed(3)} m`); }
    }
  }
});
