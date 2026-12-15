import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESET_TRACKS,
  TRACK_GRID_SIZE,
  analyzeTrackTopology,
  cellToWorld,
  constrainToCustomTrack,
  createEmptyCells,
  findTrackPoint,
  normalizeTrack,
  sampleCustomTrack,
  validateTrackCells,
  type TileKind,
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

test('analyzeTrackTopology detects corners, chevron boards, and automatic start heading', () => {
  const preset = PRESET_TRACKS[0];
  const topo = analyzeTrackTopology(preset.cells);
  const corners = topo.tiles.filter((t) => t.isCorner);
  assert.ok(corners.length >= 2, 'preset loop should have corner tiles');
  for (const corner of corners) {
    assert.equal(corner.chevronSides.length, 2, 'each L-corner should emit 2 outer chevron walls');
  }
  assert.equal(topo.startHeading, -Math.PI / 2);

  // Northbound-only track should automatically aim vehicle north (heading = 0)
  const northCells: TileKind[] = Array.from({ length: TRACK_GRID_SIZE * TRACK_GRID_SIZE }, () => 'empty');
  northCells[4 * TRACK_GRID_SIZE + 2] = 'start';
  northCells[3 * TRACK_GRID_SIZE + 2] = 'flat';
  northCells[2 * TRACK_GRID_SIZE + 2] = 'finish';
  assert.equal(analyzeTrackTopology(northCells).startHeading, 0);
});

test('constrainToCustomTrack keeps vehicles inside guardrails while preserving glancing wall-slide speed', () => {
  const cells = createEmptyCells(); // row 4, cols 1..4 horizontal strip
  const [cx, cz] = cellToWorld(4, 2);

  // Pushing north into closed guardrail clamps Z cleanly inside margin and preserves glancing speed
  const scraped = constrainToCustomTrack(cells, cx, cz - 5.8, -Math.PI / 2, 10);
  assert.equal(scraped.hitGuardrail, true);
  assert.ok(scraped.z >= cz - 6 + 1.6, 'clamped inside north guardrail');
  assert.ok(scraped.speed > 7.5, 'glancing scrape slides smoothly instead of dead-stopping');

  // Driving freely inside lane center does not trigger guardrail hit
  const free = constrainToCustomTrack(cells, cx, cz, -Math.PI / 2, 10);
  assert.equal(free.hitGuardrail, false);
  assert.equal(free.speed, 10);
});
