import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  GLB_MATERIAL_SLOTS,
  GLB_SHELL_NODES,
  bindGlbShellMaterials,
  mapGlbShellNodes,
} from '../src/vehicle-shell-loader.ts';

test('mapGlbShellNodes binds all standard Blender shell slots and reports missing slots accurately', () => {
  const root = new THREE.Group();
  for (const nodeName of Object.values(GLB_SHELL_NODES)) {
    const child = new THREE.Group();
    child.name = nodeName;
    root.add(child);
  }
  const complete = mapGlbShellNodes(root);
  assert.equal(complete.isComplete, true);
  assert.deepEqual(complete.missing, []);
  assert.equal(complete.nodes.hood?.name, 'HOOD');
  assert.equal(complete.nodes.trunk?.name, 'TRUNK');

  const partialRoot = new THREE.Group();
  const bodyOnly = new THREE.Group();
  bodyOnly.name = 'shell_body'; // case-insensitive match
  partialRoot.add(bodyOnly);
  const partial = mapGlbShellNodes(partialRoot);
  assert.equal(partial.isComplete, false);
  assert.equal(partial.nodes.body, bodyOnly);
  assert.ok(partial.missing.includes('hood'));
  assert.ok(partial.missing.includes('doorFL'));
});

test('bindGlbShellMaterials maps semantic MAT_* slots to live PBR materials and disables glass castShadow', () => {
  const root = new THREE.Group();
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: GLB_MATERIAL_SLOTS.paint + '_Body' }));
  const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: GLB_MATERIAL_SLOTS.glass }));
  const lampMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: GLB_MATERIAL_SLOTS.headlamp + '.001' }));
  root.add(bodyMesh, glassMesh, lampMesh);

  const livePaint = new THREE.MeshPhysicalMaterial({ color: '#ff0000' });
  const liveGlass = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.5 });
  const liveLamp = new THREE.MeshStandardMaterial({ emissive: '#ffffff' });
  const dummy = new THREE.MeshStandardMaterial();

  const bound = bindGlbShellMaterials(root, {
    paint: livePaint,
    glass: liveGlass,
    trimBlack: dummy,
    chrome: dummy,
    headlamp: liveLamp,
    taillamp: dummy,
    drl: dummy,
  });

  assert.equal(bound, 3);
  assert.equal(bodyMesh.material, livePaint);
  assert.equal(bodyMesh.castShadow, true);
  assert.equal(glassMesh.material, liveGlass);
  assert.equal(glassMesh.castShadow, false);
  assert.equal(lampMesh.material, liveLamp);
});
