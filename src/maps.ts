import * as THREE from 'three';
import {
  PROVING_GROUND_SIZE,
  WATER_LEVEL,
  sampleProvingGround,
  type GroundSample,
  type GroundSurface,
} from './proving-ground.ts';
import type { ProceduralTextureSet } from './procedural-textures.ts';

export type OffroadMapId = 'forest' | 'canyon' | 'snow' | 'proving4x4';

export interface OffroadMapMeta {
  id: OffroadMapId;
  label: string;
  tagline: string;
}

export const OFFROAD_MAPS: readonly OffroadMapMeta[] = [
  { id: 'forest', label: '林间泥地', tagline: '湿泥林道、原木独木桥、涉水溪流与交叉轴' },
  { id: 'canyon', label: '红岩大峡谷', tagline: '赤红丹霞陡坡、连续岩石台阶与沙丘飞跃脊' },
  { id: 'snow', label: '雪山盘山路', tagline: '积雪盘山弯道、木护栏悬崖与冰面微打滑段' },
  { id: 'proving4x4', label: '4×4 极限场', tagline: '35°混凝土坡、动态跷跷板桥与水位刻度涉水槽' },
] as const;

/** Dynamic seesaw bridge state on the 4x4 proving ground (pivots at x=0, z=-24, length=16m along Z). */
export interface SeesawState {
  angle: number;
  angularVelocity: number;
}

export const SEESAW_CENTER_X = 0;
export const SEESAW_CENTER_Z = -24;
export const SEESAW_HALF_LEN = 8.0;
export const SEESAW_HALF_WIDTH = 2.6;
export const SEESAW_PIVOT_Y = 1.45;
export const SEESAW_MAX_ANGLE = 0.165;

export function updateSeesaw(seesaw: SeesawState, carX: number, carZ: number, dt: number): void {
  const onBridge =
    Math.abs(carX - SEESAW_CENTER_X) <= SEESAW_HALF_WIDTH + 0.5 &&
    Math.abs(carZ - SEESAW_CENTER_Z) <= SEESAW_HALF_LEN;
  // Relative offset along Z (-1 at north end, +1 at south end); south (+Z) entry pushes south end down (+angle)
  const targetAngle = onBridge
    ? Math.max(-SEESAW_MAX_ANGLE, Math.min(SEESAW_MAX_ANGLE, ((carZ - SEESAW_CENTER_Z) / SEESAW_HALF_LEN) * SEESAW_MAX_ANGLE * 1.4))
    : SEESAW_MAX_ANGLE * 0.72; // Rest tilted toward south entrance so cars can climb right onto it!

  const stiffness = 7.5;
  const damping = 4.2;
  const accel = (targetAngle - seesaw.angle) * stiffness - seesaw.angularVelocity * damping;
  seesaw.angularVelocity += accel * dt;
  seesaw.angle = Math.max(-SEESAW_MAX_ANGLE, Math.min(SEESAW_MAX_ANGLE, seesaw.angle + seesaw.angularVelocity * dt));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function rectBlend(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number, feather = 3.2): number {
  return smoothstep(minX - feather, minX, x) * (1 - smoothstep(maxX, maxX + feather, x)) *
    smoothstep(minZ - feather, minZ, z) * (1 - smoothstep(maxZ, maxZ + feather, z));
}

export function sampleOffroadMap(
  mapId: OffroadMapId,
  x: number,
  z: number,
  seesawAngle = SEESAW_MAX_ANGLE * 0.72,
): GroundSample {
  if (mapId === 'forest') {
    // Forest upgrades classic proving ground with a wooden log bridge spanning the east edge of the wading stream!
    if (x >= 11.5 && x <= 16.5 && z >= 15 && z <= 42) {
      const rampIn = smoothstep(15, 19.5, z);
      const rampOut = 1 - smoothstep(37.5, 42, z);
      return {
        height: 0.62 * rampIn * rampOut,
        surface: 'wood',
        zone: 'water',
        waterDepth: 0,
      };
    }
    return sampleProvingGround(x, z);
  }

  if (mapId === 'canyon') {
    let height = 0;
    let surface: GroundSurface = 'dirt';
    if (Math.hypot(x, z) < 11) {
      return { height: 0, surface: 'dirt', zone: 'start', waterDepth: 0 };
    }
    // North terraced red-rock climb steps
    const stepBlend = rectBlend(x, z, -14, 14, -44, -14, 3);
    if (stepBlend > 0.001) {
      const t = Math.max(0, Math.min(1, (-14 - z) / 26));
      const terraced = (Math.floor(t * 4) * 0.42 + smoothstep(0.1, 0.9, (t * 4) % 1) * 0.42) * 1.15;
      height += terraced * stepBlend;
      if (stepBlend > 0.4) surface = 'rock';
    }
    // East sand-dune jump spine
    const duneBlend = rectBlend(x, z, 16, 44, -18, 18, 3.5);
    if (duneBlend > 0.001) {
      height += (1.1 + 0.85 * Math.sin(z * 0.24)) * Math.exp(-Math.pow((x - 30) / 10, 2)) * duneBlend;
      if (duneBlend > 0.4) surface = 'ramp';
    }
    // West dry rocky riverbed
    const bedBlend = rectBlend(x, z, -44, -16, -20, 20, 3.5);
    if (bedBlend > 0.001) {
      height += (0.45 * Math.sin(x * 0.55) * Math.cos(z * 0.45) - 0.15) * bedBlend;
      if (bedBlend > 0.4) surface = 'rock';
    }
    // South canyon bowl
    const southBlend = rectBlend(x, z, -18, 18, 18, 42, 4);
    if (southBlend > 0.001) {
      height += (0.6 * Math.sin(x * 0.22) * Math.sin(z * 0.28) + 0.45) * southBlend;
    }
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 51) height += smoothstep(51, 60, edge) * 3.2;
    return { height, surface, zone: surface === 'rock' ? 'rocks' : surface === 'ramp' ? 'hills' : 'ring', waterDepth: 0 };
  }

  if (mapId === 'snow') {
    let height = 0;
    let surface: GroundSurface = 'dirt';
    if (Math.hypot(x, z) < 10) {
      return { height: 0, surface: 'asphalt', zone: 'start', waterDepth: 0 };
    }
    // Smooth alpine switchback ridge rising to north-east summit
    const ridge = Math.exp(-Math.pow((x - 24) / 22, 2) - Math.pow((z + 24) / 22, 2)) * 2.9;
    height += ridge;
    // South-west frozen ice lake (gentle low-grip gliding!)
    const iceBlend = rectBlend(x, z, -36, -6, 14, 38, 3.5);
    if (iceBlend > 0.45) {
      surface = 'ice';
      height = -0.1 * iceBlend;
    }
    // West undulating snow drifts
    const driftBlend = rectBlend(x, z, -44, -18, -32, 6, 4);
    if (driftBlend > 0.001) {
      height += (0.42 * Math.sin(z * 0.35) + 0.25 * Math.cos(x * 0.4)) * driftBlend;
    }
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 51) height += smoothstep(51, 60, edge) * 2.8;
    return { height, surface, zone: surface === 'ice' ? 'water' : ridge > 1.0 ? 'hills' : 'ring', waterDepth: 0 };
  }

  // proving4x4: Professional 4x4 test facility!
  // 1. Dynamic seesaw balance bridge at (0, -24)
  if (
    Math.abs(x - SEESAW_CENTER_X) <= SEESAW_HALF_WIDTH &&
    Math.abs(z - SEESAW_CENTER_Z) <= SEESAW_HALF_LEN
  ) {
    const dz = z - SEESAW_CENTER_Z;
    const bridgeY = Math.max(0, SEESAW_PIVOT_Y - Math.sin(seesawAngle) * dz);
    return { height: bridgeY, surface: 'concrete', zone: 'waves', waterDepth: 0 };
  }
  // Entry/exit smooth ramps touching the ends of the seesaw
  if (Math.abs(x - SEESAW_CENTER_X) <= SEESAW_HALF_WIDTH) {
    if (z > SEESAW_CENTER_Z + SEESAW_HALF_LEN && z <= SEESAW_CENTER_Z + SEESAW_HALF_LEN + 4.5) {
      const endY = Math.max(0, SEESAW_PIVOT_Y - Math.sin(seesawAngle) * SEESAW_HALF_LEN);
      const t = 1 - smoothstep(SEESAW_CENTER_Z + SEESAW_HALF_LEN, SEESAW_CENTER_Z + SEESAW_HALF_LEN + 4.5, z);
      return { height: endY * t, surface: 'concrete', zone: 'waves', waterDepth: 0 };
    }
    if (z < SEESAW_CENTER_Z - SEESAW_HALF_LEN && z >= SEESAW_CENTER_Z - SEESAW_HALF_LEN - 4.5) {
      const endY = Math.max(0, SEESAW_PIVOT_Y + Math.sin(seesawAngle) * SEESAW_HALF_LEN);
      const t = smoothstep(SEESAW_CENTER_Z - SEESAW_HALF_LEN - 4.5, SEESAW_CENTER_Z - SEESAW_HALF_LEN, z);
      return { height: endY * t, surface: 'concrete', zone: 'waves', waterDepth: 0 };
    }
  }

  // 2. East 35-degree concrete steep climb test ramp
  const climbBlend = rectBlend(x, z, 20, 42, -14, 14, 2.5);
  if (climbBlend > 0.001) {
    const rise = Math.max(0, Math.min(1, (x - 21) / 11));
    const flatTop = 1 - smoothstep(35, 42, x);
    const h = 2.65 * rise * flatTop * climbBlend;
    return { height: h, surface: 'concrete', zone: 'hills', waterDepth: 0 };
  }

  // 3. South deep wading gauge trough (0 -> 0.65m deep with 30/50/80cm gauge board)
  const troughBlend = rectBlend(x, z, -10, 10, 18, 42, 3.0);
  if (troughBlend > 0.001) {
    const h = -0.64 * troughBlend;
    const depth = h < WATER_LEVEL ? WATER_LEVEL - h : 0;
    return { height: h, surface: troughBlend > 0.45 ? 'water' : 'concrete', zone: 'water', waterDepth: depth };
  }

  // 4. West deep shell-hole cross-axle moguls
  const holeBlend = rectBlend(x, z, -40, -18, -16, 16, 3.0);
  if (holeBlend > 0.001) {
    const mogul = 0.48 * Math.sin(x * 0.62) * Math.sin(z * 0.55);
    return { height: mogul * holeBlend, surface: 'rock', zone: 'rocks', waterDepth: 0 };
  }

  let height = 0;
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 52) height += smoothstep(52, 60, edge) * 2.0;
  return { height, surface: 'concrete', zone: Math.hypot(x, z) < 12 ? 'start' : 'ring', waterDepth: 0 };
}

export interface BuiltOffroadMap {
  id: OffroadMapId;
  root: THREE.Group;
  updateDynamic(seesawAngle: number, time: number): void;
  setNightMode(isNight: boolean): void;
  dispose(): void;
}

export function buildOffroadMapScene(
  mapId: OffroadMapId,
  textures: ProceduralTextureSet,
): BuiltOffroadMap {
  const root = new THREE.Group();
  root.name = 'offroad-map-' + mapId;
  const disposables: Array<{ dispose(): void }> = [];

  const seg = 120;
  const geo = new THREE.PlaneGeometry(PROVING_GROUND_SIZE, PROVING_GROUND_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Keep terrain mesh under dynamic bridges flat at 0
    const isBridgeFootprint =
      (mapId === 'proving4x4' && Math.abs(x - SEESAW_CENTER_X) <= SEESAW_HALF_WIDTH + 1 && Math.abs(z - SEESAW_CENTER_Z) <= SEESAW_HALF_LEN + 5) ||
      (mapId === 'forest' && x >= 11 && x <= 17 && z >= 15 && z <= 42);
    const sample = isBridgeFootprint
      ? { height: mapId === 'forest' ? -0.35 : 0, surface: 'dirt' as GroundSurface, zone: 'ring' as const, waterDepth: 0 }
      : sampleOffroadMap(mapId, x, z);
    pos.setY(i, sample.height);

    if (mapId === 'forest') {
      if (sample.surface === 'asphalt') tmp.set('#8f948c');
      else if (sample.surface === 'water') tmp.set('#7a9486');
      else if (sample.surface === 'rock') tmp.set('#969083');
      else if (sample.surface === 'ramp') tmp.set('#c49f6b');
      else tmp.set(Math.hypot(x, z) > 42 ? '#8ca56a' : '#bea980');
    } else if (mapId === 'canyon') {
      if (sample.surface === 'rock') tmp.set('#b85d3d');
      else if (sample.surface === 'ramp') tmp.set('#d48957');
      else tmp.set('#cf976d');
    } else if (mapId === 'snow') {
      if (sample.surface === 'ice') tmp.set('#9fd2e6');
      else if (sample.surface === 'asphalt') tmp.set('#86919c');
      else tmp.set('#ebf2f7');
    } else {
      if (sample.surface === 'water') tmp.set('#6d8c92');
      else if (sample.surface === 'rock') tmp.set('#97948c');
      else tmp.set('#bfc2ba');
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const diffuseMap = mapId === 'canyon' ? textures.canyonMap
    : mapId === 'snow' ? textures.snowMap
      : mapId === 'proving4x4' ? textures.concreteMap
        : textures.mudMap;
  const bumpMap = mapId === 'canyon' ? textures.canyonBump : textures.mudBump;
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: diffuseMap,
    bumpMap,
    bumpScale: mapId === 'snow' ? 0.04 : 0.14,
    roughness: mapId === 'snow' ? 0.65 : 0.92,
  });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  root.add(ground);
  disposables.push(geo, groundMat);

  let waterMesh: THREE.Mesh | null = null;
  let seesawDeckPivot: THREE.Group | null = null;
  const lampLights: THREE.PointLight[] = [];
  const bulbMat = new THREE.MeshStandardMaterial({ color: '#ffe6ad', emissive: '#ffba52', emissiveIntensity: 0.2 });
  disposables.push(bulbMat);

  if (mapId === 'forest') {
    // Water surface + wooden log bridge spanning the east edge of the stream
    const wGeo = new THREE.PlaneGeometry(34, 26);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({ color: '#469ca6', roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.74 });
    waterMesh = new THREE.Mesh(wGeo, wMat);
    waterMesh.position.set(1, WATER_LEVEL, 29);
    root.add(waterMesh);
    disposables.push(wGeo, wMat);

    // Timber log bridge planks & guardrails
    const bridgeMat = new THREE.MeshStandardMaterial({ map: textures.woodMap, roughness: 0.85 });
    const plankGeo = new THREE.BoxGeometry(5.0, 0.22, 18.5);
    const plank = new THREE.Mesh(plankGeo, bridgeMat);
    plank.position.set(14, 0.52, 28.5);
    plank.castShadow = true;
    plank.receiveShadow = true;
    root.add(plank);
    const rampGeo = new THREE.BoxGeometry(5.0, 0.20, 4.8);
    for (const [rz, rx] of [[17.4, -0.13], [39.6, 0.13]] as Array<[number, number]>) {
      const ramp = new THREE.Mesh(rampGeo, bridgeMat);
      ramp.position.set(14, 0.25, rz);
      ramp.rotation.x = rx;
      ramp.receiveShadow = true;
      root.add(ramp);
    }
    const railGeo = new THREE.CylinderGeometry(0.10, 0.10, 19, 8);
    railGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, bridgeMat);
      rail.position.set(14 + side * 2.35, 0.88, 28.5);
      rail.castShadow = true;
      root.add(rail);
    }
    disposables.push(bridgeMat, plankGeo, rampGeo, railGeo);
  } else if (mapId === 'canyon') {
    // Towering red sandstone mesas & rock spires around the canyon perimeter
    const mesaGeo = new THREE.CylinderGeometry(3.2, 5.4, 9.5, 7);
    const mesaMat = new THREE.MeshStandardMaterial({ color: '#b45a3b', map: textures.canyonMap, roughness: 0.92 });
    const mesas = new THREE.InstancedMesh(mesaGeo, mesaMat, 18);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 46 + (i % 3) * 3.5;
      dummy.position.set(Math.cos(a) * r, 4.2, Math.sin(a) * r);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(1 + (i % 3) * 0.35, 0.7 + (i % 4) * 0.35, 1 + ((i + 1) % 3) * 0.3);
      dummy.updateMatrix();
      mesas.setMatrixAt(i, dummy.matrix);
    }
    mesas.castShadow = true;
    mesas.instanceMatrix.needsUpdate = true;
    root.add(mesas);
    disposables.push(mesaGeo, mesaMat);
  } else if (mapId === 'snow') {
    // Snow-capped pines + summit beacon lighthouse
    const pineGeo = new THREE.ConeGeometry(1.5, 3.8, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: '#d7e6ee', roughness: 0.85 });
    const pines = new THREE.InstancedMesh(pineGeo, pineMat, 36);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = 44 + (i % 3) * 3;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const ty = sampleOffroadMap('snow', tx, tz).height;
      dummy.position.set(tx, ty + 2.0, tz);
      dummy.scale.setScalar(0.9 + (i % 3) * 0.25);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
    }
    pines.castShadow = true;
    pines.instanceMatrix.needsUpdate = true;
    root.add(pines);
    // Summit beacon tower at (24, -24)
    const towerGeo = new THREE.CylinderGeometry(0.6, 1.0, 6.2, 12);
    const towerMat = new THREE.MeshStandardMaterial({ color: '#d94d38', roughness: 0.5 });
    const sy = sampleOffroadMap('snow', 24, -24).height;
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(24, sy + 3.1, -24);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 14, 12), bulbMat);
    beacon.position.set(24, sy + 6.4, -24);
    root.add(tower, beacon);
    disposables.push(pineGeo, pineMat, towerGeo, towerMat);
  } else {
    // proving4x4: Dynamic steel seesaw balance bridge + calibrated wading gauge trough!
    const steelMat = new THREE.MeshStandardMaterial({ color: '#45545c', roughness: 0.48, metalness: 0.55 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: '#e5a92c', roughness: 0.45 });
    const fulcrumGeo = new THREE.CylinderGeometry(0.45, 0.85, SEESAW_PIVOT_Y, 12);
    for (const side of [-1, 1]) {
      const fulcrum = new THREE.Mesh(fulcrumGeo, hazardMat);
      fulcrum.position.set(SEESAW_CENTER_X + side * (SEESAW_HALF_WIDTH - 0.35), SEESAW_PIVOT_Y / 2, SEESAW_CENTER_Z);
      fulcrum.castShadow = true;
      root.add(fulcrum);
    }
    seesawDeckPivot = new THREE.Group();
    seesawDeckPivot.name = 'dynamic-seesaw-bridge';
    seesawDeckPivot.position.set(SEESAW_CENTER_X, SEESAW_PIVOT_Y, SEESAW_CENTER_Z);
    const deckGeo = new THREE.BoxGeometry(SEESAW_HALF_WIDTH * 2, 0.24, SEESAW_HALF_LEN * 2);
    const deck = new THREE.Mesh(deckGeo, steelMat);
    deck.position.y = -0.12;
    deck.castShadow = true;
    deck.receiveShadow = true;
    seesawDeckPivot.add(deck);
    const edgeGeo = new THREE.BoxGeometry(0.18, 0.32, SEESAW_HALF_LEN * 2);
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(edgeGeo, hazardMat);
      edge.position.set(side * (SEESAW_HALF_WIDTH - 0.09), 0.05, 0);
      seesawDeckPivot.add(edge);
    }
    root.add(seesawDeckPivot);

    // Calibrated deep wading trough + 30/50/80cm gauge board!
    const wGeo = new THREE.PlaneGeometry(21, 25);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({ color: '#3999a8', roughness: 0.16, metalness: 0.14, transparent: true, opacity: 0.74 });
    waterMesh = new THREE.Mesh(wGeo, wMat);
    waterMesh.position.set(0, WATER_LEVEL, 30);
    root.add(waterMesh);
    const gaugeGeo = new THREE.BoxGeometry(0.12, 2.2, 1.1);
    const gaugeMat = new THREE.MeshStandardMaterial({ map: textures.depthGaugeMap, roughness: 0.45 });
    const gaugePost = new THREE.Mesh(gaugeGeo, gaugeMat);
    gaugePost.position.set(10.6, 0.45, 30);
    gaugePost.castShadow = true;
    root.add(gaugePost);
    disposables.push(steelMat, hazardMat, fulcrumGeo, deckGeo, edgeGeo, wGeo, wMat, gaugeGeo, gaugeMat);
  }

  // Night camp lanterns shared across all 4 maps
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#45514a', roughness: 0.6 });
  const bulbGeo = new THREE.SphereGeometry(0.24, 12, 10);
  for (const [lx, lz] of [[-11, -11], [11, 11], [24, -18], [0, 42]] as Array<[number, number]>) {
    const ly = sampleOffroadMap(mapId, lx, lz).height;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(lx, ly + 1.7, lz);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, ly + 3.45, lz);
    const light = new THREE.PointLight('#ffcb77', 0, 28, 1.4);
    light.position.set(lx, ly + 3.5, lz);
    root.add(pole, bulb, light);
    lampLights.push(light);
  }
  disposables.push(poleGeo, poleMat, bulbGeo);

  return {
    id: mapId,
    root,
    updateDynamic(seesawAngle: number, time: number) {
      if (seesawDeckPivot) {
        seesawDeckPivot.rotation.x = seesawAngle;
      }
      if (waterMesh) {
        waterMesh.position.y = WATER_LEVEL + Math.sin(time * 2.2) * 0.015;
      }
    },
    setNightMode(isNight: boolean) {
      bulbMat.emissiveIntensity = isNight ? 2.6 : 0.2;
      lampLights.forEach((l) => { l.intensity = isNight ? 15 : 0; });
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
