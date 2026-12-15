import {
  TILE_TYPES,
  TRACK_GRID_SIZE,
  TRACK_HALF,
  TRACK_WORLD_SIZE,
  isTrackRoad,
  type SavedTrack,
} from './track-data.ts';
import type { OffroadMapId } from './maps.ts';

export interface MinimapState {
  x: number;
  z: number;
  heading: number;
  customTrack: SavedTrack | null;
  offroadMap: OffroadMapId;
  beacon: [number, number] | null;
}

const TILE_COLOR_MAP = Object.fromEntries(TILE_TYPES.map((t) => [t.id, t.color])) as Record<string, string>;

const MAP_LANDMARKS: Record<OffroadMapId, Array<{ x: number; z: number; color: string; label: string }>> = {
  forest: [
    { x: 0, z: -24, color: '#a87d4e', label: '独木桥' },
    { x: 24, z: 4, color: '#3996a8', label: '泥潭' },
    { x: -24, z: 12, color: '#7ea862', label: '林坡' },
  ],
  canyon: [
    { x: 0, z: -26, color: '#d4784d', label: '红岩坡' },
    { x: 22, z: -4, color: '#c45b38', label: '峡谷' },
    { x: -22, z: 16, color: '#e2a362', label: '石台' },
  ],
  snow: [
    { x: 0, z: -24, color: '#8ad4ea', label: '冰湖' },
    { x: 24, z: 10, color: '#d8e9f5', label: '雪岭' },
    { x: -24, z: -8, color: '#a9c9e2', label: '盘山' },
  ],
  proving4x4: [
    { x: 0, z: -22, color: '#f0b840', label: '跷跷板' },
    { x: 24, z: 0, color: '#3ca3b5', label: '涉水' },
    { x: -24, z: 0, color: '#d9723c', label: '驼峰' },
  ],
};

/** Lightweight 2D Canvas live minimap for custom tracks and 4 offroad worlds. */
export class DriveMinimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly size = 152;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    this.ctx = canvas.getContext('2d');
  }

  render(state: MinimapState): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const S = this.size;
    const pad = 12;
    const inner = S - pad * 2;

    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(13, 18, 22, 0.78)';
    ctx.fillRect(0, 0, S, S);

    if (state.customTrack) {
      const cells = state.customTrack.cells;
      const cellPx = inner / TRACK_GRID_SIZE;

      // Draw paved cells
      for (let r = 0; r < TRACK_GRID_SIZE; r++) {
        for (let c = 0; c < TRACK_GRID_SIZE; c++) {
          const kind = cells[r * TRACK_GRID_SIZE + c];
          if (kind === 'empty') continue;
          const x0 = pad + c * cellPx;
          const y0 = pad + r * cellPx;
          ctx.fillStyle = TILE_COLOR_MAP[kind] || '#6b737a';
          ctx.fillRect(x0 + 1, y0 + 1, cellPx - 2, cellPx - 2);

          // Highlight outer guardrail edges clearly in bright white
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 2;
          if (!isTrackRoad(cells, r - 1, c)) {
            ctx.beginPath(); ctx.moveTo(x0, y0 + 1); ctx.lineTo(x0 + cellPx, y0 + 1); ctx.stroke();
          }
          if (!isTrackRoad(cells, r + 1, c)) {
            ctx.beginPath(); ctx.moveTo(x0, y0 + cellPx - 1); ctx.lineTo(x0 + cellPx, y0 + cellPx - 1); ctx.stroke();
          }
          if (!isTrackRoad(cells, r, c - 1)) {
            ctx.beginPath(); ctx.moveTo(x0 + 1, y0); ctx.lineTo(x0 + 1, y0 + cellPx); ctx.stroke();
          }
          if (!isTrackRoad(cells, r, c + 1)) {
            ctx.beginPath(); ctx.moveTo(x0 + cellPx - 1, y0); ctx.lineTo(x0 + cellPx - 1, y0 + cellPx); ctx.stroke();
          }
        }
      }

      this.drawVehicle(
        ctx,
        pad + ((state.x + TRACK_HALF) / TRACK_WORLD_SIZE) * inner,
        pad + ((state.z + TRACK_HALF) / TRACK_WORLD_SIZE) * inner,
        state.heading,
      );
    } else {
      // 120x120 offroad world minimap
      const worldHalf = 56;
      const worldSpan = worldHalf * 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const g = pad + (inner * i) / 4;
        ctx.beginPath(); ctx.moveTo(g, pad); ctx.lineTo(g, S - pad); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pad, g); ctx.lineTo(S - pad, g); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.strokeRect(pad, pad, inner, inner);

      // Center origin marker
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, 3, 0, Math.PI * 2);
      ctx.fill();

      // Map landmarks
      const landmarks = MAP_LANDMARKS[state.offroadMap] ?? [];
      ctx.font = '600 9px sans-serif';
      ctx.textAlign = 'center';
      for (const lm of landmarks) {
        const lx = pad + ((lm.x + worldHalf) / worldSpan) * inner;
        const ly = pad + ((lm.z + worldHalf) / worldSpan) * inner;
        ctx.fillStyle = lm.color;
        ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(240,244,248,0.82)';
        ctx.fillText(lm.label, lx, ly - 7);
      }

      if (state.beacon) {
        const bx = pad + ((state.beacon[0] + worldHalf) / worldSpan) * inner;
        const by = pad + ((state.beacon[1] + worldHalf) / worldSpan) * inner;
        ctx.strokeStyle = '#ffcf56';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(bx, by, 6, 0, Math.PI * 2); ctx.stroke();
      }

      this.drawVehicle(
        ctx,
        Math.max(pad + 4, Math.min(S - pad - 4, pad + ((state.x + worldHalf) / worldSpan) * inner)),
        Math.max(pad + 4, Math.min(S - pad - 4, pad + ((state.z + worldHalf) / worldSpan) * inner)),
        state.heading,
      );
    }
  }

  private drawVehicle(ctx: CanvasRenderingContext2D, px: number, py: number, heading: number): void {
    // Forward direction in world: (-sin(heading), -cos(heading)); on 2D minimap +X right, +Z down
    const angle = Math.atan2(-Math.cos(heading), -Math.sin(heading));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = '#f5a638';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
