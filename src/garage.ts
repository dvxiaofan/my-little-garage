import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CarController, type CarState, type OpenPart } from './controller.ts';
import { WHEEL_Z, createVehicle, type InteractivePart, type WheelGround } from './vehicle.ts';
import { createRoad, roadHeight, DEFAULT_ROAD, type RoadKind, type Road } from './terrain.ts';
import { designMeasurements, type CarDesign } from './customization.ts';
import { computeVehicleStats } from './vehicle-stats.ts';
import type { EngineVoice } from './sounds.ts';
import { createProvingGround, sampleProvingGround, type ProvingGround } from './proving-ground.ts';
import {
  TRACK_HALF,
  createCustomTrackMesh,
  findTrackPoint,
  sampleCustomTrack,
  type CustomTrackScene,
  type SavedTrack,
} from './track-builder.ts';
import { createShowroom, type ShowroomScene } from './showroom.ts';
import { findCarPart, type CarPartId, type PartDemoAction } from './exploded-view.ts';
import { createProceduralTextures, type ProceduralTextureSet } from './procedural-textures.ts';
import { createSkyWeather, type SkyWeatherRig, type WeatherMode } from './sky-weather.ts';
import {
  SEESAW_MAX_ANGLE,
  buildOffroadMapScene,
  sampleOffroadMap,
  updateSeesaw,
  type BuiltOffroadMap,
  type OffroadMapId,
  type SeesawState,
} from './maps.ts';
import {
  DrivePhysics,
  type DriveCapabilities,
  type DriveInput,
  type DrivePhysicsState,
  type GroundSampler,
} from './drive-physics.ts';

export type ViewName = 'home' | 'front' | 'side' | 'rear' | 'free';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type DriveCameraMode = 'chase' | 'cockpit' | 'orbit';

interface GarageOptions {
  onState: (state: CarState) => void;
  onView: (view: ViewName) => void;
  onReady: () => void;
  onError: () => void;
  onDriveUpdate?: (state: DrivePhysicsState) => void;
  onPartClick?: (part: InteractivePart) => void;
  onPartInspect?: (partId: CarPartId) => void;
  onSplash?: () => void;
}

const viewPositions: Record<Exclude<ViewName, 'free'>, [number, number, number]> = {
  home: [-6.4, 4.4, -7.4],
  front: [0, 3.4, -9.6],
  side: [-10.8, 3.6, 0.3],
  rear: [6.8, 4.5, 8.5],
};

const TIME_THEMES: Record<TimeOfDay, {
  bg: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  envIntensity: number;
  exposure: number;
}> = {
  day: {
    bg: '#f1f0e9',
    fogNear: 26,
    fogFar: 92,
    hemiSky: '#fff5dc',
    hemiGround: '#7c8771',
    hemiIntensity: 1.4,
    keyColor: '#fff9eb',
    keyIntensity: 2.6,
    keyPos: [-4, 8, -5],
    fillColor: '#e6f0ee',
    fillIntensity: 0.9,
    envIntensity: 0.78,
    exposure: 1.14,
  },
  sunset: {
    bg: '#e9c7a6',
    fogNear: 24,
    fogFar: 88,
    hemiSky: '#ffd3a5',
    hemiGround: '#6b5e54',
    hemiIntensity: 1.15,
    keyColor: '#ff9d5c',
    keyIntensity: 2.35,
    keyPos: [-12, 4.5, -7],
    fillColor: '#a7b7d4',
    fillIntensity: 0.72,
    envIntensity: 0.42,
    exposure: 1.06,
  },
  night: {
    bg: '#162230',
    fogNear: 20,
    fogFar: 78,
    hemiSky: '#4a648c',
    hemiGround: '#1a242b',
    hemiIntensity: 0.58,
    keyColor: '#98b4e6',
    keyIntensity: 0.72,
    keyPos: [6, 10, 5],
    fillColor: '#2d3f59',
    fillIntensity: 0.32,
    envIntensity: 0.16,
    exposure: 1.0,
  },
};

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class Garage {
  readonly controller = new CarController(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly drivePhysics = new DrivePhysics();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 160);
  private readonly vehicle = createVehicle();
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly environment: THREE.WebGLRenderTarget;
  private readonly host: HTMLElement;
  private readonly options: GarageOptions;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly road: Road;
  private readonly provingGround: ProvingGround;
  private readonly textures: ProceduralTextureSet;
  private readonly skyWeather: SkyWeatherRig;
  private activeOffroadMap: BuiltOffroadMap | null = null;
  private offroadMapId: OffroadMapId = 'forest';
  private weather: WeatherMode = 'clear';
  private readonly seesaw: SeesawState = { angle: SEESAW_MAX_ANGLE * 0.72, angularVelocity: 0 };
  private readonly platform: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly particles: Particle[] = [];
  private readonly dustMat = new THREE.MeshBasicMaterial({ color: '#cbb996', transparent: true, opacity: 0.65 });
  private readonly splashMat = new THREE.MeshBasicMaterial({ color: '#8ad4df', transparent: true, opacity: 0.78 });
  private readonly particleGeo = new THREE.SphereGeometry(0.14, 6, 5);
  private particleCursor = 0;
  private particleEmitCooldown = 0;

  private frame = 0;
  private disposed = false;
  private lastTime = 0;
  private stateKey = '';
  private poseKey = '';
  private ready = false;
  private fit = 1;
  private designFit = 1;
  private view: ViewName = 'home';
  private cameraMove: { start: THREE.Vector3; end: THREE.Vector3; targetStart?: THREE.Vector3; targetEnd?: THREE.Vector3; elapsed: number } | null = null;
  private explodeTarget = 0;
  private explodeCurrent = 0;
  private xrayActive = false;
  private demoAction: { kind: PartDemoAction; remaining: number; clock: number } | null = null;
  private dirty = true;
  private hasRendered = false;
  private roadKind: RoadKind = DEFAULT_ROAD;
  private tripActive = false;
  private freeDriveActive = false;
  private driveCamera: DriveCameraMode = 'chase';
  private timeOfDay: TimeOfDay = 'day';
  private driveInput: DriveInput = { throttle: 0, steer: 0, brake: false };
  private track = 1.12;
  private equipmentActive = false;
  private wipersActive = false;
  private liftTarget = false;
  private liftProgress = 0;
  private engineVoice: EngineVoice = 'v6';
  private readonly liftGroup = new THREE.Group();
  private readonly liftCarriage = new THREE.Group();
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconRing: THREE.Mesh;
  private customTrack: CustomTrackScene | null = null;
  private activeCustomTrackData: SavedTrack | null = null;
  private showroom: ShowroomScene | null = null;
  private beaconClock = 0;
  private pointerDownPos: { x: number; y: number } | null = null;
  private chaseCamPos = new THREE.Vector3();
  private chaseLookAt = new THREE.Vector3();

  constructor(host: HTMLElement, options: GarageOptions) {
    this.host = host;
    this.options = options;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.setAttribute('aria-label', '可以拖动旋转的三维玩具越野车');
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#f1f0e9');
    this.scene.fog = new THREE.Fog('#f1f0e9', 26, 92);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.78;
    room.dispose();
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight('#fff5dc', '#7c8771', 1.4);
    this.scene.add(this.hemiLight);
    const key = new THREE.DirectionalLight('#fff9eb', 2.6);
    key.position.set(-4, 8, -5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 36;
    key.shadow.normalBias = 0.025;
    key.shadow.bias = -0.00012;
    key.shadow.radius = 3;
    key.shadow.blurSamples = 8;
    this.keyLight = key;
    this.scene.add(key, key.target);
    this.fillLight = new THREE.DirectionalLight('#e6f0ee', 0.9);
    this.fillLight.position.set(6, 4, 4);
    this.scene.add(this.fillLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: '#eeede5', roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.18;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(3.13, 3.16, 0.16, 112),
      new THREE.MeshStandardMaterial({ color: '#e5dfcd', roughness: 0.92 }),
    );
    platform.position.y = -0.09;
    platform.castShadow = true;
    platform.receiveShadow = true;
    this.scene.add(platform);
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(2.99, 3.015, 112),
      new THREE.MeshBasicMaterial({ color: '#c4bfae', transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = -0.008;
    this.scene.add(rim, this.vehicle.root);
    this.platform.push(platform, rim, floor);

    this.road = createRoad();
    this.road.root.visible = false;
    this.scene.add(this.road.root);

    this.provingGround = createProvingGround();
    this.provingGround.root.visible = false;
    this.scene.add(this.provingGround.root);

    this.textures = createProceduralTextures();
    this.skyWeather = createSkyWeather();
    this.skyWeather.root.visible = false;
    this.scene.add(this.skyWeather.root);

    // Hydraulic two-post workshop lift (hidden until user raises the chassis to inspect underside)
    const liftBlue = new THREE.MeshStandardMaterial({ color: '#39689a', roughness: 0.42, metalness: 0.35 });
    const liftSteel = new THREE.MeshStandardMaterial({ color: '#555d62', roughness: 0.45, metalness: 0.55 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.28), liftBlue);
      post.position.set(side * 2.15, 1.8, 0);
      post.castShadow = true;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.72), liftSteel);
      base.position.set(side * 2.15, 0.04, 0);
      this.liftGroup.add(post, base);
      for (const z of [-1.05, 1.05]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 0.14), liftSteel);
        arm.position.set(side * 1.48, 0.12, z);
        arm.castShadow = true;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), liftBlue);
        pad.position.set(side * 0.94, 0.19, z);
        this.liftCarriage.add(arm, pad);
      }
    }
    this.liftGroup.add(this.liftCarriage);
    this.liftGroup.visible = false;
    this.scene.add(this.liftGroup);

    // Glowing vertical target beacon for missions & custom track finish
    const beamMat = new THREE.MeshBasicMaterial({ color: '#ffcf56', transparent: true, opacity: 0.34, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 14, 24, 1, true), beamMat);
    beam.position.y = 7;
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ff9e3d', side: THREE.DoubleSide });
    this.beaconRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.14, 10, 32), ringMat);
    this.beaconRing.rotation.x = Math.PI / 2;
    this.beaconRing.position.y = 0.25;
    this.beaconGroup.add(beam, this.beaconRing);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);

    // Pre-allocate small dust/splash particle pool
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, this.dustMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.5 });
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.02, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.minPolarAngle = Math.PI / 6;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.075;
    this.controls.addEventListener('start', this.onOrbitStart);
    this.controls.addEventListener('change', this.onOrbitChange);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
    this.camera.position.copy(this.positionFor('home'));
    this.controls.update();
    this.options.onView('home');
    this.publishState();
    this.frame = requestAnimationFrame(this.animate);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get isFreeDriving(): boolean { return this.freeDriveActive; }
  get currentTimeOfDay(): TimeOfDay { return this.timeOfDay; }
  get currentDriveCamera(): DriveCameraMode { return this.driveCamera; }
  get isEquipmentActive(): boolean { return this.equipmentActive; }
  get isWipersActive(): boolean { return this.wipersActive; }
  get isLiftActive(): boolean { return this.liftTarget; }
  get isXRayActive(): boolean { return this.xrayActive; }
  get currentExplode(): number { return this.explodeTarget; }
  get currentOffroadMap(): OffroadMapId { return this.offroadMapId; }
  get currentWeather(): WeatherMode { return this.weather; }

  setWeather(mode: WeatherMode): WeatherMode {
    this.weather = mode;
    this.skyWeather.setWeather(mode);
    if (mode === 'rain') {
      this.skyWeather.root.visible = true;
      if (!this.wipersActive) this.toggleWipers();
    } else if (!this.freeDriveActive) {
      this.skyWeather.root.visible = false;
    }
    this.dirty = true;
    return this.weather;
  }

  toggleWeather(): WeatherMode {
    return this.setWeather(this.weather === 'rain' ? 'clear' : 'rain');
  }

  setOffroadMap(mapId: OffroadMapId): void {
    this.offroadMapId = mapId;
    this.clearCustomTrack();
    if (this.activeOffroadMap) {
      this.scene.remove(this.activeOffroadMap.root);
      this.activeOffroadMap.dispose();
      this.activeOffroadMap = null;
    }
    this.activeOffroadMap = buildOffroadMapScene(mapId, this.textures);
    this.activeOffroadMap.setNightMode(this.timeOfDay === 'night');
    this.activeOffroadMap.root.visible = this.freeDriveActive;
    this.scene.add(this.activeOffroadMap.root);
    this.provingGround.root.visible = false;
    this.skyWeather.setHorizonTheme(mapId);
    this.seesaw.angle = SEESAW_MAX_ANGLE * 0.72;
    this.seesaw.angularVelocity = 0;
    this.drivePhysics.setSampler((x, z) => sampleOffroadMap(this.offroadMapId, x, z, this.seesaw.angle));
    if (this.freeDriveActive) {
      this.resetFreeDrivePosition(0, 0, 0);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  setExplode(factor: number): number {
    if (this.freeDriveActive || this.tripActive || this.showroom) return 0;
    this.explodeTarget = Math.max(0, Math.min(1, factor));
    this.dirty = true;
    return this.explodeTarget;
  }

  toggleXRay(): boolean {
    this.xrayActive = this.vehicle.setXRay(!this.xrayActive);
    this.dirty = true;
    return this.xrayActive;
  }

  focusCarPart(partId: CarPartId): void {
    const guide = findCarPart(partId);
    if (!guide || this.freeDriveActive) return;
    if (this.explodeTarget < 0.45) this.setExplode(0.85);
    const targetEnd = new THREE.Vector3(...guide.focusPoint);
    const end = targetEnd.clone().add(new THREE.Vector3(...guide.cameraOffset));
    this.cameraMove = {
      start: this.camera.position.clone(),
      end,
      targetStart: this.controls.target.clone(),
      targetEnd,
      elapsed: 0,
    };
    this.view = 'free';
    this.options.onView('free');
    this.dirty = true;
  }

  clearPartFocus(): void {
    if (this.freeDriveActive) return;
    const targetEnd = new THREE.Vector3(0, 1.02 + Math.max(0, (this.designFit - 1) / 0.17) * 0.35, 0);
    this.controls.target.copy(targetEnd);
    this.setView('home');
  }

  runPartDemo(action: PartDemoAction): void {
    if (action === 'compress-spring') {
      this.controller.pressSuspension();
    } else if (action === 'open-doors') {
      this.controller.toggle('doors');
      this.publishState();
    } else if (action === 'flash-lights') {
      this.controller.toggleLights();
      this.publishState();
    }
    this.demoAction = { kind: action, remaining: 2.4, clock: 0 };
    this.dirty = true;
  }

  toggleWipers(): boolean {
    this.wipersActive = this.vehicle.setWipersActive(!this.wipersActive);
    this.dirty = true;
    return this.wipersActive;
  }
  get currentEngineVoice(): EngineVoice { return this.engineVoice; }
  get currentCustomTrack(): SavedTrack | null { return this.activeCustomTrackData; }
  get isShowroomActive(): boolean { return this.showroom !== null; }
  get canvasElement(): HTMLCanvasElement { return this.renderer.domElement; }

  enterShowroom(designs: readonly CarDesign[]): number {
    if (this.freeDriveActive) this.setFreeDrive(false);
    if (this.liftTarget) this.toggleLift();
    this.exitShowroom();
    const list = designs.length ? designs : [this.vehicle.inspect().design];
    this.showroom = createShowroom(list);
    this.scene.add(this.showroom.root);
    this.vehicle.root.visible = false;
    for (const item of this.platform) item.visible = false;
    this.cameraMove = null;
    this.controls.enabled = true;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 32;
    this.controls.target.set(0, 1.3, 0.5);
    const camDist = this.showroom.count <= 3 ? 15.5 : 19.5;
    this.camera.position.set(0, 6.2, camDist);
    this.controls.update();
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
    return this.showroom.count;
  }

  exitShowroom(): void {
    if (!this.showroom) return;
    this.scene.remove(this.showroom.root);
    this.showroom.dispose();
    this.showroom = null;
    this.vehicle.root.visible = true;
    for (const item of this.platform) item.visible = !this.freeDriveActive && !this.tripActive;
    this.updateZoomLimits();
    this.controls.target.set(0, 1.02 + Math.max(0, (this.designFit - 1) / 0.17) * 0.35, 0);
    if (!this.freeDriveActive) this.setView('home');
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  setTargetBeacon(pos: [number, number] | null): void {
    if (!pos) {
      this.beaconGroup.visible = false;
      this.dirty = true;
      return;
    }
    const [bx, bz] = pos;
    const sampler = this.activeCustomTrackData
      ? (x: number, z: number) => sampleCustomTrack(this.activeCustomTrackData!.cells, x, z)
      : sampleProvingGround;
    const by = sampler(bx, bz).height;
    this.beaconGroup.position.set(bx, by, bz);
    this.beaconGroup.visible = true;
    this.dirty = true;
  }

  enterCustomTrack(track: SavedTrack): [number, number] | null {
    this.clearCustomTrack();
    this.activeCustomTrackData = { id: track.id, name: track.name, cells: [...track.cells] };
    this.customTrack = createCustomTrackMesh(track.cells);
    this.scene.add(this.customTrack.root);
    this.drivePhysics.setSampler(
      (x, z) => sampleCustomTrack(track.cells, x, z),
      TRACK_HALF - 2.5,
    );
    if (!this.freeDriveActive) {
      this.setFreeDrive(true);
    }
    this.provingGround.root.visible = false;
    if (this.activeOffroadMap) this.activeOffroadMap.root.visible = false;
    this.customTrack.root.visible = true;
    const start = findTrackPoint(track.cells, 'start') ?? [0, 0];
    this.resetFreeDrivePosition(start[0], start[1], -Math.PI / 2);
    this.setTargetBeacon(this.customTrack.finishPos);
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
    return this.customTrack.finishPos;
  }

  private clearCustomTrack(): void {
    if (this.customTrack) {
      this.scene.remove(this.customTrack.root);
      this.customTrack.dispose();
      this.customTrack = null;
    }
    this.activeCustomTrackData = null;
    this.drivePhysics.setSampler(sampleProvingGround);
    this.setTargetBeacon(null);
  }

  toggleEquipment(): boolean {
    this.equipmentActive = this.vehicle.setEquipmentActive(!this.equipmentActive);
    this.dirty = true;
    return this.equipmentActive;
  }

  setEquipmentActive(active: boolean): boolean {
    this.equipmentActive = this.vehicle.setEquipmentActive(active);
    this.dirty = true;
    return this.equipmentActive;
  }

  toggleLift(): boolean {
    if (this.freeDriveActive || this.tripActive) return false;
    this.liftTarget = !this.liftTarget;
    if (this.liftTarget) {
      this.liftGroup.visible = true;
      this.controls.maxPolarAngle = Math.PI / 2 + 0.18;
    } else {
      this.controls.maxPolarAngle = Math.PI / 2 - 0.075;
    }
    this.dirty = true;
    return this.liftTarget;
  }

  toggle(part: OpenPart): boolean {
    const active = this.controller.toggle(part);
    this.dirty = true;
    this.publishState();
    return active;
  }

  toggleLights(): boolean {
    const active = this.controller.toggleLights();
    this.dirty = true;
    this.publishState();
    return active;
  }

  setLights(on: boolean): boolean {
    if (this.controller.pose.lights !== on) return this.toggleLights();
    return on;
  }

  pressSuspension(): boolean {
    if (this.freeDriveActive) return false;
    const started = this.controller.pressSuspension();
    this.dirty = true;
    this.publishState();
    return started;
  }

  /** Drive one lap of the trail without leaving the stage: the road scrolls under the car. */
  startDrive(): boolean {
    if (this.freeDriveActive) return false;
    if (this.liftTarget) this.toggleLift();
    if (this.explodeTarget > 0 || this.explodeCurrent > 0) {
      this.explodeTarget = 0;
      this.explodeCurrent = 0;
      this.vehicle.setExplode(0);
    }
    const started = this.controller.startDrive();
    this.syncTrip();
    this.dirty = true;
    this.publishState();
    return started;
  }

  setRoad(kind: RoadKind): boolean {
    if (this.controller.state.driving !== 'idle') return false;
    if (kind === this.roadKind) return true;
    this.road.setKind(kind);
    this.roadKind = kind;
    this.dirty = true;
    return true;
  }

  setFreeDrive(active: boolean): void {
    if (active === this.freeDriveActive) return;
    if (active && this.showroom) this.exitShowroom();
    if (active && (this.explodeTarget > 0 || this.explodeCurrent > 0)) {
      this.explodeTarget = 0;
      this.explodeCurrent = 0;
      this.vehicle.setExplode(0);
    }
    if (active && this.liftTarget) {
      this.liftTarget = false;
      this.liftProgress = 0;
      this.liftGroup.visible = false;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.075;
    }
    this.freeDriveActive = active;
    if (active) {
      // Cancel any stage trip/suspension and close opening parts cleanly
      const keepLights = this.controller.pose.lights || this.timeOfDay === 'night';
      this.controller.reset();
      if (keepLights) this.controller.toggleLights();
      this.tripActive = false;
      this.road.root.visible = false;
      for (const item of this.platform) item.visible = false;
      if (!this.activeOffroadMap) {
        this.activeOffroadMap = buildOffroadMapScene(this.offroadMapId, this.textures);
        this.activeOffroadMap.setNightMode(this.timeOfDay === 'night');
        this.scene.add(this.activeOffroadMap.root);
      }
      this.provingGround.root.visible = false;
      this.activeOffroadMap.root.visible = true;
      this.skyWeather.root.visible = true;
      this.skyWeather.setHorizonTheme(this.offroadMapId);
      this.drivePhysics.setSampler((x, z) => sampleOffroadMap(this.offroadMapId, x, z, this.seesaw.angle));
      this.driveInput = { throttle: 0, steer: 0, brake: false };
      this.drivePhysics.reset(0, 0, 0);
      this.vehicle.root.position.set(0, 0.018, 0);
      this.vehicle.root.rotation.set(0, 0, 0);
      this.cameraMove = null;
      this.driveCamera = 'chase';
      this.camera.fov = 46;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = false;
      this.chaseCamPos.set(0, 4.4, 9.6);
      this.chaseLookAt.set(0, 1.4, -3);
      this.camera.position.copy(this.chaseCamPos);
      this.camera.lookAt(this.chaseLookAt);
      this.options.onDriveUpdate?.(this.drivePhysics.state);
    } else {
      this.clearCustomTrack();
      this.provingGround.root.visible = false;
      if (this.activeOffroadMap) this.activeOffroadMap.root.visible = false;
      this.skyWeather.root.visible = this.weather === 'rain';
      for (const item of this.platform) item.visible = true;
      this.driveInput = { throttle: 0, steer: 0, brake: false };
      this.vehicle.root.position.set(0, 0.018, 0);
      this.vehicle.root.rotation.set(0, 0, 0);
      this.vehicle.applyPose(this.controller.pose);
      this.hideParticles();
      this.keyLight.position.set(...TIME_THEMES[this.timeOfDay].keyPos);
      this.keyLight.target.position.set(0, 0, 0);
      this.keyLight.target.updateMatrixWorld();
      this.camera.fov = 35;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.controls.target.set(0, 1.02 + Math.max(0, (this.designFit - 1) / 0.17) * 0.35, 0);
      this.setView('home');
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
    this.publishState();
  }

  setDriveCapabilities(capabilities: DriveCapabilities): void {
    this.drivePhysics.setCapabilities(capabilities);
  }

  setCustomGroundSampler(sampler: GroundSampler, limit?: number): void {
    this.drivePhysics.setSampler(sampler, limit);
  }

  setDriveInput(partial: Partial<DriveInput>): void {
    Object.assign(this.driveInput, partial);
    this.dirty = true;
  }

  resetFreeDrivePosition(x = 0, z = 0, heading = 0): void {
    this.drivePhysics.reset(x, z, heading);
    this.driveInput = { throttle: 0, steer: 0, brake: false };
    this.hideParticles();
    this.dirty = true;
    this.options.onDriveUpdate?.(this.drivePhysics.state);
  }

  setDriveCamera(mode: DriveCameraMode): void {
    this.driveCamera = mode;
    this.controls.enabled = !this.freeDriveActive || mode === 'orbit';
    if (this.freeDriveActive && mode === 'orbit') {
      const s = this.drivePhysics.state;
      this.controls.target.set(s.x, s.y + 1.2, s.z);
      this.camera.position.set(s.x + 8.5, s.y + 6.5, s.z + 8.5);
      this.controls.update();
    }
    this.dirty = true;
  }

  cycleDriveCamera(): DriveCameraMode {
    const order: DriveCameraMode[] = ['chase', 'cockpit', 'orbit'];
    const next = order[(order.indexOf(this.driveCamera) + 1) % order.length];
    this.setDriveCamera(next);
    return next;
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    const theme = TIME_THEMES[tod];
    this.scene.background = new THREE.Color(theme.bg);
    this.scene.fog = new THREE.Fog(theme.bg, theme.fogNear, theme.fogFar);
    this.hemiLight.color.set(theme.hemiSky);
    this.hemiLight.groundColor.set(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.keyLight.color.set(theme.keyColor);
    this.keyLight.intensity = theme.keyIntensity;
    if (!this.freeDriveActive) {
      this.keyLight.position.set(...theme.keyPos);
    }
    this.fillLight.color.set(theme.fillColor);
    this.fillLight.intensity = theme.fillIntensity;
    this.scene.environmentIntensity = theme.envIntensity;
    this.renderer.toneMappingExposure = theme.exposure;
    this.provingGround.setNightMode(tod === 'night');
    this.activeOffroadMap?.setNightMode(tod === 'night');
    this.skyWeather.setTimeOfDay(tod);
    if (tod === 'night' && !this.controller.pose.lights) {
      this.controller.toggleLights();
      this.publishState();
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  setProvingMarkers(markers: THREE.Object3D[]): void {
    this.provingGround.setMarkers(markers);
    this.dirty = true;
  }

  private syncTrip(): void {
    if (this.freeDriveActive) return;
    const active = this.controller.state.driving !== 'idle';
    if (active === this.tripActive) return;
    this.tripActive = active;
    this.road.root.visible = active;
    for (const item of this.platform) item.visible = !active;
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  private groundUnderWheels(distance: number): WheelGround {
    return [
      roadHeight(distance + WHEEL_Z, -this.track, this.roadKind), roadHeight(distance + WHEEL_Z, this.track, this.roadKind),
      roadHeight(distance - WHEEL_Z, -this.track, this.roadKind), roadHeight(distance - WHEEL_Z, this.track, this.roadKind),
    ];
  }

  setView(view: Exclude<ViewName, 'free'>): void {
    if (this.freeDriveActive) return;
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = damping;
    this.cameraMove = { start: this.camera.position.clone(), end: this.positionFor(view), elapsed: 0 };
    this.view = view;
    this.options.onView(view);
    this.dirty = true;
  }

  reset(): void {
    if (this.freeDriveActive) {
      this.resetFreeDrivePosition();
      return;
    }
    this.controller.reset();
    this.syncTrip();
    this.vehicle.applyPose(this.controller.pose);
    this.setView('home');
    this.dirty = true;
    this.publishState();
  }

  applyDesign(design: CarDesign): void {
    this.vehicle.applyDesign(design);
    const stats = computeVehicleStats(design);
    this.engineVoice = stats.engineVoice;
    this.drivePhysics.setCapabilities(stats.capabilities);
    const { extraHeight, wheel } = designMeasurements(design);
    this.track = wheel.track;
    if (!this.freeDriveActive) {
      const previousTarget = this.controls.target.clone();
      const previousFit = this.designFit;
      this.designFit = 1 + Math.max(0, extraHeight) * 0.17;
      this.controls.target.y = 1.02 + Math.max(0, extraHeight) * 0.35;
      this.camera.position.sub(previousTarget).multiplyScalar(this.designFit / previousFit).add(this.controls.target);
      if (this.cameraMove && this.view !== 'free' && this.designFit !== previousFit) {
        this.cameraMove = { start: this.camera.position.clone(), end: this.positionFor(this.view), elapsed: 0 };
      }
      this.updateZoomLimits();
      this.controls.update();
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  inspect() {
    return {
      state: this.controller.state,
      pose: { ...this.controller.pose },
      vehicle: this.vehicle.inspect(),
      camera: this.camera.position.toArray(),
      cameraMoving: this.cameraMove !== null,
      view: this.view,
      tripProgress: this.controller.tripProgress,
      roadVisible: this.road.root.visible,
      roadKind: this.roadKind,
      freeDrive: this.freeDriveActive,
      showroom: this.showroom !== null,
      showroomCount: this.showroom?.count ?? 0,
      timeOfDay: this.timeOfDay,
      driveCamera: this.driveCamera,
      equipmentActive: this.equipmentActive,
      liftActive: this.liftTarget,
      liftProgress: this.liftProgress,
      explodeFactor: this.explodeCurrent,
      xrayActive: this.xrayActive,
      offroadMap: this.offroadMapId,
      weather: this.weather,
      seesawAngle: this.seesaw.angle,
      driveState: { ...this.drivePhysics.state },
      ready: this.ready,
      rendered: this.hasRendered,
      renderer: {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.provingGround.dispose();
    if (this.activeOffroadMap) { this.activeOffroadMap.dispose(); this.activeOffroadMap = null; }
    this.skyWeather.dispose();
    this.textures.dispose();
    this.clearCustomTrack();
    this.exitShowroom();
    this.particleGeo.dispose();
    this.dustMat.dispose();
    this.splashMat.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) {
          materials.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        }
      }
      if (object instanceof THREE.DirectionalLight) object.shadow.dispose();
    });
    geometries.forEach((item) => item.dispose());
    materials.forEach((item) => item.dispose());
    textures.forEach((item) => item.dispose());
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private hideParticles(): void {
    for (const p of this.particles) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }

  private emitRearWheelParticles(s: DrivePhysicsState, dt: number): void {
    this.particleEmitCooldown -= dt;
    if (this.particleEmitCooldown <= 0 && !s.airborne && Math.abs(s.speed) > 1.8) {
      const isWater = s.surface === 'water' && s.waterDepth > 0.04;
      if (isWater || s.surface === 'dirt' || s.surface === 'rock') {
        this.particleEmitCooldown = isWater ? 0.045 : 0.08;
        if (isWater) this.options.onSplash?.();
        const cos = Math.cos(s.heading);
        const sin = Math.sin(s.heading);
        for (const side of [-1, 1]) {
          const p = this.particles[this.particleCursor];
          this.particleCursor = (this.particleCursor + 1) % this.particles.length;
          const lx = side * this.track;
          const lz = WHEEL_Z;
          p.mesh.position.set(
            s.x + lx * cos + lz * sin + (Math.random() - 0.5) * 0.25,
            s.y + 0.25,
            s.z - lx * sin + lz * cos + (Math.random() - 0.5) * 0.25,
          );
          p.mesh.material = isWater ? this.splashMat : this.dustMat;
          p.vel.set(
            (Math.random() - 0.5) * (isWater ? 2.4 : 1.1) + Math.sin(s.heading) * 1.4,
            isWater ? 2.2 + Math.random() * 1.6 : 0.9 + Math.random() * 0.8,
            (Math.random() - 0.5) * (isWater ? 2.4 : 1.1) + Math.cos(s.heading) * 1.4,
          );
          p.maxLife = isWater ? 0.52 : 0.48;
          p.life = p.maxLife;
          p.mesh.scale.setScalar(isWater ? 0.85 : 1.0);
          p.mesh.visible = true;
        }
      }
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 6.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(0.4 + (1 - ratio) * 1.1);
    }
  }

  private updateFreeDriveCamera(s: DrivePhysicsState, dt: number): void {
    const cos = Math.cos(s.heading);
    const sin = Math.sin(s.heading);
    if (this.driveCamera === 'chase') {
      // Behind the car (+Z in vehicle local space), gently looking ahead (-Z)
      const desiredPos = new THREE.Vector3(
        s.x + sin * 9.8,
        s.y + 4.3,
        s.z + cos * 9.8,
      );
      const desiredLook = new THREE.Vector3(
        s.x - sin * 4.2,
        s.y + 1.5,
        s.z - cos * 4.2,
      );
      const blend = 1 - Math.exp(-dt * 6.5);
      this.chaseCamPos.lerp(desiredPos, blend);
      this.chaseLookAt.lerp(desiredLook, blend);
      this.camera.position.copy(this.chaseCamPos);
      this.camera.lookAt(this.chaseLookAt);
    } else if (this.driveCamera === 'cockpit') {
      // Driver eye position inside cabin looking forward over the hood
      const lx = -0.52;
      const ly = 2.34 + Math.max(0, (this.designFit - 1) / 0.17) * 0.45;
      const lz = 0.02;
      const eyeX = s.x + lx * cos + lz * sin;
      const eyeZ = s.z - lx * sin + lz * cos;
      this.camera.position.set(eyeX, s.y + ly, eyeZ);
      this.camera.lookAt(
        eyeX - sin * 14,
        s.y + ly - 0.55,
        eyeZ - cos * 14,
      );
    } else {
      this.controls.target.set(s.x, s.y + 1.2, s.z);
      this.controls.update();
    }
  }

  private positionFor(view: Exclude<ViewName, 'free'>): THREE.Vector3 {
    const point = new THREE.Vector3(...viewPositions[view]);
    return point.sub(new THREE.Vector3(0, 1.02, 0)).multiplyScalar(this.fit * this.designFit).add(this.controls.target);
  }

  private updateZoomLimits(): void {
    this.controls.minDistance = 6.8 * this.fit * this.designFit;
    this.controls.maxDistance = 24 * this.fit * this.designFit;
  }

  private resize = (): void => {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;
    const previousFit = this.fit;
    this.fit = Math.max(1, Math.min(1.65, 1.24 / (width / height)));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.updateZoomLimits();
    if (!this.freeDriveActive && this.ready && previousFit !== this.fit) {
      this.cameraMove = null;
      this.camera.position.sub(this.controls.target).multiplyScalar(this.fit / previousFit).add(this.controls.target);
    }
    this.dirty = true;
  };

  private publishState(): void {
    const state = this.controller.state;
    const key = JSON.stringify(state);
    if (key !== this.stateKey) {
      this.stateKey = key;
      this.options.onState(state);
    }
  }

  private animate = (time: number): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    if (document.hidden) { this.lastTime = time; return; }
    const dt = this.lastTime ? Math.min((time - this.lastTime) / 1000, 0.1) : 1 / 60;
    this.lastTime = time;
    this.controller.update(dt);
    if (this.vehicle.tickEquipment(dt)) {
      this.dirty = true;
    }
    if (this.beaconGroup.visible) {
      this.beaconClock += dt;
      this.beaconRing.position.y = 0.35 + Math.sin(this.beaconClock * 3.2) * 0.25;
      this.beaconRing.rotation.z = this.beaconClock * 1.4;
      this.dirty = true;
    }

    if (this.freeDriveActive) {
      const s = this.drivePhysics.update(dt, this.driveInput);
      if (this.offroadMapId === 'proving4x4' && !this.activeCustomTrackData) {
        updateSeesaw(this.seesaw, s.x, s.z, dt);
      }
      this.activeOffroadMap?.updateDynamic(this.seesaw.angle, time / 1000);
      this.skyWeather.update(dt, s.x, s.z);
      this.vehicle.root.position.set(s.x, s.y + 0.018, s.z);
      this.vehicle.root.rotation.set(0, s.heading, 0);
      const grounds = this.drivePhysics.sampleWheelGrounds(this.track, WHEEL_Z);
      this.vehicle.applyPose(
        {
          ...this.controller.pose,
          distance: s.distance,
          compression: s.landingCompression,
        },
        grounds,
        {
          steerAngle: s.steerAngle,
          braking: s.braking,
          reversing: s.reversing,
          dynamicPitch: s.dynamicPitch,
          dynamicRoll: s.dynamicRoll,
        },
      );
      // Keep directional shadow frustum following the car
      const [kx, ky, kz] = TIME_THEMES[this.timeOfDay].keyPos;
      this.keyLight.position.set(s.x + kx, s.y + ky, s.z + kz);
      this.keyLight.target.position.set(s.x, s.y, s.z);
      this.keyLight.target.updateMatrixWorld();
      this.emitRearWheelParticles(s, dt);
      this.vehicle.tickPowertrain(dt, Math.abs(s.speed) > 0.3);
      this.updateFreeDriveCamera(s, dt);
      this.options.onDriveUpdate?.(s);
      this.renderer.shadowMap.needsUpdate = true;
      this.dirty = true;
    } else {
      const pose = this.controller.pose;
      if (Math.abs(this.explodeTarget - this.explodeCurrent) > 0.001) {
        this.explodeCurrent += (this.explodeTarget - this.explodeCurrent) * (1 - Math.exp(-dt * 8));
        if (Math.abs(this.explodeTarget - this.explodeCurrent) <= 0.002) this.explodeCurrent = this.explodeTarget;
        this.vehicle.setExplode(this.explodeCurrent);
        this.renderer.shadowMap.needsUpdate = true;
        this.dirty = true;
      }
      if (this.demoAction) {
        this.demoAction.remaining -= dt;
        this.demoAction.clock += dt;
        const kind = this.demoAction.kind;
        if (kind === 'spin-fan') {
          this.vehicle.tickPowertrain(dt, true);
        } else if (kind === 'spin-drive') {
          this.vehicle.applyPose({ ...pose, distance: this.demoAction.clock * 8 });
          this.vehicle.tickPowertrain(dt, true);
        } else if (kind === 'steer-wheels') {
          const angle = Math.sin(this.demoAction.clock * 4.5) * 0.48;
          this.vehicle.applyPose(pose, [0, 0, 0, 0], { steerAngle: angle });
        } else if (kind === 'clamp-brake') {
          const braking = this.demoAction.clock > 1.0;
          const dist = braking ? 8 : this.demoAction.clock * 8;
          this.vehicle.applyPose({ ...pose, distance: dist }, [0, 0, 0, 0], { braking });
        }
        if (this.demoAction.remaining <= 0) {
          this.demoAction = null;
          this.vehicle.applyPose(pose);
        }
        this.dirty = true;
      } else if (this.xrayActive || this.explodeCurrent > 0.05 || this.tripActive) {
        this.vehicle.tickPowertrain(dt, this.tripActive);
        this.dirty = true;
      }
      const liftGoal = this.liftTarget && !this.tripActive ? 1 : 0;
      if (Math.abs(liftGoal - this.liftProgress) > 0.001) {
        this.liftProgress += (liftGoal - this.liftProgress) * (1 - Math.exp(-dt * 6.5));
        if (Math.abs(liftGoal - this.liftProgress) <= 0.002) this.liftProgress = liftGoal;
        const liftY = this.liftProgress * 1.32;
        this.liftCarriage.position.y = liftY;
        this.vehicle.root.position.y = 0.018 + liftY;
        if (this.liftProgress === 0 && !this.liftTarget) this.liftGroup.visible = false;
        this.renderer.shadowMap.needsUpdate = true;
        this.dirty = true;
      }
      const nextPoseKey = [pose.doors, pose.hood, pose.trunk, Number(pose.lights), pose.compression, pose.distance].join(',');
      this.syncTrip();
      if (nextPoseKey !== this.poseKey) {
        this.poseKey = nextPoseKey;
        if (this.tripActive) {
          this.road.setDistance(pose.distance);
          this.vehicle.applyPose(pose, this.groundUnderWheels(pose.distance));
        } else {
          this.vehicle.applyPose(pose);
        }
        this.renderer.shadowMap.needsUpdate = true;
        this.dirty = true;
      }
      if (this.cameraMove) {
        this.cameraMove.elapsed += dt;
        const progress = Math.min(this.cameraMove.elapsed / 0.72, 1);
        const ease = progress * progress * (3 - 2 * progress);
        this.camera.position.lerpVectors(this.cameraMove.start, this.cameraMove.end, ease);
        if (this.cameraMove.targetStart && this.cameraMove.targetEnd) {
          this.controls.target.lerpVectors(this.cameraMove.targetStart, this.cameraMove.targetEnd, ease);
        }
        if (progress >= 1) this.cameraMove = null;
        this.dirty = true;
      }
      this.controls.update();
      if (this.weather === 'rain') {
        this.skyWeather.update(dt, 0, 0);
        this.dirty = true;
      }
    }

    this.publishState();
    if (!this.dirty) return;
    try {
      this.renderer.render(this.scene, this.camera);
      this.hasRendered = true;
      this.dirty = false;
      if (!this.ready) {
        this.ready = true;
        this.renderer.domElement.dataset.ready = 'true';
        this.options.onReady();
      }
    } catch {
      this.options.onError();
      this.dispose();
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.freeDriveActive || this.tripActive || event.button !== 0) return;
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  private onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerDownPos;
    this.pointerDownPos = null;
    if (!start || this.freeDriveActive || this.tripActive || !this.options.onPartClick) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.vehicle.root, true);
    if (this.explodeCurrent > 0.12 && this.options.onPartInspect) {
      for (const hit of hits) {
        let node: THREE.Object3D | null = hit.object;
        while (node && node !== this.vehicle.root) {
          const partId = node.userData.partId as CarPartId | undefined;
          if (partId) {
            this.options.onPartInspect(partId);
            return;
          }
          node = node.parent;
        }
      }
      return;
    }
    if (!this.options.onPartClick) return;
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node && node !== this.vehicle.root) {
        const part = node.userData.interactivePart as InteractivePart | undefined;
        if (part) {
          this.options.onPartClick(part);
          return;
        }
        node = node.parent;
      }
    }
  };

  private onOrbitStart = (): void => {
    if (this.freeDriveActive) return;
    this.cameraMove = null;
    this.view = 'free';
    this.options.onView('free');
    this.dirty = true;
  };
  private onOrbitChange = (): void => { this.dirty = true; };
  private onVisibility = (): void => { this.lastTime = 0; this.dirty = true; };
  private onContextLost = (event: Event): void => { event.preventDefault(); this.options.onError(); };
}
