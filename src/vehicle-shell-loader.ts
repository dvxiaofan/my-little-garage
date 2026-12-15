import * as THREE from 'three';

/**
 * Standard node naming contract for optional external Blender-exported .glb vehicle shells.
 * Place a Draco/GLB file at `public/models/yue7.glb` with these named nodes to bind it directly
 * to existing doors, hood, tailgate, and exploded-view layers without modifying gameplay code.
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

export interface MappedGlbShell {
  root: THREE.Object3D;
  nodes: Partial<Record<GlbShellSlot, THREE.Object3D>>;
  missing: GlbShellSlot[];
  isComplete: boolean;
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
 * Dynamically loads an optional local .glb shell if present.
 * Returns null gracefully when no external model is installed so offline procedural mode always works.
 */
export async function loadOptionalGlbShell(url: string): Promise<MappedGlbShell | null> {
  try {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!head.ok) return null;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    return mapGlbShellNodes(gltf.scene);
  } catch {
    return null;
  }
}
