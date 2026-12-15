import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createVehicle } from '../src/vehicle.ts';
import { DEFAULT_DESIGN, PAINTS, WHEELS, HEIGHTS, ROOFS } from '../src/customization.ts';

// Labels are decorative. A texture without a canvas lets us test real model transforms in Node.
function makeRig() {
  return createVehicle(() => new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement));
}
const closed = { doors: 0, hood: 0, trunk: 0, lights: false, compression: 0, distance: 0 };

test('compression moves the body and shortens every spring while all wheel centers stay fixed', () => {
  const rig = makeRig();
  rig.applyPose(closed);
  const before = rig.inspect();
  rig.applyPose({ ...closed, doors: 1, hood: 1, trunk: 1, lights: true, compression: 0.24 });
  const after = rig.inspect();
  assert.deepEqual(after.wheelCenters, before.wheelCenters);
  assert.ok(Math.abs(after.bodyY - before.bodyY + 0.24) < 1e-9);
  after.springLengths.forEach((length, index) => {
    assert.ok(length > 0);
    assert.ok(Math.abs(before.springLengths[index] - length - 0.24) < 1e-9);
  });
  assert.equal(after.lampsOn, true);
  assert.ok(after.headlampEmission > 0);
});

test('doors open outwards; hood rises; the tailgate swings sideways toward the back off its right-hand hinge without lifting', () => {
  const rig = makeRig();
  const names = ['left-door-hinge', 'right-door-hinge', 'hood-hinge', 'trunk-hinge'];
  const centers = () => {
    rig.root.updateMatrixWorld(true);
    return names.map((name) => rig.root.getObjectByName(name)!.children[0].getWorldPosition(new THREE.Vector3()));
  };
  rig.applyPose(closed);
  const before = centers();
  rig.applyPose({ ...closed, doors: 1, hood: 1, trunk: 1 });
  const after = centers();
  assert.ok(after[0].x < before[0].x - 0.3);
  assert.ok(after[1].x > before[1].x + 0.3);
  assert.ok(after[2].y > before[2].y + 0.3);
  assert.ok(Math.abs(after[3].y - before[3].y) < 1e-9);
  assert.ok(after[3].z > before[3].z + 0.5);
  assert.ok(after[3].x > before[3].x + 0.5);
});

test('restoring the pose after combined actions restores actual geometry and lamp materials', () => {
  const rig = makeRig();
  rig.applyPose(closed);
  const original = rig.inspect();
  rig.applyPose({ ...closed, doors: 0.6, hood: 1, trunk: 0.8, lights: true, compression: -0.04 });
  rig.applyPose(closed);
  assert.deepEqual(rig.inspect(), original);
});

test('every wheel, ride height and roof combination keeps wheel contact and coherent suspension throughout compression', () => {
  const rig = makeRig();
  for (const wheel of WHEELS) for (const height of HEIGHTS) for (const roof of ROOFS) {
    rig.applyDesign({ ...DEFAULT_DESIGN, wheels: wheel.id, height: height.id, roof: roof.id });
    for (const compression of [0, 0.24, -0.055]) {
      rig.applyPose({ ...closed, doors: 1, hood: 1, trunk: 1, lights: true, compression });
      const actual = rig.inspect();
      assert.ok(Math.abs(actual.bodyY - (wheel.radius - 0.60 + height.lift - compression)) < 1e-9);
      actual.wheelCenters.forEach((center, i) => {
        assert.ok(Math.abs(center[1] - actual.wheelRadii[i] - 0.018) < 1e-9);
        assert.ok(Math.abs(Math.abs(center[0]) - wheel.track) < 1e-9);
      });
      actual.springLengths.forEach((length) => {
        assert.ok(length > 0.3);
        assert.ok(Math.abs(length - (0.58 + height.lift - compression)) < 1e-9);
      });
      assert.deepEqual(actual.wheelStyles, Array.from({ length: 5 }, () => [wheel.id]));
      assert.equal(actual.roof.cargo, roof.id === 'cargo');
      assert.equal(actual.roof.tent, roof.id === 'tent');
      assert.equal(actual.lampsOn, true);
      assert.equal(actual.hoodAngle, 1.13);
    }
  }
});

test('changing paint updates every opening panel; customization preserves an in-progress pose and reuses geometry', () => {
  const rig = makeRig();
  const ids = () => {
    const result: number[] = [];
    rig.root.traverse((object) => { if (object instanceof THREE.Mesh) result.push(object.geometry.id); });
    return result;
  };
  const geometryIds = ids();
  const pose = { ...closed, doors: 0.5, hood: 0.6, trunk: 0.7, lights: true, compression: 0.16 };
  rig.applyPose(pose);
  for (const paint of PAINTS) {
    rig.applyDesign({ ...DEFAULT_DESIGN, paint: paint.id, height: 'high', roof: 'tent', wheels: 'crawler' });
    for (const name of ['left-door-hinge', 'right-door-hinge', 'hood-hinge', 'trunk-hinge']) {
      const panel = rig.root.getObjectByName(name)!.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
      assert.equal('#' + panel.material.color.getHexString(), paint.color);
    }
    const state = rig.inspect();
    assert.equal(state.doorAngles[0], -pose.doors * 1.22);
    assert.equal(state.doorAngles[3], pose.doors * 1.22);
    assert.equal(state.trunkAngle, pose.trunk * 1.52);
    assert.equal(state.lampsOn, true);
    assert.ok(Math.abs(state.bodyY - (0.12 + 0.34 - pose.compression)) < 1e-9);
  }
  assert.deepEqual(ids(), geometryIds);
});

test('side steps appear only when the chassis is raised and hang below the sill at a steady height above ground', () => {
  const rig = makeRig();
  for (const wheel of WHEELS) for (const height of HEIGHTS) {
    rig.applyDesign({ ...DEFAULT_DESIGN, wheels: wheel.id, height: height.id });
    rig.applyPose(closed);
    const state = rig.inspect();
    assert.equal(state.sideSteps.visible, height.lift > 0, wheel.id + '/' + height.id);
    if (height.lift > 0) {
      const worldY = state.bodyY + state.sideSteps.y;
      assert.ok(worldY > 0.55 && worldY < 1.1, 'step world height ' + worldY);
      assert.ok(state.sideSteps.y < 1.26 - 0.3, 'step must hang clearly below the door sill');
    }
  }
});

test('each wheel follows its own ground height; the body rides the average and tilts toward the higher side', () => {
  const rig = makeRig();
  for (const wheel of WHEELS) for (const height of HEIGHTS) {
    rig.applyDesign({ ...DEFAULT_DESIGN, wheels: wheel.id, height: height.id });
    rig.applyPose(closed);
    const flat = rig.inspect();
    assert.equal(flat.bodyPitch, 0);
    assert.equal(flat.bodyRoll, 0);

    const frontUp = [0.3, 0.3, 0, 0] as const;
    rig.applyPose(closed, [...frontUp]);
    const pitched = rig.inspect();
    pitched.wheelCenters.forEach((center, i) => {
      assert.ok(Math.abs(center[1] - (flat.wheelCenters[i][1] + frontUp[i])) < 1e-9, wheel.id + ' wheel ' + i);
    });
    assert.ok(Math.abs(pitched.bodyY - (flat.bodyY + 0.15)) < 1e-9);
    assert.ok(pitched.bodyPitch > 0.05 && pitched.bodyRoll === 0);
    pitched.springLengths.forEach((length) => assert.ok(length > 0.3 && length < 1.2, 'spring ' + length));

    rig.applyPose(closed, [0, 0.2, 0, 0.2]);
    const rolled = rig.inspect();
    assert.ok(rolled.bodyRoll > 0.05 && rolled.bodyPitch === 0);
    assert.ok(Math.abs(rolled.bodyY - (flat.bodyY + 0.1)) < 1e-9);

    rig.applyPose(closed);
    assert.deepEqual(rig.inspect(), flat);
  }
});

test('wheels spin with distance according to their own radius; the spare does not', () => {
  const rig = makeRig();
  rig.applyDesign({ ...DEFAULT_DESIGN, wheels: 'trail' });
  rig.applyPose({ ...closed, distance: 3 });
  const trail = rig.inspect().wheelSpin;
  assert.ok(Math.abs(trail + 3 / 0.60) < 1e-9);
  rig.applyDesign({ ...DEFAULT_DESIGN, wheels: 'road' });
  const road = rig.inspect().wheelSpin;
  assert.ok(Math.abs(road) > Math.abs(trail));
  const spare = rig.root.getObjectByName('trunk-hinge')!.children.find((child) => child.children.length === WHEELS.length)!;
  assert.equal(spare.rotation.x, 0);
});

test('sculpted body silhouettes toggle cleanly: open-bed pickup drops tailgate, fixed red calipers never spin, wipers sweep', () => {
  const rig = makeRig();

  // Fixed calipers stay non-rotating while wheels spin
  rig.applyPose({ ...closed, distance: 10 });
  const spun = rig.inspect();
  assert.equal(spun.caliperCount, 4);
  assert.equal(spun.caliperRotationX, 0);
  assert.ok(Math.abs(spun.wheelSpin) > 10);

  // Open-bed Raptor pickup chops SUV rear cabin and drops tailgate downward around X
  rig.applyDesign({ ...DEFAULT_DESIGN, body: 'pickup' });
  rig.applyPose({ ...closed, trunk: 1 });
  const pickup = rig.inspect();
  assert.equal(pickup.openBed, true);
  assert.ok(pickup.pickupTailgateAngle > 1.4);
  assert.equal(rig.root.getObjectByName('rear-suv-cabin')!.visible, false);

  // G-Class shows hard spare cover & hides default Yue-7 front
  rig.applyDesign({ ...DEFAULT_DESIGN, body: 'gclass' });
  assert.equal(rig.root.getObjectByName('gclass-spare-cover')!.visible, true);
  assert.equal(rig.root.getObjectByName('default-front')!.visible, false);

  // Sport SUV hides default boxy roof and shows streamlined variant
  rig.applyDesign({ ...DEFAULT_DESIGN, body: 'sport' });
  assert.equal(rig.root.getObjectByName('default-roof')!.visible, false);
  assert.equal(rig.root.getObjectByName('body-variant-sport')!.visible, true);

  // Wipers activate and animate cleanly
  assert.equal(rig.setWipersActive(true), true);
  assert.equal(rig.tickEquipment(0.2), true);
  assert.equal(rig.inspect().wipersActive, true);
});

test('panel-bound decals and variant trims stay flush on doors and hood when opened or exploded', () => {
  const rig = makeRig();

  // 1) Side decals (swat / lightning / explorer) are children of door pivots and swing outward with the door
  for (const decal of ['swat', 'lightning', 'explorer'] as const) {
    rig.applyDesign({ ...DEFAULT_DESIGN, decal });
    rig.applyPose(closed);
    rig.root.updateMatrixWorld(true);
    const doorDecal = rig.root.getObjectByName(`decal-${decal}-front-door-L`)!;
    assert.ok(doorDecal && doorDecal.visible, `expected visible left front door decal for ${decal}`);
    const beforePos = doorDecal.children[0].getWorldPosition(new THREE.Vector3());

    rig.applyPose({ ...closed, doors: 1 });
    rig.root.updateMatrixWorld(true);
    const afterPos = doorDecal.children[0].getWorldPosition(new THREE.Vector3());
    assert.ok(afterPos.x < beforePos.x - 0.35, `door decal ${decal} must swing outward with door`);
  }

  // 2) Racing stripes on hood lift cleanly with hoodPivot
  rig.applyDesign({ ...DEFAULT_DESIGN, decal: 'stripes' });
  rig.applyPose(closed);
  rig.root.updateMatrixWorld(true);
  const hoodStripe = rig.root.getObjectByName('decal-stripes-hood')!;
  const stripeBefore = hoodStripe.children[0].getWorldPosition(new THREE.Vector3());
  rig.applyPose({ ...closed, hood: 1 });
  rig.root.updateMatrixWorld(true);
  const stripeAfter = hoodStripe.children[0].getWorldPosition(new THREE.Vector3());
  assert.ok(stripeAfter.y > stripeBefore.y + 0.35, 'hood racing stripe must lift with hood');

  // 3) G-Class rubbing strip & Monster V8 blower are bound to doors & hood respectively
  rig.applyDesign({ ...DEFAULT_DESIGN, body: 'gclass' });
  rig.applyPose({ ...closed, doors: 1 });
  rig.root.updateMatrixWorld(true);
  const gDoorTrim = rig.root.getObjectByName('gclass-front-door-trim--1')!;
  assert.equal(gDoorTrim.visible, true);
  assert.equal(gDoorTrim.parent?.name, 'left-door-hinge');

  rig.applyDesign({ ...DEFAULT_DESIGN, body: 'monster' });
  rig.applyPose(closed);
  rig.root.updateMatrixWorld(true);
  const blower = rig.root.getObjectByName('monster-hood-blower')!;
  assert.equal(blower.visible, true);
  assert.equal(blower.parent?.name, 'hood-hinge');

  // 4) Paint finish switches cleanly between metallic, pearl, and matte
  assert.equal(rig.setPaintFinish('pearl'), 'pearl');
  assert.equal(rig.inspect().paintFinish, 'pearl');
  assert.equal(rig.setPaintFinish('matte'), 'matte');
  assert.equal(rig.inspect().paintFinish, 'matte');
});
