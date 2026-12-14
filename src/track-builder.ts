import * as THREE from 'three';
import {
  TRACK_CELL_SIZE,
  TRACK_GRID_SIZE,
  TRACK_HALF,
  TRACK_WORLD_SIZE,
  cellToWorld,
  sampleCustomTrack,
  type TileKind,
} from './track-data.ts';

export * from './track-data.ts';

export interface CustomTrackScene {
  root: THREE.Group;
  finishPos: [number, number] | null;
  dispose(): void;
}

export function createCustomTrackMesh(cells: readonly TileKind[]): CustomTrackScene {
  const root = new THREE.Group();
  root.name = 'custom-track';

  const seg = 96;
  const geo = new THREE.PlaneGeometry(TRACK_WORLD_SIZE + 24, TRACK_WORLD_SIZE + 24, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const colorMap: Record<TileKind, THREE.Color> = {
    empty: new THREE.Color('#a6b983'),
    start: new THREE.Color('#6f856e'),
    flat: new THREE.Color('#959992'),
    hump: new THREE.Color('#d2a46c'),
    wave: new THREE.Color('#c8b482'),
    water: new THREE.Color('#7fa093'),
    jump: new THREE.Color('#df8b53'),
    finish: new THREE.Color('#959992'),
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const sample = sampleCustomTrack(cells, x, z);
    pos.setY(i, sample.height);
    const col = Math.floor((x + TRACK_HALF) / TRACK_CELL_SIZE);
    const row = Math.floor((z + TRACK_HALF) / TRACK_CELL_SIZE);
    const kind: TileKind =
      col >= 0 && col < TRACK_GRID_SIZE && row >= 0 && row < TRACK_GRID_SIZE
        ? cells[row * TRACK_GRID_SIZE + col]
        : 'empty';
    const c = colorMap[kind];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  root.add(ground);

  const waterGeo = new THREE.PlaneGeometry(TRACK_CELL_SIZE * 0.94, TRACK_CELL_SIZE * 0.94);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#4da7b0', transparent: true, opacity: 0.72, roughness: 0.22 });
  const archPostMat = new THREE.MeshStandardMaterial({ color: '#d44b36', roughness: 0.45 });
  const archBannerMat = new THREE.MeshStandardMaterial({ color: '#fffdf2', roughness: 0.5 });
  const startMat = new THREE.MeshBasicMaterial({ color: '#f8f5ea' });

  const disposables: Array<{ dispose(): void }> = [geo, groundMat, waterGeo, waterMat, archPostMat, archBannerMat, startMat];
  let finishPos: [number, number] | null = null;

  cells.forEach((kind, idx) => {
    const row = Math.floor(idx / TRACK_GRID_SIZE);
    const col = idx % TRACK_GRID_SIZE;
    const [wx, wz] = cellToWorld(row, col);

    if (kind === 'water') {
      const wMesh = new THREE.Mesh(waterGeo, waterMat);
      wMesh.position.set(wx, -0.14, wz);
      root.add(wMesh);
    } else if (kind === 'start') {
      const lineGeo = new THREE.PlaneGeometry(5.5, 0.7);
      lineGeo.rotateX(-Math.PI / 2);
      disposables.push(lineGeo);
      const line = new THREE.Mesh(lineGeo, startMat);
      line.position.set(wx, 0.03, wz);
      root.add(line);
    } else if (kind === 'finish') {
      finishPos = [wx, wz];
      const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 4.4, 10);
      const barGeo = new THREE.BoxGeometry(6.6, 0.75, 0.35);
      disposables.push(postGeo, barGeo);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, archPostMat);
        post.position.set(wx + side * 3.1, 2.2, wz);
        post.castShadow = true;
        root.add(post);
      }
      const banner = new THREE.Mesh(barGeo, archBannerMat);
      banner.position.set(wx, 4.1, wz);
      banner.castShadow = true;
      root.add(banner);
    }
  });

  return {
    root,
    finishPos,
    dispose() {
      disposables.forEach((item) => item.dispose());
    },
  };
}
