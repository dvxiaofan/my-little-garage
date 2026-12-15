import * as THREE from 'three';
import { box, cylinder, labelTexture, rod, setRod } from './geometry.ts';
import type { CarPose } from './controller.ts';
import {
  DEFAULT_DESIGN,
  PAINTS,
  WHEELS,
  designMeasurements,
  type CarDesign,
  type DecalId,
  type WheelId,
} from './customization.ts';
import { createBodyVariants } from './vehicle-bodies.ts';
import { createPowertrain } from './powertrain.ts';
import { computeExplodeOffset, type ExplodeLayerId } from './exploded-view.ts';
import { XRayController } from './xray.ts';
import { createBrakeRotorTexture, createGrilleTexture, createNavScreenTexture } from './procedural-textures.ts';

/** Wheel centres sit at z = ±WHEEL_Z; front is negative z. */
export const WHEEL_Z = 1.5;

/** Road height under each wheel: front-left, front-right, rear-left, rear-right. */
export type WheelGround = [number, number, number, number];
export interface DriveVisuals {
  steerAngle?: number;
  braking?: boolean;
  reversing?: boolean;
  dynamicPitch?: number;
  dynamicRoll?: number;
}
export type InteractivePart = 'doors' | 'hood' | 'trunk' | 'lights';

class CoilCurve extends THREE.Curve<THREE.Vector3> {
  constructor() { super(); }

  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * Math.PI * 12;
    return target.set(Math.cos(angle) * 0.105, t, Math.sin(angle) * 0.105);
  }
}

export function createVehicle(makeLabel = labelTexture) {
  const root = new THREE.Group();
  root.name = 'little-explorer';
  root.position.y = 0.018;
  const body = new THREE.Group();
  body.name = 'sprung-body';
  root.add(body);
  const runningGear = new THREE.Group();
  runningGear.name = 'running-gear';
  root.add(runningGear);

  // Diecast-grade metallic clearcoat paint & realistic trim materials
  const paint = new THREE.MeshPhysicalMaterial({
    color: '#cd9d46',
    roughness: 0.30,
    metalness: 0.24,
    clearcoat: 0.90,
    clearcoatRoughness: 0.14,
  });
  const cream = new THREE.MeshStandardMaterial({ color: '#f1e8d3', roughness: 0.44 });
  const dark = new THREE.MeshStandardMaterial({ color: '#303b38', roughness: 0.56, metalness: 0.08 });
  const glossBlack = new THREE.MeshPhysicalMaterial({
    color: '#181e1f',
    roughness: 0.18,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: '#242c2a', roughness: 0.93 });
  const rubberEdge = new THREE.MeshStandardMaterial({ color: '#36403c', roughness: 0.85 });
  const silver = new THREE.MeshStandardMaterial({ color: '#bcc6c2', roughness: 0.26, metalness: 0.82 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e6ece9', roughness: 0.12, metalness: 0.95 });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: '#bcc5c2',
    map: createBrakeRotorTexture(),
    roughness: 0.30,
    metalness: 0.86,
  });
  const grilleMeshMat = new THREE.MeshStandardMaterial({
    color: '#202728',
    map: createGrilleTexture(),
    roughness: 0.62,
    metalness: 0.25,
  });
  const caliperMat = new THREE.MeshStandardMaterial({ color: '#d82e24', roughness: 0.28, metalness: 0.35 });
  const seat = new THREE.MeshStandardMaterial({ color: '#786551', roughness: 0.90 });
  const fabric = new THREE.MeshStandardMaterial({ color: '#a38b69', roughness: 0.94 });
  const coilPaint = new THREE.MeshStandardMaterial({ color: '#f5bf48', roughness: 0.32, metalness: 0.32 });
  const red = new THREE.MeshStandardMaterial({ color: '#d64530', roughness: 0.38, metalness: 0.18 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#2e3e42',
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const headlamp = new THREE.MeshStandardMaterial({ color: '#f5ebd0', emissive: '#ffdf88', emissiveIntensity: 0, roughness: 0.18, metalness: 0.2 });
  const drl = new THREE.MeshStandardMaterial({ color: '#eef4f5', emissive: '#fff6da', emissiveIntensity: 0.45, roughness: 0.2 });
  const taillamp = new THREE.MeshStandardMaterial({ color: '#762c26', emissive: '#ff1510', emissiveIntensity: 0, roughness: 0.26 });
  const reverseLamp = new THREE.MeshStandardMaterial({ color: '#d8ddd8', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.25 });
  const amber = new THREE.MeshStandardMaterial({ color: '#f0b240', emissive: '#ff9d22', emissiveIntensity: 0.12, roughness: 0.3 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: createNavScreenTexture(),
    emissive: '#3ea6d4',
    emissiveMap: createNavScreenTexture(),
    emissiveIntensity: 0.72,
    roughness: 0.16,
  });

  // Layout (world units, wheel radius 0.60): front is negative z.
  const W = 1.18;
  const FRONT = -2.50;
  const REAR = 2.45;
  const BELT = 2.02;
  const ROOF = 2.72;

  // Chassis floor + precision Powertrain sub-assemblies (ladder frame, V-engine, radiator fan, gearbox/driveshaft, exhaust)
  const floorDeck = box(body, [2.20, 0.12, 4.50], [0, 1.16, 0], dark);
  floorDeck.userData.partId = 'frame';
  box(body, [2.16, 0.06, 2.30], [0, 1.48, 0.85], dark, 0.02);

  const powertrain = createPowertrain({ dark, silver, chrome, red, coilPaint });
  body.add(
    powertrain.frameGroup,
    powertrain.engineGroup,
    powertrain.radiatorGroup,
    powertrain.drivetrainGroup,
    powertrain.exhaustGroup,
  );

  // Engine bay fenders flanking the detailed V-engine
  for (const side of [-1, 1]) {
    box(body, [0.22, 0.72, 1.58], [side * 1.07, 1.66, -1.60], paint, 0.05);
    box(body, [0.14, 0.08, 1.58], [side * 1.11, 2.00, -1.60], paint);
  }
  box(body, [2.30, 0.36, 0.18], [0, 1.84, -0.84], paint, 0.05);

  // Shared active headlight SpotLights (stay active across all 6 body styles)
  const lightGroup = new THREE.Group();
  body.add(lightGroup);
  for (const side of [-1, 1]) {
    const light = new THREE.SpotLight('#ffe6b0', 30, 36, 0.56, 0.70, 1.25);
    light.position.set(side * 0.86, 1.82, FRONT - 0.14);
    light.target.position.set(side * 1.15, 0, FRONT - 12);
    lightGroup.add(light, light.target);
  }
  lightGroup.visible = false;

  // Default Yue-7 front face group (hidden when G-Class / Pickup / SWAT / Sport supply their own sculpted front)
  const defaultFrontGroup = new THREE.Group();
  defaultFrontGroup.name = 'default-front';
  defaultFrontGroup.userData.partId = 'lights';
  const frontBar = box(defaultFrontGroup, [2.34, 0.32, 0.12], [0, 1.82, FRONT + 0.05], glossBlack, 0.02);
  frontBar.userData.interactivePart = 'lights';
  box(defaultFrontGroup, [0.90, 0.035, 0.03], [0, 1.82, FRONT - 0.005], chrome, 0.01);
  for (let i = 0; i < 4; i++) box(defaultFrontGroup, [0.05, 0.05, 0.03], [-0.27 + i * 0.18, 1.82, FRONT - 0.01], drl, 0.01);
  for (const side of [-1, 1]) {
    // Deep black reflector housing + twin vertical LED projector modules + clear outer lens
    box(defaultFrontGroup, [0.30, 0.28, 0.04], [side * 0.86, 1.82, FRONT - 0.004], glossBlack, 0.015);
    for (const y of [1.89, 1.75]) {
      const lamp = box(defaultFrontGroup, [0.22, 0.10, 0.03], [side * 0.86, y, FRONT - 0.018], headlamp, 0.015);
      lamp.userData.interactivePart = 'lights';
    }
    box(defaultFrontGroup, [0.34, 0.30, 0.014], [side * 0.86, 1.82, FRONT - 0.034], glass, 0.012);
    for (const x of [0.68, 1.05]) box(defaultFrontGroup, [0.045, 0.26, 0.025], [side * x, 1.82, FRONT - 0.015], drl, 0.01);
  }
  box(defaultFrontGroup, [2.36, 0.36, 0.16], [0, 1.48, FRONT + 0.06], paint, 0.04);
  // Textured honeycomb lower air intake in front bumper
  box(defaultFrontGroup, [1.34, 0.20, 0.04], [0, 1.45, FRONT - 0.025], grilleMeshMat, 0.015);
  box(defaultFrontGroup, [2.44, 0.30, 0.36], [0, 1.15, FRONT + 0.12], dark, 0.06);
  box(defaultFrontGroup, [1.10, 0.08, 0.34], [0, 0.99, FRONT + 0.12], silver, 0.02);
  for (const side of [-1, 1]) {
    box(defaultFrontGroup, [0.16, 0.11, 0.03], [side * 0.98, 1.15, FRONT - 0.07], amber, 0.02);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 10, 20), red);
    hook.position.set(side * 0.55, 1.03, FRONT - 0.16);
    defaultFrontGroup.add(hook);
  }
  body.add(defaultFrontGroup);

  // Hood: flat with central power bulge & subtle chrome trim line
  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'hood-hinge';
  hoodPivot.userData.interactivePart = 'hood';
  hoodPivot.userData.partId = 'doors';
  hoodPivot.position.set(0, 2.03, -0.86);
  body.add(hoodPivot);
  box(hoodPivot, [2.16, 0.10, 1.62], [0, 0, -0.81], paint, 0.045);
  box(hoodPivot, [1.10, 0.045, 1.40], [0, 0.055, -0.82], paint, 0.02);
  box(hoodPivot, [1.4, 0.045, 0.9], [0, -0.075, -0.75], dark);

  // Cabin base, A/B pillars, and detailed front fender aero vent + side-view camera lens (Yue-7 photo detail)
  box(body, [2.40, 0.24, 3.30], [0, 1.38, 0.82], dark, 0.03);
  box(body, [2.30, 0.10, 0.22], [0, 2.06, -0.80], paint);
  for (const side of [-1, 1]) {
    box(body, [0.12, 0.72, 0.09], [side * 1.11, 2.36, 0.48], glossBlack);
    box(body, [0.04, 0.14, 0.26], [side * (W + 0.008), 1.82, -0.84], glossBlack, 0.012);
    cylinder(body, 0.026, 0.025, [side * (W + 0.025), 1.82, -0.88], chrome, 12).rotation.z = Math.PI / 2;
  }

  // Animated twin windshield wipers at base of windshield
  const wiperPivots: THREE.Group[] = [];
  for (const wx of [-0.54, 0.14]) {
    const wp = new THREE.Group();
    wp.position.set(wx, 2.11, -0.81);
    wp.rotation.x = 0.28;
    const arm = box(wp, [0.62, 0.022, 0.022], [0.28, 0.02, 0], glossBlack, 0.006);
    arm.rotation.z = 0.06;
    body.add(wp);
    wiperPivots.push(wp);
  }

  // Default upright windshield & boxy roof (hidden when Sport SUV or open-bed Pickup replace the roof)
  const defaultRoofGroup = new THREE.Group();
  defaultRoofGroup.name = 'default-roof';
  const windshield = box(defaultRoofGroup, [2.08, 0.66, 0.024], [0, 2.40, -0.70], glass, 0.008);
  windshield.rotation.x = 0.28;
  for (const side of [-1, 1]) {
    rod(defaultRoofGroup, new THREE.Vector3(side * 1.08, 2.06, -0.82), new THREE.Vector3(side * 1.06, 2.72, -0.60), 0.07, glossBlack);
  }
  box(defaultRoofGroup, [2.30, 0.14, 3.26], [0, ROOF, 0.82], paint, 0.05);
  box(defaultRoofGroup, [2.22, 0.045, 3.20], [0, ROOF - 0.09, 0.82], dark, 0.02);
  box(defaultRoofGroup, [2.24, 0.10, 0.16], [0, ROOF - 0.08, -0.70], dark, 0.02);
  for (const side of [-1, 1]) {
    box(defaultRoofGroup, [0.10, 0.09, 2.30], [side * 0.74, ROOF + 0.12, 1.05], glossBlack, 0.02);
    for (const z of [-0.05, 1.0, 2.15]) box(defaultRoofGroup, [0.08, 0.06, 0.12], [side * 0.74, ROOF + 0.09, z], glossBlack, 0.012);
  }
  box(defaultRoofGroup, [0.30, 0.09, 0.26], [0, ROOF + 0.10, -0.26], glossBlack, 0.03);
  body.add(defaultRoofGroup);

  // Upright windshield kept separately for Pickup (which keeps upright windshield & A-pillars, only chops rear roof)
  const pickupWindshieldGroup = new THREE.Group();
  const pWindshield = box(pickupWindshieldGroup, [2.08, 0.66, 0.024], [0, 2.40, -0.70], glass, 0.008);
  pWindshield.rotation.x = 0.28;
  for (const side of [-1, 1]) {
    rod(pickupWindshieldGroup, new THREE.Vector3(side * 1.08, 2.06, -0.82), new THREE.Vector3(side * 1.06, 2.72, -0.60), 0.07, glossBlack);
  }
  pickupWindshieldGroup.visible = false;
  body.add(pickupWindshieldGroup);

  // Roof accessories (cargo, tent, lightbar, spotlight)
  const cargo = new THREE.Group();
  cargo.name = 'roof-cargo';
  const luggagePaint = new THREE.MeshStandardMaterial({ color: '#a4ad8b', roughness: 0.62 });
  box(cargo, [1.43, 0.29, 1.72], [0, 3.02, 1.0], luggagePaint, 0.095);
  box(cargo, [1.44, 0.025, 1.73], [0, 3.01, 1.0], dark, 0.011);
  for (const x of [-0.46, 0.46]) {
    box(cargo, [0.075, 0.025, 1.64], [x, 3.167, 1.0], cream, 0.011);
    for (const z of [0.15, 1.85]) box(cargo, [0.075, 0.23, 0.024], [x, 3.035, z], cream, 0.009);
  }
  box(cargo, [0.27, 0.055, 0.045], [0, 3.02, 0.11], dark, 0.02);

  const tent = new THREE.Group();
  tent.name = 'roof-tent';
  box(tent, [1.67, 0.095, 1.96], [0, 2.90, 1.0], dark, 0.025);
  const canvas = new THREE.MeshStandardMaterial({ color: '#dbbd7b', roughness: 0.95, side: THREE.DoubleSide });
  const tentShape = new THREE.Shape().moveTo(-0.77, 0).lineTo(0, 0.58).lineTo(0.77, 0).closePath();
  const canopy = new THREE.Mesh(new THREE.ExtrudeGeometry(tentShape, { depth: 1.79, bevelEnabled: false, steps: 1 }), canvas);
  canopy.position.set(0, 2.95, 0.10);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  tent.add(canopy);
  const openingShape = new THREE.Shape().moveTo(-0.43, 0).lineTo(0, 0.44).lineTo(0.43, 0).closePath();
  const opening = new THREE.Mesh(new THREE.ShapeGeometry(openingShape), new THREE.MeshStandardMaterial({ color: '#526557', roughness: 1, side: THREE.DoubleSide }));
  opening.position.set(0, 2.954, 0.095);
  tent.add(opening);
  for (const z of [0.092, 1.895]) {
    for (const side of [-1, 1]) rod(tent, new THREE.Vector3(side * 0.77, 2.95, z), new THREE.Vector3(0, 3.535, z), 0.022, cream);
  }
  rod(tent, new THREE.Vector3(0, 3.535, 0.085), new THREE.Vector3(0, 3.535, 1.905), 0.025, dark);
  rod(tent, new THREE.Vector3(0, 2.96, 0.085), new THREE.Vector3(0, 3.37, 0.085), 0.012, cream);
  cylinder(tent, 0.08, 1.08, [0, 2.98, 1.95], luggagePaint).rotation.z = Math.PI / 2;
  const tentCampLight = new THREE.PointLight('#ffd27a', 0, 9, 1.5);
  tentCampLight.position.set(0, 3.25, 0.55);
  tent.add(tentCampLight);

  const lightbar = new THREE.Group();
  lightbar.name = 'roof-lightbar';
  const sirenRedMat = new THREE.MeshStandardMaterial({ color: '#c4302b', emissive: '#ff2424', emissiveIntensity: 0.25, roughness: 0.2 });
  const sirenBlueMat = new THREE.MeshStandardMaterial({ color: '#2463c4', emissive: '#2277ff', emissiveIntensity: 0.25, roughness: 0.2 });
  box(lightbar, [1.56, 0.08, 0.34], [0, ROOF + 0.14, -0.05], glossBlack, 0.02);
  box(lightbar, [0.58, 0.16, 0.28], [-0.46, ROOF + 0.24, -0.05], sirenRedMat, 0.04);
  box(lightbar, [0.58, 0.16, 0.28], [0.46, ROOF + 0.24, -0.05], sirenBlueMat, 0.04);
  box(lightbar, [0.34, 0.15, 0.26], [0, ROOF + 0.23, -0.05], chrome, 0.03);
  const sirenRedLight = new THREE.PointLight('#ff2e2e', 0, 18, 1.4);
  sirenRedLight.position.set(-0.55, ROOF + 0.44, -0.05);
  const sirenBlueLight = new THREE.PointLight('#2b7fff', 0, 18, 1.4);
  sirenBlueLight.position.set(0.55, ROOF + 0.44, -0.05);
  lightbar.add(sirenRedLight, sirenBlueLight);

  const spotlightRack = new THREE.Group();
  spotlightRack.name = 'roof-spotlight';
  const spotLensMat = new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#fff1b5', emissiveIntensity: 0.1, roughness: 0.18 });
  box(spotlightRack, [1.66, 0.07, 0.16], [0, ROOF + 0.14, -0.45], glossBlack, 0.02);
  for (const sx of [-0.6, -0.2, 0.2, 0.6]) {
    box(spotlightRack, [0.22, 0.18, 0.16], [sx, ROOF + 0.25, -0.48], glossBlack, 0.03);
    box(spotlightRack, [0.18, 0.13, 0.03], [sx, ROOF + 0.25, -0.57], spotLensMat, 0.015);
  }
  const roofSpotBeam = new THREE.SpotLight('#fff6d6', 0, 48, 0.68, 0.6, 1.1);
  roofSpotBeam.position.set(0, ROOF + 0.28, -0.62);
  roofSpotBeam.target.position.set(0, 0, -18);
  spotlightRack.add(roofSpotBeam, roofSpotBeam.target);

  cargo.visible = false;
  tent.visible = false;
  lightbar.visible = false;
  spotlightRack.visible = false;
  body.add(cargo, tent, lightbar, spotlightRack);

  // Front bumper upgrades: bullbar & winch
  const bullbar = new THREE.Group();
  bullbar.name = 'bumper-bullbar';
  box(bullbar, [2.16, 0.09, 0.11], [0, 1.66, FRONT - 0.22], glossBlack, 0.02);
  box(bullbar, [2.16, 0.09, 0.11], [0, 1.32, FRONT - 0.22], glossBlack, 0.02);
  for (const bx of [-0.95, -0.42, 0.42, 0.95]) {
    box(bullbar, [0.09, 0.56, 0.11], [bx, 1.44, FRONT - 0.20], glossBlack, 0.02);
  }
  bullbar.visible = false;

  const winchGroup = new THREE.Group();
  winchGroup.name = 'bumper-winch';
  box(winchGroup, [1.56, 0.10, 0.14], [0, 1.56, FRONT - 0.26], glossBlack, 0.025);
  for (const bx of [-0.68, 0.68]) box(winchGroup, [0.11, 0.46, 0.16], [bx, 1.34, FRONT - 0.24], glossBlack, 0.02);
  box(winchGroup, [0.92, 0.22, 0.30], [0, 1.24, FRONT - 0.24], dark, 0.03);
  cylinder(winchGroup, 0.11, 0.58, [0, 1.26, FRONT - 0.30], chrome, 16).rotation.z = Math.PI / 2;
  const winchHook = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 10, 18), red);
  winchHook.position.set(0, 1.22, FRONT - 0.46);
  winchGroup.add(winchHook);
  winchGroup.visible = false;
  body.add(bullbar, winchGroup);

  // Side & hood decals
  const decalStripeMat = new THREE.MeshStandardMaterial({ color: '#f7f3e6', roughness: 0.32 });
  const decalAccentMat = new THREE.MeshStandardMaterial({ color: '#f5b83d', roughness: 0.32 });
  const decalStripes = new THREE.Group();
  for (const sx of [-0.26, 0.26]) {
    box(decalStripes, [0.18, 0.016, 1.52], [sx, 2.11, -1.66], decalStripeMat, 0.004);
    box(decalStripes, [0.18, 0.016, 1.55], [sx, ROOF + 0.075, 0.05], decalStripeMat, 0.004);
  }
  const decalSwat = new THREE.Group();
  for (const side of [-1, 1]) {
    box(decalSwat, [0.02, 0.12, 2.55], [side * (W + 0.022), 1.72, 0.45], decalStripeMat, 0.005);
    box(decalSwat, [0.022, 0.22, 0.56], [side * (W + 0.024), 1.72, -0.15], sirenBlueMat, 0.01);
  }
  const decalLightning = new THREE.Group();
  for (const side of [-1, 1]) {
    const bolt1 = box(decalLightning, [0.022, 0.14, 1.45], [side * (W + 0.022), 1.78, 0.25], decalAccentMat, 0.005);
    bolt1.rotation.x = 0.14;
    const bolt2 = box(decalLightning, [0.022, 0.10, 1.15], [side * (W + 0.022), 1.62, 0.95], red, 0.005);
    bolt2.rotation.x = -0.12;
  }
  const decalExplorer = new THREE.Group();
  for (const side of [-1, 1]) {
    box(decalExplorer, [0.02, 0.08, 2.7], [side * (W + 0.022), 1.78, 0.5], decalAccentMat, 0.005);
    box(decalExplorer, [0.02, 0.05, 2.5], [side * (W + 0.022), 1.67, 0.5], decalStripeMat, 0.004);
  }
  const decalGroups: Record<DecalId, THREE.Group | null> = {
    none: null,
    stripes: decalStripes,
    swat: decalSwat,
    lightning: decalLightning,
    explorer: decalExplorer,
  };
  for (const g of [decalStripes, decalSwat, decalLightning, decalExplorer]) {
    g.visible = false;
    body.add(g);
  }

  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'interior-cabin';
  interiorGroup.userData.partId = 'steering';
  body.add(interiorGroup);
  box(interiorGroup, [2.10, 0.26, 0.34], [0, 1.96, -0.62], dark, 0.045);
  box(interiorGroup, [0.46, 0.24, 0.03], [0.08, 2.08, -0.46], glossBlack, 0.012);
  box(interiorGroup, [0.40, 0.19, 0.015], [0.08, 2.08, -0.44], screenMat, 0.008);
  box(interiorGroup, [0.48, 0.14, 0.02], [-0.53, 2.04, -0.455], screenMat, 0.008);
  for (const side of [-1, 1]) {
    box(interiorGroup, [0.54, 0.18, 0.59], [side * 0.52, 1.64, 0.02], seat, 0.07);
    const back = box(interiorGroup, [0.53, 0.67, 0.17], [side * 0.52, 1.98, 0.32], seat, 0.06);
    back.rotation.x = -0.07;
    box(interiorGroup, [0.39, 0.46, 0.028], [side * 0.52, 1.99, 0.218], fabric);
    box(interiorGroup, [0.35, 0.20, 0.18], [side * 0.52, 2.37, 0.34], seat, 0.07);
  }
  rod(interiorGroup, new THREE.Vector3(-0.53, 1.93, -0.57), new THREE.Vector3(-0.53, 2.05, -0.29), 0.035, silver);
  const steering = new THREE.Group();
  steering.position.set(-0.53, 2.05, -0.28);
  steering.rotation.x = -0.32;
  steering.add(new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.026, 10, 32), glossBlack));
  box(steering, [0.32, 0.035, 0.025], [0, 0, 0], silver, 0.009);
  box(steering, [0.035, 0.19, 0.025], [0, -0.07, 0], silver, 0.009);
  interiorGroup.add(steering);
  box(interiorGroup, [0.18, 0.06, 0.22], [0, 1.59, -0.08], dark);
  rod(interiorGroup, new THREE.Vector3(0, 1.62, -0.10), new THREE.Vector3(0, 1.82, -0.12), 0.025, chrome);

  // Four doors: front & rear on each side, mirrors with reflective chrome glass
  const doorPivots: THREE.Group[] = [];
  const doorSides: number[] = [];
  const rearDoorPivots: THREE.Group[] = [];
  const doorSpecs: Array<{ name: string; z: number; length: number; mirror: boolean; rear: boolean }> = [
    { name: 'door-hinge', z: -0.74, length: 1.18, mirror: true, rear: false },
    { name: 'rear-door-hinge', z: 0.52, length: 1.10, mirror: false, rear: true },
  ];
  for (const side of [-1, 1]) {
    for (const spec of doorSpecs) {
      const pivot = new THREE.Group();
      pivot.name = (side < 0 ? 'left-' : 'right-') + spec.name;
      pivot.userData.interactivePart = 'doors';
      pivot.userData.partId = 'doors';
      pivot.position.set(side * (W - 0.03), BELT - 0.02, spec.z);
      body.add(pivot);
      const mid = spec.length / 2;
      box(pivot, [0.105, 0.50, spec.length], [0, -0.26, mid], paint, 0.03);
      // Crisp dark panel-gap trim seams around door edges for real stamped-metal realism
      box(pivot, [0.112, 0.51, 0.014], [0, -0.26, 0.008], glossBlack);
      box(pivot, [0.112, 0.51, 0.014], [0, -0.26, spec.length - 0.008], glossBlack);
      box(pivot, [0.112, 0.014, spec.length], [0, -0.505, mid], glossBlack);
      box(pivot, [0.025, 0.58, spec.length - 0.12], [0, 0.34, mid], glass, 0.009);
      box(pivot, [0.095, 0.06, spec.length], [0, 0.04, mid], glossBlack, 0.02);
      box(pivot, [0.09, 0.06, spec.length], [0, 0.66, mid], glossBlack, 0.016);
      for (const z of [0.04, spec.length - 0.04]) box(pivot, [0.09, 0.66, 0.075], [0, 0.35, z], glossBlack, 0.016);
      box(pivot, [0.03, 0.055, 0.30], [side * 0.06, -0.10, spec.length - 0.36], chrome, 0.012);
      box(pivot, [0.02, 0.085, 0.36], [side * 0.045, -0.10, spec.length - 0.36], glossBlack, 0.012);
      box(pivot, [0.017, 0.36, spec.length - 0.3], [-side * 0.063, -0.22, mid], seat, 0.008);
      if (spec.mirror) {
        box(pivot, [0.28, 0.20, 0.22], [side * 0.24, 0.32, 0.24], glossBlack, 0.03);
        box(pivot, [0.22, 0.14, 0.015], [side * 0.24, 0.32, 0.355], chrome, 0.005);
        box(pivot, [0.12, 0.07, 0.10], [side * 0.10, 0.26, 0.22], glossBlack, 0.01);
      }
      doorPivots.push(pivot);
      doorSides.push(side);
      if (spec.rear) rearDoorPivots.push(pivot);
    }
  }

  // Rear SUV Cabin & Side-swinging Tailgate Group (hidden when open-bed Pickup takes over the rear half!)
  const rearCabinGroup = new THREE.Group();
  rearCabinGroup.name = 'rear-suv-cabin';
  body.add(rearCabinGroup);
  box(rearCabinGroup, [1.90, 0.18, 0.55], [0, 1.64, 1.10], seat, 0.07);
  box(rearCabinGroup, [1.90, 0.62, 0.16], [0, 1.98, 1.40], seat, 0.06);
  for (const side of [-1, 1]) {
    box(rearCabinGroup, [0.12, 0.72, 0.09], [side * 1.11, 2.36, 1.66], glossBlack);
    box(rearCabinGroup, [0.14, 0.72, 0.30], [side * 1.11, 2.36, REAR - 0.15], paint, 0.03);
    box(rearCabinGroup, [0.03, 0.60, 0.62], [side * 1.13, 2.35, 2.00], glass, 0.009);
    box(rearCabinGroup, [0.10, 0.06, 0.66], [side * 1.12, 2.67, 2.00], glossBlack, 0.012);
    box(rearCabinGroup, [0.10, 0.06, 0.66], [side * 1.12, 2.045, 2.00], glossBlack, 0.012);
    box(rearCabinGroup, [0.16, 0.52, 0.84], [side * 1.10, 1.76, REAR - 0.42], paint, 0.035);
  }
  box(rearCabinGroup, [1.94, 0.055, 1.10], [0, 1.49, 1.85], seat);
  box(rearCabinGroup, [0.65, 0.28, 0.48], [-0.42, 1.66, 1.95], cream, 0.035);
  for (const x of [-0.65, -0.41, -0.18]) box(rearCabinGroup, [0.045, 0.02, 0.48], [x, 1.809, 1.95], fabric, 0.008);
  box(rearCabinGroup, [0.35, 0.24, 0.38], [0.45, 1.64, 2.05], dark);

  const hingeX = 0.96;
  const doorHalf = 0.94;
  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunk-hinge';
  trunkPivot.userData.interactivePart = 'trunk';
  trunkPivot.userData.partId = 'doors';
  trunkPivot.position.set(hingeX, 2.67, REAR);
  rearCabinGroup.add(trunkPivot);
  box(trunkPivot, [1.86, 0.52, 0.11], [-doorHalf, -0.91, 0], paint, 0.035);
  box(trunkPivot, [1.70, 0.58, 0.027], [-doorHalf, -0.34, 0.014], glass, 0.009);
  for (const x of [-0.06, -(2 * doorHalf - 0.06)]) box(trunkPivot, [0.09, 0.66, 0.08], [x, -0.33, 0], glossBlack);
  box(trunkPivot, [1.86, 0.065, 0.09], [-doorHalf, -0.03, 0], glossBlack);
  box(trunkPivot, [1.86, 0.06, 0.10], [-doorHalf, -0.64, 0], glossBlack);
  box(trunkPivot, [0.06, 0.30, 0.07], [-(2 * doorHalf - 0.36), -0.86, 0.08], glossBlack, 0.02);
  box(trunkPivot, [0.03, 0.22, 0.04], [-(2 * doorHalf - 0.36), -0.86, 0.115], chrome, 0.01);
  for (const y of [-0.15, -0.85]) box(rearCabinGroup, [0.07, 0.17, 0.09], [hingeX + 0.06, 2.67 + y, REAR + 0.025], glossBlack, 0.02);
  for (const side of [-1, 1]) {
    box(rearCabinGroup, [0.20, 0.50, 0.07], [side * 1.075, 1.76, REAR + 0.01], glossBlack, 0.015);
    box(rearCabinGroup, [0.15, 0.17, 0.025], [side * 1.075, 1.86, REAR + 0.045], taillamp, 0.015);
    box(rearCabinGroup, [0.15, 0.11, 0.025], [side * 1.075, 1.645, REAR + 0.045], taillamp, 0.015);
  }
  box(rearCabinGroup, [2.36, 0.24, 0.16], [0, 1.38, REAR - 0.05], paint, 0.03);
  box(rearCabinGroup, [2.44, 0.28, 0.34], [0, 1.15, REAR - 0.06], dark, 0.06);
  for (const side of [-1, 1]) {
    box(rearCabinGroup, [0.30, 0.22, 0.05], [side * 1.05, 1.15, REAR + 0.12], silver, 0.02);
    box(rearCabinGroup, [0.14, 0.06, 0.02], [side * 1.05, 1.15, REAR + 0.15], reverseLamp, 0.01);
  }

  // Sculpted body variants (G-Class, Open-bed Raptor Pickup, Sloped SWAT, Streamlined Sport SUV, Monster)
  const variants = createBodyVariants(
    body,
    trunkPivot,
    { paint, cream, dark, glossBlack, chrome, silver, rubber, glass, headlamp, drl, taillamp, amber, red, coilPaint },
    makeLabel,
  );

  // Side steps
  const sillBottom = 1.26;
  const sideSteps: Array<{ group: THREE.Group; brackets: THREE.Mesh[] }> = [];
  for (const side of [-1, 1]) {
    const group = new THREE.Group();
    group.name = side < 0 ? 'left-side-step' : 'right-side-step';
    box(group, [0.30, 0.05, 1.30], [side * 1.30, 0, -0.09], dark, 0.02);
    box(group, [0.05, 0.05, 1.30], [side * 1.465, 0.012, -0.09], rubberEdge, 0.02);
    for (const z of [-0.54, -0.24, 0.06, 0.36]) box(group, [0.20, 0.014, 0.05], [side * 1.30, 0.03, z], chrome, 0.005);
    const brackets = [-0.45, 0.27].map((z) => box(group, [0.11, 1, 0.16], [side * 1.22, 0.5, z], dark, 0.015));
    group.visible = false;
    body.add(group);
    sideSteps.push({ group, brackets });
  }

  // Detailed diecast-grade wheel with deep alloy spokes & beadlock studs
  function wheel(side: number, kind: WheelId): THREE.Group {
    const group = new THREE.Group();
    group.name = 'wheel-style-' + kind;
    const rimMaterial = kind === 'crawler' ? coilPaint : chrome;
    cylinder(group, kind === 'road' ? 0.592 : 0.576, 0.39, [0, 0, 0], rubber, 48).rotation.z = Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.07, 12, 48), rubberEdge);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = side * 0.18;
    group.add(ring);
    // Outer beadlock rim ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.024, 10, 36), rimMaterial);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * 0.22;
    group.add(lip);
    // Center hub + 5 sculpted spokes (open between spokes so the red brake caliper shines through!)
    cylinder(group, 0.115, 0.07, [side * 0.22, 0, 0], glossBlack).rotation.z = Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      const spoke = box(group, [0.032, 0.23, 0.085], [side * 0.225, Math.cos(angle) * 0.20, Math.sin(angle) * 0.20], rimMaterial, 0.012);
      spoke.rotation.x = angle + 0.25;
      cylinder(group, 0.018, 0.055, [side * 0.245, Math.cos(angle) * 0.068, Math.sin(angle) * 0.068], chrome, 8).rotation.z = Math.PI / 2;
    }
    const count = kind === 'road' ? 48 : kind === 'crawler' ? 20 : 32;
    const treadGeometry = new THREE.BoxGeometry(0.405, kind === 'road' ? 0.012 : kind === 'crawler' ? 0.065 : 0.043, kind === 'crawler' ? 0.15 : 0.075);
    const treads = new THREE.InstancedMesh(treadGeometry, rubber, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count;
      const radius = kind === 'road' ? 0.591 : kind === 'crawler' ? 0.565 : 0.576;
      dummy.position.set(0, Math.cos(angle) * radius, Math.sin(angle) * radius);
      dummy.rotation.set(angle, 0, (i % 2 ? 1 : -1) * (kind === 'road' ? 0 : 0.12));
      dummy.updateMatrix();
      treads.setMatrixAt(i, dummy.matrix);
    }
    treads.castShadow = true;
    treads.receiveShadow = true;
    group.add(treads);
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; }
    });
    return group;
  }

  const wheels: THREE.Group[] = [];
  const wheelMounts: THREE.Group[] = [];
  const steerPivots: THREE.Group[] = [];
  const brakeCalipers: THREE.Mesh[] = [];
  const wheelStyles: Array<Record<WheelId, THREE.Group>> = [];
  const arches: Array<{ mesh: THREE.Group; bridge: THREE.Mesh; side: number }> = [];
  const axles: THREE.Mesh[] = [];

  function wheelSet(side: number): THREE.Group {
    const mount = new THREE.Group();
    const variantsMap = Object.fromEntries(WHEELS.map(({ id }) => [id, wheel(side, id)])) as Record<WheelId, THREE.Group>;
    for (const [id, variant] of Object.entries(variantsMap)) {
      variant.visible = id === DEFAULT_DESIGN.wheels;
      mount.add(variant);
    }
    wheelStyles.push(variantsMap);
    return mount;
  }

  const springs: Array<{ mesh: THREE.Mesh; cap: THREE.Mesh; damper: THREE.Mesh; arm: THREE.Mesh; seat: THREE.Mesh; bottom: THREE.Vector3; top: THREE.Vector3; local: THREE.Vector3 }> = [];
  const coilGeometry = new THREE.TubeGeometry(new CoilCurve(), 144, 0.023, 7, false);

  // Solid axle differentials & brake sub-assemblies tagged for exploded-view inspection
  const brakeGroups: Array<{ group: THREE.Group; side: number }> = [];
  for (const z of [-WHEEL_Z, WHEEL_Z]) {
    axles.push(rod(runningGear, new THREE.Vector3(-1.12, 0.60, z), new THREE.Vector3(1.12, 0.60, z), 0.095, dark));
    // Solid axle differential pumpkin
    const diff = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), dark);
    diff.position.set(0.12, 0.60, z);
    diff.castShadow = true;
    diff.userData.partId = 'diff';
    runningGear.add(diff);

    for (const side of [-1, 1]) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(side * 1.12, 0.60, z);
      steerPivot.name = 'wheel-pivot-' + side + '-' + z;

      // Non-rotating ventilated brake rotor & bright red 6-piston caliper mounted on the steering knuckle!
      const brakeGroup = new THREE.Group();
      brakeGroup.userData.partId = 'brake';
      const rotor = cylinder(brakeGroup, 0.27, 0.035, [side * 0.14, 0, 0], brakeDiscMat, 24);
      rotor.rotation.z = Math.PI / 2;
      const caliper = box(brakeGroup, [0.085, 0.19, 0.12], [side * 0.16, 0.04, z < 0 ? 0.19 : -0.19], caliperMat, 0.02);
      brakeCalipers.push(caliper);
      brakeGroups.push({ group: brakeGroup, side });
      steerPivot.add(brakeGroup);

      const tire = wheelSet(side);
      tire.name = 'grounded-wheel-' + side + '-' + z;
      tire.userData.partId = 'wheel';
      steerPivot.add(tire);
      runningGear.add(steerPivot);
      wheelMounts.push(steerPivot);
      if (z < 0) steerPivots.push(steerPivot);
      wheels.push(tire);

      // Sculpted flared fender arch
      const arch = new THREE.Group();
      arch.position.set(side * (W + 0.10), 0.60, z);
      box(arch, [0.26, 0.14, 1.76], [0, 1.00, 0], glossBlack, 0.035);
      for (const leg of [-0.82, 0.82]) box(arch, [0.26, 0.42, 0.14], [0, 0.74, leg], glossBlack, 0.035);
      body.add(arch);
      const bridge = box(body, [1, 0.11, 1.60], [side * 1.04, 1.38, z], dark, 0.025);
      bridge.scale.x = 0.19;
      arches.push({ mesh: arch, bridge, side });

      const springZ = Math.sign(z) * 0.62;
      const bottom = new THREE.Vector3(side * 0.97, 0.64, springZ);
      const top = new THREE.Vector3(side * 0.97, 1.22, springZ);
      const arm = rod(runningGear, new THREE.Vector3(side * 0.97, 0.64, z), bottom, 0.055, dark);
      box(body, [0.30, 0.07, 0.24], [side * 0.86, 1.24, springZ], dark);
      const coil = new THREE.Mesh(coilGeometry, coilPaint);
      coil.userData.partId = 'suspension';
      coil.position.copy(bottom);
      coil.scale.y = top.y - bottom.y;
      coil.castShadow = true;
      root.add(coil);
      const seatMesh = cylinder(runningGear, 0.14, 0.045, [bottom.x, bottom.y, bottom.z], dark);
      const cap = cylinder(root, 0.14, 0.045, [top.x, top.y, top.z], chrome);
      const damper = rod(root, bottom, top, 0.033, chrome);
      springs.push({ mesh: coil, cap, damper, arm, seat: seatMesh, bottom, top, local: new THREE.Vector3(side * 0.97, 1.22, springZ) });
    }
  }

  const spare = wheelSet(1);
  spare.scale.setScalar(0.84);
  spare.rotation.y = -Math.PI / 2;
  spare.position.set(-(doorHalf - 0.30), -0.74, 0.30);
  trunkPivot.add(spare);

  const plateMat = new THREE.MeshBasicMaterial({ map: makeLabel('LITTLE', '#eee7d7', '#34413d', 384, 112) });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.20), plateMat);
  plate.position.set(0, 1.15, REAR + 0.115);
  body.add(plate);

  root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material === glass) object.castShadow = false;
  });

  let lampsOn = false;
  let brakeGlow = false;
  let reverseGlow = false;
  let lastPlateText = 'LITTLE';
  let equipmentActive = false;
  let equipmentClock = 0;
  let wipersActive = false;
  let wiperClock = 0;
  let design: CarDesign = { ...DEFAULT_DESIGN };
  let rideLift = 0;
  let radiusDelta = 0;
  let wheelRadius = 0.60;
  let lastGround: WheelGround = [0, 0, 0, 0];
  let lastPose: CarPose = { doors: 0, hood: 0, trunk: 0, lights: false, compression: 0, distance: 0 };

  function syncEquipmentVisuals(): void {
    const sirenOn = equipmentActive && design.roof === 'lightbar';
    if (!sirenOn) {
      sirenRedMat.emissiveIntensity = 0.25;
      sirenBlueMat.emissiveIntensity = 0.25;
      sirenRedLight.intensity = 0;
      sirenBlueLight.intensity = 0;
    }
    const spotOn = equipmentActive && design.roof === 'spotlight';
    spotLensMat.emissiveIntensity = spotOn ? 3.5 : 0.1;
    roofSpotBeam.intensity = spotOn ? 46 : 0;

    const tentOpen = equipmentActive && design.roof === 'tent';
    tent.scale.y = tentOpen ? 1.18 : 1;
    tent.position.y = tentOpen ? -0.52 : 0;
    tentCampLight.intensity = tentOpen ? 10 : 0;
  }

  function applyDesign(next: CarDesign): void {
    design = { ...next };
    const { wheel: setting, lift } = designMeasurements(design);
    rideLift = lift;
    radiusDelta = setting.radius - 0.60;
    wheelRadius = setting.radius;
    paint.color.set((PAINTS.find((item) => item.id === design.paint) ?? PAINTS[0]).color);
    runningGear.position.y = radiusDelta;
    const scale = setting.radius / 0.60;
    wheelMounts.forEach((mount) => {
      mount.position.x = Math.sign(mount.position.x) * setting.track;
    });
    wheels.forEach((mount) => {
      mount.scale.set(scale * setting.width, scale, scale);
    });
    spare.scale.set(0.84 * scale * setting.width, 0.84 * scale, 0.84 * scale);
    for (const v of wheelStyles) {
      for (const item of WHEELS) v[item.id].visible = item.id === design.wheels;
    }
    for (const arch of arches) {
      arch.mesh.position.x = arch.side * (Math.max(W + 0.10, setting.track + 0.14));
      arch.mesh.scale.set(1, scale, scale);
      arch.bridge.position.set(arch.side * (W + arch.mesh.position.x * arch.side) / 2, 0.60 + 1.00 * scale, arch.mesh.position.z);
      arch.bridge.scale.x = Math.max(0.02, arch.mesh.position.x * arch.side - W + 0.10);
    }

    // Toggle sculpted body silhouettes cleanly!
    const openBed = variants.isOpenBed(design.body);
    defaultFrontGroup.visible = !variants.replacesFront(design.body);
    defaultRoofGroup.visible = !variants.replacesRoof(design.body);
    pickupWindshieldGroup.visible = openBed;
    rearCabinGroup.visible = !openBed;
    rearDoorPivots.forEach((p) => { p.visible = !openBed; });
    variants.gclassSpareCover.visible = design.body === 'gclass';
    plate.position.set(0, openBed ? 1.20 : 1.15, openBed ? 2.81 : REAR + 0.115);

    for (const [id, group] of Object.entries(variants.groups)) {
      if (group) group.visible = id === design.body;
    }

    cargo.visible = design.roof === 'cargo' && !openBed;
    tent.visible = design.roof === 'tent' && !openBed;
    lightbar.visible = design.roof === 'lightbar';
    spotlightRack.visible = design.roof === 'spotlight';
    bullbar.visible = design.bumper === 'bullbar';
    winchGroup.visible = design.bumper === 'winch';
    for (const [id, group] of Object.entries(decalGroups)) {
      if (group) group.visible = id === design.decal;
    }

    if (design.plate !== lastPlateText) {
      lastPlateText = design.plate;
      plateMat.map?.dispose();
      plateMat.map = makeLabel(design.plate, '#eee7d7', '#34413d', 384, 112);
      plateMat.needsUpdate = true;
    }

    const stepY = 0.80 - lift * 0.7;
    for (const step of sideSteps) {
      step.group.visible = lift > 0;
      step.group.position.y = stepY;
      const height = sillBottom - stepY + 0.03;
      step.brackets.forEach((bracket) => { bracket.scale.y = height; bracket.position.y = height / 2; });
    }
    syncEquipmentVisuals();
    applyPose(lastPose, lastGround);
  }

  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();

  function applyPose(pose: CarPose, ground: WheelGround = [0, 0, 0, 0], visuals?: DriveVisuals): void {
    lastPose = { ...pose };
    lastGround = [ground[0], ground[1], ground[2], ground[3]];
    const average = (ground[0] + ground[1] + ground[2] + ground[3]) / 4;
    const pitch = Math.atan2((ground[0] + ground[1]) / 2 - (ground[2] + ground[3]) / 2, 2 * WHEEL_Z) + (visuals?.dynamicPitch ?? 0);
    const roll = Math.atan2((ground[1] + ground[3]) / 2 - (ground[0] + ground[2]) / 2, 2.38) + (visuals?.dynamicRoll ?? 0);
    body.position.y = radiusDelta + rideLift - pose.compression + average;
    body.rotation.set(pitch, 0, roll);
    body.updateMatrix();
    const steerAngle = visuals?.steerAngle ?? 0;
    steerPivots.forEach((pivot) => { pivot.rotation.y = -steerAngle; });
    steering.rotation.z = -steerAngle * 3.0;
    wheelMounts.forEach((mount, index) => {
      mount.position.y = 0.60 + ground[index];
      wheels[index].rotation.x = -pose.distance / wheelRadius;
    });
    setRod(axles[0], wheelMounts[0].position, wheelMounts[1].position);
    setRod(axles[1], wheelMounts[2].position, wheelMounts[3].position);
    doorPivots.forEach((pivot, index) => { pivot.rotation.y = doorSides[index] * pose.doors * 1.22; });
    sideSteps.forEach((step, idx) => {
      if (step.group.visible) {
        const side = idx === 0 ? -1 : 1;
        step.group.position.x = side * pose.doors * 0.11;
      }
    });
    hoodPivot.rotation.x = pose.hood * 1.13;
    trunkPivot.rotation.y = pose.trunk * 1.52;
    // Open-bed pickup tailgate flips downward 85 degrees when trunk is opened
    variants.pickupTailgatePivot.rotation.x = pose.trunk * 1.48;

    springs.forEach((spring, index) => {
      spring.arm.position.y = 0.64 + ground[index];
      spring.seat.position.y = 0.64 + ground[index];
      spring.bottom.y = 0.64 + radiusDelta + ground[index];
      spring.top.copy(spring.local).applyMatrix4(body.matrix);
      direction.subVectors(spring.top, spring.bottom);
      spring.mesh.position.copy(spring.bottom);
      spring.mesh.scale.y = direction.length();
      spring.mesh.quaternion.setFromUnitVectors(up, direction.normalize());
      spring.cap.position.copy(spring.top);
      setRod(spring.damper, spring.bottom, spring.top);
    });
    const nextBrake = Boolean(visuals?.braking);
    const nextReverse = Boolean(visuals?.reversing);
    if (lampsOn !== pose.lights || brakeGlow !== nextBrake || reverseGlow !== nextReverse) {
      lampsOn = pose.lights;
      brakeGlow = nextBrake;
      reverseGlow = nextReverse;
      headlamp.emissiveIntensity = lampsOn ? 3.4 : 0;
      drl.emissiveIntensity = lampsOn ? 2.4 : 0.45;
      taillamp.emissiveIntensity = brakeGlow ? 3.5 : lampsOn ? 1.4 : 0;
      taillamp.color.set(brakeGlow ? '#ff3a2d' : lampsOn ? '#b82420' : '#762c26');
      reverseLamp.emissiveIntensity = reverseGlow ? 2.8 : 0;
      lightGroup.visible = lampsOn;
    }
  }

  function setEquipmentActive(active: boolean): boolean {
    equipmentActive = active;
    syncEquipmentVisuals();
    return equipmentActive;
  }

  function setWipersActive(active: boolean): boolean {
    wipersActive = active;
    if (!active) {
      wiperClock = 0;
      wiperPivots.forEach((wp) => { wp.rotation.z = 0; });
    }
    return wipersActive;
  }

  function tickEquipment(dt: number): boolean {
    let changed = false;
    if (equipmentActive && design.roof === 'lightbar') {
      equipmentClock += dt;
      const phase = Math.floor(equipmentClock * 7) % 2 === 0;
      sirenRedMat.emissiveIntensity = phase ? 4.2 : 0.25;
      sirenBlueMat.emissiveIntensity = phase ? 0.25 : 4.2;
      sirenRedLight.intensity = phase ? 18 : 0;
      sirenBlueLight.intensity = phase ? 0 : 18;
      changed = true;
    }
    if (wipersActive) {
      wiperClock += dt;
      const sweep = (1 - Math.cos(wiperClock * 5.2)) * 0.5 * 1.15;
      wiperPivots.forEach((wp) => { wp.rotation.z = sweep; });
      changed = true;
    }
    return changed;
  }

  const xray = new XRayController([paint, glass]);
  let explodeFactor = 0;

  // Snapshot base local positions of exploded sub-assemblies so factor=0 restores exact coordinates
  const doorBasePos = doorPivots.map((p) => p.position.clone());
  const hoodBasePos = hoodPivot.position.clone();
  const trunkBasePos = trunkPivot.position.clone();
  const roofAccGroups = [cargo, tent, lightbar, spotlightRack];
  const roofAccBasePos = roofAccGroups.map((g) => g.position.clone());

  function setExplode(factor: number): number {
    explodeFactor = Math.max(0, Math.min(1, factor));
    const at = (layer: ExplodeLayerId) => computeExplodeOffset(layer, explodeFactor);

    const [rx, ry, rz] = at('roof');
    roofAccGroups.forEach((g, idx) => {
      const b = roofAccBasePos[idx];
      g.position.set(b.x + rx, b.y + ry, b.z + rz);
    });
    const [sx, sy, sz] = at('shell');
    defaultRoofGroup.position.set(sx, sy, sz);
    pickupWindshieldGroup.position.set(sx, sy, sz);

    const [dlx, dly, dlz] = at('doorLeft');
    const [drx, dry, drz] = at('doorRight');
    doorPivots.forEach((p, idx) => {
      const b = doorBasePos[idx];
      const left = doorSides[idx] < 0;
      p.position.set(b.x + (left ? dlx : drx), b.y + (left ? dly : dry), b.z + (left ? dlz : drz));
    });
    const [hx, hy, hz] = at('hood');
    hoodPivot.position.set(hoodBasePos.x + hx, hoodBasePos.y + hy, hoodBasePos.z + hz);
    const [tx, ty, tz] = at('trunk');
    trunkPivot.position.set(trunkBasePos.x + tx, trunkBasePos.y + ty, trunkBasePos.z + tz);

    const [ix, iy, iz] = at('interior');
    interiorGroup.position.set(ix, iy, iz);

    const [ex, ey, ez] = at('engine');
    powertrain.engineGroup.position.set(ex, ey, ez);
    const [radX, radY, radZ] = at('radiator');
    powertrain.radiatorGroup.position.set(radX, radY, radZ);
    const [dtx, dty, dtz] = at('drivetrain');
    powertrain.drivetrainGroup.position.set(dtx, dty, dtz);
    const [cx, cy, cz] = at('chassis');
    powertrain.frameGroup.position.set(cx, cy, cz);
    powertrain.exhaustGroup.position.set(cx, cy - 0.12 * explodeFactor, cz);

    const [blx, bly, blz] = at('brakeLeft');
    const [brx, bry, brz] = at('brakeRight');
    brakeGroups.forEach(({ group, side }) => {
      group.position.set(side < 0 ? blx : brx, side < 0 ? bly : bry, side < 0 ? blz : brz);
    });
    const [wlx, wly, wlz] = at('wheelLeft');
    const [wrx, wry, wrz] = at('wheelRight');
    wheels.forEach((tire, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      tire.position.set(side < 0 ? wlx : wrx, side < 0 ? wly : wry, side < 0 ? wlz : wrz);
    });

    return explodeFactor;
  }

  function setXRay(active: boolean): boolean {
    return xray.setActive(active);
  }

  function tickPowertrain(dt: number, engineSpinning: boolean): void {
    powertrain.spin(dt, lastPose.distance, engineSpinning);
  }

  function inspect() {
    root.updateMatrixWorld(true);
    return {
      bodyY: body.position.y,
      wheelCenters: wheels.map((item) => item.getWorldPosition(new THREE.Vector3()).toArray()),
      springLengths: springs.map((spring) => spring.top.distanceTo(spring.bottom)),
      bodyPitch: body.rotation.x,
      bodyRoll: body.rotation.z,
      wheelSpin: wheels[0].rotation.x,
      doorAngles: doorPivots.map((pivot) => pivot.rotation.y),
      hoodAngle: hoodPivot.rotation.x,
      trunkAngle: trunkPivot.rotation.y,
      pickupTailgateAngle: variants.pickupTailgatePivot.rotation.x,
      openBed: variants.isOpenBed(design.body),
      caliperCount: brakeCalipers.length,
      caliperRotationX: brakeCalipers[0].rotation.x,
      explodeFactor,
      xrayActive: xray.isActive,
      fanAngle: powertrain.fanPivot.rotation.z,
      lampsOn,
      headlampEmission: headlamp.emissiveIntensity,
      design: { ...design },
      paintColor: '#' + paint.color.getHexString(),
      wheelRadii: wheels.map((wheel) => wheel.scale.y * 0.60),
      wheelStyles: wheelStyles.map((v) => WHEELS.filter((item) => v[item.id].visible).map((item) => item.id)),
      roof: {
        cargo: cargo.visible,
        tent: tent.visible,
        lightbar: lightbar.visible,
        spotlight: spotlightRack.visible,
      },
      equipmentActive,
      wipersActive,
      sideSteps: { visible: sideSteps[0].group.visible, y: sideSteps[0].group.position.y },
    };
  }

  return {
    root, body, applyPose, applyDesign,
    setEquipmentActive, setWipersActive, setExplode, setXRay,
    tickEquipment, tickPowertrain, inspect,
  };
}
