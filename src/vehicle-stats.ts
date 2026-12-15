import type { CarDesign } from './customization.ts';
import type { DriveCapabilities } from './drive-physics.ts';
import type { EngineVoice } from './sounds.ts';

export interface VehicleStats {
  /** 1..5 visual rating bars */
  speed: number;
  climb: number;
  wade: number;
  capabilities: DriveCapabilities;
  engineVoice: EngineVoice;
  summary: string;
}

const clampRating = (value: number) => Math.max(1, Math.min(5, Math.round(value)));

/** Translates customization choices into both kid-friendly 1..5 bars and real driving physics parameters. */
export function computeVehicleStats(design: CarDesign): VehicleStats {
  let speedScore = 3;
  let climbScore = 3;
  let wadeScore = 2.5;

  // Body traits
  if (design.body === 'swat') { speedScore += 0.4; climbScore += 0.4; wadeScore += 0.6; }
  else if (design.body === 'gclass') { speedScore += 0.3; climbScore += 0.6; wadeScore += 0.5; }
  else if (design.body === 'pickup') { speedScore += 0.3; climbScore += 0.5; wadeScore += 0.4; }
  else if (design.body === 'sport') { speedScore += 1.0; climbScore += 0.1; wadeScore += 0.1; }
  else if (design.body === 'monster') { speedScore -= 0.3; climbScore += 1.2; wadeScore += 1.2; }

  // Wheels
  if (design.wheels === 'road') { speedScore += 1.0; climbScore -= 1.0; wadeScore -= 0.6; }
  else if (design.wheels === 'crawler') { speedScore -= 0.5; climbScore += 1.1; wadeScore += 0.9; }

  // Chassis height
  if (design.height === 'raised') { climbScore += 0.5; wadeScore += 0.8; }
  else if (design.height === 'high') { speedScore -= 0.2; climbScore += 0.9; wadeScore += 1.4; }

  // Engine
  if (design.engine === 'electric') { speedScore += 0.3; climbScore += 0.2; }
  else if (design.engine === 'v8') { speedScore += 1.0; climbScore += 0.9; }

  // Front bumper
  if (design.bumper === 'winch') { climbScore += 0.5; }
  else if (design.bumper === 'bullbar') { climbScore += 0.2; wadeScore += 0.2; }

  const speed = clampRating(speedScore);
  const climb = clampRating(climbScore);
  const wade = clampRating(wadeScore);

  const capabilities: DriveCapabilities = {
    maxSpeed: 10.5 + speed * 1.45,
    accel: 8.8 + speed * 1.15 + (design.engine === 'electric' ? 1.5 : 0),
    climbPower: 0.45 + climb * 0.16,
    wadeClearance: 0.18 + wade * 0.16,
    rockGrip: 0.52 + climb * 0.12 + (design.wheels === 'road' ? -0.14 : 0),
  };

  const summary =
    climb >= 5 ? '全能越野王，陡坡乱石随便上'
      : wade >= 5 ? '涉水专家，深水池也能轻松趟过'
        : speed >= 5 ? '高速小闪电，平路冲刺飞快'
          : '均衡好开，各种路面都适合探索';

  return {
    speed,
    climb,
    wade,
    capabilities,
    engineVoice: design.engine,
    summary,
  };
}
