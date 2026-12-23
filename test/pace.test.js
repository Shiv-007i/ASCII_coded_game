import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/pace.js';

const play = (pace, level, seconds, fps) => { for (let i = 0; i < seconds; i++) level = pace.second(fps(level), 3, level); return level; };

test('a browser that holds the frame rate down does not cost picture quality', () => {
  const pace = new Pace(4);
  let level = play(pace, 0, 60, () => 30);
  assert.equal(level, 0);
  level = play(pace, level, 60, () => 60); // the brake is released
  assert.equal(level, 0);
});

test('a weak graphics card still gets the smaller picture', () => {
  const speed = [20, 27, 36, 52, 60];
  assert.ok(play(new Pace(4), 0, 60, (l) => speed[l]) >= 3);
});

test('late processor: simpler cloth first', () => {
  const pace = new Pace(4); let level = 0;
  for (let i = 0; i < 2; i++) level = pace.second(30, 20, level);
  assert.ok(pace.simple); assert.equal(level, 0);
});
