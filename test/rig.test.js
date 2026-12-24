import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LOOKS } from '../src/looks.js';
import { armour } from '../src/armour.js';
import { Rig } from '../src/rig.js';

test('both fighters have one skin over their bones, fingers included, every point held by bones that add up to one', () => {
  for (const look of LOOKS) {
    const { mesh, bones } = new Rig(armour(look), look, new THREE.MeshBasicMaterial()), w = mesh.geometry.attributes.skinWeight, p = mesh.geometry.attributes.position;
    assert.equal(bones.length, 25);
    for (let i = 0; i < w.count; i++) { assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-4); assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))); }
  }
});

test('every piece of cloth a fighter wears is really moved', async () => {
  globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) }) };
  const { Samurai } = await import('../src/samurai.js');
  for (const look of LOOKS) {
    const s = new Samurai(0, 0, look), moved = new Set(); assert.ok(s.cloths.length >= 7);
    for (const c of s.cloths) { const f = c.update.bind(c); c.update = (...a) => { moved.add(c); f(...a); }; }
    s.update(1 / 60, 0, () => 0); assert.equal(moved.size, s.cloths.length, look.name);
  }
});

test('in no move does an arm go through the face', async () => {
  const { Samurai } = await import('../src/samurai.js'), { MOVES } = await import('../src/sword.js'), V = THREE.Vector3;
  const s = new Samurai(0, 0, LOOKS[0]), line = new THREE.Line3(), at = new V(), face = new V();
  for (const move of Object.keys(MOVES)) {
    for (let i = 0; i < 40; i++) s.update(1 / 60, i / 60, () => 0);
    s.sword.attack(move, true);
    for (let i = 0; i < 90; i++) {
      s.update(1 / 60, i / 60, () => 0); s.head.localToWorld(face.set(0, 0.12, 0.02));
      for (const k of [0, 1]) { line.set(s.fore[k].getWorldPosition(new V()), s.rig.hand[k].getWorldPosition(new V())); const far = line.closestPointToPoint(face, true, at).distanceTo(face); assert.ok(far > 0.15, `${move}, frame ${i}: ${far.toFixed(3)} m`); }
    }
  }
});
