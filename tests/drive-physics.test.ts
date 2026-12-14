import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CAPABILITIES, DrivePhysics } from '../src/drive-physics.ts';
import { PROVING_GROUND_LIMIT } from '../src/proving-ground.ts';

test('drive physics accelerates forward, turns smoothly, brakes to zero, and reverses', () => {
  const physics = new DrivePhysics();
  physics.reset(0, 0, 0);

  for (let i = 0; i < 40; i++) physics.update(0.05, { throttle: 1, steer: 0, brake: false });
  assert.ok(physics.state.speed > 8);
  assert.ok(physics.state.z < -8, 'heading 0 drives toward -Z');
  assert.ok(physics.state.distance > 8);

  const headingBefore = physics.state.heading;
  for (let i = 0; i < 20; i++) physics.update(0.05, { throttle: 0.6, steer: 1, brake: false });
  assert.ok(physics.state.heading < headingBefore, 'right steer turns clockwise');
  assert.ok(physics.state.steerAngle > 0.3);

  for (let i = 0; i < 30; i++) physics.update(0.05, { throttle: 0, steer: 0, brake: true });
  assert.equal(physics.state.speed, 0);

  for (let i = 0; i < 20; i++) physics.update(0.05, { throttle: -1, steer: 0, brake: false });
  assert.ok(physics.state.speed < -2);
  assert.equal(physics.state.reversing, true);
});

test('drive physics enforces soft boundary limits and applies water/climb capability differences', () => {
  const lowCar = new DrivePhysics();
  lowCar.setCapabilities({ ...DEFAULT_CAPABILITIES, wadeClearance: 0.2, maxSpeed: 12 });
  lowCar.reset(0, 29, 0); // Inside wading pool

  const highCar = new DrivePhysics();
  highCar.setCapabilities({ ...DEFAULT_CAPABILITIES, wadeClearance: 0.9, maxSpeed: 12 });
  highCar.reset(0, 29, 0);

  for (let i = 0; i < 30; i++) {
    lowCar.update(0.05, { throttle: 1, steer: 0, brake: false });
    highCar.update(0.05, { throttle: 1, steer: 0, brake: false });
  }
  assert.ok(highCar.state.speed > lowCar.state.speed, 'higher wade clearance drives faster in water');

  // Soft boundary check
  const edge = new DrivePhysics();
  edge.reset(0, -PROVING_GROUND_LIMIT + 0.5, 0);
  for (let i = 0; i < 40; i++) edge.update(0.05, { throttle: 1, steer: 0, brake: false });
  assert.ok(edge.state.z >= -PROVING_GROUND_LIMIT);
});
