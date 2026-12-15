import * as THREE from 'three';

export type StudioEnvVariant = 'obsidian' | 'daylight' | 'sunset' | 'night';

/**
 * Generates a high-dynamic-range procedural automotive studio environment map via PMREMGenerator.
 * Crisp overhead softbox strips and side rim lightformers produce authentic clearcoat reflections
 * across metallic car paint and physical glass — zero external HDRI CDN required.
 */
export function buildStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  variant: StudioEnvVariant,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const configs: Record<
    StudioEnvVariant,
    {
      bg: [number, number, number];
      topColor: [number, number, number];
      sideColor: [number, number, number];
      accentColor: [number, number, number];
      floorColor: [number, number, number];
    }
  > = {
    obsidian: {
      bg: [0.05, 0.06, 0.08],
      topColor: [2.5, 2.45, 2.35],
      sideColor: [1.45, 1.60, 1.85],
      accentColor: [1.75, 1.32, 0.88],
      floorColor: [0.07, 0.08, 0.10],
    },
    daylight: {
      bg: [0.64, 0.66, 0.69],
      topColor: [2.3, 2.25, 2.15],
      sideColor: [1.45, 1.52, 1.60],
      accentColor: [1.35, 1.28, 1.18],
      floorColor: [0.40, 0.41, 0.39],
    },
    sunset: {
      bg: [0.30, 0.19, 0.14],
      topColor: [2.4, 1.65, 1.05],
      sideColor: [1.2, 1.35, 1.85],
      accentColor: [2.6, 1.45, 0.72],
      floorColor: [0.14, 0.11, 0.09],
    },
    night: {
      bg: [0.02, 0.04, 0.08],
      topColor: [1.1, 1.4, 2.0],
      sideColor: [0.65, 0.9, 1.45],
      accentColor: [1.1, 0.9, 0.65],
      floorColor: [0.02, 0.03, 0.05],
    },
  };

  const cfg = configs[variant];
  envScene.background = new THREE.Color().setRGB(...cfg.bg);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  function addLightformer(
    size: [number, number, number],
    pos: [number, number, number],
    rot: [number, number, number],
    rgb: [number, number, number],
  ): void {
    const geo = new THREE.BoxGeometry(...size);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
    geometries.push(geo);
    materials.push(mat);
  }

  // Dark absorbing floor plane so lower body panels have rich contrast
  addLightformer([36, 0.2, 36], [0, -4.5, 0], [0, 0, 0], cfg.floorColor);

  // Overhead triple automotive softbox strips (creates long fluid clearcoat highlights along hood & roof)
  addLightformer([1.8, 0.15, 18], [0, 9.2, 0], [0, 0, 0], cfg.topColor);
  addLightformer([1.1, 0.15, 16], [-4.8, 8.2, -0.5], [0, 0, 0.26], cfg.topColor);
  addLightformer([1.1, 0.15, 16], [4.8, 8.2, 0.5], [0, 0, -0.26], cfg.topColor);

  // Horizontal side rim strips (draws razor-sharp shoulder line reflection across car doors)
  addLightformer([0.18, 1.35, 16], [-11.5, 2.6, 0], [0, 0, 0], cfg.sideColor);
  addLightformer([0.18, 1.35, 16], [11.5, 2.6, 0], [0, 0, 0], cfg.sideColor);

  // Front & rear key accent panels (warms front grille chrome & rear tailgate bevel)
  addLightformer([10, 2.4, 0.2], [-2, 4.4, -12.5], [0.22, 0.18, 0], cfg.accentColor);
  addLightformer([9, 1.8, 0.2], [2.5, 3.8, 12.5], [-0.18, -0.15, 0], cfg.sideColor);

  const rt = pmrem.fromScene(envScene, 0.035);
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  pmrem.dispose();
  return rt;
}
