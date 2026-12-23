import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { MOVES, Sword } from '../src/sword.js';

test('the opening hands the game over before it ends', () => {
  const code = fs.readFileSync(new URL('../src/opening.js', import.meta.url), 'utf8');
  const [, play] = code.match(/PLAY = ([\d.]+)/), [, whole] = code.match(/WHOLE = ([\d.]+)/);
  assert.ok(+play > +whole);
  assert.match(code, /return t < PLAY \+/);
});
test('every timed move ends, and its keys run forward', () => {
  for (const [name, m] of Object.entries(MOVES)) for (let i = 1; i < m.keys.length; i++) assert.ok(m.keys[i].t > m.keys[i - 1].t, `${name} ${i}`);
});
test('phantom star starts and ends in the middle and stays inside the arena', () => {
  const { path, end } = MOVES.phantom;
  assert.ok(Math.hypot(...path(0)) < 0.01 && Math.hypot(...path(end)) < 0.05);
  for (let t = 0; t < end; t += 0.01) assert.ok(Math.hypot(...path(t)) < 4.7);
});
test('an urgent move breaks a held pose, so the opening can reach its landing', () => {
  const root = new THREE.Object3D(), scabbard = new THREE.Object3D(); root.add(scabbard); root.updateMatrixWorld(true);
  const sword = new Sword(scabbard, root), run = (s) => { for (let t = 0; t < s; t += 1 / 60) sword.update(1 / 60, false); };
  sword.attack('plunge'); run(0.78); sword.attack('sunder', true); assert.equal(sword.move, 'sunder');
  run(1.2); sword.attack('plunge', true); run(1); sword.attack('landing', true); assert.equal(sword.move, 'landing');
  run(12); assert.equal(sword.move, null);
});
