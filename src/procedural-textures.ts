import * as THREE from 'three';

export interface ProceduralTextureSet {
  mudMap: THREE.Texture;
  mudBump: THREE.Texture;
  canyonMap: THREE.Texture;
  canyonBump: THREE.Texture;
  snowMap: THREE.Texture;
  concreteMap: THREE.Texture;
  woodMap: THREE.Texture;
  depthGaugeMap: THREE.Texture;
  dispose(): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  return ctx ? [c, ctx] : null;
}

function toTileTexture(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildGrainTexture(
  baseHex: string,
  specks: Array<[string, number, number]>,
  streaks: [string, number] | null,
  repeat: number,
  seed: number,
  isColor = true,
): THREE.Texture {
  const pair = makeCanvas(256, 256);
  if (!pair) return new THREE.Texture();
  const [canvas, ctx] = pair;
  const rand = seededRand(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (streaks) {
    ctx.strokeStyle = streaks[0];
    ctx.lineWidth = streaks[1];
    for (let i = 0; i < 32; i++) {
      const y = rand() * 256;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + (rand() - 0.5) * 16, 170, y + (rand() - 0.5) * 16, 256, y);
      ctx.stroke();
    }
  }

  for (const [color, count, maxR] of specks) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 0.8 + rand() * maxR;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return toTileTexture(canvas, repeat, repeat, isColor);
}

function buildDepthGaugeTexture(): THREE.Texture {
  const pair = makeCanvas(128, 256);
  if (!pair) return new THREE.Texture();
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#f8f5ec';
  ctx.fillRect(0, 0, 128, 256);
  // Color danger bands: green (0-30), yellow (30-50), red (50-80)
  ctx.fillStyle = '#38965d';
  ctx.fillRect(0, 170, 26, 86);
  ctx.fillStyle = '#e5a92c';
  ctx.fillRect(0, 96, 26, 74);
  ctx.fillStyle = '#d44234';
  ctx.fillRect(0, 12, 26, 84);

  ctx.fillStyle = '#25332d';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('80cm', 34, 42);
  ctx.fillText('50cm', 34, 124);
  ctx.fillText('30cm', 34, 200);
  ctx.strokeStyle = '#25332d';
  ctx.lineWidth = 3;
  for (const y of [34, 116, 192]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBrakeRotorTexture(): THREE.Texture {
  const pair = makeCanvas(128, 128);
  if (!pair) return new THREE.Texture();
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#a4adaa';
  ctx.fillRect(0, 0, 128, 128);
  // Radial brushed metal rings
  for (let r = 18; r < 60; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(40,48,46,0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Cross-drilled ventilation holes
  ctx.fillStyle = '#262d2b';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    for (const r of [34, 46, 54]) {
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a + r * 0.015) * r, 64 + Math.sin(a + r * 0.015) * r, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNavScreenTexture(): THREE.Texture {
  const pair = makeCanvas(256, 128);
  if (!pair) return new THREE.Texture();
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#12242e';
  ctx.fillRect(0, 0, 256, 128);
  // Topographic contour lines
  ctx.strokeStyle = 'rgba(84,180,210,0.28)';
  ctx.lineWidth = 2;
  for (const r of [24, 44, 68, 92]) {
    ctx.beginPath();
    ctx.ellipse(155, 68, r * 1.2, r * 0.7, 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Bright green offroad trail line + position arrow
  ctx.strokeStyle = '#5ee69c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(28, 108);
  ctx.quadraticCurveTo(96, 86, 148, 56);
  ctx.quadraticCurveTo(186, 36, 224, 24);
  ctx.stroke();
  ctx.fillStyle = '#ffcf56';
  ctx.beginPath();
  ctx.moveTo(148, 44);
  ctx.lineTo(158, 66);
  ctx.lineTo(138, 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#dff6ff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('4WD', 14, 28);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createGrilleTexture(): THREE.Texture {
  const pair = makeCanvas(128, 64);
  if (!pair) return new THREE.Texture();
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#161b1c';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#394442';
  ctx.lineWidth = 2;
  for (let y = 6; y < 64; y += 12) {
    for (let x = (y % 24 === 6 ? 6 : 14); x < 128; x += 16) {
      ctx.strokeRect(x, y, 10, 7);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Synthesizes lightweight offline PBR tile textures (diffuse + bump) in ~15ms on startup. */
export function createProceduralTextures(): ProceduralTextureSet {
  const mudMap = buildGrainTexture(
    '#d8d2c2',
    [['rgba(110,94,68,0.22)', 480, 3.5], ['rgba(255,250,235,0.18)', 220, 2.2]],
    ['rgba(96,82,58,0.14)', 3],
    22,
    101,
  );
  const mudBump = buildGrainTexture(
    '#808080',
    [['#b0b0b0', 420, 3.2], ['#555555', 420, 3.2]],
    ['#666666', 2.5],
    22,
    102,
    false,
  );
  const canyonMap = buildGrainTexture(
    '#e0c6b2',
    [['rgba(155,74,46,0.25)', 520, 3.4], ['rgba(248,220,192,0.2)', 260, 2.4]],
    ['rgba(130,62,38,0.2)', 4],
    20,
    201,
  );
  const canyonBump = buildGrainTexture(
    '#808080',
    [['#bdbdbd', 480, 4.0], ['#4a4a4a', 480, 3.5]],
    ['#595959', 3.5],
    20,
    202,
    false,
  );
  const snowMap = buildGrainTexture(
    '#f2f6fa',
    [['rgba(182,208,230,0.24)', 320, 3.0], ['rgba(255,255,255,0.65)', 300, 2.0]],
    ['rgba(195,214,232,0.18)', 2],
    18,
    301,
  );
  const concreteMap = buildGrainTexture(
    '#d5d6d0',
    [['rgba(75,80,76,0.20)', 640, 2.2], ['rgba(255,255,255,0.22)', 320, 1.8]],
    ['rgba(90,94,90,0.12)', 1.5],
    24,
    401,
  );
  const woodMap = buildGrainTexture(
    '#9c744c',
    [['rgba(66,44,24,0.22)', 180, 2.2]],
    ['rgba(72,48,26,0.34)', 3.2],
    4,
    501,
  );
  const depthGaugeMap = buildDepthGaugeTexture();

  return {
    mudMap,
    mudBump,
    canyonMap,
    canyonBump,
    snowMap,
    concreteMap,
    woodMap,
    depthGaugeMap,
    dispose() {
      [mudMap, mudBump, canyonMap, canyonBump, snowMap, concreteMap, woodMap, depthGaugeMap].forEach((t) => t.dispose());
    },
  };
}
