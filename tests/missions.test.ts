import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS, MissionRunner } from '../src/missions.ts';
import type { DrivePhysicsState } from '../src/drive-physics.ts';

function fakeDrive(partial: Partial<DrivePhysicsState>): DrivePhysicsState {
  return {
    x: 0, z: 0, y: 0, vy: 0, heading: 0, speed: 0, steerAngle: 0, distance: 0,
    braking: false, reversing: false, airborne: false, surface: 'asphalt',
    zone: 'start', waterDepth: 0, struggling: null, dynamicPitch: 0,
    dynamicRoll: 0, landingCompression: 0, ...partial,
  };
}

test('mission catalog exposes 6 unique missions and runner completes single-step parking', () => {
  assert.equal(MISSIONS.length, 6);
  const runner = new MissionRunner();
  const def = runner.start('perfect_park');
  assert.ok(def);

  // Moving too fast inside parking bay prompts to stop
  const moving = runner.update(0.1, fakeDrive({ x: -5.8, z: 5.2, speed: 4 }), false);
  assert.equal(moving.justCompleted, false);
  assert.equal(moving.progress?.needStopHint, true);

  // Stopped inside bay completes mission
  const parked = runner.update(0.1, fakeDrive({ x: -5.8, z: 5.2, speed: 0.1 }), false);
  assert.equal(parked.justCompleted, true);
  assert.equal(runner.isCompleted, true);
});

test('multi-step water rescue requires lights to advance checkpoints', () => {
  const runner = new MissionRunner();
  runner.start('water_rescue');

  const noLights = runner.update(0.1, fakeDrive({ x: 0, z: 29 }), false);
  assert.equal(noLights.justAdvanced, false);
  assert.equal(noLights.progress?.needLightsHint, true);

  const step1 = runner.update(0.1, fakeDrive({ x: 0, z: 29 }), true);
  assert.equal(step1.justAdvanced, true);
  assert.equal(step1.justCompleted, false);

  const step2 = runner.update(0.1, fakeDrive({ x: 0, z: 42 }), true);
  assert.equal(step2.justCompleted, true);
});
