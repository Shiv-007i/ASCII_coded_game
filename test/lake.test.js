import assert from 'node:assert/strict';
import test from 'node:test';
import { createLakeLand } from '../src/world/lake-land.js';

const CENTER_X = 0;
const CENTER_Z = -9;

const triCount = (geo) => (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3);

test('lake land has at most 5 blocks and under 90000 triangles', () => {
  const land = createLakeLand();
  assert.ok(Array.isArray(land.blocks) && land.blocks.length > 0 && land.blocks.length <= 5, `blocks: ${land.blocks.length}`);
  const total = land.blocks.reduce((sum, b) => sum + triCount(b.geometry), 0);
  assert.ok(total > 0 && total < 90000, `triangles: ${total}`);
});

test('every block has finite position, normal and colour attributes', () => {
  const land = createLakeLand();
  for (const [bi, block] of land.blocks.entries()) {
    for (const name of ['position', 'normal', 'color']) {
      const attr = block.geometry.attributes[name];
      assert.ok(attr && attr.count > 0, `block ${bi} missing ${name}`);
      for (let i = 0; i < attr.array.length; i++) {
        assert.ok(Number.isFinite(attr.array[i]), `block ${bi} ${name}[${i}] not finite`);
      }
    }
  }
});

test('lake land has 12 to 20 lights with finite numbers', () => {
  const land = createLakeLand();
  assert.ok(Array.isArray(land.lights), 'lights must be an array');
  assert.ok(land.lights.length >= 12 && land.lights.length <= 20, `lights: ${land.lights.length}`);
  for (const [i, light] of land.lights.entries()) {
    assert.ok(Number.isFinite(light.x), `light ${i} x`);
    assert.ok(Number.isFinite(light.y), `light ${i} y`);
    assert.ok(Number.isFinite(light.z), `light ${i} z`);
    assert.ok(Number.isFinite(light.strength), `light ${i} strength`);
  }
});

test('fighting circle stays clear of block geometry', () => {
  const land = createLakeLand();
  for (const [bi, block] of land.blocks.entries()) {
    const pos = block.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x - CENTER_X, z - CENTER_Z);
      assert.ok(dist >= 15, `block ${bi} vertex ${i} too close: ${dist.toFixed(2)} m at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`);
      if (dist < 18.5) {
        assert.ok(y <= 1.4, `block ${bi} vertex ${i} too high: ${y.toFixed(2)} m at dist ${dist.toFixed(2)} m`);
      }
    }
  }
});

test('falls geometry has finite uv coordinates', () => {
  const land = createLakeLand();
  const uv = land.falls?.geometry?.attributes?.uv;
  assert.ok(uv && uv.count > 0, 'falls missing uv');
  for (let i = 0; i < uv.array.length; i++) {
    assert.ok(Number.isFinite(uv.array[i]), `falls uv[${i}] not finite`);
  }
});

test('createLakeLand is deterministic across calls', () => {
  const a = createLakeLand();
  const b = createLakeLand();
  assert.equal(a.blocks.length, b.blocks.length);
  for (let bi = 0; bi < a.blocks.length; bi++) {
    const posA = a.blocks[bi].geometry.attributes.position;
    const posB = b.blocks[bi].geometry.attributes.position;
    assert.equal(posA.count, posB.count, `block ${bi} position count`);
    const sample = Math.min(300, posA.array.length);
    for (let i = 0; i < sample; i++) {
      assert.equal(posA.array[i], posB.array[i], `block ${bi} position[${i}]`);
    }
  }
});
