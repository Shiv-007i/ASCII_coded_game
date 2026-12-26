// The fighting is loved as it is: moves, timing, reach, damage and combos may not change by accident.
// Changed on purpose? Run: LOCK=write node --test test/lock.test.js
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { COMBOS } from '../src/combos.js';
import { HEALTH, HITS, LONGEST, ROUND, WINS, judge } from '../src/rules.js';
import { MOVES } from '../src/sword.js';

const plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'function' ? x.toString().replaceAll('\r', '') : typeof x === 'number' ? +x.toFixed(5) : x));
const now = Object.fromEntries([...Object.entries({ HITS, COMBOS, rules: [HEALTH, ROUND, WINS, LONGEST, judge] }), ...Object.entries(MOVES).map(([k, v]) => [`move ${k}`, v])].map(([k, v]) => [k, createHash('sha1').update(plain(v)).digest('hex').slice(0, 12)]));
const file = new URL('./lock.json', import.meta.url);
if (process.env.LOCK === 'write') fs.writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
test('the fight is the one from version 1', () => assert.deepEqual(now, JSON.parse(fs.readFileSync(file, 'utf8'))));
