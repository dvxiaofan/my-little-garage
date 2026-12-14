import type { GroundSample, GroundSurface } from './proving-ground.ts';

export const TRACK_GRID_SIZE = 6;
export const TRACK_CELL_SIZE = 12;
export const TRACK_WORLD_SIZE = TRACK_GRID_SIZE * TRACK_CELL_SIZE; // 72m x 72m
export const TRACK_HALF = TRACK_WORLD_SIZE / 2; // 36m
export const MAX_SAVED_TRACKS = 8;

export const TILE_TYPES = [
  { id: 'empty', label: '草地', short: '空', color: '#b4c592' },
  { id: 'start', label: '起点', short: '起', color: '#3b543b' },
  { id: 'flat', label: '平路', short: '平', color: '#9ca098' },
  { id: 'hump', label: '驼峰', short: '坡', color: '#d4a36a' },
  { id: 'wave', label: '波浪', short: '浪', color: '#c4ae7c' },
  { id: 'water', label: '水池', short: '水', color: '#53aeb8' },
  { id: 'jump', label: '跳台', short: '飞', color: '#e3834b' },
  { id: 'finish', label: '终点', short: '终', color: '#cc4b37' },
] as const;

export type TileKind = typeof TILE_TYPES[number]['id'];

export interface SavedTrack {
  id: string;
  name: string;
  cells: TileKind[]; // length 36 (row-major 6x6)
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
    const rise = Math.max(0, Math.min(1, (lx + 0.45) / 0.72));
    const drop = lx > 0.3 ? Math.max(0, 1 - (lx - 0.3) / 0.18) : 1;
    height = 1.25 * rise * drop * Math.cos(Math.min(0.5, Math.abs(lz)) * Math.PI);
    surface = 'ramp';
  }

  return { height, surface, zone: 'ring', waterDepth };
}
