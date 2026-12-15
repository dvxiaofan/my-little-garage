import {
  PROVING_GROUND_LIMIT,
  sampleProvingGround,
  type GroundSample,
  type GroundSurface,
  type ZoneId,
} from './proving-ground.ts';

export interface DriveInput {
  /** -1 (reverse) to +1 (forward) */
  throttle: number;
  /** -1 (left) to +1 (right) */
  steer: number;
  brake: boolean;
}

export interface DriveCapabilities {
  /** Forward top speed in world units/sec */
  maxSpeed: number;
  /** Forward acceleration in world units/sec^2 */
  accel: number;
  /** 0.4..1.2 climbing factor affecting steep ramp resistance */
  climbPower: number;
  /** 0.2..0.9 wading clearance; deeper water slows low cars */
  wadeClearance: number;
  /** 0.5..1.1 grip multiplier on rocky terrain */
  rockGrip: number;
}

export const DEFAULT_CAPABILITIES: Readonly<DriveCapabilities> = {
  maxSpeed: 13.5,
  accel: 11.5,
  climbPower: 0.85,
  wadeClearance: 0.5,
  rockGrip: 0.85,
};

export interface DrivePhysicsState {
  x: number;
  z: number;
  y: number;
  vy: number;
  /** Radians; heading = 0 faces -Z (matches vehicle front along -Z). */
  heading: number;
  speed: number;
  steerAngle: number;
  distance: number;
  braking: boolean;
  reversing: boolean;
  airborne: boolean;
  surface: GroundSurface;
  zone: ZoneId;
  waterDepth: number;
  struggling: 'climb' | 'water' | 'rock' | null;
  /** Dynamic body pitch/roll offsets from acceleration/braking/steering */
  dynamicPitch: number;
  dynamicRoll: number;
  /** Suspension compression impulse on jump landing */
  landingCompression: number;
  /** True on frames when the vehicle scrapes a track guardrail */
  hitGuardrail: boolean;
}

export type GroundSampler = (x: number, z: number) => GroundSample;
export type DriveConstraint = (
  x: number,
  z: number,
  heading: number,
  speed: number,
) => { x: number; z: number; speed: number; hitGuardrail: boolean };

const MAX_STEER_ANGLE = 0.52;
const WHEELBASE = 3.0;
const GRAVITY = 22;

export class DrivePhysics {
  readonly state: DrivePhysicsState = {
    x: 0,
    z: 0,
    y: 0,
    vy: 0,
    heading: 0,
    speed: 0,
    steerAngle: 0,
    distance: 0,
    braking: false,
    reversing: false,
    airborne: false,
    surface: 'asphalt',
    zone: 'start',
    waterDepth: 0,
    struggling: null,
    dynamicPitch: 0,
    dynamicRoll: 0,
    landingCompression: 0,
    hitGuardrail: false,
  };

  private capabilities: DriveCapabilities = { ...DEFAULT_CAPABILITIES };
  private sampler: GroundSampler = sampleProvingGround;
  private constraint: DriveConstraint | null = null;
  private limit = PROVING_GROUND_LIMIT;

  setCapabilities(next: DriveCapabilities): void {
    this.capabilities = { ...next };
  }

  setSampler(sampler: GroundSampler, limit = PROVING_GROUND_LIMIT, constraint: DriveConstraint | null = null): void {
    this.sampler = sampler;
    this.limit = limit;
    this.constraint = constraint;
  }

  reset(x = 0, z = 0, heading = 0): void {
    const sample = this.sampler(x, z);
    Object.assign(this.state, {
      x,
      z,
      y: sample.height,
      vy: 0,
      heading,
      speed: 0,
      steerAngle: 0,
      distance: 0,
      braking: false,
      reversing: false,
      airborne: false,
      surface: sample.surface,
      zone: sample.zone,
      waterDepth: sample.waterDepth,
      struggling: null,
      dynamicPitch: 0,
      dynamicRoll: 0,
      landingCompression: 0,
      hitGuardrail: false,
    });
  }

  update(deltaSeconds: number, input: DriveInput): DrivePhysicsState {
    const dt = Math.max(0, Math.min(deltaSeconds, 0.05));
    if (dt === 0) return this.state;

    const s = this.state;
    const cap = this.capabilities;
    const prevSpeed = s.speed;

    // Smooth front-wheel steering angle (positive steer = turn right, negative = turn left)
    const targetSteer = Math.max(-1, Math.min(1, input.steer)) * MAX_STEER_ANGLE;
    const steerBlend = 1 - Math.exp(-dt * 11);
    s.steerAngle += (targetSteer - s.steerAngle) * steerBlend;

    const forwardX = -Math.sin(s.heading);
    const forwardZ = -Math.cos(s.heading);

    // Sample ground at center and slightly ahead for slope resistance
    const currentGround = this.sampler(s.x, s.z);
    const aheadGround = this.sampler(s.x + forwardX * 1.4, s.z + forwardZ * 1.4);
    const slope = (aheadGround.height - currentGround.height) / 1.4;

    s.surface = currentGround.surface;
    s.zone = currentGround.zone;
    s.waterDepth = currentGround.waterDepth;
    s.struggling = null;

    // Terrain speed modifiers
    let surfaceCap = cap.maxSpeed;
    let drag = 1.65;
    if (currentGround.surface === 'water' && currentGround.waterDepth > 0.05) {
      const penalty = Math.max(0, currentGround.waterDepth - cap.wadeClearance * 0.45);
      surfaceCap *= Math.max(0.32, 0.85 - penalty * 1.4);
      drag = 3.2 + penalty * 5;
      if (penalty > 0.14 && Math.abs(input.throttle) > 0.1) s.struggling = 'water';
    } else if (currentGround.surface === 'rock') {
      surfaceCap *= Math.min(1, 0.55 + cap.rockGrip * 0.42);
      drag = 2.4;
      if (cap.rockGrip < 0.7 && Math.abs(input.throttle) > 0.1) s.struggling = 'rock';
    } else if (currentGround.surface === 'ice') {
      drag = 0.45; // Low rolling friction on snow/ice for playful gentle glide
    }

    const throttle = Math.max(-1, Math.min(1, input.throttle));
    const maxReverse = -surfaceCap * 0.52;

    if (input.brake) {
      const brakeDecel = (currentGround.surface === 'ice' ? 9.5 : 22) * dt;
      if (Math.abs(s.speed) <= brakeDecel) s.speed = 0;
      else s.speed -= Math.sign(s.speed) * brakeDecel;
      s.braking = Math.abs(prevSpeed) > 0.15 || input.brake;
    } else {
      s.braking = (throttle < -0.1 && s.speed > 0.8) || (throttle > 0.1 && s.speed < -0.8);
      if (throttle > 0.05) {
        s.speed += throttle * cap.accel * dt;
      } else if (throttle < -0.05) {
        s.speed += throttle * cap.accel * 0.85 * dt;
      } else {
        // Natural rolling resistance
        const roll = drag * 2.2 * dt;
        if (Math.abs(s.speed) <= roll) s.speed = 0;
        else s.speed -= Math.sign(s.speed) * roll;
      }
    }

    // Slope resistance when climbing uphill (brakes hold the car steady on hills)
    if (!input.brake && !s.airborne && Math.abs(slope) > 0.06) {
      const uphill = slope * (s.speed >= 0 ? 1 : -1);
      if (uphill > 0.06) {
        const slopeDrag = uphill * (16.5 / Math.max(0.4, cap.climbPower));
        s.speed -= Math.sign(s.speed || throttle || 1) * slopeDrag * dt;
        if (uphill > 0.22 && cap.climbPower < 0.75 && throttle > 0.2 && s.speed < 2.2) {
          s.struggling = 'climb';
        }
      } else {
        // Gentle downhill assist
        s.speed += -slope * 5.5 * dt;
      }
    }

    // Clamp speeds
    s.speed = Math.max(maxReverse, Math.min(surfaceCap, s.speed));
    s.reversing = s.speed < -0.2;

    // Bicycle model steering: steer right (>0) turns heading clockwise (-heading in right-handed Y-up)
    if (Math.abs(s.speed) > 0.05) {
      const angularVelocity = (s.speed / WHEELBASE) * Math.tan(-s.steerAngle);
      s.heading += angularVelocity * dt;
    }

    const moveX = -Math.sin(s.heading) * s.speed * dt;
    const moveZ = -Math.cos(s.heading) * s.speed * dt;
    s.x += moveX;
    s.z += moveZ;
    s.distance += s.speed * dt;

    // Track guardrail sliding collision (for custom tracks) or soft outer world boundary
    s.hitGuardrail = false;
    if (this.constraint) {
      const res = this.constraint(s.x, s.z, s.heading, s.speed);
      s.x = res.x;
      s.z = res.z;
      s.speed = res.speed;
      s.hitGuardrail = res.hitGuardrail;
    } else {
      if (s.x > this.limit) { s.x = this.limit; s.speed *= 0.25; s.hitGuardrail = true; }
      else if (s.x < -this.limit) { s.x = -this.limit; s.speed *= 0.25; s.hitGuardrail = true; }
      if (s.z > this.limit) { s.z = this.limit; s.speed *= 0.25; s.hitGuardrail = true; }
      else if (s.z < -this.limit) { s.z = -this.limit; s.speed *= 0.25; s.hitGuardrail = true; }
    }

    // Vertical physics: follow ground smoothly or launch airborne off steep jump ramps
    const nextGround = this.sampler(s.x, s.z);
    const groundRise = nextGround.height - s.y;
    const launchVelocity = s.speed * slope;

    if (!s.airborne) {
      if (groundRise < -0.18 && Math.abs(s.speed) > 6.5) {
        // Went over a sharp crest / jump lip
        s.airborne = true;
        s.vy = Math.max(1.2, launchVelocity * 0.45);
      } else {
        s.y = nextGround.height;
        s.vy = 0;
      }
    }

    if (s.airborne) {
      s.vy -= GRAVITY * dt;
      s.y += s.vy * dt;
      if (s.y <= nextGround.height) {
        const impact = Math.abs(s.vy);
        s.y = nextGround.height;
        s.vy = 0;
        s.airborne = false;
        s.landingCompression = Math.min(0.24, impact * 0.025);
      }
    }

    // Decay landing compression smoothly
    if (s.landingCompression > 0.0005) {
      s.landingCompression *= Math.exp(-dt * 8);
    } else {
      s.landingCompression = 0;
    }

    // Subtle body inertia pitch (squat on accel, dive on brake) & roll (lean outward in turns)
    const accelMeasured = (s.speed - prevSpeed) / dt;
    const targetPitch = Math.max(-0.045, Math.min(0.045, accelMeasured * 0.003));
    const targetRoll = Math.max(-0.07, Math.min(0.07, -s.steerAngle * s.speed * 0.008));
    const inertiaBlend = 1 - Math.exp(-dt * 9);
    s.dynamicPitch += (targetPitch - s.dynamicPitch) * inertiaBlend;
    s.dynamicRoll += (targetRoll - s.dynamicRoll) * inertiaBlend;

    return s;
  }

  /** Compute ground heights at all four wheels in world coordinates (FL, FR, RL, RR). */
  sampleWheelGrounds(track: number, wheelZ: number): [number, number, number, number] {
    const s = this.state;
    const cos = Math.cos(s.heading);
    const sin = Math.sin(s.heading);
    const offsets: Array<[number, number]> = [
      [-track, -wheelZ],
      [track, -wheelZ],
      [-track, wheelZ],
      [track, wheelZ],
    ];
    return offsets.map(([lx, lz]) => {
      const wx = s.x + lx * cos + lz * sin;
      const wz = s.z - lx * sin + lz * cos;
      const g = this.sampler(wx, wz).height;
      // Relative to vehicle baseline y so vehicle.applyPose tilts naturally even while airborne
      return s.airborne ? (s.y - this.sampler(s.x, s.z).height) * 0.0 + (g - s.y) * 0.15 : g - s.y;
    }) as [number, number, number, number];
  }
}
