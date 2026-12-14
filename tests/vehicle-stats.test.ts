import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_DESIGN, normalizeDesign, normalizePlate } from '../src/customization.ts';
import { computeVehicleStats } from '../src/vehicle-stats.ts';

test('normalizeDesign upgrades legacy v1 designs seamlessly with defaults', () => {
  const legacy = { name: '老越野车', paint: 'blue', wheels: 'crawler', height: 'high', roof: 'tent' };
  const upgraded = normalizeDesign(legacy);
  assert.equal(upgraded.name, '老越野车');
  assert.equal(upgraded.body, 'offroader');
  assert.equal(upgraded.bumper, 'standard');
  assert.equal(upgraded.engine, 'v6');
  assert.equal(upgraded.decal, 'none');
  assert.equal(upgraded.plate, 'LITTLE');
});

test('normalizePlate trims, uppercases, and clamps custom plates to 8 graphemes', () => {
  assert.equal(normalizePlate(' 鄂a·007 '), '鄂A·007');
  assert.equal(normalizePlate('   '), 'LITTLE');
  assert.equal(Array.from(normalizePlate('ABCDEFGHIJK')).length, 8);
});

test('computeVehicleStats maps customization choices into meaningful physics differences', () => {
  const speedBuild = computeVehicleStats({
    ...DEFAULT_DESIGN,
    wheels: 'road',
    engine: 'v8',
    height: 'normal',
  });
  const crawlerBuild = computeVehicleStats({
    ...DEFAULT_DESIGN,
    body: 'monster',
    wheels: 'crawler',
    height: 'high',
    bumper: 'winch',
    engine: 'v8',
  });
  assert.ok(speedBuild.speed >= crawlerBuild.speed);
  assert.ok(speedBuild.capabilities.maxSpeed > crawlerBuild.capabilities.maxSpeed);
  assert.ok(crawlerBuild.climb > speedBuild.climb);
  assert.ok(crawlerBuild.wade > speedBuild.wade);
  assert.ok(crawlerBuild.capabilities.climbPower > speedBuild.capabilities.climbPower);
  assert.ok(crawlerBuild.capabilities.wadeClearance > speedBuild.capabilities.wadeClearance);
});
