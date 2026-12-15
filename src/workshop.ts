import {
  BODIES,
  BUMPERS,
  DECALS,
  DEFAULT_DESIGN,
  ENGINES,
  HEIGHTS,
  PAINTS,
  ROOFS,
  WHEELS,
  normalizeDesign,
  normalizeName,
  normalizePlate,
  suggestName,
  type CarDesign,
  type DesignPart,
} from './customization.ts';
import { computeVehicleStats } from './vehicle-stats.ts';
import { MAX_SAVED_CARS, type RemovedCar } from './design-store.ts';
import { CloudStore } from './cloud-store.ts';
import type { Garage } from './garage.ts';
import { icon } from './icons.ts';

function wheelGlyph(kind: string): string {
  const radius = kind === 'crawler' ? 17 : kind === 'road' ? 12 : 15;
  return '<svg class="choice-drawing" viewBox="0 0 56 40" fill="none" aria-hidden="true">' +
    '<circle cx="28" cy="20" r="' + radius + '" fill="#3e4a43"/>' +
    '<circle cx="28" cy="20" r="' + (radius - 2) + '" stroke="#7a8474" stroke-width="2" stroke-dasharray="' + (kind === 'crawler' ? '5 4' : '2 2') + '"/>' +
    '<circle cx="28" cy="20" r="' + radius * 0.5 + '" fill="' + (kind === 'crawler' ? '#d7af57' : '#e4e1ce') + '"/>' +
    '<circle cx="28" cy="20" r="3" fill="#5c6a60"/></svg>';
}

function heightGlyph(index: number): string {
  const y = 14 - index * 4;
  return '<svg class="choice-drawing height-drawing" viewBox="0 0 56 36" fill="none" aria-hidden="true">' +
    '<path d="M7 32h42" stroke="#d4d7c9" stroke-linecap="round"/>' +
    '<path d="M16 ' + (y + 11) + 'V26M40 ' + (y + 11) + 'V26" stroke="#baab71" stroke-width="2"/>' +
    '<path d="M9 ' + (y + 4) + 'h6l4-4h15l5 4h8v10H9Z" fill="#bac7a9" stroke="#65765b" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<circle cx="16" cy="26" r="5" fill="#4a584e"/><circle cx="40" cy="26" r="5" fill="#4a584e"/></svg>';
}

function roofGlyph(id: string): string {
  if (id === 'lightbar') return icon('siren');
  if (id === 'spotlight') return icon('light');
  return icon(id);
}

function choices(part: DesignPart, options: readonly { id: string; label: string }[], drawing?: (id: string, index: number) => string): string {
  return options.map((option, index) => '<button class="choice-button' + (drawing ? '' : ' is-compact') + '" data-design-part="' + part + '" data-value="' + option.id +
    '" data-car-control aria-label="' + option.label + '" aria-pressed="false" disabled>' + (drawing ? drawing(option.id, index) : '') +
    '<span>' + option.label + '</span><span class="choice-check">' + icon('check') + '</span></button>').join('');
}

function statBar(id: string, label: string): string {
  return '<div class="stat-row"><span class="stat-name">' + label + '</span><div class="stat-cells" id="' + id + '" aria-label="' + label + '"><span></span><span></span><span></span><span></span><span></span></div></div>';
}

export function workshopMarkup(): string {
  return [
    '<div class="panel-heading build-heading"><h2>造一辆你的车' + icon('wrench') + '</h2><p>改装会真实影响速度、爬坡和涉水能力！</p></div>',
    '<section class="stats-card" aria-label="小车能力">',
    statBar('stat-speed', '速度'),
    statBar('stat-climb', '爬坡'),
    statBar('stat-wade', '涉水'),
    '<p id="stat-summary" class="stat-summary">均衡好开，各种路面都适合探索</p></section>',
    '<section class="build-section"><h3 class="section-title">选择车型</h3><div class="choice-options choice-grid-2" role="group" aria-label="车型">',
    choices('body', BODIES), '</div></section>',
    '<section class="build-section"><h3 class="section-title">车身颜色<span id="paint-label"></span></h3><div class="paint-options paint-grid-4" role="group" aria-label="车身颜色">',
    ...PAINTS.map((paint) => '<button class="paint-button" data-design-part="paint" data-value="' + paint.id + '" data-car-control aria-label="' + paint.label + '" aria-pressed="false" disabled><span class="paint-swatch" style="--swatch: ' + paint.color + '">' + icon('check') + '</span><span>' + paint.label + '</span></button>'),
    '</div><div class="choice-options finish-options" role="group" aria-label="漆面质感" style="margin-top:8px">',
    '<button type="button" class="choice-button is-compact" data-paint-finish="metallic" data-car-control aria-pressed="true" disabled><span>金属漆</span></button>',
    '<button type="button" class="choice-button is-compact" data-paint-finish="pearl" data-car-control aria-pressed="false" disabled><span>珠光漆</span></button>',
    '<button type="button" class="choice-button is-compact" data-paint-finish="matte" data-car-control aria-pressed="false" disabled><span>哑光漆</span></button>',
    '</div></section>',
    '<section class="build-section"><h3 class="section-title">换个轮子</h3><div class="choice-options" role="group" aria-label="轮胎">',
    choices('wheels', WHEELS, wheelGlyph), '</div></section>',
    '<section class="build-section"><h3 class="section-title">底盘多高</h3><div class="choice-options" role="group" aria-label="底盘高度">',
    choices('height', HEIGHTS, (_, index) => heightGlyph(index)), '</div></section>',
    '<section class="build-section"><h3 class="section-title">车顶装什么</h3><div class="choice-options roof-options" role="group" aria-label="车顶装备">',
    choices('roof', ROOFS, roofGlyph), '</div></section>',
    '<section class="build-section"><h3 class="section-title">前杠与动力</h3><div class="choice-options" role="group" aria-label="前杠">',
    choices('bumper', BUMPERS), '</div><div class="choice-options" style="margin-top:7px" role="group" aria-label="动力">',
    choices('engine', ENGINES), '</div></section>',
    '<section class="build-section"><h3 class="section-title">车身拉花</h3><div class="choice-options choice-grid-wrap" role="group" aria-label="车身拉花">',
    choices('decal', DECALS), '</div></section>',
    '<section class="name-section"><label for="car-name">给小车起个名</label><div class="name-field"><input id="car-name" type="text" maxlength="12" autocomplete="off" spellcheck="false" data-car-control disabled><button id="suggest-name" class="name-dice" aria-label="帮我起名" title="帮我起名" data-car-control disabled>' + icon('dice') + '</button></div>',
    '<label for="car-plate" style="margin-top:10px">专属车牌号</label><input id="car-plate" class="plate-input" type="text" maxlength="8" autocomplete="off" spellcheck="false" placeholder="如 鄂A·007" data-car-control disabled>',
    '<button id="save-car" class="save-button" aria-label="存进车库" data-car-control disabled>' + icon('garage') + '<span id="save-label">存进车库</span>' + icon('arrow') + '</button>',
    '<div class="build-footer"><span id="draft-status">会记住你的改装</span><button id="original-car" class="text-button" data-car-control disabled>' + icon('reset') + '恢复原样</button></div></section>',
  ].join('');
}

export function collectionMarkup(): string {
  return '<dialog id="collection-dialog" class="collection-dialog" aria-labelledby="collection-title">' +
    '<div class="collection-heading"><div><span class="panel-kicker">MADE BY YOU</span><h2 id="collection-title">我的车库<span id="collection-count"></span></h2><p>每一辆，都是你的主意。</p></div><div class="collection-head-actions"><button id="open-showroom-btn" class="mini-feature-btn" type="button">' + icon('trophy') + '<span>开进车展厅</span></button><button id="close-collection" class="dialog-close" aria-label="关上车库">' + icon('close') + '</button></div></div>' +
    '<div id="collection-notice" class="collection-notice" role="status" hidden></div>' +
    '<div id="saved-cars" class="saved-cars"></div>' +
    '<div id="collection-empty" class="collection-empty">' + icon('garage') + '<h3>等你的第一辆小车</h3><p>换一换车型、颜色和装备，再点「存进车库」。</p><button id="start-building" class="save-button">去改一改' + icon('arrow') + '</button></div>' +
    '<div id="undo-removal" class="undo-removal" hidden><span id="removed-name"></span><button id="undo-remove" class="text-button">' + icon('undo') + '放回来</button></div>' +
    '<p id="storage-note" class="storage-note"></p></dialog>';
}

/** A small side-view illustration helps a child recognize saved builds without reading their names. */
export function carPreview(design: CarDesign): string {
  const paint = (PAINTS.find((item) => item.id === design.paint) ?? PAINTS[0]).color;
  const r = design.wheels === 'crawler' ? 23 : design.wheels === 'road' ? 15 : 19;
  const lift = (design.height === 'high' ? 10 : design.height === 'raised' ? 5 : 0) + (design.body === 'monster' ? 6 : 0);
  const y = 116 - r - lift;
  const roofY = y - 58;
  const roof = design.roof === 'cargo'
    ? '<rect x="96" y="' + (roofY - 13) + '" width="72" height="13" rx="4" fill="#9da981"/><path d="M110 ' + (roofY - 13) + 'v13m44-13v13" stroke="#f4e6c8" stroke-width="4"/>'
    : design.roof === 'tent'
      ? '<path d="M90 ' + roofY + 'l42-30 42 30Z" fill="#d5b56e" stroke="#657159" stroke-width="2"/><path d="m121 ' + roofY + ' 11-16 11 16" fill="#657159"/>'
      : design.roof === 'lightbar'
        ? '<rect x="116" y="' + (roofY - 10) + '" width="18" height="9" rx="3" fill="#d83a32"/><rect x="134" y="' + (roofY - 10) + '" width="18" height="9" rx="3" fill="#2b73d8"/>'
        : design.roof === 'spotlight'
          ? '<rect x="92" y="' + (roofY - 9) + '" width="22" height="8" rx="3" fill="#34413d"/><circle cx="96" cy="' + (roofY - 5) + '" r="3" fill="#ffe799"/>'
          : '';
  const isPickup = design.body === 'pickup';
  const isSport = design.body === 'sport';
  const isSwat = design.body === 'swat';
  const bodySilhouette = isPickup
    ? '<path d="M34 ' + (y - 22) + 'h44v-36h76v36h68v22H34Z" fill="' + paint + '" stroke="#596b5633" stroke-width="2" stroke-linejoin="round"/><rect x="164" y="' + (y - 34) + '" width="44" height="16" rx="4" fill="#e66c2a"/><path d="M82 ' + (y - 52) + 'l10-12h58v30H82Z" fill="#3d4b4d"/>'
    : isSport
      ? '<path d="M34 ' + (y - 22) + 'h44l16-36h116l10 36v22H34Z" fill="' + paint + '" stroke="#596b5633" stroke-width="2" stroke-linejoin="round"/><path d="M84 ' + (y - 52) + 'l14-12h108l6 12v18H84Z" fill="#1d2426"/>'
      : isSwat
        ? '<path d="M28 ' + (y - 16) + 'l16-14h34l12-30h120l12 24v36H28Z" fill="' + paint + '" stroke="#252c31" stroke-width="2.5" stroke-linejoin="round"/><rect x="44" y="' + (y - 16) + '" width="166" height="14" rx="3" fill="#252c31"/><path d="M88 ' + (y - 52) + 'l10-10h104l6 14v12H88Z" fill="#2e393c"/>'
        : '<path d="M34 ' + (y - 22) + 'h44v-36h137v58H34Z" fill="' + paint + '" stroke="#596b5633" stroke-width="2" stroke-linejoin="round"/><rect x="80" y="' + (y - 60) + '" width="133" height="6" rx="3" fill="#2f3a35"/><path d="M82 ' + (y - 52) + 'l10-12h118v30H82Z" fill="#3d4b4d"/>';
  const bodyExtra = design.body === 'gclass'
    ? '<rect x="34" y="' + (y - 12) + '" width="180" height="4" fill="#181e1f"/><rect x="42" y="' + (y - 26) + '" width="10" height="5" rx="2" fill="#f0b240"/>'
    : design.body === 'monster'
      ? '<rect x="46" y="' + (y - 34) + '" width="22" height="12" rx="3" fill="#dce3e0"/><rect x="132" y="' + (y - 72) + '" width="7" height="32" rx="3" fill="#b0bcb7"/>'
      : '';
  const spareSvg = isPickup ? '' : '<circle cx="222" cy="' + (y - 4) + '" r="16" fill="#34443a"/><circle cx="222" cy="' + (y - 4) + '" r="8" fill="' + (design.body === 'gclass' ? paint : '#eae6d4') + '"/>';
  const tires = [72, 190].map((x) => '<circle cx="' + x + '" cy="' + (122 - r) + '" r="' + r + '" fill="#34443a"/>' +
    '<circle cx="' + x + '" cy="' + (122 - r) + '" r="' + (r - 2) + '" fill="none" stroke="#6a7669" stroke-width="2" stroke-dasharray="' + (design.wheels === 'crawler' ? '5 4' : '2 2') + '"/>' +
    '<circle cx="' + x + '" cy="' + (122 - r) + '" r="' + r * 0.54 + '" fill="' + (design.wheels === 'crawler' ? '#d6b266' : '#eae6d4') + '"/>' +
    '<circle cx="' + x + '" cy="' + (122 - r) + '" r="4" fill="#657159"/>').join('');
  return '<svg viewBox="0 0 260 144" fill="none" aria-hidden="true"><ellipse cx="132" cy="124" rx="100" ry="9" fill="#dddccc"/>' +
    '<path d="M72 ' + y + 'v25m118-25v25" stroke="#bda75d" stroke-width="5"/>' +
    bodySilhouette +
    '<rect x="30" y="' + (y + 6) + '" width="190" height="8" rx="3" fill="#2f3a35"/>' +
    '<path d="M50 ' + (y + 6) + 'h44v-10H50Zm118 0h44v-10h-44Z" fill="#2f3a35"/>' +
    '<rect x="34" y="' + (y - 20) + '" width="18" height="6" rx="1.5" fill="#2f3a35"/><rect x="36" y="' + (y - 19) + '" width="5" height="4" fill="#f9eac0"/>' +
    spareSvg + bodyExtra + roof + tires + '</svg>';
}

interface WorkshopOptions {
  root: HTMLElement;
  store: CloudStore;
  garage: () => Garage | null;
  ready: () => boolean;
  note: (text: string) => void;
  sound: () => void;
  onDesignChanged?: (design: CarDesign) => void;
  onModeChanged?: (mode: 'play' | 'build' | 'challenge') => void;
}

export class Workshop {
  private readonly root: HTMLElement;
  private readonly store: CloudStore;
  private readonly options: WorkshopOptions;
  private readonly nameInput: HTMLInputElement;
  private readonly plateInput: HTMLInputElement;
  private readonly dialog: HTMLDialogElement;
  private readonly tabs: HTMLButtonElement[];
  private readonly choiceButtons: HTMLButtonElement[];
  private readonly unsubscribe: () => void;
  private removed: RemovedCar | null = null;
  private nameTurn = 0;

  constructor(options: WorkshopOptions) {
    this.root = options.root;
    this.options = options;
    this.store = options.store;
    this.nameInput = this.root.querySelector<HTMLInputElement>('#car-name')!;
    this.plateInput = this.root.querySelector<HTMLInputElement>('#car-plate')!;
    this.dialog = this.root.querySelector<HTMLDialogElement>('#collection-dialog')!;
    this.tabs = [...this.root.querySelectorAll<HTMLButtonElement>('[role="tab"][data-mode]')];
    this.choiceButtons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-design-part]')];
    this.unsubscribe = this.store.subscribe(() => { this.refresh(false); if (this.dialog.open) this.renderCollection(); });
    this.tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => this.setMode(tab.dataset.mode as 'play' | 'build' | 'challenge'));
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const delta = event.key === 'ArrowLeft' ? -1 : 1;
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? this.tabs.length - 1 : (index + delta + this.tabs.length) % this.tabs.length;
        this.tabs[next].focus();
        this.setMode(this.tabs[next].dataset.mode as 'play' | 'build' | 'challenge');
      });
    });
    this.choiceButtons.forEach((button) => button.addEventListener('click', () => {
      if (!this.options.ready()) return;
      const part = button.dataset.designPart as DesignPart;
      this.store.update(normalizeDesign({ ...this.store.draft, [part]: button.dataset.value }));
      this.applyDraft();
      this.options.sound();
      const design = this.store.draft;
      const description =
        part === 'body' ? '换上了「' + BODIES.find((i) => i.id === design.body)!.label + '」底盘！'
          : part === 'paint' ? PAINTS.find((item) => item.id === design.paint)!.label + '，车门和前盖也换好颜色啦。'
            : part === 'wheels' ? (design.wheels === 'crawler' ? '大脚轮装上啦！爬坡和涉水能力大幅提升！' : design.wheels === 'road' ? '小一些的公路轮，平路极速飞快！' : '换上越野轮，后面的备胎也一起换好啦。')
              : part === 'height' ? '车身' + (design.height === 'normal' ? '回到原来的高度' : '抬高啦，涉水和通过性更强！')
                : part === 'bumper' ? '前杠换成了「' + BUMPERS.find((i) => i.id === design.bumper)!.label + '」。'
                  : part === 'engine' ? '换上「' + ENGINES.find((i) => i.id === design.engine)!.label + '」，去试车场听听它的声浪吧！'
                    : part === 'decal' ? '拉花涂装已贴好！'
                      : design.roof === 'lightbar' ? '红蓝警灯装上啦！去「玩一玩」点装备开关或按 K 就能爆闪鸣笛！'
                        : design.roof === 'spotlight' ? '车顶探照灯装好啦！切到夜晚开启射灯，照亮整条路！'
                          : design.roof === 'tent' ? '小帐篷搭好啦！点装备开关还能撑开露营！'
                            : design.roof === 'cargo' ? '行李箱装好啦，你想带上什么出发？'
                              : '车顶空出来了，看看它原来的样子。';
      this.options.note(description);
    }));
    this.nameInput.addEventListener('input', () => {
      this.store.update({ ...this.store.draft, name: normalizeName(this.nameInput.value) });
      this.options.garage()?.applyDesign(this.store.draft);
      this.refresh(false);
    });
    this.nameInput.addEventListener('blur', () => { this.nameInput.value = this.store.draft.name; });
    this.plateInput.addEventListener('input', () => {
      this.store.update({ ...this.store.draft, plate: normalizePlate(this.plateInput.value) });
      this.options.garage()?.applyDesign(this.store.draft);
      this.refresh(false);
    });
    this.plateInput.addEventListener('blur', () => { this.plateInput.value = this.store.draft.plate; });
    this.root.querySelector('#suggest-name')!.addEventListener('click', () => {
      this.store.update({ ...this.store.draft, name: suggestName(this.store.draft, this.nameTurn++) });
      this.applyDraft();
      this.options.sound();
      this.options.note('就叫「' + this.store.draft.name + '」吧！还可以再点一次换个名字。');
    });
    this.root.querySelector('#save-car')!.addEventListener('click', () => this.save());
    this.root.querySelector('#original-car')!.addEventListener('click', () => {
      this.store.update({ ...DEFAULT_DESIGN });
      this.applyDraft();
      this.options.note('小勇士换回原来的样子啦。存好的小车都还在车库里。');
      this.options.sound();
    });
    this.root.querySelector('#collection-button')!.addEventListener('click', () => this.openCollection());
    this.root.querySelector('#close-collection')!.addEventListener('click', () => this.dialog.close());
    this.root.querySelector('#start-building')!.addEventListener('click', () => {
      this.dialog.close();
      this.setMode('build');
      this.tabs[1].focus();
    });
    this.dialog.addEventListener('click', (event) => {
      if (event.target !== this.dialog) return;
      const bounds = this.dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) this.dialog.close();
    });
    this.root.querySelector('#undo-remove')!.addEventListener('click', () => {
      if (!this.removed || !this.store.restore(this.removed)) return;
      this.removed = null;
      this.renderCollection();
      this.refresh();
      this.root.querySelector<HTMLButtonElement>('#close-collection')!.focus();
    });
    this.refresh();
  }

  reloadDraft(): void {
    this.removed = null;
    this.applyDraft();
  }

  applyDraft(): void {
    this.options.garage()?.applyDesign(this.store.draft);
    this.options.onDesignChanged?.(this.store.draft);
    this.refresh();
  }

  private renderStatCells(id: string, rating: number): void {
    const container = this.root.querySelector('#' + id);
    if (!container) return;
    [...container.children].forEach((cell, idx) => {
      cell.classList.toggle('is-filled', idx < rating);
    });
  }

  refresh(updateInput = true): void {
    const design = this.store.draft;
    if (updateInput) {
      this.nameInput.value = design.name;
      this.plateInput.value = design.plate;
    }
    const title = this.root.querySelector('#vehicle-name')!;
    title.textContent = design.name;
    title.classList.toggle('long-name', Array.from(design.name).length > 8);
    const paint = (PAINTS.find((item) => item.id === design.paint) ?? PAINTS[0]);
    const bodyLabel = (BODIES.find((item) => item.id === design.body) ?? BODIES[0]).label;
    this.root.querySelector('#paint-label')!.textContent = paint.label;
    this.root.querySelector('#vehicle-description')!.textContent =
      bodyLabel + ' · ' + paint.label + ' · ' + WHEELS.find((item) => item.id === design.wheels)!.label +
      (design.roof === 'none' ? '' : ' · ' + ROOFS.find((item) => item.id === design.roof)!.label);

    const stats = computeVehicleStats(design);
    this.renderStatCells('stat-speed', stats.speed);
    this.renderStatCells('stat-climb', stats.climb);
    this.renderStatCells('stat-wade', stats.wade);
    const summaryEl = this.root.querySelector('#stat-summary');
    if (summaryEl) summaryEl.textContent = stats.summary;

    for (const button of this.choiceButtons) {
      const part = button.dataset.designPart as DesignPart;
      button.setAttribute('aria-pressed', String(button.dataset.value === design[part]));
    }
    this.root.querySelector('#saved-count')!.textContent = String(this.store.cars.length);
    this.root.querySelector('#save-label')!.textContent = this.store.isSaved ? (this.store.persisted ? '已经存好啦' : '等待保存') : '存进车库';
    this.root.querySelector('#draft-status')!.textContent = this.store.label;
    const saveButton = this.root.querySelector<HTMLButtonElement>('#save-car')!;
    saveButton.classList.toggle('is-saved', this.store.isSaved);
    saveButton.disabled = !this.options.ready();
  }

  setMode(mode: 'play' | 'build' | 'challenge'): void {
    for (const tab of this.tabs) {
      const active = tab.dataset.mode === mode;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    this.root.querySelector<HTMLElement>('#play-panel')!.hidden = mode !== 'play';
    this.root.querySelector<HTMLElement>('#build-panel')!.hidden = mode !== 'build';
    const challengePanel = this.root.querySelector<HTMLElement>('#challenge-panel');
    if (challengePanel) challengePanel.hidden = mode !== 'challenge';
    this.root.querySelector<HTMLElement>('#controls')!.dataset.mode = mode;
    this.options.onModeChanged?.(mode);
    if (mode === 'build') this.options.note('你来当小小改装师！换车型、大脚轮、红蓝警灯和 V8 发动机试试吧！');
    else if (mode === 'challenge') this.options.note('选一个试车任务出发，或者拼一条自己的 3D 积木赛道！');
  }

  private save(): void {
    if (!this.options.ready()) return;
    const result = this.store.save();
    if (result === 'full') {
      this.openCollection('车库停满 ' + MAX_SAVED_CARS + ' 辆啦。先移走一辆，再存这辆新作品吧。');
      return;
    }
    if (result === 'saved') this.removed = null;
    this.refresh();
    this.options.sound();
    this.options.note('「' + this.store.draft.name + '」已放入车库，正在保存。页面上方会显示保存结果。');
  }

  openCollection(message = ''): void {
    const notice = this.root.querySelector<HTMLElement>('#collection-notice')!;
    notice.hidden = !message;
    notice.textContent = message;
    this.renderCollection();
    this.dialog.showModal();
  }

  private renderCollection(): void {
    const cars = this.store.cars;
    const container = this.root.querySelector<HTMLElement>('#saved-cars')!;
    container.replaceChildren();
    for (const car of cars) {
      const card = document.createElement('article');
      card.className = 'saved-car';
      const open = document.createElement('button');
      open.className = 'open-saved-car';
      open.setAttribute('aria-label', '开出' + car.design.name);
      const preview = document.createElement('span');
      preview.className = 'saved-preview';
      preview.innerHTML = carPreview(car.design);
      const name = document.createElement('strong');
      name.textContent = car.design.name;
      const caption = document.createElement('span');
      caption.className = 'saved-caption';
      const bodyName = (BODIES.find((i) => i.id === car.design.body) ?? BODIES[0]).label;
      caption.textContent = bodyName + ' · ' + WHEELS.find((item) => item.id === car.design.wheels)!.label;
      const action = document.createElement('span');
      action.className = 'saved-open-label';
      action.innerHTML = '开这辆' + icon('arrow');
      open.append(preview, name, caption, action);
      open.addEventListener('click', () => {
        const design = this.store.open(car.id);
        if (!design) return;
        this.applyDraft();
        this.options.garage()?.reset();
        this.dialog.close();
        this.setMode('play');
        this.options.note('「' + design.name + '」开出来啦，动手玩一玩吧！');
        this.options.sound();
      });
      const remove = document.createElement('button');
      remove.className = 'remove-car';
      remove.setAttribute('aria-label', '移走' + car.design.name);
      remove.title = '移走这辆小车';
      remove.innerHTML = icon('trash');
      remove.addEventListener('click', () => {
        this.removed = this.store.remove(car.id);
        this.renderCollection();
        this.refresh();
        this.root.querySelector<HTMLButtonElement>('#undo-remove')!.focus();
      });
      card.append(open, remove);
      container.append(card);
    }
    this.root.querySelector('#collection-count')!.textContent = cars.length + ' / ' + MAX_SAVED_CARS;
    this.root.querySelector<HTMLElement>('#collection-empty')!.hidden = cars.length > 0;
    this.root.querySelector<HTMLElement>('#undo-removal')!.hidden = !this.removed;
    this.root.querySelector('#removed-name')!.textContent = this.removed ? '「' + this.removed.car.design.name + '」移走了' : '';
    this.root.querySelector('#storage-note')!.textContent = this.store.persisted ? '已保存到 ' + this.store.profile.name + ' 的家庭车库，其他设备登录后也能找到。' : this.store.label + '。请先处理页面上方的提示，不要关闭页面。';
    if (cars.length < MAX_SAVED_CARS) this.root.querySelector<HTMLElement>('#collection-notice')!.hidden = true;
  }

  dispose(): void {
    this.unsubscribe();
  }
}
