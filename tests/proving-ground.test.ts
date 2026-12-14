import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROVING_GROUND_ZONES,
  WATER_LEVEL,
  sampleProvingGround,
} from '../src/proving-ground.ts';

test('proving ground central launch pad is flat asphalt for predictable starts', () => {
  for (const [x, z] of [[0, 0], [5, 5], [-5, -5], [-5.8, 5.2]]) {
    const sample = sampleProvingGround(x, z);
    assert.equal(sample.surface, 'asphalt');
    assert.equal(sample.zone, 'start');
    assert.equal(sample.height, 0);
    assert.equal(sample.waterDepth, 0);
  }
});

test('proving ground zones expose distinct terrain surfaces and heights', () => {
  // North wave zone has non-zero alternating heights
  let waveMax = -Infinity;
  let waveMin = Infinity;
  for (let z = -40; z <= -18; z += 1.5) {
    const s = sampleProvingGround(4, z);
    waveMax = Math.max(waveMax, s.height);
    waveMin = Math.min(waveMin, s.height);
  }
  assert.ok(waveMax - waveMin > 0.3, 'wave track should undulate');

  // East hump rises well above ground
  const hump = sampleProvingGround(31, -8.5);
  assert.equal(hump.zone, 'hills');
  assert.ok(hump.height > 1.2, 'hump peak should exceed 1.2m');

  // South pool sits below water level with positive depth
  const pool = sampleProvingGround(0, 29);
  assert.equal(pool.surface, 'water');
  assert.equal(pool.zone, 'water');
  assert.ok(pool.height < WATER_LEVEL);
  assert.ok(pool.waterDepth > 0.15);

  // West rock zone has rocky surface
  const rocks = sampleProvingGround(-31, 0);
  assert.equal(rocks.surface, 'rock');
  assert.equal(rocks.zone, 'rocks');
  assert.equal(PROVING_GROUND_ZONES.length, 6);
});
