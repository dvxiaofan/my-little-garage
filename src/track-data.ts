import type { GroundSample, GroundSurface } from './proving-ground.ts';

export const TRACK_GRID_SIZE = 6;
export const TRACK_CELL_SIZE = 12;
export const TRACK_WORLD_SIZE = TRACK_GRID_SIZE * TRACK_CELL_SIZE; // 72m x 72m
export const TRACK_HALF = TRACK_WORLD_SIZE / 2; // 36m
export const MAX_SAVED_TRACKS = 8;

export const TILE_TYPES = [
  { id: 'empty', label: '草地', short: '空', color: '#5c7549' },
  { id: 'start', label: '起点', short: '起', color: '#2e6b46' },
  { id: 'flat', label: '平路', short: '平', color: '#6b737a' },
  { id: 'hump', label: '驼峰', short: '坡', color: '#cf8c4a' },
  { id: 'wave', label: '波浪', short: '浪', color: '#b89b5e' },
  { id: 'water', label: '水池', short: '水', color: '#3996a8' },
  { id: 'jump', label: '跳台', short: '飞', color: '#de6c35' },
  { id: 'finish', label: '终点', short: '终', color: '#cc3f33' },
] as const;

export type TileKind = typeof TILE_TYPES[number]['id'];
export type CardinalDir = 'N' | 'S' | 'W' | 'E';

export interface SavedTrack {
  id: string;
  name: string;
  cells: TileKind[]; // length 36 (row-major 6x6)
}

export interface TrackCellTopology {
  row: number;
  col: number;
  kind: TileKind;
  openN: boolean;
  openS: boolean;
  openW: boolean;
  openE: boolean;
  openCount: number;
  isCorner: boolean;
  /** Outward closed sides on a corner where chevron turn boards should be placed. */
  chevronSides: Array<{ dir: CardinalDir; turn: 'left' | 'right' }>;
  /** Preferred along-road angle (0 = +X, PI/2 = +Z, -PI/2 = -Z, PI = -X). */
  flowAngle: number;
}

export interface TrackTopology {
  tiles: TrackCellTopology[];
  /** Recommended vehicle heading at start tile (0 = -Z, -PI/2 = +X, PI/2 = -X, PI = +Z). */
  startHeading: number;
}

export interface TrackConstraintResult {
  x: number;
  z: number;
  speed: number;
  hitGuardrail: boolean;
}

export const PRESET_TRACKS: readonly SavedTrack[] = [
  {
    id: 'preset-gentle',
    name: '入门小起伏',
    cells: [
      'empty', 'empty', 'empty', 'empty', 'empty', 'empty',
      'empty', 'flat',  'wave',  'hump',  'flat',  'empty',
      'empty', 'flat',  'empty', 'empty', 'water', 'empty',
      'empty', 'flat',  'empty', 'empty', 'flat',  'empty',
      'empty', 'start', 'flat',  'flat',  'finish','empty',
      'empty', 'empty', 'empty', 'empty', 'empty', 'empty',
    ],
  },
  {
    id: 'preset-jump',
    name: '父子飞跃大冒险',
    cells: [
      'empty', 'flat',  'hump',  'flat',  'wave',  'empty',
      'empty', 'jump',  'empty', 'empty', 'flat',  'empty',
      'empty', 'flat',  'empty', 'empty', 'water', 'empty',
      'empty', 'water', 'empty', 'empty', 'hump',  'empty',
      'empty', 'start', 'flat',  'jump',  'finish','empty',
      'empty', 'empty', 'empty', 'empty', 'empty', 'empty',
    ],
  },
];

const VALID_TILES = new Set<string>(TILE_TYPES.map((t) => t.id));

export function createEmptyCells(): TileKind[] {
  const cells: TileKind[] = Array.from({ length: TRACK_GRID_SIZE * TRACK_GRID_SIZE }, () => 'empty');
  cells[4 * TRACK_GRID_SIZE + 1] = 'start';
  cells[4 * TRACK_GRID_SIZE + 2] = 'flat';
  cells[4 * TRACK_GRID_SIZE + 3] = 'hump';
  cells[4 * TRACK_GRID_SIZE + 4] = 'finish';
  return cells;
}

export function normalizeTrackName(value: unknown): string {
  if (typeof value !== 'string') return '我的赛道';
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 12).join('') || '我的赛道';
}

export function normalizeTrack(value: unknown): SavedTrack | null {
  if (!value || typeof value !== 'object') return null;
  const src = value as Record<string, unknown>;
  if (typeof src.id !== 'string' || !/^[\w-]{1,80}$/.test(src.id)) return null;
  if (!Array.isArray(src.cells) || src.cells.length !== TRACK_GRID_SIZE * TRACK_GRID_SIZE) return null;
  const cells: TileKind[] = [];
  for (const raw of src.cells) {
    if (typeof raw !== 'string' || !VALID_TILES.has(raw)) return null;
    cells.push(raw as TileKind);
  }
  return { id: src.id, name: normalizeTrackName(src.name), cells };
}

export function validateTrackCells(cells: readonly TileKind[]): { ok: boolean; reason: string } {
  const starts = cells.filter((c) => c === 'start').length;
  const built = cells.filter((c) => c !== 'empty').length;
  if (starts !== 1) return { ok: false, reason: '请放置 1 个「起点」积木' };
  if (built < 3) return { ok: false, reason: '至少摆 3 块积木就能开车上去试跑' };
  return { ok: true, reason: '赛道准备好啦！' };
}

export function cellToWorld(row: number, col: number): [number, number] {
  return [
    -TRACK_HALF + (col + 0.5) * TRACK_CELL_SIZE,
    -TRACK_HALF + (row + 0.5) * TRACK_CELL_SIZE,
  ];
}

export function findTrackPoint(cells: readonly TileKind[], kind: 'start' | 'finish'): [number, number] | null {
  const idx = cells.indexOf(kind);
  if (idx === -1) return null;
  const row = Math.floor(idx / TRACK_GRID_SIZE);
  const col = idx % TRACK_GRID_SIZE;
  return cellToWorld(row, col);
}

export function isTrackRoad(cells: readonly TileKind[], row: number, col: number): boolean {
  if (row < 0 || row >= TRACK_GRID_SIZE || col < 0 || col >= TRACK_GRID_SIZE) return false;
  return (cells[row * TRACK_GRID_SIZE + col] ?? 'empty') !== 'empty';
}

/** Analyzes 4-neighbor connectivity, corner chevron placement, and automatic start heading. */
export function analyzeTrackTopology(cells: readonly TileKind[]): TrackTopology {
  const tiles: TrackCellTopology[] = [];
  let startHeading = -Math.PI / 2;

  for (let row = 0; row < TRACK_GRID_SIZE; row++) {
    for (let col = 0; col < TRACK_GRID_SIZE; col++) {
      const kind = cells[row * TRACK_GRID_SIZE + col] ?? 'empty';
      if (kind === 'empty') continue;

      const openN = isTrackRoad(cells, row - 1, col);
      const openS = isTrackRoad(cells, row + 1, col);
      const openW = isTrackRoad(cells, row, col - 1);
      const openE = isTrackRoad(cells, row, col + 1);
      const openCount = Number(openN) + Number(openS) + Number(openW) + Number(openE);
      const isCorner = openCount === 2 && (openN || openS) && (openW || openE);

      const chevronSides: Array<{ dir: CardinalDir; turn: 'left' | 'right' }> = [];
      if (isCorner) {
        // Place outer-wall chevron signs facing oncoming cars from both arms of the L-turn
        if (openS && openE) {
          chevronSides.push({ dir: 'N', turn: 'right' }, { dir: 'W', turn: 'left' });
        } else if (openS && openW) {
          chevronSides.push({ dir: 'N', turn: 'left' }, { dir: 'E', turn: 'right' });
        } else if (openN && openE) {
          chevronSides.push({ dir: 'S', turn: 'left' }, { dir: 'W', turn: 'right' });
        } else if (openN && openW) {
          chevronSides.push({ dir: 'S', turn: 'right' }, { dir: 'E', turn: 'left' });
        }
      }

      // Compute along-road flow angle for directional ramps
      const hasVertical = openN || openS;
      const hasHorizontal = openW || openE;
      let flowAngle = 0; // +X default
      if (hasVertical && !hasHorizontal) {
        flowAngle = openN && !openS ? -Math.PI / 2 : Math.PI / 2;
      } else if (openW && !openE && !hasVertical) {
        flowAngle = Math.PI;
      }

      if (kind === 'start') {
        // DrivePhysics heading: 0 = -Z (North), -PI/2 = +X (East), PI/2 = -X (West), PI = +Z (South)
        // Prefer East/North/West/South order matching intuitive left-to-right or upward loops
        if (openE) startHeading = -Math.PI / 2;
        else if (openN) startHeading = 0;
        else if (openW) startHeading = Math.PI / 2;
        else if (openS) startHeading = Math.PI;
      }

      tiles.push({
        row,
        col,
        kind,
        openN,
        openS,
        openW,
        openE,
        openCount,
        isCorner,
        chevronSides,
        flowAngle,
      });
    }
  }

  return { tiles, startHeading };
}

/**
 * Keeps the vehicle cleanly inside paved road tiles with smooth guardrail sliding
 * so players feel real physical barriers instead of hitting invisible walls or wandering into grass.
 */
export function constrainToCustomTrack(
  cells: readonly TileKind[],
  x: number,
  z: number,
  heading: number,
  speed: number,
  margin = 1.65,
): TrackConstraintResult {
  const halfCell = TRACK_CELL_SIZE / 2;
  let col = Math.floor((x + TRACK_HALF) / TRACK_CELL_SIZE);
  let row = Math.floor((z + TRACK_HALF) / TRACK_CELL_SIZE);
  let outX = x;
  let outZ = z;
  let outSpeed = speed;
  let hitGuardrail = false;

  // If the car somehow lies on an empty/out-of-bounds cell, gently snap to nearest road tile
  if (!isTrackRoad(cells, row, col)) {
    let bestDist = Infinity;
    let bestRow = -1;
    let bestCol = -1;
    for (let r = 0; r < TRACK_GRID_SIZE; r++) {
      for (let c = 0; c < TRACK_GRID_SIZE; c++) {
        if (!isTrackRoad(cells, r, c)) continue;
        const [cx, cz] = cellToWorld(r, c);
        const d = Math.hypot(cx - x, cz - z);
        if (d < bestDist) {
          bestDist = d;
          bestRow = r;
          bestCol = c;
        }
      }
    }
    if (bestRow < 0) return { x, z, speed, hitGuardrail: false };
    row = bestRow;
    col = bestCol;
    hitGuardrail = true;
  }

  const [cx, cz] = cellToWorld(row, col);
  const openN = isTrackRoad(cells, row - 1, col);
  const openS = isTrackRoad(cells, row + 1, col);
  const openW = isTrackRoad(cells, row, col - 1);
  const openE = isTrackRoad(cells, row, col + 1);

  const minX = openW ? cx - halfCell - 0.5 : cx - halfCell + margin;
  const maxX = openE ? cx + halfCell + 0.5 : cx + halfCell - margin;
  const minZ = openN ? cz - halfCell - 0.5 : cz - halfCell + margin;
  const maxZ = openS ? cz + halfCell + 0.5 : cz + halfCell - margin;

  let nx = 0;
  let nz = 0;
  if (outX < minX) { outX = minX; nx = 1; hitGuardrail = true; }
  else if (outX > maxX) { outX = maxX; nx = -1; hitGuardrail = true; }
  if (outZ < minZ) { outZ = minZ; nz = 1; hitGuardrail = true; }
  else if (outZ > maxZ) { outZ = maxZ; nz = -1; hitGuardrail = true; }

  // Also guard inner corner posts (diagonal empty cell when two adjacent edges are open)
  const cornerCheck = [
    { cond: openN && openE && !isTrackRoad(cells, row - 1, col + 1), px: cx + halfCell, pz: cz - halfCell },
    { cond: openN && openW && !isTrackRoad(cells, row - 1, col - 1), px: cx - halfCell, pz: cz - halfCell },
    { cond: openS && openE && !isTrackRoad(cells, row + 1, col + 1), px: cx + halfCell, pz: cz + halfCell },
    { cond: openS && openW && !isTrackRoad(cells, row + 1, col - 1), px: cx - halfCell, pz: cz + halfCell },
  ];
  for (const corner of cornerCheck) {
    if (!corner.cond) continue;
    const dx = outX - corner.px;
    const dz = outZ - corner.pz;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001 && dist < margin) {
      outX = corner.px + (dx / dist) * margin;
      outZ = corner.pz + (dz / dist) * margin;
      nx = dx / dist;
      nz = dz / dist;
      hitGuardrail = true;
    }
  }

  if (hitGuardrail && Math.abs(outSpeed) > 0.2) {
    // Wall-slide damping: glancing scrape retains most speed; head-on hit scrubs speed cleanly
    const fwdX = -Math.sin(heading) * Math.sign(outSpeed);
    const fwdZ = -Math.cos(heading) * Math.sign(outSpeed);
    const nLen = Math.hypot(nx, nz) || 1;
    const impact = Math.max(0, -(fwdX * (nx / nLen) + fwdZ * (nz / nLen)));
    const keepRatio = Math.max(0.28, 0.92 - impact * 0.64);
    outSpeed *= keepRatio;
  }

  return { x: outX, z: outZ, speed: outSpeed, hitGuardrail };
}

/** Smoothly samples height & surface of a 6x6 modular block track at world (x, z). */
export function sampleCustomTrack(cells: readonly TileKind[], x: number, z: number): GroundSample {
  const fx = (x + TRACK_HALF) / TRACK_CELL_SIZE;
  const fz = (z + TRACK_HALF) / TRACK_CELL_SIZE;
  const col = Math.floor(fx);
  const row = Math.floor(fz);

  if (col < 0 || col >= TRACK_GRID_SIZE || row < 0 || row >= TRACK_GRID_SIZE) {
    return { height: 0, surface: 'dirt', zone: 'ring', waterDepth: 0 };
  }

  const kind = cells[row * TRACK_GRID_SIZE + col] ?? 'empty';
  const lx = fx - col - 0.5;
  const lz = fz - row - 0.5;
  const edgeFade =
    Math.cos(Math.min(0.5, Math.abs(lx)) * Math.PI) *
    Math.cos(Math.min(0.5, Math.abs(lz)) * Math.PI);

  let height = 0;
  let surface: GroundSurface = kind === 'empty' ? 'dirt' : 'asphalt';
  let waterDepth = 0;

  if (kind === 'hump') {
    height = 1.55 * edgeFade;
    surface = 'ramp';
  } else if (kind === 'wave') {
    height = (0.38 * Math.sin(lx * Math.PI * 3) * Math.cos(lz * Math.PI * 2) + 0.14) * edgeFade;
    surface = 'dirt';
  } else if (kind === 'water') {
    height = -0.45 * edgeFade;
    surface = 'water';
    waterDepth = height < -0.14 ? -0.14 - height : 0;
  } else if (kind === 'jump') {
    const openN = isTrackRoad(cells, row - 1, col);
    const openS = isTrackRoad(cells, row + 1, col);
    const openW = isTrackRoad(cells, row, col - 1);
    const openE = isTrackRoad(cells, row, col + 1);
    const verticalOnly = (openN || openS) && !openW && !openE;
    const along = verticalOnly ? (openN && !openS ? -lz : lz) : lx;
    const across = verticalOnly ? lx : lz;
    const rise = Math.max(0, Math.min(1, (along + 0.45) / 0.72));
    const drop = along > 0.3 ? Math.max(0, 1 - (along - 0.3) / 0.18) : 1;
    height = 1.25 * rise * drop * Math.cos(Math.min(0.5, Math.abs(across)) * Math.PI);
    surface = 'ramp';
  }

  return { height, surface, zone: 'ring', waterDepth };
}
