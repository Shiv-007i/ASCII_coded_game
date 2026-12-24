import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { THEMES } from '../src/themes.js';

// Faces are painted on a canvas; here a canvas that swallows everything is enough.
const brush = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => brush }) };
const { Folk, FOLK } = await import('../src/story/folk.js');
const { createStreet } = await import('../src/world/street.js');
const { STREET } = await import('../src/world/terrain.js');

const PARTS = [1, 2, 3, 4, 5], read = (n) => fs.readFileSync(new URL(`../src/story/part${n}.js`, import.meta.url), 'utf8');

test('every villager has a body whose bones stay in one piece, walking, working and kneeling', () => {
  for (const name of Object.keys(FOLK).filter((n) => FOLK[n].kind)) {
    const f = new Folk(name, 0, 60, 0), w = f.mesh.geometry.attributes.skinWeight;
    for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-4, `${name}: point ${i} is not fully held by its bones`);
    f.walk([[2, 64], [0, 66]], 2); let steps = 0;
    while (f.walking && steps++ < 900) f.update(1 / 60, steps / 60, () => 1, null);
    assert.ok(!f.walking && Math.hypot(f.position.x, f.position.z - 66) < 0.4, `${name} arrives`);
    for (const pose of ['stand', 'sit', 'write', 'hammer', 'sweep', 'pour', 'guard', 'sad', 'cheer']) {
      f.pose = pose; for (let i = 0; i < 60; i++) f.update(1 / 60, 9 + i / 60, () => 1, null);
      for (const b of f.rig.bones) assert.ok([...b.position.toArray(), ...b.quaternion.toArray()].every(Number.isFinite), `${name} ${pose} ${b.name}`);
      for (const i of [0, 1]) assert.ok(f.rig.upper[i].position.distanceTo(f.rig.fore[i].position) < 0.3 && f.rig.thigh[i].position.distanceTo(f.rig.shin[i].position) < 0.46, `${name} ${pose} limbs`);
    }
  }
});
test('everybody who speaks exists', () => {
  const code = PARTS.map(read).join('\n'), known = new Set([...Object.keys(FOLK), 'Kage', 'Crow', 'Frost']);
  const names = [...code.matchAll(/s\.say\('([^']+)'/g)].map((m) => m[1]); assert.ok(names.length > 200, `${names.length}`); for (const n of names) assert.ok(known.has(n), n);
  for (const [, n] of code.matchAll(/s\.person\('([^']+)'/g)) assert.ok(FOLK[n]?.kind, n);
});
test('every piece of music and every small thing the scenes ask for exists, and every chapter can be continued', async () => {
  const code = PARTS.map(read).join('\n'), props = await import('../src/story/props.js');
  for (const [, n] of code.matchAll(/s\.music\('([^']+)'\)/g)) assert.ok(THEMES[n], n);
  for (const [, n] of code.matchAll(/(?<!s\.)props\.(\w+)\(/g)) assert.ok(props[n](4, 4).build().attributes.position.count > 0, n);
  const ids = [...code.matchAll(/export const part\d = (\[.*\]);/g)].flatMap(([, list]) => [...list.matchAll(/\['(\w+)',/g)].map((m) => m[1])); assert.equal(ids.length, 21); assert.equal(new Set(ids).size, ids.length);
});
test('nothing solid stands in the middle of the street', () => {
  for (const { solid } of createStreet().blocks) { const p = solid.attributes.position; for (let i = 0; i < p.count; i += 3) { const at = (get) => (p[get](i) + p[get](i + 1) + p[get](i + 2)) / 3, x = at('getX'), y = at('getY'), z = at('getZ'); assert.ok(!(x > -3.1 && x < 5.1 && y < 3.2 && z > STREET.from && z < STREET.to), `${x} ${y} ${z}`); } }
});
test('the music fits its bars', () => {
  for (const [name, t] of Object.entries(THEMES)) { assert.equal(t.chords.length, 8, name); assert.equal(t.tune.length, 8, name); for (const bar of t.tune) for (const [beat, note, beats] of bar) assert.ok(Number.isInteger(beat * 8) && beat < 4 && note > 40 && note < 90 && beats > 0, name); }
});
