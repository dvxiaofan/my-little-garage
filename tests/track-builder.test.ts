import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESET_TRACKS,
  cellToWorld,
  createEmptyCells,
  findTrackPoint,
  normalizeTrack,
  sampleCustomTrack,
  validateTrackCells,
} from '../src/track-builder.ts';

test('preset and starter tracks pass validation and expose start/finish world coords', () => {
  for (const preset of PRESET_TRACKS) {
    assert.equal(validateTrackCells(preset.cells).ok, true);
    assert.ok(findTrackPoint(preset.cells, 'start'));
    assert.ok(findTrackPoint(preset.cells, 'finish'));
  }
  const starter = createEmptyCells();
  assert.equal(validateTrackCells(starter).ok, true);

  // Missing start fails validation
  const broken = starter.map((c) => (c === 'start' ? 'flat' : c));
  assert.equal(validateTrackCells(broken).ok, false);
});

test('sampleCustomTrack produces distinct heights for hump, water, and jump tiles', () => {
  const cells = createEmptyCells();
  cells[0] = 'hump';
  cells[1] = 'water';
  cells[2] = 'jump';

  const [hx, hz] = cellToWorld(0, 0);
  const [wx, wz] = cellToWorld(0, 1);
  const [jx, jz] = cellToWorld(0, 2);

  assert.ok(sampleCustomTrack(cells, hx, hz).height > 1.2);
  const water = sampleCustomTrack(cells, wx, wz);
  assert.equal(water.surface, 'water');
  assert.ok(water.waterDepth > 0.15);
  assert.ok(sampleCustomTrack(cells, jx + 1.5, jz).height > 0.5);
});

test('normalizeTrack validates shape and clamps names cleanly', () => {
  assert.equal(normalizeTrack({ id: 'bad/id', name: 'x', cells: createEmptyCells() }), null);
  const valid = normalizeTrack({ id: 'track-1', name: '  爸爸设计的魔鬼坡赛道超长名字  ', cells: createEmptyCells() });
  assert.ok(valid);
  assert.equal(Array.from(valid.name).length, 12);
});
