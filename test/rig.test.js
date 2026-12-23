import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LOOKS } from '../src/looks.js';
import { armour } from '../src/armour.js';
import { Rig } from '../src/rig.js';

test('both fighters have one skin over thirteen bones, every point held by bones that add up to one', () => {
  for (const look of LOOKS) {
    const { mesh, bones } = new Rig(armour(look), look, new THREE.MeshBasicMaterial()), w = mesh.geometry.attributes.skinWeight, p = mesh.geometry.attributes.position;
    assert.equal(bones.length, 13);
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
