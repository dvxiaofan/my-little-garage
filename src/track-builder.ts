import * as THREE from 'three';
import {
  TRACK_CELL_SIZE,
  TRACK_WORLD_SIZE,
  analyzeTrackTopology,
  cellToWorld,
  sampleCustomTrack,
  type CardinalDir,
  type TileKind,
} from './track-data.ts';
import {
  createAsphaltTexture,
  createCheckeredBannerTexture,
  createChevronSignTexture,
  createTurfTexture,
} from './procedural-textures.ts';

export * from './track-data.ts';

export interface CustomTrackScene {
  root: THREE.Group;
  finishPos: [number, number] | null;
  startHeading: number;
  dispose(): void;
}

/**
 * Builds a crisp, realistic 3D modular race/offroad track with:
 * - Textured turf surrounding + elevated high-contrast asphalt/dirt road tiles
 * - Continuous red/white motorsport curbs & metallic W-beam guardrails along every outer boundary
 * - Reflective black/yellow Chevron turn boards on the outside of every L-curve
 * - Crisp white edge markings, yellow centerlines, start grid lights, and checkered finish arch
 */
export function createCustomTrackMesh(cells: readonly TileKind[]): CustomTrackScene {
  const root = new THREE.Group();
  root.name = 'custom-track';

  const topology = analyzeTrackTopology(cells);
  const disposables: Array<{ dispose(): void }> = [];

  // 1) Surrounding turf base (slightly recessed below paved road so road edges look sharp)
  const turfTex = createTurfTexture(18);
  const turfGeo = new THREE.PlaneGeometry(TRACK_WORLD_SIZE + 56, TRACK_WORLD_SIZE + 56);
  turfGeo.rotateX(-Math.PI / 2);
  const turfMat = new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.94, metalness: 0.02 });
  const turfMesh = new THREE.Mesh(turfGeo, turfMat);
  turfMesh.position.y = -0.06;
  turfMesh.receiveShadow = true;
  root.add(turfMesh);
  disposables.push(turfTex, turfGeo, turfMat);

  // Shared road & barrier materials
  const asphaltTex = createAsphaltTexture(2);
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: '#cbd2d6', roughness: 0.84, metalness: 0.04 });
  const rampMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: '#e0b37a', roughness: 0.82, metalness: 0.04 });
  const waveMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: '#cbb487', roughness: 0.88 });
  const waterBedMat = new THREE.MeshStandardMaterial({ color: '#456b6e', roughness: 0.9 });
  const waterSurfMat = new THREE.MeshPhysicalMaterial({
    color: '#2e8fa0',
    roughness: 0.10,
    metalness: 0.12,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.74,
  });
  const curbRedMat = new THREE.MeshStandardMaterial({ color: '#d83a2e', roughness: 0.55 });
  const curbWhiteMat = new THREE.MeshStandardMaterial({ color: '#f3f1e8', roughness: 0.55 });
  const railSteelMat = new THREE.MeshStandardMaterial({ color: '#cfd6da', roughness: 0.30, metalness: 0.82 });
  const postSteelMat = new THREE.MeshStandardMaterial({ color: '#475056', roughness: 0.45, metalness: 0.65 });
  const lineWhiteMat = new THREE.MeshStandardMaterial({ color: '#f5f4ec', roughness: 0.65 });
  const lineYellowMat = new THREE.MeshStandardMaterial({ color: '#f2be35', roughness: 0.55, emissive: '#a67a10', emissiveIntensity: 0.18 });
  const chevronRightTex = createChevronSignTexture('right');
  const chevronLeftTex = createChevronSignTexture('left');
  const chevronRightMat = new THREE.MeshStandardMaterial({
    map: chevronRightTex,
    emissive: '#f2b824',
    emissiveMap: chevronRightTex,
    emissiveIntensity: 0.42,
    roughness: 0.32,
  });
  const chevronLeftMat = new THREE.MeshStandardMaterial({
    map: chevronLeftTex,
    emissive: '#f2b824',
    emissiveMap: chevronLeftTex,
    emissiveIntensity: 0.42,
    roughness: 0.32,
  });
  const finishBannerTex = createCheckeredBannerTexture('FINISH');
  const finishBannerMat = new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.45 });
  const archPostMat = new THREE.MeshStandardMaterial({ color: '#d43f32', roughness: 0.4, metalness: 0.25 });
  const startGlowMat = new THREE.MeshStandardMaterial({ color: '#39d98a', emissive: '#22c775', emissiveIntensity: 1.5, roughness: 0.25 });

  disposables.push(
    asphaltTex, asphaltMat, rampMat, waveMat, waterBedMat, waterSurfMat,
    curbRedMat, curbWhiteMat, railSteelMat, postSteelMat,
    lineWhiteMat, lineYellowMat,
    chevronRightTex, chevronLeftTex, chevronRightMat, chevronLeftMat,
    finishBannerTex, finishBannerMat, archPostMat, startGlowMat,
  );

  // Reusable barrier geometries
  const half = TRACK_CELL_SIZE / 2;
  const curbSegCount = 6;
  const curbSegLen = TRACK_CELL_SIZE / curbSegCount;
  const curbGeo = new THREE.BoxGeometry(curbSegLen * 0.98, 0.14, 0.46);
  const railBeamGeo = new THREE.BoxGeometry(TRACK_CELL_SIZE, 0.26, 0.12);
  const railPostGeo = new THREE.BoxGeometry(0.14, 0.92, 0.14);
  const chevronBoardGeo = new THREE.BoxGeometry(2.3, 1.05, 0.08);
  const chevronPostGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.9, 8);
  const waterGeo = new THREE.PlaneGeometry(TRACK_CELL_SIZE * 0.94, TRACK_CELL_SIZE * 0.94);
  waterGeo.rotateX(-Math.PI / 2);
  const edgeLineGeo = new THREE.PlaneGeometry(TRACK_CELL_SIZE - 0.6, 0.20);
  edgeLineGeo.rotateX(-Math.PI / 2);
  const centerDashGeo = new THREE.PlaneGeometry(1.6, 0.22);
  centerDashGeo.rotateX(-Math.PI / 2);
  disposables.push(curbGeo, railBeamGeo, railPostGeo, chevronBoardGeo, chevronPostGeo, waterGeo, edgeLineGeo, centerDashGeo);

  let finishPos: [number, number] | null = null;

  // Helper to place a closed outer edge with curb + W-beam guardrail + white road edge line
  function addBoundaryEdge(wx: number, wz: number, dir: CardinalDir): void {
    const edgeGroup = new THREE.Group();
    edgeGroup.position.set(wx, 0, wz);
    const rotY: Record<CardinalDir, number> = {
      N: 0,
      S: Math.PI,
      E: -Math.PI / 2,
      W: Math.PI / 2,
    };
    edgeGroup.rotation.y = rotY[dir];

    // Local -Z is outward from the tile center!
    // 1) Crisp white edge line inside road
    const line = new THREE.Mesh(edgeLineGeo, lineWhiteMat);
    line.position.set(0, 0.032, -(half - 0.72));
    edgeGroup.add(line);

    // 2) Red/white motorsport rumble curbs
    for (let i = 0; i < curbSegCount; i++) {
      const seg = new THREE.Mesh(curbGeo, i % 2 === 0 ? curbRedMat : curbWhiteMat);
      seg.position.set(-half + (i + 0.5) * curbSegLen, 0.05, -(half - 0.23));
      seg.castShadow = true;
      seg.receiveShadow = true;
      edgeGroup.add(seg);
    }

    // 3) Metallic W-beam guardrail + 4 steel posts
    const beamUpper = new THREE.Mesh(railBeamGeo, railSteelMat);
    beamUpper.position.set(0, 0.72, -(half + 0.08));
    beamUpper.castShadow = true;
    beamUpper.receiveShadow = true;
    const beamLower = new THREE.Mesh(railBeamGeo, railSteelMat);
    beamLower.position.set(0, 0.42, -(half + 0.08));
    beamLower.castShadow = true;
    edgeGroup.add(beamUpper, beamLower);

    for (const px of [-4.6, -1.5, 1.5, 4.6]) {
      const post = new THREE.Mesh(railPostGeo, postSteelMat);
      post.position.set(px, 0.44, -(half + 0.18));
      post.castShadow = true;
      edgeGroup.add(post);
    }

    root.add(edgeGroup);
  }

  function addChevronBoards(wx: number, wz: number, dir: CardinalDir, turn: 'left' | 'right'): void {
    const group = new THREE.Group();
    group.position.set(wx, 0, wz);
    const rotY: Record<CardinalDir, number> = {
      N: 0,
      S: Math.PI,
      E: -Math.PI / 2,
      W: Math.PI / 2,
    };
    group.rotation.y = rotY[dir];
    const mat = turn === 'right' ? chevronRightMat : chevronLeftMat;
    for (const bx of [-2.4, 2.4]) {
      const post = new THREE.Mesh(chevronPostGeo, postSteelMat);
      post.position.set(bx, 0.95, -(half + 0.42));
      post.castShadow = true;
      const board = new THREE.Mesh(chevronBoardGeo, mat);
      board.position.set(bx, 1.65, -(half + 0.34));
      board.castShadow = true;
      group.add(post, board);
    }
    root.add(group);
  }

  function addCenterArm(wx: number, wz: number, dir: CardinalDir): void {
    const group = new THREE.Group();
    group.position.set(wx, 0, wz);
    const rotY: Record<CardinalDir, number> = {
      N: Math.PI / 2,
      S: -Math.PI / 2,
      E: 0,
      W: Math.PI,
    };
    group.rotation.y = rotY[dir];
    for (const dx of [1.4, 4.2]) {
      const dash = new THREE.Mesh(centerDashGeo, lineYellowMat);
      dash.position.set(dx, 0.036, 0);
      group.add(dash);
    }
    root.add(group);
  }

  // 2) Build each paved road tile with exact height sampling, markings, curbs & guardrails
  for (const tile of topology.tiles) {
    const [wx, wz] = cellToWorld(tile.row, tile.col);

    // High-resolution tile surface mesh (14x14 segments) conforming to sampleCustomTrack
    const segs = tile.kind === 'flat' || tile.kind === 'start' || tile.kind === 'finish' ? 2 : 14;
    const tileGeo = new THREE.PlaneGeometry(TRACK_CELL_SIZE + 0.08, TRACK_CELL_SIZE + 0.08, segs, segs);
    tileGeo.rotateX(-Math.PI / 2);
    const tPos = tileGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const gx = wx + tPos.getX(i);
      const gz = wz + tPos.getZ(i);
      tPos.setY(i, sampleCustomTrack(cells, gx, gz).height);
    }
    tileGeo.computeVertexNormals();
    disposables.push(tileGeo);

    const tileMat =
      tile.kind === 'hump' || tile.kind === 'jump'
        ? rampMat
        : tile.kind === 'wave'
          ? waveMat
          : tile.kind === 'water'
            ? waterBedMat
            : asphaltMat;
    const tileMesh = new THREE.Mesh(tileGeo, tileMat);
    tileMesh.position.set(wx, 0, wz);
    tileMesh.receiveShadow = true;
    root.add(tileMesh);

    // Boundary curbs + guardrails on every closed side
    if (!tile.openN) addBoundaryEdge(wx, wz, 'N');
    if (!tile.openS) addBoundaryEdge(wx, wz, 'S');
    if (!tile.openW) addBoundaryEdge(wx, wz, 'W');
    if (!tile.openE) addBoundaryEdge(wx, wz, 'E');

    // Reflective Chevron turn signs on every corner outer wall
    for (const ch of tile.chevronSides) {
      addChevronBoards(wx, wz, ch.dir, ch.turn);
    }

    // Yellow center guidance dashes on flat/start/finish tiles
    if (tile.kind === 'flat' || tile.kind === 'start' || tile.kind === 'finish') {
      if (tile.openN) addCenterArm(wx, wz, 'N');
      if (tile.openS) addCenterArm(wx, wz, 'S');
      if (tile.openW) addCenterArm(wx, wz, 'W');
      if (tile.openE) addCenterArm(wx, wz, 'E');
    }

    // Special tile props
    if (tile.kind === 'water') {
      const wMesh = new THREE.Mesh(waterGeo, waterSurfMat);
      wMesh.position.set(wx, -0.14, wz);
      root.add(wMesh);
    } else if (tile.kind === 'start') {
      const startGroup = new THREE.Group();
      startGroup.position.set(wx, 0, wz);
      startGroup.rotation.y = topology.startHeading;
      const startLineGeo = new THREE.PlaneGeometry(6.8, 0.85);
      startLineGeo.rotateX(-Math.PI / 2);
      disposables.push(startLineGeo);
      const startLine = new THREE.Mesh(startLineGeo, curbWhiteMat);
      startLine.position.set(0, 0.04, -2.4);
      startGroup.add(startLine);

      // Twin green start light pylons
      const pylonGeo = new THREE.CylinderGeometry(0.12, 0.14, 2.8, 10);
      const lampGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
      disposables.push(pylonGeo, lampGeo);
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(pylonGeo, postSteelMat);
        pylon.position.set(side * 4.4, 1.4, -2.4);
        pylon.castShadow = true;
        const lamp = new THREE.Mesh(lampGeo, startGlowMat);
        lamp.position.set(side * 4.4, 2.9, -2.4);
        startGroup.add(pylon, lamp);
      }
      root.add(startGroup);
    } else if (tile.kind === 'finish') {
      finishPos = [wx, wz];
      const archGroup = new THREE.Group();
      archGroup.position.set(wx, 0, wz);
      // Orient finish arch perpendicular to the incoming road!
      if ((tile.openW || tile.openE) && !tile.openN && !tile.openS) {
        archGroup.rotation.y = Math.PI / 2;
      }
      const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 4.8, 12);
      const barGeo = new THREE.BoxGeometry(8.6, 1.15, 0.36);
      disposables.push(postGeo, barGeo);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, archPostMat);
        post.position.set(side * 4.1, 2.4, 0);
        post.castShadow = true;
        archGroup.add(post);
      }
      const banner = new THREE.Mesh(barGeo, finishBannerMat);
      banner.position.set(0, 4.45, 0);
      banner.castShadow = true;
      archGroup.add(banner);
      root.add(archGroup);
    }
  }

  return {
    root,
    finishPos,
    startHeading: topology.startHeading,
    dispose() {
      disposables.forEach((item) => item.dispose());
    },
  };
}
