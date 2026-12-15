import * as THREE from 'three';

export const PROVING_GROUND_SIZE = 120;
export const PROVING_GROUND_HALF = PROVING_GROUND_SIZE / 2;
export const PROVING_GROUND_LIMIT = 51;
export const WATER_LEVEL = -0.14;

export type GroundSurface = 'asphalt' | 'dirt' | 'water' | 'rock' | 'ramp' | 'wood' | 'ice' | 'concrete';
export type ZoneId = 'start' | 'waves' | 'hills' | 'water' | 'rocks' | 'ring';

export interface GroundSample {
  height: number;
  surface: GroundSurface;
  zone: ZoneId;
  waterDepth: number;
}

export interface ZoneMeta {
  id: ZoneId;
  label: string;
  center: [number, number];
  hint: string;
}

export const PROVING_GROUND_ZONES: readonly ZoneMeta[] = [
  { id: 'start', label: '出发坪 & 车位', center: [0, 0], hint: '平坦沥青坪，练习起步、倒车和精准停车' },
  { id: 'waves', label: '交叉轴波浪路', center: [0, -28], hint: '左右交替起伏，观察四个轮子和弹簧独立伸缩' },
  { id: 'hills', label: '驼峰陡坡 & 跳台', center: [31, 0], hint: '大驼峰与飞跃跳台，考验爬坡动力与底盘高度' },
  { id: 'water', label: '浅水涉水池', center: [0, 29], hint: '开进蓝绿浅水池溅起水花，底盘越高越轻松' },
  { id: 'rocks', label: '乱石攀爬区', center: [-31, 0], hint: '起伏碎石地形，大脚轮与越野轮抓地更稳' },
  { id: 'ring', label: '林间环道', center: [24, 24], hint: '围绕试车场的开阔越野环路，自由加速兜风' },
] as const;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rectBlend(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number, feather = 3.5): number {
  const bx = smoothstep(minX - feather, minX, x) * (1 - smoothstep(maxX, maxX + feather, x));
  const bz = smoothstep(minZ - feather, minZ, z) * (1 - smoothstep(maxZ, maxZ + feather, z));
  return bx * bz;
}

/**
 * Deterministic height and surface sampler for the 120x120 open proving ground.
 * Shared between the visible 3D terrain mesh and all four wheel ground contacts.
 */
export function sampleProvingGround(x: number, z: number): GroundSample {
  let height = 0;
  let surface: GroundSurface = 'dirt';
  let zone: ZoneId = 'ring';

  // Central asphalt launch pad & parking bays
  const startBlend = rectBlend(x, z, -11, 11, -11, 11, 2.5);
  if (startBlend > 0.5) {
    surface = 'asphalt';
    zone = 'start';
  }

  // North zone: alternating moguls / articulation wave track
  const waveBlend = rectBlend(x, z, -12, 12, -43, -15, 3.2);
  if (waveBlend > 0.001) {
    const wave = 0.34 * Math.sin(z * 0.55) * Math.sin(x * 0.42) + 0.16 * Math.sin(z * 0.32);
    height += wave * waveBlend;
    if (waveBlend > 0.45) {
      surface = 'dirt';
      zone = 'waves';
    }
  }

  // East zone: steep camel hump + jump ramp
  const humpBlend = rectBlend(x, z, 21, 41, -18, 1, 3.5);
  if (humpBlend > 0.001) {
    const dx = (x - 31) / 8.5;
    const dz = (z + 8.5) / 8.5;
    const dome = Math.exp(-(dx * dx + dz * dz) * 1.45) * 1.85;
    height += dome * humpBlend;
    if (humpBlend > 0.4) {
      surface = 'ramp';
      zone = 'hills';
    }
  }
  const jumpBlend = rectBlend(x, z, 22, 39, 5, 18, 2.4);
  if (jumpBlend > 0.001) {
    // Smooth asymmetric ramp rising along +x then dropping off
    const progress = Math.max(0, Math.min(1, (x - 23) / 10));
    const drop = 1 - smoothstep(33, 36.5, x);
    const rampY = 1.25 * Math.pow(progress, 1.35) * drop;
    height += rampY * jumpBlend;
    if (jumpBlend > 0.4) {
      surface = 'ramp';
      zone = 'hills';
    }
  }

  // South zone: shallow wading pool
  const waterBlend = rectBlend(x, z, -14, 14, 18, 40, 3.5);
  if (waterBlend > 0.001) {
    height -= 0.48 * waterBlend;
    if (waterBlend > 0.45) {
      surface = 'water';
      zone = 'water';
    }
  }

  // West zone: rocky crawler field
  const rockBlend = rectBlend(x, z, -42, -19, -16, 16, 3.5);
  if (rockBlend > 0.001) {
    const bumps =
      0.42 * Math.sin(x * 0.48 + 0.6) * Math.cos(z * 0.44 - 0.3) +
      0.24 * Math.sin(x * 0.95 - z * 0.72) +
      0.32;
    height += Math.max(0, bumps) * rockBlend;
    if (rockBlend > 0.4) {
      surface = 'rock';
      zone = 'rocks';
    }
  }

  // Gentle outer rim embankment so the world feels enclosed naturally
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > 52) {
    height += smoothstep(52, 60, edgeDist) * 2.2;
  }

  const waterDepth = surface === 'water' && height < WATER_LEVEL ? WATER_LEVEL - height : 0;
  return { height, surface, zone, waterDepth };
}

export interface ProvingGround {
  root: THREE.Group;
  setNightMode(isNight: boolean): void;
  setMarkers(markers: THREE.Object3D[]): void;
  dispose(): void;
}

export function createProvingGround(): ProvingGround {
  const root = new THREE.Group();
  root.name = 'proving-ground';

  const segments = 128;
  const geo = new THREE.PlaneGeometry(PROVING_GROUND_SIZE, PROVING_GROUND_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cAsphalt = new THREE.Color('#8e918a');
  const cDirt = new THREE.Color('#c8b68e');
  const cGrass = new THREE.Color('#a8ba86');
  const cRock = new THREE.Color('#9e978b');
  const cWaterBed = new THREE.Color('#8ba393');
  const cRamp = new THREE.Color('#cfa874');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const sample = sampleProvingGround(x, z);
    pos.setY(i, sample.height);

    if (sample.surface === 'asphalt') tmp.copy(cAsphalt);
    else if (sample.surface === 'water') tmp.copy(cWaterBed);
    else if (sample.surface === 'rock') tmp.copy(cRock);
    else if (sample.surface === 'ramp') tmp.copy(cRamp);
    else {
      const dist = Math.hypot(x, z);
      const isOuterGrass = dist > 45 || (Math.abs(x) > 15 && Math.abs(z) > 15 && sample.zone === 'ring');
      tmp.copy(isOuterGrass ? cGrass : cDirt);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02 });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  root.add(ground);

  // Translucent shallow wading water surface
  const waterGeo = new THREE.PlaneGeometry(31, 25);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#4da7b0',
    roughness: 0.22,
    metalness: 0.12,
    transparent: true,
    opacity: 0.72,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, WATER_LEVEL, 29);
  water.receiveShadow = true;
  root.add(water);

  // Parking bay markings on the central launch pad (south-west corner of pad)
  const lineMat = new THREE.MeshBasicMaterial({ color: '#f6f3e8' });
  const bayGroup = new THREE.Group();
  bayGroup.position.set(-5.8, 0.025, 5.2);
  const bayStripes: Array<[number, number, number, number]> = [
    [0, -2.9, 3.6, 0.14],
    [0, 2.9, 3.6, 0.14],
    [-1.8, 0, 0.14, 5.9],
    [1.8, 0, 0.14, 5.9],
  ];
  for (const [lx, lz, w, d] of bayStripes) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(lx, 0, lz);
    bayGroup.add(stripe);
  }
  root.add(bayGroup);

  // Low-poly pine trees around outer ring via InstancedMesh
  const treeCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2;
    const radius = 47.5 + (i % 3) * 2.4;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    treeCoords.push([tx, tz, 0.85 + (i % 4) * 0.22]);
  }
  // Extra cluster around camp / corner groves
  const corners: Array<[number, number]> = [
    [22, -26], [28, -32], [35, -28], [-25, -29], [-33, -25],
    [24, 30], [31, 34], [-24, 28], [-32, 33], [-38, 25],
  ];
  corners.forEach(([tx, tz], idx) => treeCoords.push([tx, tz, 0.9 + (idx % 3) * 0.25]));

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3f', roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crownGeo = new THREE.ConeGeometry(1.35, 3.2, 7);
  const crownMat = new THREE.MeshStandardMaterial({ color: '#4d7755', roughness: 0.9 });
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length);
  trunks.castShadow = true;
  crowns.castShadow = true;
  crowns.receiveShadow = true;

  const dummy = new THREE.Object3D();
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const y = sampleProvingGround(tx, tz).height;
    dummy.position.set(tx, y + 0.7 * sc, tz);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, y + 2.5 * sc, tz);
    dummy.updateMatrix();
    crowns.setMatrixAt(idx, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  root.add(trunks, crowns);

  // Decorative boulders in the west rock zone
  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7f796f', roughness: 0.94 });
  const rockPositions: Array<[number, number, number]> = [];
  for (let i = 0; i < 22; i++) {
    const rx = -41 + (i % 5) * 4.8 + ((i * 7) % 3) * 0.6;
    const rz = -14 + Math.floor(i / 5) * 6.4 + (i % 2) * 1.4;
    if (Math.abs(rx + 31) < 3 && Math.abs(rz) < 3) continue; // Keep center crawl lane clear
    rockPositions.push([rx, rz, 0.55 + (i % 4) * 0.2]);
  }
  const boulders = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
  boulders.castShadow = true;
  boulders.receiveShadow = true;
  rockPositions.forEach(([rx, rz, sc], idx) => {
    const y = sampleProvingGround(rx, rz).height;
    dummy.position.set(rx, y + 0.16 * sc, rz);
    dummy.rotation.set(idx * 0.5, idx * 1.1, idx * 0.3);
    dummy.scale.set(sc * 1.3, sc * 0.65, sc);
    dummy.updateMatrix();
    boulders.setMatrixAt(idx, dummy.matrix);
  });
  boulders.instanceMatrix.needsUpdate = true;
  root.add(boulders);

  // Slalom cones near the south-east ring
  const coneGeo = new THREE.ConeGeometry(0.26, 0.68, 12);
  const coneMat = new THREE.MeshStandardMaterial({ color: '#e9643a', roughness: 0.55 });
  const conePoints: Array<[number, number]> = [
    [-12, -13], [12, -13], [14, 13], [-14, 13],
    [18, -22], [18, 22], [-18, -20], [-18, 20],
  ];
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, conePoints.length);
  cones.castShadow = true;
  conePoints.forEach(([cx, cz], idx) => {
    const y = sampleProvingGround(cx, cz).height;
    dummy.position.set(cx, y + 0.34, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    cones.setMatrixAt(idx, dummy.matrix);
  });
  cones.instanceMatrix.needsUpdate = true;
  root.add(cones);

  // Night camp / zone lanterns (glow warmly at sunset & night)
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#45514a', roughness: 0.6 });
  const bulbGeo = new THREE.SphereGeometry(0.24, 12, 10);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe5a8',
    emissive: '#ffb84d',
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  const lampPoints: Array<[number, number]> = [
    [-10.5, -10.5], [10.5, -10.5], [10.5, 10.5], [-10.5, 10.5],
    [31, -18], [0, 41], [-31, 17], [0, -44],
  ];
  const lampLights: THREE.PointLight[] = [];
  for (const [lx, lz] of lampPoints) {
    const y = sampleProvingGround(lx, lz).height;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(lx, y + 1.6, lz);
    pole.castShadow = true;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, y + 3.25, lz);
    root.add(pole, bulb);
  }
  // 4 selective point lights for night warmth without hurting mobile GPU
  for (const [lx, lz] of [[-10.5, -10.5], [10.5, 10.5], [31, -18], [0, 41]] as Array<[number, number]>) {
    const y = sampleProvingGround(lx, lz).height;
    const light = new THREE.PointLight('#ffcb77', 0, 26, 1.4);
    light.position.set(lx, y + 3.3, lz);
    root.add(light);
    lampLights.push(light);
  }

  const markerGroup = new THREE.Group();
  markerGroup.name = 'proving-markers';
  root.add(markerGroup);

  function setNightMode(isNight: boolean): void {
    bulbMat.emissiveIntensity = isNight ? 2.6 : 0.15;
    for (const light of lampLights) {
      light.intensity = isNight ? 14 : 0;
    }
  }

  function setMarkers(markers: THREE.Object3D[]): void {
    markerGroup.clear();
    for (const m of markers) markerGroup.add(m);
  }

  function dispose(): void {
    geo.dispose();
    groundMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    lineMat.dispose();
    trunkGeo.dispose();
    trunkMat.dispose();
    crownGeo.dispose();
    crownMat.dispose();
    rockGeo.dispose();
    rockMat.dispose();
    coneGeo.dispose();
    coneMat.dispose();
    poleGeo.dispose();
    poleMat.dispose();
    bulbGeo.dispose();
    bulbMat.dispose();
  }

  return { root, setNightMode, setMarkers, dispose };
}
