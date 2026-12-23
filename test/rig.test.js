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
