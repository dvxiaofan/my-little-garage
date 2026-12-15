import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFROAD_MAPS,
  SEESAW_CENTER_X,
  SEESAW_CENTER_Z,
  SEESAW_MAX_ANGLE,
  sampleOffroadMap,
  updateSeesaw,
} from '../src/maps.ts';

test('all 4 realistic offroad maps expose unique terrains and key landmarks', () => {
  assert.equal(OFFROAD_MAPS.length, 4);

  // Forest has wooden log bridge spanning the east edge of the stream
  const bridge = sampleOffroadMap('forest', 14, 28);
  assert.equal(bridge.surface, 'wood');
  assert.ok(bridge.height > 0.5);

  // Canyon has elevated rocky steps to the north
  const canyonRock = sampleOffroadMap('canyon', 0, -34);
  assert.equal(canyonRock.surface, 'rock');
  assert.ok(canyonRock.height > 0.8);

  // Snow has alpine summit and low-grip frozen ice lake
  const ice = sampleOffroadMap('snow', -20, 26);
  assert.equal(ice.surface, 'ice');
  const summit = sampleOffroadMap('snow', 24, -24);
  assert.ok(summit.height > 2.2);

  // 4x4 proving ground has 35-deg climb ramp and calibrated deep wading trough
  const ramp = sampleOffroadMap('proving4x4', 32, 0);
  assert.equal(ramp.surface, 'concrete');
  assert.ok(ramp.height > 2.0);
  const trough = sampleOffroadMap('proving4x4', 0, 30);
  assert.equal(trough.surface, 'water');
  assert.ok(trough.waterDepth > 0.35);
});

test('dynamic seesaw bridge tilts toward car weight on south vs north half', () => {
  const seesaw = { angle: SEESAW_MAX_ANGLE * 0.72, angularVelocity: 0 };

  // Driving onto north half (-Z past center) tips north end down (negative angle)
  for (let i = 0; i < 60; i++) {
    updateSeesaw(seesaw, SEESAW_CENTER_X, SEESAW_CENTER_Z - 6, 0.05);
  }
  assert.ok(seesaw.angle < -0.1, `expected negative angle when car on north half, got ${seesaw.angle}`);

  // Driving back onto south half (+Z past center) tips south end down (positive angle)
  for (let i = 0; i < 60; i++) {
    updateSeesaw(seesaw, SEESAW_CENTER_X, SEESAW_CENTER_Z + 6, 0.05);
  }
  assert.ok(seesaw.angle > 0.1, `expected positive angle when car on south half, got ${seesaw.angle}`);
});
