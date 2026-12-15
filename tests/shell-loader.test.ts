import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  GLB_SHELL_NODES,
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
