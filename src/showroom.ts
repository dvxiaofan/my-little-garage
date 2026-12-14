import * as THREE from 'three';
import { createVehicle } from './vehicle.ts';
import type { CarDesign } from './customization.ts';

export const MAX_SHOWROOM_CARS = 6;

export interface ShowroomSlot {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Computes spacious, non-overlapping arc/grid floor slots for 1..6 vehicles in the family showroom.
 * Cars face toward the viewer (+Z / slightly inward) with at least 4.4m lateral spacing.
 */
export function computeShowroomSlots(count: number): ShowroomSlot[] {
  const n = Math.max(1, Math.min(MAX_SHOWROOM_CARS, count));
  if (n === 1) return [{ x: 0, z: 0, yaw: Math.PI * 0.85 }];
  if (n === 2) {
    return [
      { x: -3.0, z: 0.4, yaw: Math.PI * 0.92 },
      { x: 3.0, z: 0.4, yaw: Math.PI * 1.08 },
    ];
  }
  if (n === 3) {
    return [
      { x: -4.8, z: 0.8, yaw: Math.PI * 0.88 },
      { x: 0, z: -0.6, yaw: Math.PI },
      { x: 4.8, z: 0.8, yaw: Math.PI * 1.12 },
    ];
  }
  // 4..6 cars arranged in a clean semi-circle showroom display
  const radius = n <= 4 ? 5.6 : 7.0;
  const span = n <= 4 ? Math.PI * 0.56 : Math.PI * 0.78;
  const slots: ShowroomSlot[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const angle = -span / 2 + t * span;
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius + radius * 0.45;
    // Face slightly inward toward the front camera (+Z)
    const yaw = Math.PI + angle * 0.65;
    slots.push({ x, z, yaw });
  }
  return slots;
}

export interface ShowroomScene {
  root: THREE.Group;
  count: number;
  dispose(): void;
}

export function createShowroom(designs: readonly CarDesign[]): ShowroomScene {
  const root = new THREE.Group();
  root.name = 'family-showroom';
  const list = designs.slice(0, MAX_SHOWROOM_CARS);
  const slots = computeShowroomSlots(list.length);

  // Grand circular showroom plinth
  const plinthRadius = list.length <= 3 ? 8.2 : 10.6;
  const plinthGeo = new THREE.CylinderGeometry(plinthRadius, plinthRadius + 0.3, 0.24, 96);
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#e8e3d3', roughness: 0.78, metalness: 0.05 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.12;
  plinth.receiveShadow = true;
  root.add(plinth);

  const ringGeo = new THREE.RingGeometry(plinthRadius - 0.35, plinthRadius - 0.15, 96);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#d2a85a', side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  root.add(ring);

  const disposables: Array<{ dispose(): void }> = [plinthGeo, plinthMat, ringGeo, ringMat];
  const padGeo = new THREE.CylinderGeometry(2.5, 2.55, 0.06, 48);
  const padMat = new THREE.MeshStandardMaterial({ color: '#f3efe3', roughness: 0.85 });
  disposables.push(padGeo, padMat);

  list.forEach((design, idx) => {
    const slot = slots[idx];
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(slot.x, 0.03, slot.z);
    pad.receiveShadow = true;
    root.add(pad);

    const car = createVehicle();
    car.applyDesign(design);
    car.applyPose({ doors: 0, hood: 0, trunk: 0, lights: true, compression: 0, distance: 0 });
    car.root.position.set(slot.x, 0.075, slot.z);
    car.root.rotation.set(0, slot.yaw, 0);
    car.root.userData.showroomIndex = idx;
    root.add(car.root);
  });

  function dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        const listMat = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of listMat) {
          materials.add(m);
          for (const val of Object.values(m)) {
            if (val instanceof THREE.Texture) textures.add(val);
          }
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    disposables.forEach((d) => d.dispose());
  }

  return { root, count: list.length, dispose };
}
