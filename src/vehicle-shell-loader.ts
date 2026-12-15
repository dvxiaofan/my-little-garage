import * as THREE from 'three';
import type { BodyId } from './customization.ts';

/**
 * Standard node naming contract for optional external Blender-exported .glb vehicle shells.
 * Place a Draco-compressed .glb at `public/models/<bodyId>.glb` and register it in
 * `public/models/manifest.json` to bind it directly to doors, hood, tailgate, X-Ray,
 * live paint switching, and exploded-view layers without modifying gameplay code.
 */
export const GLB_SHELL_NODES = {
  body: 'SHELL_BODY',
  doorFL: 'DOOR_FL',
  doorFR: 'DOOR_FR',
  doorRL: 'DOOR_RL',
  doorRR: 'DOOR_RR',
  hood: 'HOOD',
  trunk: 'TRUNK',
} as const;

export type GlbShellSlot = keyof typeof GLB_SHELL_NODES;

/** Semantic material naming contract for live paint, glass, lighting, and X-Ray binding. */
export const GLB_MATERIAL_SLOTS = {
  paint: 'MAT_PAINT',
  glass: 'MAT_GLASS',
  trimBlack: 'MAT_TRIM_BLACK',
  chrome: 'MAT_CHROME',
  headlamp: 'MAT_HEADLAMP',
  taillamp: 'MAT_TAILLAMP',
  drl: 'MAT_DRL',
  caliper: 'MAT_CALIPER',
} as const;

export type GlbMaterialSlot = keyof typeof GLB_MATERIAL_SLOTS;

export interface GlbShellMaterialPalette {
  paint: THREE.Material;
  glass: THREE.Material;
  trimBlack: THREE.Material;
  chrome: THREE.Material;
  headlamp: THREE.Material;
  taillamp: THREE.Material;
  drl: THREE.Material;
  caliper?: THREE.Material;
}

export interface MappedGlbShell {
  root: THREE.Object3D;
  nodes: Partial<Record<GlbShellSlot, THREE.Object3D>>;
  missing: GlbShellSlot[];
  isComplete: boolean;
}

export interface GlbManifestEntry {
  url: string;
  scale?: number;
  offsetY?: number;
  credits?: string;
}

export interface GlbManifest {
  version: number;
  models: Partial<Record<BodyId, GlbManifestEntry>>;
}

/** Pure scene-graph mapper matching standard node names (case-insensitive exact match). */
export function mapGlbShellNodes(root: THREE.Object3D): MappedGlbShell {
  const wanted = new Map<string, GlbShellSlot>();
  for (const [slot, nodeName] of Object.entries(GLB_SHELL_NODES) as Array<[GlbShellSlot, string]>) {
    wanted.set(nodeName.toUpperCase(), slot);
  }
  const nodes: Partial<Record<GlbShellSlot, THREE.Object3D>> = {};
  root.traverse((obj) => {
    const match = wanted.get(obj.name.trim().toUpperCase());
    if (match && !nodes[match]) {
      nodes[match] = obj;
    }
  });
  const missing = (Object.keys(GLB_SHELL_NODES) as GlbShellSlot[]).filter((slot) => !nodes[slot]);
  return {
    root,
    nodes,
    missing,
    isComplete: missing.length === 0,
  };
}

/**
 * Rebinds semantic material names (`MAT_PAINT`, `MAT_GLASS`, etc.) on any imported GLB mesh
 * to the live vehicle PBR palette so paint switching, X-Ray, and Bloom headlights work seamlessly.
 */
export function bindGlbShellMaterials(
  root: THREE.Object3D,
  palette: GlbShellMaterialPalette,
): number {
  const slotMatchers: Array<[string, THREE.Material | undefined]> = [
    [GLB_MATERIAL_SLOTS.paint, palette.paint],
    [GLB_MATERIAL_SLOTS.glass, palette.glass],
    [GLB_MATERIAL_SLOTS.trimBlack, palette.trimBlack],
    [GLB_MATERIAL_SLOTS.chrome, palette.chrome],
    [GLB_MATERIAL_SLOTS.headlamp, palette.headlamp],
    [GLB_MATERIAL_SLOTS.taillamp, palette.taillamp],
    [GLB_MATERIAL_SLOTS.drl, palette.drl],
    [GLB_MATERIAL_SLOTS.caliper, palette.caliper],
  ];

  let boundCount = 0;
  const resolveMat = (mat: THREE.Material): THREE.Material => {
    const upper = (mat.name || '').trim().toUpperCase();
    for (const [prefix, replacement] of slotMatchers) {
      if (replacement && (upper === prefix || upper.startsWith(prefix + '_') || upper.startsWith(prefix + '.'))) {
        boundCount++;
        return replacement;
      }
    }
    return mat;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(resolveMat);
    } else if (obj.material) {
      obj.material = resolveMat(obj.material);
    }
    const isGlass = obj.material === palette.glass;
    obj.castShadow = !isGlass;
    obj.receiveShadow = true;
  });

  return boundCount;
}

let cachedManifest: Promise<GlbManifest | null> | null = null;
const shellCache = new Map<string, Promise<MappedGlbShell | null>>();

function resolveAssetBase(): string {
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

export async function fetchGlbManifest(baseUrl = resolveAssetBase()): Promise<GlbManifest | null> {
  if (typeof fetch !== 'function') return null;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  if (!cachedManifest) {
    cachedManifest = fetch(normalizedBase + 'models/manifest.json', { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<GlbManifest>) : null))
      .catch(() => null);
  }
  return cachedManifest;
}

/**
 * Dynamically loads a Draco-compressed local .glb shell if present.
 * Returns null gracefully when no external model is installed so offline procedural mode always works.
 */
export async function loadOptionalGlbShell(
  url: string,
  dracoDecoderPath = (resolveAssetBase().endsWith('/') ? resolveAssetBase() : resolveAssetBase() + '/') + 'draco/',
): Promise<MappedGlbShell | null> {
  try {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!head.ok) return null;
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
    ]);
    const draco = new DRACOLoader();
    draco.setDecoderPath(dracoDecoderPath);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    try {
      const gltf = await loader.loadAsync(url);
      return mapGlbShellNodes(gltf.scene);
    } finally {
      draco.dispose();
    }
  } catch {
    return null;
  }
}

/**
 * Manifest-backed loader for per-body high-precision GLB shells.
 * Zero 404 console noise when a body has not been assigned an external GLB yet.
 */
export async function loadRegisteredBodyShell(
  bodyId: BodyId,
  palette: GlbShellMaterialPalette,
  baseUrl = resolveAssetBase(),
): Promise<MappedGlbShell | null> {
  const manifest = await fetchGlbManifest(baseUrl);
  const entry = manifest?.models?.[bodyId];
  if (!entry?.url) return null;

  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const fullUrl = entry.url.startsWith('http') || entry.url.startsWith('/')
    ? entry.url
    : normalizedBase + entry.url.replace(/^\//, '');

  let task = shellCache.get(fullUrl);
  if (!task) {
    task = loadOptionalGlbShell(fullUrl, normalizedBase + 'draco/');
    shellCache.set(fullUrl, task);
  }
  const loaded = await task;
  if (!loaded) return null;

  const clonedRoot = loaded.root.clone(true);
  if (entry.scale && entry.scale !== 1) clonedRoot.scale.setScalar(entry.scale);
  if (entry.offsetY) clonedRoot.position.y += entry.offsetY;
  bindGlbShellMaterials(clonedRoot, palette);
  return mapGlbShellNodes(clonedRoot);
}
