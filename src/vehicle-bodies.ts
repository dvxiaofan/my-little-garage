import * as THREE from 'three';
import { box, cylinder, labelTexture, rod } from './geometry.ts';
import type { BodyId } from './customization.ts';

export interface VehicleSharedMaterials {
  paint: THREE.MeshPhysicalMaterial;
  cream: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  glossBlack: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  headlamp: THREE.MeshStandardMaterial;
  drl: THREE.MeshStandardMaterial;
  taillamp: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  coilPaint: THREE.MeshStandardMaterial;
}

export interface VehicleDoorPivots {
  frontLeft: THREE.Group;
  frontRight: THREE.Group;
  rearLeft: THREE.Group;
  rearRight: THREE.Group;
}

export interface VehicleBodyVariants {
  /** Groups added to body root, toggled by active BodyId */
  groups: Record<BodyId, THREE.Group | null>;
  /** Toggle body variant and all door/hood-bound trims cleanly */
  setActiveBody(body: BodyId): void;
  /** G-Class spare tire hard-cover mounted on trunkPivot */
  gclassSpareCover: THREE.Group;
  /** Pickup drop-down tailgate pivot (rotates around X when trunk opens) */
  pickupTailgatePivot: THREE.Group;
  /** Whether a body replaces the default square front grille & lamps */
  replacesFront(body: BodyId): boolean;
  /** Whether a body replaces the rear SUV cabin roof/quarters/tailgate (e.g., open-bed pickup) */
  isOpenBed(body: BodyId): boolean;
  /** Whether a body replaces the default boxy roof & upright windshield (e.g., sport / swat) */
  replacesRoof(body: BodyId): boolean;
}

function extrudeProfile(
  points: Array<[number, number]>,
  width: number,
  material: THREE.Material,
  bevelSize = 0.03,
): THREE.Mesh {
  const shape = new THREE.Shape();
  points.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    steps: 1,
  });
  // ExtrudeGeometry extrudes along +Z from 2D (x=worldZ, y=worldY); rotate Y by +90deg so profile X->-Z and depth->+X
  // Simpler & exact: center depth along X by rotating Y = -Math.PI / 2 after mapping (z, y) -> (-z, y)
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createBodyVariants(
  body: THREE.Group,
  trunkPivot: THREE.Group,
  hoodPivot: THREE.Group,
  doorPivots: VehicleDoorPivots,
  mats: VehicleSharedMaterials,
  makeLabel = labelTexture,
): VehicleBodyVariants {
  const W = 1.18;
  const FRONT = -2.50;
  const REAR = 2.45;
  const ROOF = 2.72;

  const extraGroups: Record<BodyId, THREE.Group[]> = {
    offroader: [],
    gclass: [],
    pickup: [],
    swat: [],
    sport: [],
    monster: [],
  };

  function addPanelTrim(bodyId: BodyId, parent: THREE.Object3D, name: string): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    g.visible = false;
    parent.add(g);
    extraGroups[bodyId].push(g);
    return g;
  }

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: '#252c31',
    roughness: 0.48,
    metalness: 0.35,
    clearcoat: 0.25,
  });
  const rescueOrange = new THREE.MeshStandardMaterial({ color: '#e66c2a', roughness: 0.42, metalness: 0.08 });
  const bedLiner = new THREE.MeshStandardMaterial({ color: '#242a28', roughness: 0.92, metalness: 0.05 });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. G-CLASS (Classic Round-Lamp Luxury Offroader)
  // ───────────────────────────────────────────────────────────────────────────
  const gclass = new THREE.Group();
  gclass.name = 'body-variant-gclass';

  // Iconic upright black grille surround + 3 horizontal chrome slats + central emblem ring
  const gGrille = box(gclass, [2.34, 0.44, 0.14], [0, 1.76, FRONT + 0.02], mats.glossBlack, 0.025);
  gGrille.userData.interactivePart = 'lights';
  for (const gy of [1.65, 1.76, 1.87]) {
    box(gclass, [1.26, 0.032, 0.04], [0, gy, FRONT - 0.06], mats.chrome, 0.01);
  }
  const emblemRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 12, 28), mats.chrome);
  emblemRing.position.set(0, 1.76, FRONT - 0.08);
  gclass.add(emblemRing);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
    const spoke = box(gclass, [0.024, 0.13, 0.02], [Math.cos(a) * 0.06, 1.76 + Math.sin(a) * 0.06, FRONT - 0.08], mats.chrome, 0.005);
    spoke.rotation.z = a + Math.PI / 2;
  }

  // Twin iconic round headlights with bright LED angel-eye rings + recessed clear bezel
  for (const side of [-1, 1]) {
    const housing = cylinder(gclass, 0.20, 0.12, [side * 0.88, 1.76, FRONT - 0.01], mats.glossBlack, 24);
    housing.rotation.x = Math.PI / 2;
    housing.userData.interactivePart = 'lights';

    const angelRing = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 12, 28), mats.drl);
    angelRing.position.set(side * 0.88, 1.76, FRONT - 0.075);
    angelRing.userData.interactivePart = 'lights';
    gclass.add(angelRing);

    const lens = cylinder(gclass, 0.125, 0.03, [side * 0.88, 1.76, FRONT - 0.07], mats.headlamp, 24);
    lens.rotation.x = Math.PI / 2;
    lens.userData.interactivePart = 'lights';

    // Signature fender-top turn signal pods sitting proudly on top of the front fenders!
    box(gclass, [0.14, 0.11, 0.24], [side * 1.04, 2.11, FRONT + 0.36], mats.glossBlack, 0.025);
    box(gclass, [0.11, 0.075, 0.05], [side * 1.04, 2.12, FRONT + 0.22], mats.amber, 0.015);

    // Signature black protective rubbing strip split cleanly by panel (fenders + doors) & door-bound chrome hinges!
    box(gclass, [0.03, 0.062, 1.54], [side * (W + 0.012), 1.72, -1.60], mats.glossBlack, 0.01);
    box(gclass, [0.03, 0.062, 0.76], [side * (W + 0.012), 1.72, 2.04], mats.glossBlack, 0.01);

    const frontDoor = side < 0 ? doorPivots.frontLeft : doorPivots.frontRight;
    const rearDoor = side < 0 ? doorPivots.rearLeft : doorPivots.rearRight;
    const gFrontTrim = addPanelTrim('gclass', frontDoor, 'gclass-front-door-trim-' + side);
    box(gFrontTrim, [0.026, 0.062, 1.14], [side * 0.060, -0.28, 0.59], mats.glossBlack, 0.01);
    for (const hy of [-0.44, -0.08]) {
      box(gFrontTrim, [0.042, 0.062, 0.085], [side * 0.064, hy, 0.07], mats.chrome, 0.01);
    }
    const gRearTrim = addPanelTrim('gclass', rearDoor, 'gclass-rear-door-trim-' + side);
    box(gRearTrim, [0.026, 0.062, 1.06], [side * 0.060, -0.28, 0.55], mats.glossBlack, 0.01);
    for (const hy of [-0.44, -0.08]) {
      box(gRearTrim, [0.042, 0.062, 0.085], [side * 0.064, hy, 0.07], mats.chrome, 0.01);
    }
    // Boxy flared G-Class bumper extensions
    box(gclass, [2.46, 0.32, 0.36], [0, 1.24, FRONT + 0.08], mats.paint, 0.045);
    box(gclass, [0.46, 0.16, 0.04], [side * 0.84, 1.24, FRONT - 0.11], mats.glossBlack, 0.015);
  }
  box(gclass, [0.92, 0.18, 0.05], [0, 1.24, FRONT - 0.11], mats.glossBlack, 0.015);

  // Rear hard spare tire cover with polished stainless ring (mounted on trunkPivot)
  const gclassSpareCover = new THREE.Group();
  gclassSpareCover.name = 'gclass-spare-cover';
  const coverRing = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.06, 14, 36), mats.chrome);
  coverRing.position.set(-0.64, -0.74, 0.42);
  const coverDisc = cylinder(gclassSpareCover, 0.47, 0.14, [-0.64, -0.74, 0.36], mats.paint, 32);
  coverDisc.rotation.x = Math.PI / 2;
  const coverEmblem = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 10, 24), mats.chrome);
  coverEmblem.position.set(-0.64, -0.74, 0.44);
  gclassSpareCover.add(coverRing, coverEmblem);
  gclassSpareCover.visible = false;
  trunkPivot.add(gclassSpareCover);

  gclass.visible = false;

  // ───────────────────────────────────────────────────────────────────────────
  // 2. RAPTOR PICKUP (True Chopped Crew-Cab + Open Sunken Truck Bed + Drop Tailgate)
  // ───────────────────────────────────────────────────────────────────────────
  const pickup = new THREE.Group();
  pickup.name = 'body-variant-pickup';

  // Aggressive wide honeycomb Raptor-style front grille + 3 amber marker lights + C-clamp DRLs
  const pGrille = box(pickup, [2.38, 0.46, 0.16], [0, 1.76, FRONT + 0.01], mats.glossBlack, 0.03);
  pGrille.userData.interactivePart = 'lights';
  for (const ax of [-0.24, 0, 0.24]) {
    box(pickup, [0.11, 0.055, 0.035], [ax, 1.93, FRONT - 0.08], mats.amber, 0.01);
  }
  const raptorBar = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.22),
    new THREE.MeshBasicMaterial({ map: makeLabel('RAPTOR', '#1f2524', '#d8ded9', 320, 72) }),
  );
  raptorBar.position.set(0, 1.74, FRONT - 0.082);
  raptorBar.rotation.y = Math.PI;
  pickup.add(raptorBar);

  for (const side of [-1, 1]) {
    // C-clamp amber/white DRL + stacked projector lamps
    box(pickup, [0.26, 0.05, 0.035], [side * 0.94, 1.94, FRONT - 0.08], mats.drl, 0.01);
    box(pickup, [0.26, 0.05, 0.035], [side * 0.94, 1.58, FRONT - 0.08], mats.drl, 0.01);
    box(pickup, [0.05, 0.40, 0.035], [side * 1.07, 1.76, FRONT - 0.08], mats.drl, 0.01);
    const pLamp = box(pickup, [0.18, 0.24, 0.035], [side * 0.91, 1.76, FRONT - 0.078], mats.headlamp, 0.015);
    pLamp.userData.interactivePart = 'lights';
  }
  // Heavy-duty steel skid plate + front bumper
  box(pickup, [2.46, 0.26, 0.36], [0, 1.24, FRONT + 0.06], mats.glossBlack, 0.04);
  const skid = box(pickup, [1.46, 0.24, 0.26], [0, 1.02, FRONT + 0.06], mats.silver, 0.02);
  skid.rotation.x = 0.45;

  // Shortened crew-cab roof ending cleanly at z = 0.92 + solid rear cab wall with window
  box(pickup, [2.30, 0.14, 1.72], [0, ROOF, 0.06], mats.paint, 0.05);
  box(pickup, [2.22, 0.045, 1.64], [0, ROOF - 0.09, 0.06], mats.dark, 0.02);
  box(pickup, [2.28, 0.56, 0.14], [0, 1.74, 0.88], mats.paint, 0.03);
  box(pickup, [2.26, 0.68, 0.12], [0, 2.36, 0.88], mats.paint, 0.03);
  box(pickup, [1.62, 0.46, 0.03], [0, 2.38, 0.94], mats.glass, 0.01);
  // High-mount cab brake lamp
  box(pickup, [0.46, 0.07, 0.04], [0, ROOF + 0.01, 0.93], mats.taillamp, 0.015);

  // TRUE OPEN SUNKEN TRUCK BED (z = 0.94 -> 2.66)
  box(pickup, [2.14, 0.10, 1.74], [0, 1.44, 1.80], bedLiner, 0.02);
  for (let rx = -0.82; rx <= 0.82; rx += 0.27) {
    box(pickup, [0.06, 0.025, 1.62], [rx, 1.50, 1.80], mats.dark, 0.008);
  }
  // Bed side walls (paint outer + dark top rail cap + bedliner inner wall)
  for (const side of [-1, 1]) {
    box(pickup, [0.16, 0.64, 1.78], [side * 1.11, 1.74, 1.82], mats.paint, 0.035);
    box(pickup, [0.18, 0.055, 1.80], [side * 1.11, 2.08, 1.82], mats.dark, 0.015);
    // Sport chase roll-bar in the bed
    rod(pickup, new THREE.Vector3(side * 1.00, 2.08, 1.04), new THREE.Vector3(side * 0.92, ROOF + 0.06, 1.06), 0.055, mats.glossBlack);
    rod(pickup, new THREE.Vector3(side * 0.92, ROOF + 0.06, 1.06), new THREE.Vector3(side * 1.00, 2.08, 2.08), 0.05, mats.glossBlack);
    // Vertical pickup tail lamps at rear corners
    box(pickup, [0.18, 0.52, 0.08], [side * 1.08, 1.76, 2.69], mats.glossBlack, 0.02);
    box(pickup, [0.13, 0.42, 0.03], [side * 1.08, 1.76, 2.73], mats.taillamp, 0.015);
  }
  rod(pickup, new THREE.Vector3(-0.92, ROOF + 0.06, 1.06), new THREE.Vector3(0.92, ROOF + 0.06, 1.06), 0.055, mats.glossBlack);

  // Cargo inside the open bed: orange rescue equipment crate + red fuel jerrycan
  box(pickup, [1.14, 0.36, 0.62], [-0.28, 1.68, 1.48], rescueOrange, 0.045);
  box(pickup, [1.16, 0.05, 0.64], [-0.28, 1.84, 1.48], mats.dark, 0.015);
  box(pickup, [0.40, 0.44, 0.24], [0.64, 1.72, 1.48], mats.red, 0.035);
  box(pickup, [0.16, 0.08, 0.06], [0.64, 1.97, 1.48], mats.dark, 0.015);

  // Drop-down pickup tailgate (hinged at bottom y = 1.46, z = 2.68, drops backward 85 deg!)
  const pickupTailgatePivot = new THREE.Group();
  pickupTailgatePivot.name = 'pickup-tailgate-hinge';
  pickupTailgatePivot.userData.interactivePart = 'trunk';
  pickupTailgatePivot.position.set(0, 1.46, 2.68);
  box(pickupTailgatePivot, [1.96, 0.60, 0.12], [0, 0.31, 0], mats.paint, 0.03);
  box(pickupTailgatePivot, [1.96, 0.05, 0.14], [0, 0.61, 0], mats.dark, 0.015);
  box(pickupTailgatePivot, [0.34, 0.08, 0.05], [0, 0.48, 0.07], mats.glossBlack, 0.015);
  box(pickupTailgatePivot, [1.90, 0.52, 0.03], [0, 0.31, -0.06], bedLiner, 0.01);
  pickup.add(pickupTailgatePivot);

  // Rear pickup steel step bumper
  box(pickup, [2.44, 0.26, 0.28], [0, 1.20, 2.66], mats.glossBlack, 0.05);

  pickup.visible = false;

  // ───────────────────────────────────────────────────────────────────────────
  // 3. SWAT ARMORED BEAST (True Sloped V-Hull Armor Silhouette via ExtrudeGeometry)
  // ───────────────────────────────────────────────────────────────────────────
  const swat = new THREE.Group();
  swat.name = 'body-variant-swat';

  // Extruded sloped armored nose + angled windshield shroud + chamfered tactical roof + sloped fastback rear
  const swatHull = extrudeProfile(
    [
      [FRONT - 0.22, 1.32],
      [FRONT + 0.08, 1.88],
      [-0.86, 2.12],
      [-0.42, 2.86],
      [1.76, 2.86],
      [REAR + 0.06, 2.18],
      [REAR + 0.06, 1.38],
      [FRONT - 0.12, 1.24],
    ],
    2.24,
    armorMat,
    0.04,
  );
  // Keep swat hull strictly as an upper/outer armor shell around the nose, roof, and rear slope without blocking interior doors
  swatHull.visible = false; // We compose open-door-friendly front armor, sloped roof cap, and rear armor below!

  // Sloped V-front armored nose + ramming bumper
  const swatNose = extrudeProfile(
    [
      [FRONT - 0.26, 1.22],
      [FRONT - 0.14, 1.66],
      [FRONT + 0.14, 2.02],
      [-0.82, 2.12],
      [-0.82, 1.22],
    ],
    2.32,
    mats.paint,
    0.04,
  );
  swatNose.userData.interactivePart = 'lights';
  swat.add(swatNose);

  // Heavy breaching steel bumper with dual upright push-ram teeth
  box(swat, [2.52, 0.34, 0.42], [0, 1.22, FRONT - 0.18], armorMat, 0.04);
  for (const rx of [-0.52, 0.52]) {
    box(swat, [0.14, 0.62, 0.22], [rx, 1.48, FRONT - 0.36], armorMat, 0.02);
  }
  // Recessed armored quad LED lamps behind steel slats
  for (const side of [-1, 1]) {
    box(swat, [0.46, 0.20, 0.08], [side * 0.84, 1.72, FRONT - 0.14], mats.glossBlack, 0.02);
    const sLamp = box(swat, [0.36, 0.12, 0.03], [side * 0.84, 1.72, FRONT - 0.185], mats.headlamp, 0.01);
    sLamp.userData.interactivePart = 'lights';
    box(swat, [0.40, 0.02, 0.03], [side * 0.84, 1.72, FRONT - 0.20], armorMat, 0.005);
  }
  // Chamfered armored roof cap + tactical roof hatch turret ring
  const swatRoofCap = extrudeProfile(
    [
      [-0.78, 2.62],
      [-0.44, 2.92],
      [1.82, 2.92],
      [REAR - 0.04, 2.60],
    ],
    2.18,
    armorMat,
    0.035,
  );
  swat.add(swatRoofCap);
  cylinder(swat, 0.44, 0.10, [0, 2.96, 0.58], armorMat, 20);
  cylinder(swat, 0.36, 0.07, [0, 3.02, 0.58], mats.dark, 20);

  // Angled bulletproof windshield visor + door-bound side armor plates + under-sill rocker skirt + gun-port window bars
  const swatVisor = box(swat, [2.24, 0.14, 0.26], [0, 2.74, -0.78], armorMat, 0.02);
  swatVisor.rotation.x = 0.28;
  for (const side of [-1, 1]) {
    // Lower sill rock slider sits strictly below door bottom (y = 1.36) so doors swing completely clear
    box(swat, [0.14, 0.20, 3.65], [side * (W + 0.05), 1.36, 0.38], armorMat, 0.025);
    const frontDoor = side < 0 ? doorPivots.frontLeft : doorPivots.frontRight;
    const rearDoor = side < 0 ? doorPivots.rearLeft : doorPivots.rearRight;
    const sFront = addPanelTrim('swat', frontDoor, 'swat-front-door-armor-' + side);
    const fPlate = box(sFront, [0.06, 0.28, 1.12], [side * 0.065, -0.35, 0.59], armorMat, 0.02);
    fPlate.rotation.z = -side * 0.08;
    const sRear = addPanelTrim('swat', rearDoor, 'swat-rear-door-armor-' + side);
    const rPlate = box(sRear, [0.06, 0.28, 1.04], [side * 0.065, -0.35, 0.55], armorMat, 0.02);
    rPlate.rotation.z = -side * 0.08;
    for (const wy of [2.22, 2.46]) box(swat, [0.045, 0.035, 0.64], [side * (W + 0.005), wy, 2.0], armorMat, 0.008);
  }
  const swatFrontPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.24),
    new THREE.MeshBasicMaterial({ map: makeLabel('SWAT', '#252c31', '#f6f3e8', 256, 72) }),
  );
  swatFrontPlate.position.set(0, 1.72, FRONT - 0.165);
  swatFrontPlate.rotation.y = Math.PI;
  swat.add(swatFrontPlate);

  swat.visible = false;

  // ───────────────────────────────────────────────────────────────────────────
  // 4. STREAMLINED SPORT SUV (Raked Windshield + Floating Black Roof + Full-Width LED Bar + Spoiler)
  // ───────────────────────────────────────────────────────────────────────────
  const sport = new THREE.Group();
  sport.name = 'body-variant-sport';

  // Sleek aerodynamic front nose with slim matrix LED lamps & full-width DRL light bar
  const sportNose = extrudeProfile(
    [
      [FRONT - 0.16, 1.24],
      [FRONT - 0.12, 1.64],
      [FRONT + 0.16, 1.98],
      [-0.86, 2.08],
      [-0.86, 1.24],
    ],
    2.32,
    mats.paint,
    0.055,
  );
  sportNose.userData.interactivePart = 'lights';
  sport.add(sportNose);

  // Full-width glowing front DRL strip + slim twin matrix headlamps + sporty gloss-black lower intake
  box(sport, [2.14, 0.05, 0.04], [0, 1.84, FRONT - 0.09], mats.drl, 0.015);
  for (const side of [-1, 1]) {
    const mLamp = box(sport, [0.46, 0.09, 0.04], [side * 0.82, 1.75, FRONT - 0.11], mats.headlamp, 0.02);
    mLamp.userData.interactivePart = 'lights';
    box(sport, [0.42, 0.24, 0.06], [side * 0.84, 1.38, FRONT - 0.14], mats.glossBlack, 0.02);
  }
  box(sport, [1.26, 0.28, 0.08], [0, 1.36, FRONT - 0.14], mats.glossBlack, 0.03);
  box(sport, [2.36, 0.08, 0.24], [0, 1.14, FRONT - 0.12], mats.silver, 0.02);

  // Raked aerodynamic windshield + floating gloss-black contrasting roof with smooth fastback taper
  const rakedGlass = box(sport, [2.10, 0.82, 0.028], [0, 2.38, -0.58], mats.glass, 0.01);
  rakedGlass.rotation.x = 0.52;
  const floatingRoof = extrudeProfile(
    [
      [-0.50, 2.66],
      [-0.22, 2.82],
      [1.72, 2.80],
      [REAR - 0.05, 2.62],
      [REAR - 0.18, 2.58],
      [-0.50, 2.60],
    ],
    2.22,
    mats.glossBlack,
    0.04,
  );
  sport.add(floatingRoof);

  // Rear aerodynamic roof spoiler + full-width glowing LED tail light bar + dual chrome exhaust tips
  const spoiler = box(sport, [2.14, 0.08, 0.34], [0, 2.74, REAR + 0.04], mats.glossBlack, 0.02);
  spoiler.rotation.x = -0.14;
  box(sport, [2.26, 0.11, 0.06], [0, 1.88, REAR + 0.06], mats.glossBlack, 0.02);
  box(sport, [2.14, 0.055, 0.03], [0, 1.88, REAR + 0.095], mats.taillamp, 0.015);
  box(sport, [2.24, 0.20, 0.16], [0, 1.12, REAR + 0.05], mats.glossBlack, 0.03);
  for (const side of [-1, 1]) {
    for (const dx of [-0.14, 0.14]) {
      const tip = cylinder(sport, 0.055, 0.16, [side * 0.78 + dx, 1.09, REAR + 0.14], mats.chrome, 16);
      tip.rotation.x = Math.PI / 2;
    }
  }
  sport.visible = false;

  // ───────────────────────────────────────────────────────────────────────────
  // 5. MONSTER CRAWLER (Exposed Chrome V8 Supercharger + Yellow Exo-Cage + Dual Exhaust Stacks)
  // ───────────────────────────────────────────────────────────────────────────
  const monster = new THREE.Group();
  monster.name = 'body-variant-monster';

  // Iconic chrome V8 Supercharger blower mounted directly on hoodPivot so it lifts cleanly with the hood!
  const monsterBlower = addPanelTrim('monster', hoodPivot, 'monster-hood-blower');
  box(monsterBlower, [0.76, 0.26, 0.82], [0, 0.15, -0.76], mats.chrome, 0.04);
  box(monsterBlower, [0.64, 0.18, 0.66], [0, 0.35, -0.80], mats.chrome, 0.03);
  for (const bx of [-0.19, 0, 0.19]) {
    const intake = cylinder(monsterBlower, 0.075, 0.06, [bx, 0.35, -1.15], mats.red, 14);
    intake.rotation.x = Math.PI / 2;
  }

  // Dual vertical chrome exhaust stacks with perforated heat shields + bright yellow exo-cage
  for (const side of [-1, 1]) {
    cylinder(monster, 0.095, 1.72, [side * 1.26, 2.30, 0.56], mats.chrome, 16);
    cylinder(monster, 0.11, 0.20, [side * 1.26, 3.20, 0.56], mats.glossBlack, 16);
    box(monster, [0.11, 0.11, 3.16], [side * 1.18, ROOF + 0.14, 0.78], mats.coilPaint, 0.025);
    rod(monster, new THREE.Vector3(side * 1.18, 2.04, -0.82), new THREE.Vector3(side * 1.18, ROOF + 0.14, -0.68), 0.055, mats.coilPaint);
    rod(monster, new THREE.Vector3(side * 1.18, 2.04, 2.25), new THREE.Vector3(side * 1.18, ROOF + 0.14, 2.25), 0.055, mats.coilPaint);
  }
  box(monster, [2.40, 0.11, 0.12], [0, ROOF + 0.14, -0.68], mats.coilPaint, 0.025);
  box(monster, [2.40, 0.11, 0.12], [0, ROOF + 0.14, 2.25], mats.coilPaint, 0.025);

  monster.visible = false;

  body.add(gclass, pickup, swat, sport, monster);

  const groups: Record<BodyId, THREE.Group | null> = {
    offroader: null,
    gclass,
    pickup,
    swat,
    sport,
    monster,
  };

  function setActiveBody(active: BodyId): void {
    for (const [id, group] of Object.entries(groups)) {
      if (group) group.visible = id === active;
    }
    for (const [id, list] of Object.entries(extraGroups) as Array<[BodyId, THREE.Group[]]>) {
      const show = id === active;
      for (const g of list) g.visible = show;
    }
  }

  return {
    groups,
    setActiveBody,
    gclassSpareCover,
    pickupTailgatePivot,
    replacesFront: (id: BodyId) => id === 'gclass' || id === 'pickup' || id === 'swat' || id === 'sport',
    isOpenBed: (id: BodyId) => id === 'pickup',
    replacesRoof: (id: BodyId) => id === 'pickup' || id === 'sport',
  };
}
