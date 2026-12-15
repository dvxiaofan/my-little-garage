import * as THREE from 'three';
import type { TimeOfDay } from './garage.ts';

export type WeatherMode = 'clear' | 'rain';
export type HorizonTheme = 'forest' | 'canyon' | 'snow' | 'proving4x4';

export interface SkyWeatherRig {
  root: THREE.Group;
  setTimeOfDay(tod: TimeOfDay): void;
  setHorizonTheme(theme: HorizonTheme): void;
  setWeather(mode: WeatherMode): void;
  update(dt: number, centerX: number, centerZ: number): void;
  dispose(): void;
}

const HORIZON_COLORS: Record<HorizonTheme, Record<TimeOfDay, string>> = {
  forest: { day: '#7e977b', sunset: '#8d6c64', night: '#1f2e3c' },
  canyon: { day: '#b87758', sunset: '#9e5340', night: '#2a222b' },
  snow: { day: '#b8cadb', sunset: '#a68ca2', night: '#233146' },
  proving4x4: { day: '#8f988c', sunset: '#8c7668', night: '#202b36' },
};

function makeSkyTexture(tod: TimeOfDay): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (tod === 'day') {
    grad.addColorStop(0, '#5a99d6');
    grad.addColorStop(0.48, '#a8d1ee');
    grad.addColorStop(0.74, '#ece8dc');
    grad.addColorStop(1, '#e6e2d4');
  } else if (tod === 'sunset') {
    grad.addColorStop(0, '#3a4b7d');
    grad.addColorStop(0.4, '#c46c5c');
    grad.addColorStop(0.7, '#f5b878');
    grad.addColorStop(1, '#e8c49e');
  } else {
    grad.addColorStop(0, '#0a1220');
    grad.addColorStop(0.55, '#152236');
    grad.addColorStop(0.85, '#1d2d42');
    grad.addColorStop(1, '#162230');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  if (tod === 'night') {
    // Crisp starfield + warm crescent/full moon
    let s = 913;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255,252,235,${0.35 + rnd() * 0.65})`;
      ctx.fillRect(rnd() * 512, rnd() * 145, 1.5 + rnd() * 1.3, 1.5 + rnd() * 1.3);
    }
    ctx.fillStyle = '#fff5d1';
    ctx.beginPath();
    ctx.arc(380, 62, 13, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sun glow + soft painted clouds
    const sunX = tod === 'sunset' ? 140 : 190;
    const sunY = tod === 'sunset' ? 142 : 76;
    const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 42);
    sg.addColorStop(0, 'rgba(255,252,230,0.95)');
    sg.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tod === 'sunset' ? 'rgba(255,214,170,0.34)' : 'rgba(255,255,255,0.52)';
    for (const [cx, cy, rx, ry] of [
      [85, 86, 48, 12], [290, 72, 62, 15], [430, 94, 52, 13], [175, 108, 42, 10],
    ]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Builds a 360-degree sky dome, distant mountain horizon silhouette ring, and lightweight instanced rain. */
export function createSkyWeather(): SkyWeatherRig {
  const root = new THREE.Group();
  root.name = 'sky-weather';

  const skyGeo = new THREE.SphereGeometry(128, 32, 18);
  const skyTextures: Record<TimeOfDay, THREE.Texture> = {
    day: makeSkyTexture('day'),
    sunset: makeSkyTexture('sunset'),
    night: makeSkyTexture('night'),
  };
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTextures.day, side: THREE.BackSide, fog: false, depthWrite: false });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyDome);

  // Distant 360-degree mountain ridge silhouette ring around the proving ground
  const ridgeGeo = new THREE.CylinderGeometry(86, 94, 24, 64, 1, true);
  const rp = ridgeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const y = rp.getY(i);
    if (y > 0) {
      const a = Math.atan2(rp.getZ(i), rp.getX(i));
      const peak = Math.sin(a * 5) * 4.5 + Math.cos(a * 9 + 1.2) * 3.0 + Math.sin(a * 17) * 1.4;
      rp.setY(i, y + peak);
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshBasicMaterial({ color: HORIZON_COLORS.forest.day, side: THREE.BackSide, fog: true });
  const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridge.position.y = 8;
  root.add(ridge);

  // Instanced rain streaks (160 slanted streaks recycled around the vehicle)
  const rainCount = 160;
  const rainGeo = new THREE.BoxGeometry(0.025, 0.95, 0.025);
  const rainMat = new THREE.MeshBasicMaterial({ color: '#cfe4f2', transparent: true, opacity: 0.52 });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainMesh.visible = false;
  root.add(rainMesh);

  const drops: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < rainCount; i++) {
    drops.push({
      ox: (rnd() - 0.5) * 34,
      oy: rnd() * 18,
      oz: (rnd() - 0.5) * 34,
      speed: 20 + rnd() * 9,
    });
  }
  const dummy = new THREE.Object3D();

  let currentTod: TimeOfDay = 'day';
  let currentTheme: HorizonTheme = 'forest';
  let currentWeather: WeatherMode = 'clear';

  function syncRidge(): void {
    ridgeMat.color.set(HORIZON_COLORS[currentTheme][currentTod]);
  }

  return {
    root,
    setTimeOfDay(tod: TimeOfDay) {
      currentTod = tod;
      skyMat.map = skyTextures[tod];
      skyMat.needsUpdate = true;
      syncRidge();
    },
    setHorizonTheme(theme: HorizonTheme) {
      currentTheme = theme;
      syncRidge();
    },
    setWeather(mode: WeatherMode) {
      currentWeather = mode;
      rainMesh.visible = mode === 'rain';
    },
    update(dt: number, centerX: number, centerZ: number) {
      skyDome.position.set(centerX, 0, centerZ);
      if (currentWeather !== 'rain') return;
      for (let i = 0; i < rainCount; i++) {
        const d = drops[i];
        d.oy -= d.speed * dt;
        if (d.oy < 0) d.oy += 18;
        dummy.position.set(centerX + d.ox, d.oy, centerZ + d.oz);
        dummy.rotation.set(0.12, 0, 0.08);
        dummy.updateMatrix();
        rainMesh.setMatrixAt(i, dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      Object.values(skyTextures).forEach((t) => t.dispose());
      ridgeGeo.dispose();
      ridgeMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    },
  };
}
