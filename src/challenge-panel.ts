import { MISSIONS, type MissionId } from './missions.ts';
import {
  PRESET_TRACKS,
  TILE_TYPES,
  TRACK_GRID_SIZE,
  createEmptyCells,
  normalizeTrackName,
  validateTrackCells,
  type SavedTrack,
  type TileKind,
} from './track-builder.ts';
import type { CloudStore } from './cloud-store.ts';
import { icon } from './icons.ts';

export function challengeMarkup(): string {
  const brushes = TILE_TYPES.map((tile) =>
    '<button type="button" class="brush-btn" data-brush="' + tile.id + '" aria-pressed="' + (tile.id === 'hump') + '" style="--tile-color:' + tile.color + '"><span class="brush-dot"></span><span>' + tile.label + '</span></button>',
  ).join('');

  const presets = PRESET_TRACKS.map((preset) =>
    '<button type="button" class="preset-track-btn" data-preset-track="' + preset.id + '">' + preset.name + '</button>',
  ).join('');

  return [
    '<div class="panel-heading"><h2>试车挑战与搭赛道' + icon('flag') + '</h2><p>挑战 6 个小任务，或拼出自己的 3D 积木赛道！</p></div>',
    '<section class="build-section"><h3 class="section-title">趣味任务 <span id="badge-progress">0 / ' + MISSIONS.length + '</span></h3>',
    '<div id="mission-list" class="mission-list"></div></section>',
    '<section class="build-section"><h3 class="section-title">积木赛道编辑器 <button type="button" id="preview-track-btn" class="inline-chip-btn" aria-pressed="false">3D 预览</button></h3>',
    '<div class="preset-row">' + presets + '</div>',
    '<div class="brush-bar" role="group" aria-label="选择赛道积木">' + brushes + '</div>',
    '<div id="track-grid" class="track-grid" role="grid" aria-label="6x6 积木赛道画板"></div>',
    '<p id="track-status" class="road-hint">点格子摆放积木，然后开上自己搭的路！</p>',
    '<div class="track-name-row"><input id="track-name" class="plate-input" type="text" maxlength="12" value="我的探险赛道" placeholder="给赛道起个名" autocomplete="off"><button type="button" id="save-track-btn" class="mini-feature-btn">' + icon('save') + '<span>存赛道</span></button></div>',
    '<button type="button" id="run-track-btn" class="free-drive-button" style="min-height:60px;margin-top:8px"><span class="free-drive-icon">' + icon('road') + '</span><span class="button-copy"><strong>去跑这条路</strong><small>生成 3D 赛道立刻开跑</small></span><span class="spring-arrow">' + icon('arrow') + '</span></button>',
    '<div id="saved-tracks-list" class="saved-tracks-list"></div></section>',
  ].join('');
}

interface ChallengePanelOptions {
  root: HTMLElement;
  store: CloudStore;
  ready: () => boolean;
  onStartMission: (id: MissionId) => void;
  onRunTrack: (track: SavedTrack) => void;
  onPreviewTrack?: (track: SavedTrack | null) => void;
  note: (text: string) => void;
  sound: () => void;
}

export class ChallengePanel {
  private readonly root: HTMLElement;
  private readonly store: CloudStore;
  private readonly options: ChallengePanelOptions;
  private readonly unsubscribe: () => void;
  private cells: TileKind[] = createEmptyCells();
  private brush: TileKind = 'hump';
  private activeMissionId: MissionId | null = null;
  private previewing = false;

  constructor(options: ChallengePanelOptions) {
    this.root = options.root;
    this.store = options.store;
    this.options = options;

    this.root.querySelectorAll<HTMLButtonElement>('[data-brush]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.brush = btn.dataset.brush as TileKind;
        this.root.querySelectorAll<HTMLButtonElement>('[data-brush]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        this.options.sound();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = PRESET_TRACKS.find((p) => p.id === btn.dataset.presetTrack);
        if (!preset) return;
        this.cells = [...preset.cells];
        const nameInput = this.root.querySelector<HTMLInputElement>('#track-name');
        if (nameInput) nameInput.value = preset.name;
        this.renderGrid();
        this.options.sound();
        this.options.note('已载入示例赛道「' + preset.name + '」，点「去跑这条路」就能开上去！');
      });
    });

    this.root.querySelector('#save-track-btn')!.addEventListener('click', () => {
      const check = validateTrackCells(this.cells);
      if (!check.ok) {
        this.options.note(check.reason);
        return;
      }
      const nameInput = this.root.querySelector<HTMLInputElement>('#track-name')!;
      const name = normalizeTrackName(nameInput.value);
      nameInput.value = name;
      const res = this.store.saveTrack({ name, cells: [...this.cells] });
      if (res === 'full') {
        this.options.note('赛道已经存满 8 条啦，先删掉一条再存新赛道吧。');
        return;
      }
      this.options.sound();
      this.renderSavedTracks();
      this.options.note('赛道「' + name + '」已存进家庭车库，换设备也能一起跑！');
    });

    this.root.querySelector('#preview-track-btn')?.addEventListener('click', () => {
      if (!this.options.ready()) return;
      this.setPreviewing(!this.previewing);
      this.options.sound();
      this.options.note(this.previewing ? '已开启 3D 俯视赛道预览！点格子时护栏、红白路缘和弯道箭牌会实时生成。' : '已返回展厅看车。');
    });

    this.root.querySelector('#run-track-btn')!.addEventListener('click', () => {
      if (!this.options.ready()) return;
      const check = validateTrackCells(this.cells);
      if (!check.ok) {
        this.options.note(check.reason);
        return;
      }
      this.setPreviewing(false, false);
      const nameInput = this.root.querySelector<HTMLInputElement>('#track-name')!;
      this.options.onRunTrack({
        id: 'draft-track',
        name: normalizeTrackName(nameInput.value),
        cells: [...this.cells],
      });
    });

    this.unsubscribe = this.store.subscribe(() => {
      this.renderMissions();
      this.renderSavedTracks();
    });

    this.renderMissions();
    this.renderGrid();
    this.renderSavedTracks();
  }

  setActiveMission(id: MissionId | null): void {
    this.activeMissionId = id;
    this.renderMissions();
  }

  setPreviewing(active: boolean, emit = true): void {
    this.previewing = active;
    const btn = this.root.querySelector<HTMLButtonElement>('#preview-track-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(active));
      btn.textContent = active ? '退出预览' : '3D 预览';
    }
    if (!emit) return;
    if (active) {
      const nameInput = this.root.querySelector<HTMLInputElement>('#track-name');
      this.options.onPreviewTrack?.({
        id: 'preview-track',
        name: normalizeTrackName(nameInput?.value),
        cells: [...this.cells],
      });
    } else {
      this.options.onPreviewTrack?.(null);
    }
  }

  renderMissions(): void {
    const earned = new Set(this.store.badges);
    const list = this.root.querySelector<HTMLElement>('#mission-list')!;
    const prog = this.root.querySelector<HTMLElement>('#badge-progress');
    if (prog) prog.textContent = earned.size + ' / ' + MISSIONS.length;
    list.replaceChildren();

    for (const m of MISSIONS) {
      const done = earned.has(m.id);
      const active = this.activeMissionId === m.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mission-card' + (done ? ' is-done' : '') + (active ? ' is-active' : '');
      btn.dataset.missionId = m.id;
      btn.innerHTML =
        '<div class="mission-card-head"><strong>' + m.title + '</strong><span class="mission-badge">' +
        (done ? '★ ' + m.badge : '去挑战 →') + '</span></div>' +
        '<small>' + m.description + '</small>';
      btn.addEventListener('click', () => {
        if (!this.options.ready()) return;
        this.options.onStartMission(m.id);
      });
      list.append(btn);
    }
  }

  private renderGrid(): void {
    const grid = this.root.querySelector<HTMLElement>('#track-grid')!;
    grid.replaceChildren();
    this.cells.forEach((kind, idx) => {
      const tile = TILE_TYPES.find((t) => t.id === kind) ?? TILE_TYPES[0];
      const cellBtn = document.createElement('button');
      cellBtn.type = 'button';
      cellBtn.className = 'track-cell';
      cellBtn.dataset.cellIndex = String(idx);
      cellBtn.dataset.tileKind = kind;
      cellBtn.style.setProperty('--tile-color', tile.color);
      cellBtn.textContent = kind === 'empty' ? '' : tile.short;
      cellBtn.title = '第 ' + (Math.floor(idx / TRACK_GRID_SIZE) + 1) + ' 行第 ' + ((idx % TRACK_GRID_SIZE) + 1) + ' 列：' + tile.label;
      cellBtn.addEventListener('click', () => {
        if (this.brush === 'start') {
          this.cells = this.cells.map((c) => (c === 'start' ? 'empty' : c));
        } else if (this.brush === 'finish') {
          this.cells = this.cells.map((c) => (c === 'finish' ? 'empty' : c));
        }
        this.cells[idx] = this.cells[idx] === this.brush ? 'empty' : this.brush;
        this.renderGrid();
        this.options.sound();
      });
      grid.append(cellBtn);
    });
    const statusEl = this.root.querySelector<HTMLElement>('#track-status');
    if (statusEl) statusEl.textContent = validateTrackCells(this.cells).reason;
    if (this.previewing) {
      const nameInput = this.root.querySelector<HTMLInputElement>('#track-name');
      this.options.onPreviewTrack?.({
        id: 'preview-track',
        name: normalizeTrackName(nameInput?.value),
        cells: [...this.cells],
      });
    }
  }

  private renderSavedTracks(): void {
    const container = this.root.querySelector<HTMLElement>('#saved-tracks-list')!;
    const tracks = this.store.tracks;
    container.replaceChildren();
    if (!tracks.length) return;
    const title = document.createElement('div');
    title.className = 'saved-tracks-title';
    title.textContent = '已保存的家庭赛道（' + tracks.length + ' / 8）';
    container.append(title);

    for (const track of tracks) {
      const row = document.createElement('div');
      row.className = 'saved-track-row';
      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.className = 'saved-track-open';
      runBtn.textContent = track.name;
      runBtn.addEventListener('click', () => {
        this.cells = [...track.cells];
        const nameInput = this.root.querySelector<HTMLInputElement>('#track-name');
        if (nameInput) nameInput.value = track.name;
        this.renderGrid();
        this.options.onRunTrack(track);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'saved-track-del';
      delBtn.setAttribute('aria-label', '删除赛道' + track.name);
      delBtn.innerHTML = icon('trash');
      delBtn.addEventListener('click', () => {
        this.store.removeTrack(track.id);
        this.renderSavedTracks();
      });
      row.append(runBtn, delBtn);
      container.append(row);
    }
  }

  dispose(): void {
    this.unsubscribe();
  }
}
