import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CAR_PART_GUIDES,
  EXPLODE_VECTORS,
  computeExplodeOffset,
  findCarPart,
  type ExplodeLayerId,
} from '../src/exploded-view.ts';
import { XRayController } from '../src/xray.ts';

test('computeExplodeOffset is strictly zero at factor=0 and separates opposing layers cleanly at factor=1', () => {
  for (const layer of Object.keys(EXPLODE_VECTORS) as ExplodeLayerId[]) {
    assert.deepEqual(computeExplodeOffset(layer, 0), [0, 0, 0]);
    assert.deepEqual(computeExplodeOffset(layer, 1), EXPLODE_VECTORS[layer]);
  }
  const [dlx] = computeExplodeOffset('doorLeft', 1);
  const [drx] = computeExplodeOffset('doorRight', 1);
  assert.ok(dlx < -1 && drx > 1);
  const [blx] = computeExplodeOffset('brakeLeft', 1);
  const [wlx] = computeExplodeOffset('wheelLeft', 1);
  assert.ok(wlx < blx && blx < 0, 'wheels explode further out than brake rotors/calipers');
});

test('CAR_PART_GUIDES covers all 12 core parts with kid-friendly copy and lookup', () => {
  assert.equal(CAR_PART_GUIDES.length, 12);
  const ids = new Set(CAR_PART_GUIDES.map((p) => p.id));
  assert.equal(ids.size, 12);
  for (const part of CAR_PART_GUIDES) {
    assert.ok(part.name.length > 0);
    assert.ok(part.kidSummary.length > 6);
    assert.equal(findCarPart(part.id)?.id, part.id);
  }
});

test('XRayController switches shell materials to translucent and restores exact original flags', () => {
  const paint = new THREE.MeshPhysicalMaterial({ color: '#cd9d46', transparent: false, opacity: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#2e3e42', transparent: true, opacity: 0.54, depthWrite: false });
  const xray = new XRayController([paint, glass]);

  assert.equal(xray.isActive, false);
  xray.setActive(true);
  assert.equal(xray.isActive, true);
  assert.equal(paint.transparent, true);
  assert.ok(paint.opacity < 0.3);
  assert.equal(paint.depthWrite, false);

  xray.setActive(false);
  assert.equal(xray.isActive, false);
  assert.equal(paint.transparent, false);
  assert.equal(paint.opacity, 1);
  assert.equal(paint.depthWrite, true);
  assert.equal(glass.transparent, true);
  assert.equal(glass.opacity, 0.54);
  assert.equal(glass.depthWrite, false);
});
