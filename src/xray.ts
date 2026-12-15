import * as THREE from 'three';

interface SavedMaterialState {
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
}

/**
 * Toggles X-Ray transparency on exterior shell materials while keeping mechanical internals
 * (engine, radiator fan, driveshaft, suspension springs, red brake calipers, ladder frame) 100% solid.
 */
export class XRayController {
  private active = false;
  private readonly saved = new Map<THREE.Material, SavedMaterialState>();
  private readonly shellMaterials: THREE.Material[];

  constructor(shellMaterials: THREE.Material[]) {
    this.shellMaterials = shellMaterials;
  }

  get isActive(): boolean {
    return this.active;
  }

  setActive(next: boolean): boolean {
    if (next === this.active) return this.active;
    this.active = next;
    if (next) {
      for (const mat of this.shellMaterials) {
        if (!this.saved.has(mat)) {
          this.saved.set(mat, {
            transparent: mat.transparent,
            opacity: mat.opacity,
            depthWrite: mat.depthWrite,
          });
        }
        mat.transparent = true;
        mat.opacity = 0.22;
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }
    } else {
      for (const [mat, orig] of this.saved.entries()) {
        mat.transparent = orig.transparent;
        mat.opacity = orig.opacity;
        mat.depthWrite = orig.depthWrite;
        mat.needsUpdate = true;
      }
    }
    return this.active;
  }

  toggle(): boolean {
    return this.setActive(!this.active);
  }
}
