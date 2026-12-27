import assert from 'node:assert/strict';
import test from 'node:test';
import { ID } from '../src/kit.js';
import { FIRST, GLYPHS, LENGTHS, LINES, LONGEST, SIGNS, TEXTS, WRITTEN } from '../src/letters.js';

test('the curtain knows only Japanese letters, each one once', () => {
  assert.equal(new Set(GLYPHS).size, GLYPHS.length); assert.ok(GLYPHS.length > 200 && GLYPHS.length < 512); // the shader keeps a letter's number below 512
  for (const ch of [...GLYPHS, ...SIGNS]) assert.match(ch, /[\u3000-\u30ff\u4e00-\u9fff\u2025\u2026]/, ch);
});

test('every material has a text, and every text can be written', () => {
  assert.equal(WRITTEN.length, 20); for (const id of Object.values(ID)) assert.ok(WRITTEN[id] >= 0);
  Object.values(TEXTS).forEach((text, i) => { assert.equal(LINES[i].length, LONGEST); assert.equal(LINES[i].slice(0, LENGTHS[i]).map((g) => GLYPHS[g]).join(''), text); assert.ok(LINES[i].every((g) => g >= 0)); });
  assert.ok(FIRST > 5 && !Object.values(TEXTS).join('').includes(GLYPHS[1]));
});
