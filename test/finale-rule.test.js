import assert from 'node:assert/strict';
import test from 'node:test';
import { COMBOS } from '../src/combos.js';
import { Chain, REST } from '../src/finale-rule.js';
import { HITS } from '../src/rules.js';

const comboByName = (name) => {
  const found = COMBOS.find((c) => c.name === name);
  assert.ok(found, `missing combo: ${name}`);
  return found;
};

const fourWinds = comboByName('Four winds');       // slant rise whirl cross (no heavy finish)
const risingMoon = comboByName('Rising moon');     // slant rise whirl heaven (heavy: slam)
const threeThunders = comboByName('Three thunders'); // cleave heaven skyfall (heavy: quake)
const stormWheel = comboByName('Storm wheel');     // gust~ storm~ (2 moves: must NOT count)

test('REST is 7 seconds', () => {
  assert.equal(REST, 7);
});

test('Four winds completes when all 4 moves land in order with named() called before the last hit', () => {
  const chain = new Chain();
  assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('rise', { heavy: false, count: 2, last: false }), null);
  assert.equal(chain.hit('whirl', { heavy: false, count: 3, last: false }), null);
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 4, last: true }), fourWinds);
});

test('Rising moon waits for the heavy hit on heaven', () => {
  assert.ok(HITS.heaven.heavy, 'heaven should have a heavy moment');
  const chain = new Chain();
  assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('rise', { heavy: false, count: 2, last: false }), null);
  assert.equal(chain.hit('whirl', { heavy: false, count: 3, last: false }), null);
  chain.named(risingMoon);
  // First (non-heavy) cut of heaven must not trigger the finale yet.
  assert.equal(chain.hit('heaven', { heavy: false, count: 4, last: false }), null);
  assert.equal(chain.hit('heaven', { heavy: true, count: 5, last: true }), risingMoon);
});

test('Three thunders completes when cleave, heaven and heavy skyfall land in one row', () => {
  assert.ok(HITS.skyfall.heavy, 'skyfall should have a heavy moment');
  const chain = new Chain();
  assert.equal(chain.hit('cleave', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('heaven', { heavy: false, count: 2, last: false }), null);
  chain.named(threeThunders);
  assert.equal(chain.hit('skyfall', { heavy: false, count: 3, last: false }), null);
  assert.equal(chain.hit('skyfall', { heavy: true, count: 4, last: true }), threeThunders);
});

test('Storm wheel does not count because it only has 2 moves', () => {
  assert.equal(stormWheel.moves.length, 2);
  const chain = new Chain();
  assert.equal(chain.hit('gustLeft', { heavy: false, count: 1, last: false }), null);
  chain.named(stormWheel);
  assert.equal(chain.hit('stormLeft', { heavy: false, count: 2, last: false }), null);
  assert.equal(chain.hit('stormLeft', { heavy: true, count: 3, last: true }), null);
});

test('moves must land in order and missing a move prevents the finale', () => {
  const chain = new Chain();
  // Skipped 'rise'.
  assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('whirl', { heavy: false, count: 2, last: false }), null);
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 3, last: true }), null);
});

test('count 1 starts a new row and forgets earlier hits', () => {
  const chain = new Chain();
  assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('rise', { heavy: false, count: 2, last: false }), null);
  // New unbroken row begins at count 1.
  assert.equal(chain.hit('whirl', { heavy: false, count: 1, last: false }), null);
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 2, last: true }), null);
});

test('broken() forgets pending hits and named combo', () => {
  const chain = new Chain();
  assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
  assert.equal(chain.hit('rise', { heavy: false, count: 2, last: false }), null);
  assert.equal(chain.hit('whirl', { heavy: false, count: 3, last: false }), null);
  chain.named(fourWinds);
  chain.broken();
  assert.equal(chain.hit('cross', { heavy: false, count: 1, last: true }), null);
});

test('after a finale at least REST seconds must pass before the next', () => {
  const chain = new Chain();
  chain.hit('slant', { heavy: false, count: 1, last: false });
  chain.hit('rise', { heavy: false, count: 2, last: false });
  chain.hit('whirl', { heavy: false, count: 3, last: false });
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 4, last: true }), fourWinds);

  // Too soon: less than REST seconds passed.
  chain.tick(REST - 0.1);
  chain.hit('slant', { heavy: false, count: 1, last: false });
  chain.hit('rise', { heavy: false, count: 2, last: false });
  chain.hit('whirl', { heavy: false, count: 3, last: false });
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 4, last: true }), null);

  // Once REST seconds have passed, the next finale is allowed.
  chain.tick(0.2);
  chain.hit('slant', { heavy: false, count: 1, last: false });
  chain.hit('rise', { heavy: false, count: 2, last: false });
  chain.hit('whirl', { heavy: false, count: 3, last: false });
  chain.named(fourWinds);
  assert.equal(chain.hit('cross', { heavy: false, count: 4, last: true }), fourWinds);
});

test('~ in combo moves matches Left or Right', () => {
  const sidedCombo = { ...stormWheel, moves: ['slant', 'gust~', 'storm~'] };
  for (const side of ['Left', 'Right']) {
    const chain = new Chain();
    assert.equal(chain.hit('slant', { heavy: false, count: 1, last: false }), null);
    assert.equal(chain.hit(`gust${side}`, { heavy: false, count: 2, last: false }), null);
    chain.named(sidedCombo);
    assert.equal(chain.hit(`storm${side}`, { heavy: false, count: 3, last: false }), null);
    assert.equal(chain.hit(`storm${side}`, { heavy: true, count: 4, last: true }), sidedCombo);
  }
});
