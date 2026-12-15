import { CloudStore, configureApiBase } from './cloud-store.ts';
import { enterFamily, mountFamilyBar } from './family.ts';
import { ROAD_OPTIONS, DEFAULT_ROAD, type RoadKind } from './terrain.ts';
import { PROVING_GROUND_ZONES } from './proving-ground.ts';
import { Garage, type DriveCameraMode, type PartHotspotScreenPos, type StudioTheme, type TimeOfDay, type ViewName } from './garage.ts';
import type { DriveInput, DrivePhysicsState } from './drive-physics.ts';
import type { CarState, OpenPart } from './controller.ts';
import type { InteractivePart, PaintFinish } from './vehicle.ts';
import { icon } from './icons.ts';
import { Sounds } from './sounds.ts';
import { Workshop, workshopMarkup, collectionMarkup } from './workshop.ts';
import { MissionRunner, type MissionId } from './missions.ts';
import { ChallengePanel, challengeMarkup } from './challenge-panel.ts';
import type { SavedTrack } from './track-builder.ts';
import { buildPostcardMeta, downloadPostcard } from './postcard.ts';
import { CAR_PART_GUIDES, findCarPart, type CarPartId } from './exploded-view.ts';
import { OFFROAD_MAPS, type OffroadMapId } from './maps.ts';
import { DriveMinimap } from './minimap.ts';

declare global {
  interface Window {
    __garageTest?: {
      snapshot: () => ReturnType<Garage['inspect']>;
      drive: () => boolean;
      setFreeDrive: (active: boolean) => void;
      setTimeOfDay: (tod: TimeOfDay) => void;
      setDriveInput: (input: Partial<DriveInput>) => void;
      cycleDriveCamera: () => DriveCameraMode;
    };
  }
}

export interface LittleGarageOptions {
  apiBase?: string;
  signal?: AbortSignal;
  onLogout?: () => void | Promise<void>;
  onRestart?: () => void | Promise<void>;
}

export interface LittleGarageInstance {
  dispose(): void | Promise<void>;
}

function partButton(part: OpenPart, label: string, glyph: string): string {
  return '<button class="part-button" data-action="' + part + '" data-car-control aria-label="' + label +
    '" aria-pressed="false" disabled><span class="part-check">' + icon('check') + '</span>' +
    icon(glyph) + '<span class="part-label">' + label + '</span><span class="part-state">关着</span></button>';
}

function viewButton(view: string, label: string, glyph: string): string {
  return '<button class="view-button" data-view="' + view + '" data-car-control aria-label="' + label +
    '" aria-pressed="' + (view === 'home') + '" disabled>' + icon(glyph) + '<span>' + label + '</span></button>';
}

function roadChoices(): string {
  return '<div class="road-choices" role="group" aria-label="选择道路">' + ROAD_OPTIONS.map((road) =>
    '<button class="road-choice" data-road="' + road.id + '" data-car-control aria-label="' + road.label +
    '" aria-pressed="' + (road.id === DEFAULT_ROAD) + '" disabled><svg viewBox="0 0 48 34" aria-hidden="true"><path d="' +
    road.path + '" /></svg><span>' + road.label + '</span></button>').join('') +
    '</div><p id="road-hint" class="road-hint" aria-live="polite">' + ROAD_OPTIONS.find((road) => road.id === DEFAULT_ROAD)!.description + '</p>';
}

function timeControls(): string {
  const options: Array<{ id: TimeOfDay; label: string; glyph: string }> = [
    { id: 'day', label: '白天', glyph: 'sun' },
    { id: 'sunset', label: '黄昏', glyph: 'sunset' },
    { id: 'night', label: '夜晚', glyph: 'moon' },
  ];
  return '<div class="time-controls" role="group" aria-label="切换时间">' + options.map((opt) =>
    '<button class="time-button" data-time="' + opt.id + '" data-car-control aria-label="' + opt.label +
    '" aria-pressed="' + (opt.id === 'day') + '" disabled>' + icon(opt.glyph) + '<span>' + opt.label + '</span></button>').join('') + '</div>';
}

const DRIVE_CAMERA_LABELS: Record<DriveCameraMode, string> = {
  chase: '追尾视角',
  cockpit: '驾驶舱',
  orbit: '自由环绕',
};

export async function mountApp(
  host: HTMLElement,
  options: LittleGarageOptions = {},
): Promise<LittleGarageInstance> {
  configureApiBase(options.apiBase ?? '/api');
  const familySession = await enterFamily(host, options.signal);
  if (options.signal?.aborted) return { dispose() {} };

  const familyStore = new CloudStore(familySession, options.signal);
  host.dataset.studio = 'obsidian';
  host.innerHTML = [
    '<div class="studio-shell">',
    '<a class="skip-link" href="#controls">去操作小车</a>',
    '<header class="site-header">',
    '  <div class="brand"><span class="brand-mark">' + icon('car') + '</span><div><span class="brand-name">小小车库<span class="brand-dot">.</span></span><span class="brand-en">AUTOMOTIVE STUDIO</span></div></div>',
    '  <div class="header-env-bar">',
    '    <button id="studio-theme-btn" class="env-pill-btn" type="button" data-car-control aria-label="切换暗棚或明棚" aria-pressed="false" disabled><span id="studio-theme-label">暗棚</span></button>',
    timeControls(),
    '    <button id="weather-button" class="weather-button" data-car-control aria-pressed="false" aria-label="切换小雨天气" disabled>🌧️<span>小雨</span></button>',
    '  </div>',
    '  <div class="header-actions">',
    '    <button id="orbit-button" class="quiet-button" type="button" data-car-control aria-pressed="false" aria-label="自动巡航" disabled>' + icon('rotate') + '<span>巡航</span></button>',
    '    <button id="photo-button" class="quiet-button" data-car-control aria-label="拍明信片" disabled>' + icon('camera') + '<span>拍明信片</span></button>',
    '    <button id="sound-button" class="quiet-button" aria-label="声音：已关闭" aria-pressed="false">' + icon('mute') + '<span>声音关</span></button>',
    '    <button id="reset-button" class="quiet-button" data-car-control aria-label="重来" disabled>' + icon('reset') + '<span>重来</span></button>',
    '    <button id="collection-button" class="collection-button" data-car-control aria-label="我的车库" disabled>' + icon('garage') + '<span>我的车库</span><span id="saved-count" class="saved-count">0</span></button>',
    '  </div>',
    '</header>',
    '<main class="workshop">',
    '  <section class="stage" id="stage" data-time="day" data-studio="obsidian" aria-labelledby="vehicle-name">',
    '    <div id="scene" class="scene" aria-busy="true"></div>',
    '    <div id="part-hotspots" class="part-hotspots" hidden>' + CAR_PART_GUIDES.map((p, idx) => '<button type="button" class="hotspot-pin" data-hotspot-id="' + p.id + '" hidden><span class="hotspot-num">' + String(idx + 1).padStart(2, '0') + '</span><span class="hotspot-name">' + p.name.replace(/V6 \/ V8 /, '').slice(0, 6) + '</span></button>').join('') + '</div>',
    '    <div class="stage-intro"><div class="eyebrow"><span class="tiny-dot"></span>MY LITTLE GARAGE · 3D 展厅</div><h1 id="vehicle-name">越野小勇士</h1><p id="vehicle-description">大大的轮子，装得下每一份好奇。</p></div>',
    '    <div id="scene-feedback" class="scene-feedback" role="status"><div class="loading-wheel">' + icon('car') + '</div><strong id="feedback-title">小车马上到</strong><p id="feedback-description">正在打开你的车库…</p><button id="retry-button" class="retry-button" hidden>重新试试</button></div>',
    '    <div id="explode-lab-bar" class="explode-lab-bar" hidden>',
    '      <span class="lab-badge">拆解实验室</span>',
    '      <input id="stage-explode-slider" class="explode-slider lab-slider" type="range" min="0" max="100" value="0" aria-label="全屏整车拆解进度">',
    '      <strong id="stage-explode-pct" class="lab-pct">0%</strong>',
    '      <button id="lab-xray-btn" type="button" class="hud-chip-btn" aria-pressed="false">' + icon('book') + '<span>X 光</span></button>',
    '      <button id="lab-pins-btn" type="button" class="hud-chip-btn" aria-pressed="true"><span>3D 标点</span></button>',
    '      <button id="lab-close-btn" type="button" class="hud-chip-btn is-accent"><span>合拢复原</span></button>',
    '    </div>',
    '    <div id="camera-tools" class="camera-tools"><div class="view-controls" role="group" aria-label="观察角度">',
    viewButton('front', '前面', 'front'), viewButton('side', '侧面', 'side'), viewButton('rear', '后面', 'rear'),
    '<span class="view-divider"></span>', viewButton('home', '回正', 'rotate'),
    '<span class="view-divider"></span><button id="stage-explode-btn" type="button" class="view-button" data-car-control aria-label="全屏爆炸拆解" disabled>' + icon('grid') + '<span>拆解</span></button>',
    '    </div><span class="drag-hint">' + icon('mouse') + '左键旋转 · 滚轮缩放 · 拆解模式支持右键平移 · 直接点车身互动</span></div>',
    '    <div id="part-card" class="part-card" hidden>',
    '      <div class="part-card-head"><span id="part-card-cat" class="part-cat-pill"></span><button id="part-card-close" type="button" class="part-card-close" aria-label="看整车">✕</button></div>',
    '      <h3 id="part-card-title"></h3>',
    '      <p id="part-card-summary" class="part-card-summary"></p>',
    '      <p id="part-card-fact" class="part-card-fact"></p>',
    '      <div class="part-card-actions"><button id="part-demo-btn" type="button" class="hud-chip-btn is-accent">▶ <span id="part-demo-label">演示一下</span></button><button id="part-prev-btn" type="button" class="hud-chip-btn">‹ 上个</button><button id="part-next-btn" type="button" class="hud-chip-btn">下个 ›</button></div>',
    '    </div>',
    '    <div id="showroom-bar" class="showroom-bar" hidden>',
    '      <span id="showroom-count-pill" class="drive-zone-pill">家庭车展厅</span>',
    '      <button id="showroom-photo-btn" class="hud-chip-btn" type="button">' + icon('camera') + '<span>拍车队合影</span></button>',
    '      <button id="exit-showroom-btn" class="hud-chip-btn is-accent" type="button">' + icon('car') + '<span>回到单车</span></button>',
    '    </div>',
    '    <div id="drive-hud" class="drive-hud" hidden>',
    '      <div class="drive-hud-top-row">',
    '        <div class="drive-hud-left">',
    '          <div class="drive-hud-top">',
    '            <span class="drive-zone-pill" id="drive-zone-label">出发坪 & 车位</span>',
    '            <span class="drive-speed-pill"><strong id="drive-speed-num">0</strong> km/h</span>',
    '            <button id="drive-cam-btn" class="hud-chip-btn" type="button">' + icon('camera') + '<span id="drive-cam-label">追尾视角</span></button>',
    '            <button id="drive-xray-btn" class="hud-chip-btn" type="button" aria-pressed="false">' + icon('book') + '<span>X 光</span></button>',
    '            <button id="drive-equip-btn" class="hud-chip-btn" type="button" hidden>' + icon('siren') + '<span id="drive-equip-label">开装备</span></button>',
    '            <button id="drive-home-btn" class="hud-chip-btn" type="button">' + icon('reset') + '<span>回出发点</span></button>',
    '            <button id="exit-drive-btn" class="hud-chip-btn is-accent" type="button">' + icon('garage') + '<span>回车库</span></button>',
    '          </div>',
    '          <div id="drive-map-bar" class="drive-map-bar" role="group" aria-label="选择越野地图">' + OFFROAD_MAPS.map((m) => '<button type="button" class="map-pill" data-offroad-map="' + m.id + '" aria-pressed="' + (m.id === 'forest') + '">' + m.label + '</button>').join('') + '</div>',
    '        </div>',
    '        <div class="minimap-card" aria-label="实时路线小地图"><canvas id="drive-minimap"></canvas><span id="minimap-caption" class="minimap-caption">小地图</span></div>',
    '      </div>',
    '      <div id="mission-banner" class="mission-banner" hidden><strong id="mission-banner-title"></strong><span id="mission-banner-detail"></span></div>',
    '      <div class="drive-touch-bar">',
    '        <div class="drive-steer-pad">',
    '          <button class="touch-pad-btn" data-drive-key="left" aria-label="左转">←</button>',
    '          <button class="touch-pad-btn" data-drive-key="right" aria-label="右转">→</button>',
    '        </div>',
    '        <div class="drive-key-hint">WASD / 方向键开车 · 空格刹车 · H 喇叭 · L 车灯 · C 换视角 · R 复位</div>',
    '        <div class="drive-pedal-pad">',
    '          <button class="touch-pad-btn is-horn" id="drive-horn-btn" aria-label="按喇叭">' + icon('horn') + '</button>',
    '          <button class="touch-pad-btn is-reverse" data-drive-key="down" aria-label="倒车">倒车</button>',
    '          <button class="touch-pad-btn is-brake" data-drive-key="brake" aria-label="刹车">刹车</button>',
    '          <button class="touch-pad-btn is-gas" data-drive-key="up" aria-label="油门">油门</button>',
    '        </div>',
    '      </div>',
    '    </div>',
    '  </section>',
    '  <button id="drawer-toggle-btn" class="drawer-edge-handle" type="button" aria-expanded="true" aria-label="收起或展开侧边工具箱"><span class="handle-arrow" aria-hidden="true">›</span>' + icon('wrench') + '<span id="drawer-toggle-label">收起</span></button>',
    '  <aside class="control-panel" id="controls" data-mode="play" aria-label="小车工具">',
    '    <div class="mode-tabs mode-tabs-3" role="tablist" aria-label="选择玩法"><button id="play-tab" role="tab" data-mode="play" aria-selected="true" aria-controls="play-panel">' + icon('car') + '玩一玩</button><button id="build-tab" role="tab" data-mode="build" aria-selected="false" aria-controls="build-panel" tabindex="-1">' + icon('wrench') + '改一改</button><button id="challenge-tab" role="tab" data-mode="challenge" aria-selected="false" aria-controls="challenge-panel" tabindex="-1">' + icon('flag') + '挑战</button></div>',
    '    <div class="drawer-scroll">',
    '    <div id="play-panel" class="mode-panel play-panel" role="tabpanel" aria-labelledby="play-tab">',
    '    <section class="control-section is-first">',
    '      <button id="free-drive-button" class="free-drive-button" data-car-control aria-pressed="false" disabled><span class="free-drive-icon">' + icon('steering') + '</span><span class="button-copy"><strong id="free-drive-label">去试车场开车</strong><small id="free-drive-desc">4 张越野地图 · 全屏自由驾驶</small></span><span class="spring-arrow">' + icon('arrow') + '</span></button>',
    '    </section>',
    '    <section class="control-section"><h3 class="section-title">车身互动</h3><div class="part-buttons">',
    partButton('doors', '车门', 'door'), partButton('hood', '前盖', 'hood'), partButton('trunk', '后箱', 'trunk'),
    '    </div></section>',
    '    <section class="control-section"><h3 class="section-title">灯光与机械装备</h3><div class="light-horn-row"><button class="light-button" data-action="lights" data-car-control aria-label="车灯" aria-pressed="false" disabled><span class="light-icon">' + icon('light') + '</span><span class="button-copy"><strong>车灯</strong><small id="light-description">照亮小小的冒险</small></span><span class="toggle-track"><span></span></span></button><button class="horn-mini-btn" id="panel-horn-btn" data-car-control aria-label="按喇叭" title="按喇叭" disabled>' + icon('horn') + '<span>喇叭</span></button></div><div class="extra-actions-row extra-actions-3"><button class="mini-feature-btn" id="equipment-btn" data-car-control aria-pressed="false" disabled>' + icon('siren') + '<span id="equipment-label">车顶装备</span></button><button class="mini-feature-btn" id="wiper-btn" data-car-control aria-pressed="false" disabled>' + icon('rotate') + '<span id="wiper-label">雨刮</span></button><button class="mini-feature-btn" id="lift-btn" data-car-control aria-pressed="false" disabled>' + icon('lift') + '<span id="lift-label">举升</span></button></div></section>',
    '    <section class="control-section"><h3 class="section-title">底盘悬挂</h3><button class="spring-button" data-action="suspension" data-car-control aria-label="压一压" aria-busy="false" disabled><span class="spring-icon">' + icon('spring') + '</span><span class="button-copy"><strong id="spring-label">压一压</strong><small id="spring-description">看看弹簧怎么动</small></span><span class="spring-arrow">' + icon('arrow') + '</span><span class="spring-progress"></span></button></section>',
    '    <section class="control-section"><h3 class="section-title">拆解实验室 & X 光</h3><div class="explode-box"><div class="explode-top"><label for="explode-slider">整车拆解</label><strong id="explode-pct">0%</strong></div><input id="explode-slider" class="explode-slider" type="range" min="0" max="100" value="0" data-car-control disabled><div class="extra-actions-row"><button id="explode-toggle-btn" class="mini-feature-btn" type="button" data-car-control disabled>' + icon('grid') + '<span id="explode-toggle-label">全拆开</span></button><button id="xray-btn" class="mini-feature-btn" type="button" data-car-control aria-pressed="false" disabled>' + icon('book') + '<span id="xray-label">X 光透视</span></button></div><div class="part-chips" role="group" aria-label="零件细节百科">' + CAR_PART_GUIDES.map((p) => '<button type="button" class="part-chip" data-part-guide="' + p.id + '" data-car-control disabled>' + p.name.replace(/V6 \/ V8 /, '').slice(0, 5) + '</button>').join('') + '</div></div></section>',
    '    <section class="control-section"><h3 class="section-title">展台自动试跑</h3>' + roadChoices() + '<button class="drive-button" data-action="drive" data-car-control aria-label="跑一跑" aria-busy="false" disabled><span class="drive-icon">' + icon('road') + '</span><span class="button-copy"><strong id="drive-label">跑一跑</strong><small id="drive-description">开上一段崎岖的越野路</small></span><span class="spring-arrow">' + icon('arrow') + '</span><span class="drive-progress"></span></button></section>',
    '    </div><div id="build-panel" class="mode-panel build-panel" role="tabpanel" aria-labelledby="build-tab" hidden>', workshopMarkup(), '</div>',
    '    <div id="challenge-panel" class="mode-panel challenge-panel" role="tabpanel" aria-labelledby="challenge-tab" hidden>', challengeMarkup(), '</div>',
    '    </div>',
    '    <div class="discovery-note"><span class="note-icon">' + icon('sparkle') + '</span><div><span class="note-label">状态提示</span><p id="discovery-text" aria-live="polite">拖动 360° 赏车，点车门/前盖互动，或直接进入全屏试车场！</p></div></div>',
    '  </aside>',
    '</main>',
    '</div>',
    collectionMarkup(),
  ].join('');

  const query = <T extends Element>(selector: string): T => host.querySelector<T>(selector)!;
  const stageEl = query<HTMLElement>('#stage');
  const controlsPanel = query<HTMLElement>('#controls');
  const drawerToggleBtn = query<HTMLButtonElement>('#drawer-toggle-btn');
  const studioThemeBtn = query<HTMLButtonElement>('#studio-theme-btn');
  const orbitBtn = query<HTMLButtonElement>('#orbit-button');
  const sceneHost = query<HTMLElement>('#scene');
  const partHotspotsEl = query<HTMLElement>('#part-hotspots');
  const hotspotPins = new Map<CarPartId, HTMLButtonElement>();
  host.querySelectorAll<HTMLButtonElement>('[data-hotspot-id]').forEach((btn) => {
    hotspotPins.set(btn.dataset.hotspotId as CarPartId, btn);
  });
  const explodeLabBar = query<HTMLElement>('#explode-lab-bar');
  const stageExplodeSlider = query<HTMLInputElement>('#stage-explode-slider');
  const stageExplodePct = query<HTMLElement>('#stage-explode-pct');
  const labXrayBtn = query<HTMLButtonElement>('#lab-xray-btn');
  const labPinsBtn = query<HTMLButtonElement>('#lab-pins-btn');
  const driveMapBar = query<HTMLElement>('#drive-map-bar');
  const minimap = new DriveMinimap(query<HTMLCanvasElement>('#drive-minimap'));
  const minimapCaption = query<HTMLElement>('#minimap-caption');
  let showHotspots = true;
  let drawerCollapsed = false;
  let lastGuardrailHintAt = 0;
  let activeBeaconPos: [number, number] | null = null;
  const feedback = query<HTMLElement>('#scene-feedback');
  const cameraTools = query<HTMLElement>('#camera-tools');
  const showroomBar = query<HTMLElement>('#showroom-bar');
  const showroomCountPill = query<HTMLElement>('#showroom-count-pill');
  const driveHud = query<HTMLElement>('#drive-hud');
  const driveZoneLabel = query<HTMLElement>('#drive-zone-label');
  const driveSpeedNum = query<HTMLElement>('#drive-speed-num');
  const driveCamLabel = query<HTMLElement>('#drive-cam-label');
  const missionBanner = query<HTMLElement>('#mission-banner');
  const missionBannerTitle = query<HTMLElement>('#mission-banner-title');
  const missionBannerDetail = query<HTMLElement>('#mission-banner-detail');
  const missionRunner = new MissionRunner();
  let customTrackFinish: [number, number] | null = null;
  let customTrackFinished = false;
  let lastMissionTick = 0;
  const freeDriveButton = query<HTMLButtonElement>('#free-drive-button');
  const equipmentButton = query<HTMLButtonElement>('#equipment-btn');
  const driveEquipButton = query<HTMLButtonElement>('#drive-equip-btn');
  const driveXrayButton = query<HTMLButtonElement>('#drive-xray-btn');
  const wiperButton = query<HTMLButtonElement>('#wiper-btn');
  const liftButton = query<HTMLButtonElement>('#lift-btn');
  const explodeSlider = query<HTMLInputElement>('#explode-slider');
  const explodePct = query<HTMLElement>('#explode-pct');
  const explodeToggleBtn = query<HTMLButtonElement>('#explode-toggle-btn');
  const xrayButton = query<HTMLButtonElement>('#xray-btn');
  const partCard = query<HTMLElement>('#part-card');
  let inspectedPartId: CarPartId | null = null;
  const actionButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-action]')];
  const viewButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-view]')];
  const timeButtons = [...host.querySelectorAll<HTMLButtonElement>('button[data-time]')];
  const weatherButton = query<HTMLButtonElement>('#weather-button');
  const mapButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-offroad-map]')];
  const resetButton = query<HTMLButtonElement>('#reset-button');
  const soundButton = query<HTMLButtonElement>('#sound-button');
  const sounds = new Sounds();

  let garage: Garage | null = null;
  let ready = false;
  let disposed = false;
  let frame = 0;
  let previousSuspension = 'idle';
  let previousDriving = 'idle';
  let lastZone = '';
  let lastStruggle: string | null = null;
  let selectedRoad: RoadKind = DEFAULT_ROAD;
  const roadButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-road]')];

  const activeKeys = { up: false, down: false, left: false, right: false, brake: false };

  function syncEquipmentUi(): void {
    const roof = familyStore.draft.roof;
    const hasEquip = roof === 'lightbar' || roof === 'spotlight' || roof === 'tent';
    const on = Boolean(garage?.isEquipmentActive);
    const labelMap: Record<string, [string, string]> = {
      lightbar: ['开警灯爆闪', '关警灯'],
      spotlight: ['开探照灯', '关探照灯'],
      tent: ['展开帐篷', '收起帐篷'],
    };
    const text = hasEquip ? labelMap[roof][on ? 1 : 0] : '装警灯/射灯';
    equipmentButton.disabled = !ready || !hasEquip;
    equipmentButton.setAttribute('aria-pressed', String(hasEquip && on));
    query('#equipment-label').textContent = text;
    driveEquipButton.hidden = !hasEquip;
    driveEquipButton.setAttribute('aria-pressed', String(hasEquip && on));
    query('#drive-equip-label').textContent = text;
  }

  function syncLiftUi(): void {
    const lifted = Boolean(garage?.isLiftActive);
    const freeDriving = Boolean(garage?.isFreeDriving);
    const driving = Boolean(garage && garage.controller.state.driving !== 'idle');
    liftButton.disabled = !ready || freeDriving || driving;
    liftButton.setAttribute('aria-pressed', String(lifted));
    query('#lift-label').textContent = lifted ? '放下' : '举升';
  }

  function setDrawerCollapsed(collapsed: boolean): void {
    drawerCollapsed = collapsed;
    controlsPanel.classList.toggle('is-collapsed', collapsed);
    drawerToggleBtn.classList.toggle('is-collapsed', collapsed);
    drawerToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    query('.handle-arrow').textContent = collapsed ? '‹' : '›';
    query('#drawer-toggle-label').textContent = collapsed ? '打开工具箱' : '收起';
  }

  drawerToggleBtn.addEventListener('click', () => {
    setDrawerCollapsed(!drawerCollapsed);
    sounds.play('click');
  });

  const workshop = new Workshop({
    root: host,
    store: familyStore,
    garage: () => garage,
    ready: () => ready,
    note,
    sound: () => sounds.play('click'),
    onDesignChanged: () => syncEquipmentUi(),
    onModeChanged: (mode) => {
      if (mode !== 'challenge') {
        challengePanel.setPreviewing(false);
      }
    },
  });

  function startMission(id: MissionId): void {
    if (!ready || !garage) return;
    const def = missionRunner.start(id);
    if (!def) return;
    customTrackFinish = null;
    customTrackFinished = false;
    lastMissionTick = performance.now();
    if (garage.isFreeDriving) garage.setFreeDrive(false);
    garage.setFreeDrive(true);
    if (def.preferredTime) applyTimeOfDay(def.preferredTime);
    const [sx, sz, sh] = def.startPos;
    garage.resetFreeDrivePosition(sx, sz, sh);
    const cp = missionRunner.currentCheckpoint;
    activeBeaconPos = cp ? [cp.x, cp.z] : null;
    garage.setTargetBeacon(activeBeaconPos);
    syncFreeDriveUi();
    missionBanner.hidden = false;
    missionBanner.classList.remove('is-won');
    missionBannerTitle.textContent = '任务：' + def.title;
    missionBannerDetail.textContent = def.description;
    challengePanel.setActiveMission(id);
    sounds.play('engine');
    note('任务「' + def.title + '」开始！' + def.hint + '。');
  }

  function startCustomTrack(track: SavedTrack): void {
    if (!ready || !garage) return;
    missionRunner.stop();
    challengePanel.setActiveMission(null);
    customTrackFinished = false;
    customTrackFinish = garage.enterCustomTrack(track);
    activeBeaconPos = customTrackFinish;
    syncFreeDriveUi();
    driveZoneLabel.textContent = '自建赛道 · ' + track.name;
    minimapCaption.textContent = track.name;
    missionBanner.hidden = false;
    missionBanner.classList.remove('is-won');
    missionBannerTitle.textContent = '赛道：' + track.name;
    missionBannerDetail.textContent = customTrackFinish ? '沿着红白路缘与黑黄弯道箭牌，冲向终点拱门！' : '自由驰骋在你亲手拼的 3D 护栏赛道！';
    sounds.play('engine');
    note('开上自己拼的「' + track.name + '」啦！看弯道箭牌和右上角小地图提前转弯！');
  }

  const challengePanel = new ChallengePanel({
    root: host,
    store: familyStore,
    ready: () => ready,
    onStartMission: startMission,
    onRunTrack: startCustomTrack,
    onPreviewTrack: (track) => {
      if (!ready || !garage) return;
      garage.previewCustomTrack(track);
    },
    note,
    sound: () => sounds.play('click'),
  });

  function note(text: string): void {
    query<HTMLElement>('#discovery-text').textContent = text;
  }

  function syncDriveInput(): void {
    if (!garage || !garage.isFreeDriving) return;
    const throttle = (activeKeys.up ? 1 : 0) - (activeKeys.down ? 1 : 0);
    const steer = (activeKeys.right ? 1 : 0) - (activeKeys.left ? 1 : 0);
    garage.setDriveInput({ throttle, steer, brake: activeKeys.brake });
  }

  function clearDriveKeys(): void {
    activeKeys.up = false;
    activeKeys.down = false;
    activeKeys.left = false;
    activeKeys.right = false;
    activeKeys.brake = false;
    host.querySelectorAll<HTMLButtonElement>('[data-drive-key]').forEach((b) => b.classList.remove('is-pressed'));
    garage?.setDriveInput({ throttle: 0, steer: 0, brake: false });
  }

  function syncFreeDriveUi(): void {
    const active = Boolean(garage?.isFreeDriving);
    const isCustom = Boolean(garage?.currentCustomTrack);
    stageEl.dataset.freeDrive = String(active);
    cameraTools.hidden = active;
    driveHud.hidden = !active;
    driveMapBar.hidden = isCustom;
    explodeLabBar.hidden = true;
    partHotspotsEl.hidden = true;
    // Automatically collapse side panel in free drive so driving gets 100% full-screen stage
    if (active) setDrawerCollapsed(true);
    else setDrawerCollapsed(false);
    freeDriveButton.setAttribute('aria-pressed', String(active));
    query('#free-drive-label').textContent = active ? '回到车库展台' : '去试车场开车';
    query('#free-drive-desc').textContent = active ? '正在开放试车场自由驾驶中' : '4 张越野地图 · 全屏自由驾驶';
    if (!active) {
      sounds.stopEngine();
      clearDriveKeys();
      missionRunner.stop();
      challengePanel.setActiveMission(null);
      customTrackFinish = null;
      customTrackFinished = false;
      activeBeaconPos = null;
      missionBanner.hidden = true;
    } else {
      partCard.hidden = true;
      inspectedPartId = null;
      explodeSlider.value = '0';
      explodePct.textContent = '0%';
      stageExplodeSlider.value = '0';
      stageExplodePct.textContent = '0%';
      query('#explode-toggle-label').textContent = '全拆开';
      if (!isCustom && garage) {
        const meta = OFFROAD_MAPS.find((m) => m.id === garage!.currentOffroadMap);
        minimapCaption.textContent = meta ? meta.label : '小地图';
      }
    }
    if (garage) updateState(garage.controller.state);
  }

  function onDriveUpdate(s: DrivePhysicsState): void {
    const kmh = Math.round(Math.abs(s.speed) * 4.2);
    driveSpeedNum.textContent = String(kmh);
    if (garage) {
      minimap.render({
        x: s.x,
        z: s.z,
        heading: s.heading,
        customTrack: garage.currentCustomTrack,
        offroadMap: garage.currentOffroadMap,
        beacon: activeBeaconPos,
      });
    }
    if (s.hitGuardrail && garage?.currentCustomTrack) {
      const now = performance.now();
      if (now - lastGuardrailHintAt > 2600) {
        lastGuardrailHintAt = now;
        note('擦到赛道护栏啦！留意弯道外侧黑黄箭牌和右上角小地图提前打方向！');
      }
    }
    const speedRatio = Math.min(1, Math.abs(s.speed) / 14);
    const throttle = (activeKeys.up ? 1 : 0) - (activeKeys.down ? 1 : 0);
    sounds.setEngine(speedRatio, throttle, garage?.currentEngineVoice ?? 'v6');
    if (s.struggling && s.struggling !== lastStruggle) {
      lastStruggle = s.struggling;
      const tips = {
        climb: '这个坡好陡！试试去「改一改」换大脚轮、升高底盘或换 V8 发动机再冲！',
        water: '水有点深，底盘抬高或换大脚怪兽会趟得更快哦！',
        rock: '乱石路有点滑，换成越野轮或大脚轮抓地更稳！',
      };
      note(tips[s.struggling]);
    } else if (!s.struggling) {
      lastStruggle = null;
    }
    if (s.zone !== lastZone && !garage?.currentCustomTrack) {
      lastZone = s.zone;
      const meta = PROVING_GROUND_ZONES.find((z) => z.id === s.zone);
      if (meta) {
        driveZoneLabel.textContent = meta.label;
        if (!missionRunner.current) note('开进「' + meta.label + '」啦！' + meta.hint + '。');
      }
    }

    // Mission progression & beacon update
    if (missionRunner.current && garage) {
      const now = performance.now();
      const dt = lastMissionTick ? (now - lastMissionTick) / 1000 : 0.016;
      lastMissionTick = now;
      const res = missionRunner.update(dt, s, garage.controller.pose.lights);
      if (res.progress) {
        const p = res.progress;
        if (res.justCompleted) {
          garage.setTargetBeacon(null);
          familyStore.earnBadge(p.mission.id);
          challengePanel.renderMissions();
          sounds.play('win');
          missionBanner.classList.add('is-won');
          missionBannerTitle.textContent = '★ 任务完成：' + p.mission.title + '！';
          missionBannerDetail.textContent = '获得「' + p.mission.badge + '」徽章（用时 ' + p.elapsed.toFixed(1) + ' 秒）';
          note('太棒了！完成「' + p.mission.title + '」，点亮了「' + p.mission.badge + '」徽章！');
        } else if (res.justAdvanced) {
          const nextCp = missionRunner.currentCheckpoint;
          activeBeaconPos = nextCp ? [nextCp.x, nextCp.z] : null;
          garage.setTargetBeacon(activeBeaconPos);
          sounds.play('click');
        } else if (!p.completed) {
          const hint = p.needLightsHint
            ? '请先点亮车灯（按 L）！'
            : p.needStopHint
              ? '就在这里！踩下刹车稳稳停住！'
              : '目标「' + p.nextLabel + '」距离 ' + Math.round(p.distanceToTarget) + ' 米（' + p.stepIndex + '/' + p.totalSteps + '）';
          missionBannerDetail.textContent = hint;
        }
      }
    }

    // Custom track finish arch check
    if (customTrackFinish && !customTrackFinished && garage?.currentCustomTrack) {
      const dist = Math.hypot(s.x - customTrackFinish[0], s.z - customTrackFinish[1]);
      if (dist <= 4.2) {
        customTrackFinished = true;
        garage.setTargetBeacon(null);
        sounds.play('win');
        missionBanner.classList.add('is-won');
        missionBannerTitle.textContent = '★ 冲过终点拱门！';
        missionBannerDetail.textContent = '成功跑完「' + garage.currentCustomTrack.name + '」！可以再换条赛道或改辆新车挑战！';
        note('恭喜冲线！跑完了自己设计的「' + garage.currentCustomTrack.name + '」！');
      }
    }
  }

  function handleDirectPartClick(part: InteractivePart): void {
    if (!ready || !garage) return;
    if (part === 'lights') {
      const on = garage.toggleLights();
      sounds.play('click');
      note(on ? '直接点车头开灯啦！切到「夜晚」看看照亮前方的效果。' : '车灯关上啦。');
      return;
    }
    const open = garage.toggle(part);
    sounds.play('door');
    note(partNotes[part][open ? 0 : 1]);
  }

  function updateState(state: CarState): void {
    const freeDriving = Boolean(garage?.isFreeDriving);
    for (const part of ['doors', 'hood', 'trunk'] as const) {
      const button = query<HTMLButtonElement>('[data-action="' + part + '"]');
      button.setAttribute('aria-pressed', String(state[part]));
      button.querySelector('.part-state')!.textContent = state[part] ? '打开啦' : '关着';
    }
    query('[data-action="lights"]').setAttribute('aria-pressed', String(state.lights));
    query('#light-description').textContent = state.lights ? '前灯、尾灯都亮啦' : '照亮小小的冒险';
    const driving = state.driving !== 'idle';
    const busyMode = driving || freeDriving || Boolean(garage?.isShowroomActive) || Boolean(garage?.isTrackPreviewActive);
    explodeSlider.disabled = !ready || busyMode;
    explodeToggleBtn.disabled = !ready || busyMode;
    query<HTMLButtonElement>('#stage-explode-btn').disabled = !ready || busyMode;
    host.querySelectorAll<HTMLButtonElement>('[data-part-guide]').forEach((b) => { b.disabled = !ready || busyMode; });
    if (busyMode) {
      explodeLabBar.hidden = true;
      partHotspotsEl.hidden = true;
      partCard.hidden = true;
    }
    for (const button of roadButtons) button.disabled = !ready || driving || freeDriving;
    const road = ROAD_OPTIONS.find((item) => item.id === selectedRoad)!;
    query('#road-hint').textContent = driving ? '正在跑' + road.label + '，停下后可以换路' : road.description;
    for (const part of ['doors', 'hood', 'trunk'] as const) {
      query<HTMLButtonElement>('[data-action="' + part + '"]').disabled = !ready || driving || freeDriving;
    }
    const spring = query<HTMLButtonElement>('[data-action="suspension"]');
    const busy = state.suspension !== 'idle';
    spring.disabled = !ready || busy || driving || freeDriving;
    spring.setAttribute('aria-busy', String(busy));
    query('#spring-label').textContent = state.suspension === 'idle' ? '压一压' : state.suspension === 'returning' ? '弹回来啦' : '压下去啦';
    query('#spring-description').textContent = busy ? '看，轮子还稳稳地站着' : '看看弹簧怎么动';
    if (state.suspension === 'idle' && previousSuspension !== 'idle') note('弹簧压下去，又弹回来。小车的减震真有趣！');
    previousSuspension = state.suspension;
    const drive = query<HTMLButtonElement>('[data-action="drive"]');
    drive.disabled = !ready || driving || busy || freeDriving;
    drive.setAttribute('aria-busy', String(driving));
    const driveLabels: Record<CarState['driving'], [string, string]> = {
      idle: ['跑一跑', '去' + road.label + '上试一试'],
      starting: ['出发啦', '轮子转起来，慢慢加速'],
      cruising: [selectedRoad === 'flat' ? '稳稳前进中' : '起伏前进中', road.description],
      stopping: ['快到啦', '慢慢停稳，回到车库'],
    };
    query('#drive-label').textContent = driveLabels[state.driving][0];
    query('#drive-description').textContent = driveLabels[state.driving][1];
    if (state.driving === 'idle' && previousDriving !== 'idle') note('跑完一圈回来啦！也可以点「去试车场开车」自己掌控方向盘！');
    previousDriving = state.driving;
    syncEquipmentUi();
    syncLiftUi();
  }

  function updateView(view: ViewName): void {
    for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    sceneHost.dataset.view = view;
  }

  function applyTimeOfDay(tod: TimeOfDay): void {
    if (!ready || !garage) return;
    garage.setTimeOfDay(tod);
    stageEl.dataset.time = tod;
    for (const btn of timeButtons) btn.setAttribute('aria-pressed', String(btn.dataset.time === tod));
    sounds.play('click');
    const hints: Record<TimeOfDay, string> = {
      day: '晴朗白天，车身细节看得清清楚楚。',
      sunset: '金色黄昏来啦，落日洒在车身上真暖和！',
      night: '星光夜晚！车灯自动点亮，快开进试车场试试照亮黑夜吧！',
    };
    note(hints[tod]);
  }

  function showError(): void {
    ready = false;
    sceneHost.setAttribute('aria-busy', 'false');
    feedback.hidden = false;
    feedback.classList.add('is-error');
    query('#feedback-title').textContent = '小车还没准备好';
    query('#feedback-description').textContent = '请重新试试，或换一个支持三维显示的浏览器。';
    query<HTMLButtonElement>('#retry-button').hidden = false;
    host.querySelectorAll<HTMLButtonElement>('[data-car-control]').forEach((button) => { button.disabled = true; });
  }

  const familyBarCleanup = mountFamilyBar(
    host,
    familyStore,
    () => { workshop.reloadDraft(); garage?.reset(); },
    options.onLogout ?? (() => window.location.reload()),
  );

  frame = requestAnimationFrame(() => {
    if (disposed) return;
    try {
      garage = new Garage(sceneHost, {
        onState: updateState,
        onView: updateView,
        onError: showError,
        onDriveUpdate,
        onPartClick: handleDirectPartClick,
        onPartInspect: (partId) => inspectPart(partId),
        onSplash: () => sounds.play('splash'),
        onHotspotsUpdate: updateHotspots,
        onExplodeChange: (factor) => syncExplodeUi(Math.round(factor * 100)),
        onReady: () => {
          ready = true;
          feedback.hidden = true;
          sceneHost.setAttribute('aria-busy', 'false');
          host.querySelectorAll<HTMLButtonElement>('[data-car-control]').forEach((button) => { button.disabled = false; });
          updateState(garage!.controller.state);
          workshop.refresh();
          host.dataset.ready = 'true';
        },
      });
      workshop.applyDraft();
      if (import.meta.env.DEV) {
        window.__garageTest = {
          snapshot: () => garage!.inspect(),
          drive: () => garage!.startDrive(),
          setFreeDrive: (active: boolean) => {
            garage!.setFreeDrive(active);
            syncFreeDriveUi();
          },
          setTimeOfDay: (tod: TimeOfDay) => applyTimeOfDay(tod),
          setDriveInput: (input: Partial<DriveInput>) => garage!.setDriveInput(input),
          cycleDriveCamera: () => {
            const mode = garage!.cycleDriveCamera();
            driveCamLabel.textContent = DRIVE_CAMERA_LABELS[mode];
            return mode;
          },
        };
      }
    } catch (error) {
      console.error('Unable to open the 3D garage:', error);
      showError();
    }
  });

  const partNotes: Record<OpenPart, [string, string]> = {
    doors: ['两边的车门打开啦，找找方向盘在哪里？', '车门关好啦。还想看看哪一处？'],
    hood: ['前盖下面藏着发动机，是小车的动力伙伴。', '前盖关好啦，发动机藏起来了。'],
    trunk: ['后箱打开啦，换到后面看看能装些什么。', '后箱关好啦，冒险装备都收好了。'],
  };

  function syncShowroomUi(): void {
    const active = Boolean(garage?.isShowroomActive);
    showroomBar.hidden = !active;
    if (active) cameraTools.hidden = true;
    else if (!garage?.isFreeDriving) cameraTools.hidden = false;
  }

  function openShowroom(): void {
    if (!ready || !garage) return;
    const dialog = host.querySelector<HTMLDialogElement>('#collection-dialog');
    if (dialog?.open) dialog.close();
    const designs = familyStore.cars.length
      ? familyStore.cars.map((c) => c.design)
      : [familyStore.draft];
    const count = garage.enterShowroom(designs);
    syncFreeDriveUi();
    syncShowroomUi();
    showroomCountPill.textContent = '家庭车展厅 · 共 ' + count + ' 辆爱车参展';
    sounds.play('win');
    note('欢迎来到家庭车展厅！拖动旋转欣赏你的 ' + count + ' 辆车队，还可以拍车队明信片留念！');
  }

  function takePostcard(): void {
    if (!ready || !garage) return;
    const isShowroom = garage.isShowroomActive;
    const meta = buildPostcardMeta({
      title: isShowroom ? familyStore.profile.name + ' 的家庭车队' : familyStore.draft.name,
      subtitle: isShowroom
        ? '共 ' + Math.min(6, Math.max(1, familyStore.cars.length)) + ' 辆爱车同台展出'
        : query<HTMLElement>('#vehicle-description').textContent || '小小车库作品',
      author: familyStore.profile.name,
      badgeCount: familyStore.badges.length,
    });
    const ok = downloadPostcard(garage.canvasElement, meta);
    sounds.play('click');
    note(ok ? '高清明信片「' + meta.filename + '」已生成并开始下载！' : '暂时无法生成明信片，请再试一次。');
  }

  function updateHotspots(positions: PartHotspotScreenPos[]): void {
    if (!garage || !showHotspots || garage.isFreeDriving || garage.controller.state.driving !== 'idle' || garage.isShowroomActive || garage.isTrackPreviewActive || garage.currentExplode < 0.12) {
      partHotspotsEl.hidden = true;
      return;
    }
    partHotspotsEl.hidden = false;
    for (const pos of positions) {
      const btn = hotspotPins.get(pos.id);
      if (!btn) continue;
      btn.hidden = !pos.visible;
      if (pos.visible) {
        btn.style.transform = 'translate(' + Math.round(pos.x) + 'px,' + Math.round(pos.y) + 'px) translate(-50%,-50%)';
        btn.classList.toggle('is-active', pos.id === inspectedPartId);
      }
    }
  }

  function syncExplodeUi(pct: number): void {
    explodeSlider.value = String(pct);
    explodePct.textContent = pct + '%';
    stageExplodeSlider.value = String(pct);
    stageExplodePct.textContent = pct + '%';
    query('#explode-toggle-label').textContent = pct >= 50 ? '装回去' : '全拆开';
    const exploded = pct >= 10 && !garage?.isFreeDriving;
    explodeLabBar.hidden = !exploded;
    stageEl.dataset.exploded = String(exploded);
    if (!exploded) {
      partHotspotsEl.hidden = true;
      partCard.hidden = true;
      inspectedPartId = null;
    }
  }

  function inspectPart(partId: CarPartId): void {
    if (!ready || !garage || garage.isFreeDriving) return;
    const guide = findCarPart(partId);
    if (!guide) return;
    inspectedPartId = partId;
    if (garage.currentExplode < 0.45) {
      garage.setExplode(0.85);
      syncExplodeUi(85);
    }
    garage.focusCarPart(partId);
    partCard.hidden = false;
    query('#part-card-cat').textContent = guide.category;
    query('#part-card-title').textContent = guide.name;
    query('#part-card-summary').textContent = guide.kidSummary;
    query('#part-card-fact').textContent = '小知识：' + guide.funFact;
    query('#part-demo-label').textContent = guide.demoLabel;
    sounds.play('click');
    note('正在近看「' + guide.name + '」：' + guide.kidSummary);
  }

  const applyExplodePct = (pct: number) => {
    if (!ready || !garage) return;
    garage.setExplode(pct / 100);
    syncExplodeUi(pct);
    if (pct === 0) garage.clearPartFocus();
    else if (pct >= 50) note('整车 8 层机械已拆开！支持右键平移、滚轮拉近，点 3D 标点即可聚焦零件！');
  };

  explodeSlider.addEventListener('input', () => applyExplodePct(Number(explodeSlider.value)));
  stageExplodeSlider.addEventListener('input', () => applyExplodePct(Number(stageExplodeSlider.value)));

  explodeToggleBtn.addEventListener('click', () => {
    if (!ready || !garage) return;
    const nextPct = garage.currentExplode >= 0.5 ? 0 : 100;
    applyExplodePct(nextPct);
    sounds.play('door');
    note(nextPct === 100 ? '全车零件爆炸展开！快点击 3D 标点或滚轮凑近看发动机、红卡钳和弹簧！' : '所有零件重新拼装回整车啦！');
  });

  query('#stage-explode-btn').addEventListener('click', () => {
    if (!ready || !garage) return;
    const opening = garage.currentExplode < 0.5;
    applyExplodePct(opening ? 100 : 0);
    if (opening) setDrawerCollapsed(true);
    sounds.play('door');
  });

  query('#lab-close-btn').addEventListener('click', () => {
    applyExplodePct(0);
    setDrawerCollapsed(false);
    sounds.play('door');
  });

  labPinsBtn.addEventListener('click', () => {
    showHotspots = !showHotspots;
    labPinsBtn.setAttribute('aria-pressed', String(showHotspots));
    partHotspotsEl.hidden = !showHotspots || !garage || garage.currentExplode < 0.12;
    sounds.play('click');
  });

  hotspotPins.forEach((btn, id) => {
    btn.addEventListener('click', () => inspectPart(id));
  });

  const handleToggleXRay = () => {
    if (!ready || !garage) return;
    const on = garage.toggleXRay();
    xrayButton.setAttribute('aria-pressed', String(on));
    driveXrayButton.setAttribute('aria-pressed', String(on));
    labXrayBtn.setAttribute('aria-pressed', String(on));
    query('#xray-label').textContent = on ? '关 X 光' : 'X 光透视';
    sounds.play('click');
    note(on ? 'X 光透视已开启！车壳变透明，可以一边开车一边看里面的风扇、传动轴和弹簧运转！' : '已恢复金属车漆外观。');
  };
  xrayButton.addEventListener('click', handleToggleXRay);
  driveXrayButton.addEventListener('click', handleToggleXRay);
  labXrayBtn.addEventListener('click', handleToggleXRay);

  studioThemeBtn.addEventListener('click', () => {
    if (!ready || !garage) return;
    const next: StudioTheme = garage.currentStudioTheme === 'obsidian' ? 'daylight' : 'obsidian';
    garage.setStudioTheme(next);
    host.dataset.studio = next;
    stageEl.dataset.studio = next;
    studioThemeBtn.setAttribute('aria-pressed', String(next === 'daylight'));
    query('#studio-theme-label').textContent = next === 'obsidian' ? '暗棚' : '明棚';
    sounds.play('click');
    note(next === 'obsidian' ? '已切到高级暗棚（Obsidian Studio），金属漆高光与车灯辉光更锐利。' : '已切到自然明棚（Daylight Studio），视野清爽明亮。');
  });

  orbitBtn.addEventListener('click', () => {
    if (!ready || !garage) return;
    const on = garage.toggleAutoOrbit();
    orbitBtn.setAttribute('aria-pressed', String(on));
    sounds.play('click');
    note(on ? '已开启展台电影感自动巡航环绕。' : '已停止自动巡航。');
  });

  host.querySelectorAll<HTMLButtonElement>('[data-paint-finish]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!ready || !garage) return;
      const finish = btn.dataset.paintFinish as PaintFinish;
      garage.setPaintFinish(finish);
      host.querySelectorAll<HTMLButtonElement>('[data-paint-finish]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      sounds.play('click');
      const labels: Record<PaintFinish, string> = {
        metallic: '金属清漆：带细腻金属闪片与锐利高光反射。',
        pearl: '珠光变色漆：随视角转动泛出虹彩光泽！',
        matte: '哑光质感漆：低反光硬派战术涂装。',
      };
      note(labels[finish]);
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-part-guide]').forEach((btn) => {
    btn.addEventListener('click', () => inspectPart(btn.dataset.partGuide as CarPartId));
  });

  query('#part-card-close').addEventListener('click', () => {
    partCard.hidden = true;
    inspectedPartId = null;
    garage?.clearPartFocus();
    sounds.play('click');
  });

  query('#part-demo-btn').addEventListener('click', () => {
    if (!inspectedPartId || !garage) return;
    const guide = findCarPart(inspectedPartId);
    if (!guide) return;
    garage.runPartDemo(guide.demoAction);
    sounds.play(guide.demoAction === 'compress-spring' ? 'spring' : guide.demoAction === 'open-doors' ? 'door' : 'engine');
    note('正在演示「' + guide.name + '」的工作过程！');
  });

  const stepPart = (delta: number) => {
    const idx = inspectedPartId ? CAR_PART_GUIDES.findIndex((p) => p.id === inspectedPartId) : 0;
    const next = CAR_PART_GUIDES[(idx + delta + CAR_PART_GUIDES.length) % CAR_PART_GUIDES.length];
    inspectPart(next.id);
  };
  query('#part-prev-btn').addEventListener('click', () => stepPart(-1));
  query('#part-next-btn').addEventListener('click', () => stepPart(1));

  query('#open-showroom-btn').addEventListener('click', openShowroom);
  query('#exit-showroom-btn').addEventListener('click', () => {
    if (!garage) return;
    garage.exitShowroom();
    syncShowroomUi();
    sounds.play('click');
    note('回到单车展台啦，可以继续改装或开进试车场！');
  });
  query('#photo-button').addEventListener('click', takePostcard);
  query('#showroom-photo-btn').addEventListener('click', takePostcard);

  freeDriveButton.addEventListener('click', () => {
    if (!ready || !garage) return;
    if (garage.isShowroomActive) { garage.exitShowroom(); syncShowroomUi(); }
    const next = !garage.isFreeDriving;
    garage.setFreeDrive(next);
    lastZone = '';
    syncFreeDriveUi();
    sounds.play(next ? 'engine' : 'click');
    note(next ? '进入开放越野试车场啦！用方向键/WASD 或底部踏板开车去探索五大测试区吧！' : '回到车库展台，可以继续开关车门或改装小车。');
  });

  query('#exit-drive-btn').addEventListener('click', () => {
    if (!ready || !garage) return;
    garage.setFreeDrive(false);
    syncFreeDriveUi();
    sounds.play('click');
    note('回到车库展台啦，试试换个轮胎或颜色再去跑！');
  });

  query('#drive-cam-btn').addEventListener('click', () => {
    if (!ready || !garage) return;
    const mode = garage.cycleDriveCamera();
    driveCamLabel.textContent = DRIVE_CAMERA_LABELS[mode];
    sounds.play('click');
    note('已切换为「' + DRIVE_CAMERA_LABELS[mode] + '」。');
  });

  query('#drive-home-btn').addEventListener('click', () => {
    if (!ready || !garage) return;
    garage.resetFreeDrivePosition();
    sounds.play('click');
    note('回到出发坪中央，准备重新出发！');
  });

  const triggerEquipment = () => {
    if (!ready || !garage) return;
    const roof = familyStore.draft.roof;
    if (roof !== 'lightbar' && roof !== 'spotlight' && roof !== 'tent') return;
    const on = garage.toggleEquipment();
    syncEquipmentUi();
    if (roof === 'lightbar') {
      sounds.play(on ? 'siren' : 'click');
      note(on ? '红蓝警灯爆闪开启！特警出动！' : '警灯已关闭。');
    } else if (roof === 'spotlight') {
      sounds.play('click');
      note(on ? '车顶四联探照灯全亮，夜晚也能看清远方！' : '探照灯已关闭。');
    } else {
      sounds.play('door');
      note(on ? '车顶露营帐篷撑开并亮起暖灯啦！' : '露营帐篷收好啦。');
    }
  };
  equipmentButton.addEventListener('click', triggerEquipment);
  driveEquipButton.addEventListener('click', triggerEquipment);

  liftButton.addEventListener('click', () => {
    if (!ready || !garage) return;
    const lifted = garage.toggleLift();
    syncLiftUi();
    sounds.play('spring');
    note(lifted ? '举升机把小车托起来啦！拖动视角低头看看底盘传动轴、差速器包、排气管和四根避震弹簧吧！' : '小车稳稳落回展台啦。');
  });

  const toggleWipers = () => {
    if (!ready || !garage) return;
    const on = garage.toggleWipers();
    wiperButton.setAttribute('aria-pressed', String(on));
    query('#wiper-label').textContent = on ? '关雨刮' : '雨刮';
    sounds.play('click');
    note(on ? '双雨刮来回摆动啦！切到「前面」或「驾驶舱」视角看得更清楚！' : '雨刮停回挡风玻璃下方啦。');
  };
  wiperButton.addEventListener('click', toggleWipers);

  const triggerHorn = () => {
    if (!ready) return;
    sounds.play('horn');
    note('嘀嘀——！小车鸣笛啦！' + (sounds.isEnabled ? '' : '（点右上角「声音关」开启声音就能听见哦）'));
  };
  query('#drive-horn-btn').addEventListener('click', triggerHorn);
  query('#panel-horn-btn').addEventListener('click', triggerHorn);

  // Touch / mouse press pedals for iPad & desktop
  host.querySelectorAll<HTMLButtonElement>('[data-drive-key]').forEach((btn) => {
    const key = btn.dataset.driveKey as keyof typeof activeKeys;
    const press = (e: PointerEvent) => {
      e.preventDefault();
      btn.classList.add('is-pressed');
      activeKeys[key] = true;
      syncDriveInput();
    };
    const release = () => {
      btn.classList.remove('is-pressed');
      activeKeys[key] = false;
      syncDriveInput();
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });

  const isTypingTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!ready || !garage || isTypingTarget(event.target)) return;
    const lower = event.key.toLowerCase();
    if (lower === 'h') {
      triggerHorn();
      return;
    }
    if (lower === 'k') {
      triggerEquipment();
      return;
    }
    if (lower === 'v') {
      toggleWipers();
      return;
    }
    if (lower === 'l' && garage.isFreeDriving) {
      garage.toggleLights();
      sounds.play('click');
      return;
    }
    if (!garage.isFreeDriving) return;

    if (lower === 'w' || event.key === 'ArrowUp') { activeKeys.up = true; event.preventDefault(); }
    else if (lower === 's' || event.key === 'ArrowDown') { activeKeys.down = true; event.preventDefault(); }
    else if (lower === 'a' || event.key === 'ArrowLeft') { activeKeys.left = true; event.preventDefault(); }
    else if (lower === 'd' || event.key === 'ArrowRight') { activeKeys.right = true; event.preventDefault(); }
    else if (event.key === ' ') { activeKeys.brake = true; event.preventDefault(); }
    else if (lower === 'c') {
      const mode = garage.cycleDriveCamera();
      driveCamLabel.textContent = DRIVE_CAMERA_LABELS[mode];
      sounds.play('click');
    } else if (lower === 'r') {
      garage.resetFreeDrivePosition();
      sounds.play('click');
    }
    syncDriveInput();
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (!garage?.isFreeDriving) return;
    const lower = event.key.toLowerCase();
    if (lower === 'w' || event.key === 'ArrowUp') activeKeys.up = false;
    else if (lower === 's' || event.key === 'ArrowDown') activeKeys.down = false;
    else if (lower === 'a' || event.key === 'ArrowLeft') activeKeys.left = false;
    else if (lower === 'd' || event.key === 'ArrowRight') activeKeys.right = false;
    else if (event.key === ' ') activeKeys.brake = false;
    syncDriveInput();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearDriveKeys);

  timeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      applyTimeOfDay(button.dataset.time as TimeOfDay);
    });
  });

  weatherButton.addEventListener('click', () => {
    if (!ready || !garage) return;
    const mode = garage.toggleWeather();
    weatherButton.setAttribute('aria-pressed', String(mode === 'rain'));
    wiperButton.setAttribute('aria-pressed', String(garage.isWipersActive));
    query('#wiper-label').textContent = garage.isWipersActive ? '关雨刮' : '雨刮';
    sounds.play('click');
    note(mode === 'rain' ? '下起小雨啦！挡风玻璃双雨刮已自动开启，去试车场体验雨中越野吧！' : '雨停放晴啦！');
  });

  mapButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!ready || !garage) return;
      const mapId = btn.dataset.offroadMap as OffroadMapId;
      missionRunner.stop();
      challengePanel.setActiveMission(null);
      customTrackFinish = null;
      customTrackFinished = false;
      missionBanner.hidden = true;
      garage.setOffroadMap(mapId);
      for (const b of mapButtons) b.setAttribute('aria-pressed', String(b === btn));
      const meta = OFFROAD_MAPS.find((m) => m.id === mapId)!;
      driveZoneLabel.textContent = meta.label;
      sounds.play('click');
      note('已切换到「' + meta.label + '」：' + meta.tagline + '！');
    });
  });

  actionButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!ready || !garage) return;
      const action = button.dataset.action;
      if (action === 'doors' || action === 'hood' || action === 'trunk') {
        const open = garage.toggle(action);
        sounds.play('door');
        note(partNotes[action][open ? 0 : 1]);
      } else if (action === 'lights') {
        const on = garage.toggleLights();
        sounds.play('click');
        note(on ? '前面暖暖的白灯，后面红红的尾灯。切到「夜晚」看看更炫酷！' : '车灯关上啦，接着探索小车吧。');
      } else if (action === 'suspension') {
        if (garage.pressSuspension()) {
          sounds.play('spring');
          note('仔细看，车身压低了，轮子还在原来的地方。');
        }
      } else if (action === 'drive') {
        if (garage.startDrive()) {
          sounds.play('engine');
          note('小车出发啦！' + ROAD_OPTIONS.find((road) => road.id === selectedRoad)!.description + '。');
        }
      }
    });
  });

  roadButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!ready || !garage) return;
      const kind = button.dataset.road as RoadKind;
      if (!garage.setRoad(kind)) return;
      selectedRoad = kind;
      for (const choice of roadButtons) choice.setAttribute('aria-pressed', String(choice === button));
      updateState(garage.controller.state);
      sounds.play('click');
      note('道路选好啦，点「跑一跑」出发！');
    });
  });

  viewButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!ready || !garage) return;
      garage.setView(button.dataset.view as Exclude<ViewName, 'free'>);
      sounds.play('click');
    });
  });
  resetButton.addEventListener('click', () => {
    if (!ready || !garage) return;
    garage.reset();
    sounds.play('click');
    note(garage.isFreeDriving ? '小车回到出发坪啦，准备再跑一圈！' : '小车准备好啦！你的改装还在，重新发现一个小秘密吧。');
  });
  soundButton.addEventListener('click', async () => {
    soundButton.disabled = true;
    const enabled = await sounds.toggle();
    soundButton.innerHTML = icon(enabled ? 'sound' : 'mute') + '<span>' + (enabled ? '声音开' : '声音关') + '</span>';
    soundButton.setAttribute('aria-pressed', String(enabled));
    soundButton.setAttribute('aria-label', enabled ? '声音：已开启' : '声音：已关闭');
    soundButton.disabled = false;
    if (enabled) sounds.play('click');
  });
  query('#retry-button').addEventListener('click', () => {
    if (options.onRestart) void options.onRestart();
    else window.location.reload();
  });

  return {
    async dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearDriveKeys);
      familyBarCleanup();
      workshop.dispose();
      challengePanel.dispose();
      garage?.dispose();
      sounds.dispose();
      await familyStore.dispose();
      delete window.__garageTest;
    },
  };
}
