import * as THREE from 'three';
import { box, cylinder, rod } from './geometry.ts';

export interface PowertrainRig {
  frameGroup: THREE.Group;
  engineGroup: THREE.Group;
  radiatorGroup: THREE.Group;
  drivetrainGroup: THREE.Group;
  exhaustGroup: THREE.Group;
  fanPivot: THREE.Group;
  driveshaft: THREE.Mesh;
  spin(dt: number, wheelDistance: number, engineSpinning: boolean): void;
}

/**
 * Builds realistic, inspectable internal mechanical sub-assemblies for the exploded view & X-Ray mode:
 * ladder frame, V6/V8 engine block + dual cylinder banks + manifolds, radiator with spinning 6-blade fan,
 * gearbox + transfer case + rotating driveshaft, and full underbody exhaust + catalytic converter + muffler.
 */
export function createPowertrain(materials: {
  dark: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  coilPaint: THREE.MeshStandardMaterial;
}): PowertrainRig {
  const { dark, silver, chrome, red, coilPaint } = materials;
  const aluminum = new THREE.MeshStandardMaterial({ color: '#c8d1ce', roughness: 0.34, metalness: 0.78 });
  const castIron = new THREE.MeshStandardMaterial({ color: '#394140', roughness: 0.68, metalness: 0.42 });
  const copper = new THREE.MeshStandardMaterial({ color: '#c57d46', roughness: 0.36, metalness: 0.72 });

  // 1. Heavy-duty ladder frame (non-unitary chassis)
  const frameGroup = new THREE.Group();
  frameGroup.name = 'powertrain-frame';
  frameGroup.userData.partId = 'frame';
  for (const side of [-1, 1]) {
    box(frameGroup, [0.15, 0.20, 4.46], [side * 0.78, 1.00, 0], castIron, 0.025);
  }
  for (const cz of [-2.05, -0.95, 0.15, 1.15, 2.08]) {
    box(frameGroup, [1.56, 0.13, 0.14], [0, 0.99, cz], castIron, 0.02);
  }
  // Front aluminum skid shield protecting the oil sump
  const skid = box(frameGroup, [1.20, 0.06, 0.72], [0, 0.88, -1.75], aluminum, 0.015);
  skid.rotation.x = 0.22;

  // 2. Sculpted V-engine block, angled twin valve covers, intake runners, turbo snail & 12V battery
  const engineGroup = new THREE.Group();
  engineGroup.name = 'powertrain-engine';
  engineGroup.userData.partId = 'engine';
  // Engine block core & oil pan
  box(engineGroup, [0.58, 0.36, 0.92], [0, 1.50, -1.52], aluminum, 0.04);
  box(engineGroup, [0.50, 0.14, 0.76], [0, 1.28, -1.52], castIron, 0.03);
  // Twin angled V-bank cylinder heads + red valve covers + intake runners
  for (const side of [-1, 1]) {
    const head = box(engineGroup, [0.30, 0.22, 0.86], [side * 0.32, 1.70, -1.52], aluminum, 0.03);
    head.rotation.z = -side * 0.48;
    const cover = box(engineGroup, [0.26, 0.08, 0.82], [side * 0.37, 1.81, -1.52], red, 0.025);
    cover.rotation.z = -side * 0.48;
    // 4 intake runners per bank
    for (let i = 0; i < 4; i++) {
      const rz = -1.82 + i * 0.20;
      rod(engineGroup, new THREE.Vector3(side * 0.26, 1.82, rz), new THREE.Vector3(side * 0.08, 1.90, rz), 0.032, chrome);
    }
  }
  // Top plenum chamber & front serpentine belt pulleys
  box(engineGroup, [0.42, 0.11, 0.78], [0, 1.91, -1.52], dark, 0.03);
  for (const [px, py, pr] of [[0, 1.52, 0.13], [-0.22, 1.66, 0.085], [0.22, 1.66, 0.085]] as Array<[number, number, number]>) {
    cylinder(engineGroup, pr, 0.05, [px, py, -2.01], chrome, 16).rotation.x = Math.PI / 2;
  }
  // Turbocharger snail + intercooler piping
  cylinder(engineGroup, 0.13, 0.14, [-0.52, 1.66, -1.32], silver, 16).rotation.z = Math.PI / 2;
  rod(engineGroup, new THREE.Vector3(-0.52, 1.74, -1.36), new THREE.Vector3(-0.34, 1.88, -1.78), 0.045, copper);
  // 12V Battery with red (+) and black (-) terminals
  box(engineGroup, [0.34, 0.22, 0.30], [0.74, 1.58, -1.16], dark, 0.025);
  cylinder(engineGroup, 0.035, 0.05, [0.66, 1.71, -1.10], red, 10);
  cylinder(engineGroup, 0.035, 0.05, [0.82, 1.71, -1.10], chrome, 10);

  // 3. Front radiator core + real spinning 6-blade cooling fan
  const radiatorGroup = new THREE.Group();
  radiatorGroup.name = 'powertrain-radiator';
  radiatorGroup.userData.partId = 'radiator';
  box(radiatorGroup, [1.28, 0.62, 0.12], [0, 1.56, -2.24], castIron, 0.02);
  box(radiatorGroup, [1.14, 0.50, 0.14], [0, 1.56, -2.24], aluminum, 0.01);
  // Top radiator coolant cap & hose
  cylinder(radiatorGroup, 0.055, 0.05, [0.46, 1.90, -2.24], coilPaint, 12);
  const fanPivot = new THREE.Group();
  fanPivot.name = 'radiator-fan';
  fanPivot.position.set(0, 1.56, -2.14);
  cylinder(fanPivot, 0.08, 0.06, [0, 0, 0], dark, 14).rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const blade = box(fanPivot, [0.09, 0.24, 0.02], [Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0], coilPaint, 0.008);
    blade.rotation.z = a + Math.PI / 2;
    blade.rotation.y = 0.28;
  }
  radiatorGroup.add(fanPivot);

  // 4. Transmission gearbox, 4WD transfer case & rotating longitudinal driveshaft
  const drivetrainGroup = new THREE.Group();
  drivetrainGroup.name = 'powertrain-drivetrain';
  drivetrainGroup.userData.partId = 'drivetrain';
  box(drivetrainGroup, [0.44, 0.32, 0.86], [0, 1.24, -0.58], aluminum, 0.05);
  box(drivetrainGroup, [0.54, 0.30, 0.52], [0.08, 1.12, 0.12], castIron, 0.05);
  const driveshaft = cylinder(drivetrainGroup, 0.058, 2.75, [0, 0.88, 0.06], chrome, 14);
  driveshaft.rotation.x = Math.PI / 2;
  // Stripe fin along driveshaft so rotation is unmistakably visible in X-Ray & Exploded mode!
  box(driveshaft, [0.13, 2.55, 0.02], [0, 0, 0], coilPaint, 0.005);

  // 5. Full underbody exhaust system: catalytic converter, muffler drum & chrome tip
  const exhaustGroup = new THREE.Group();
  exhaustGroup.name = 'powertrain-exhaust';
  exhaustGroup.userData.partId = 'exhaust';
  rod(exhaustGroup, new THREE.Vector3(-0.36, 1.22, -1.25), new THREE.Vector3(-0.42, 0.96, -0.15), 0.048, silver);
  cylinder(exhaustGroup, 0.095, 0.42, [-0.42, 0.96, 0.15], copper, 14).rotation.x = Math.PI / 2;
  rod(exhaustGroup, new THREE.Vector3(-0.42, 0.96, 0.36), new THREE.Vector3(-0.46, 0.96, 1.38), 0.048, silver);
  cylinder(exhaustGroup, 0.13, 0.68, [-0.46, 0.96, 1.72], aluminum, 16).rotation.x = Math.PI / 2;
  rod(exhaustGroup, new THREE.Vector3(-0.46, 0.98, 2.06), new THREE.Vector3(-0.56, 0.99, 2.52), 0.052, chrome);

  let fanAngle = 0;

  function spin(dt: number, wheelDistance: number, engineSpinning: boolean): void {
    const rate = engineSpinning ? 14 : 3.2;
    fanAngle += dt * rate;
    fanPivot.rotation.z = fanAngle;
    driveshaft.rotation.y = wheelDistance * 3.8 + (engineSpinning ? fanAngle * 0.5 : 0);
  }

  return {
    frameGroup,
    engineGroup,
    radiatorGroup,
    drivetrainGroup,
    exhaustGroup,
    fanPivot,
    driveshaft,
    spin,
  };
}
