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

await import('../src/story/life.js');
const PARTS = ['part2', 'part5', 'tale'], read = (n) => fs.readFileSync(new URL(`../src/story/${n}.js`, import.meta.url), 'utf8');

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
  const names = [...code.matchAll(/s\.say\('([^']+)'/g)].map((m) => m[1]); assert.ok(names.length > 100, `${names.length}`); for (const n of names) assert.ok(known.has(n), n);
  for (const [, n] of code.matchAll(/s\.person\('([^']+)'/g)) assert.ok(FOLK[n]?.kind, n);
});
test('every piece of music and every small thing the scenes ask for exists, and every chapter can be continued', async () => {
  const code = PARTS.map(read).join('\n'), props = await import('../src/story/props.js');
  for (const [, n] of code.matchAll(/s\.music\('([^']+)'\)/g)) assert.ok(THEMES[n], n);
  for (const [, n] of code.matchAll(/(?<!s\.)props\.(\w+)\(/g)) assert.ok(props[n](4, 4).build().attributes.position.count > 0, n);
  const ids = [...code.match(/export const TALE = (\[.*\]);/)[1].matchAll(/\['(\w+)',/g)].map((m) => m[1]); assert.equal(ids.length, 7); assert.equal(new Set(ids).size, 7);
});
test('nothing solid stands in the middle of the street', () => {
  for (const { solid } of createStreet().blocks) { const p = solid.attributes.position; for (let i = 0; i < p.count; i += 3) { const at = (get) => (p[get](i) + p[get](i + 1) + p[get](i + 2)) / 3, x = at('getX'), y = at('getY'), z = at('getZ'); assert.ok(!(x > -3.1 && x < 5.1 && y < 3.2 && z > STREET.from && z < STREET.to), `${x} ${y} ${z}`); } }
});
test('the music fits its bars', () => {
  for (const [name, t] of Object.entries(THEMES)) for (const p of t.sections) { assert.equal(t.beat % 2, 0, `${name}: half beats need even steps`); assert.equal(p.chords.length, p.tune.length, name); assert.ok(p.chords[0], name); for (const bar of p.tune) for (const [beat, note, beats] of bar) assert.ok(Number.isInteger(beat * 2) && beat < 4 && note > 40 && note < 90 && beats > 0, name); }
});
test('every instrument is in tune and makes no broken samples', async () => {
  const { FOLEY, INSTRUMENTS, renderRoom } = await import('../src/orchestra.js'), sr = 44100;
  for (const name of ['koto', 'shamisen', 'strings']) for (const note of [50, 66, 78]) {
    const d = INSTRUMENTS[name](sr, note)[0], period = sr / (440 * 2 ** ((note - 69) / 12)); let best = 0, at = 0;
    for (let lag = period * 0.97; lag < period * 1.03; lag += period * 0.001) { let s = 0; for (let i = 6000; i < 12000; i++) { const x = i + lag * 4, a = Math.floor(x); s += d[i] * (d[a] * (1 - x + a) + d[a + 1] * (x - a)); } if (s > best) { best = s; at = lag; } }
    assert.ok(Math.abs(1200 * Math.log2(period / at)) < 7, `${name} ${note}`);
  }
  for (const c of [renderRoom(sr), INSTRUMENTS.drum(sr, 0), INSTRUMENTS.piano(sr, 60), INSTRUMENTS.bell(sr, 74), FOLEY.babble(sr), FOLEY.clash(sr, 1), FOLEY.hit(sr, 1), FOLEY.step(sr, 1, 'snow')]) for (const d of c) assert.ok(d.every(Number.isFinite));
});
test('every module of the game finds what it imports', () => { // modules with styles cannot be loaded here, so the names are compared
  const dir = new URL('../src/', import.meta.url), files = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => f.replaceAll('\\', '/')), code = Object.fromEntries(files.map((f) => [f, fs.readFileSync(new URL(f, dir), 'utf8')]));
  for (const [f, text] of Object.entries(code)) {
    for (const [, names, from] of text.matchAll(/^import \{([^}]+)\} from '(\.[^']+\.js)';/gm)) { const target = code[new URL(from, new URL(f, dir)).pathname.split('/src/')[1]]; if (target === undefined) { assert.ok(from.includes('/kit/') || fs.existsSync(new URL(from, new URL(f, dir))), `${f}: ${from}`); continue; } for (const n of names.split(',').map((q) => q.trim().split(' as ')[0]).filter(Boolean)) assert.match(target, new RegExp(`export (async )?(const|let|function|class) ${n}\\b|export \\{[^}]*\\b${n}\\b|export const [^;]*\\b${n} =`), `${f} wants ${n} from ${from}`); }
  }
  for (const n of ['TALE', 'Life', 'createGuide', 'FOLK', 'THEMES']) for (const [f, text] of Object.entries(code)) if (new RegExp(`(?<![\\w.'])${n}(?![\\w'])`).test(text.replace(/\/\/.*|'[^'\n]*'/g, ''))) assert.ok(new RegExp(`(import [^;]*|export (const|class|function) |const )${n}\\b`).test(text), `${f} uses ${n} without importing it`);
});
