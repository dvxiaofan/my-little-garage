import type { DrivePhysicsState } from './drive-physics.ts';
import type { TimeOfDay } from './garage.ts';

export type MissionId =
  | 'hump_summit'
  | 'water_rescue'
  | 'night_camp'
  | 'perfect_park'
  | 'rock_crawl'
  | 'flag_rally';

export interface Checkpoint {
  x: number;
  z: number;
  radius: number;
  label: string;
  requireStop?: boolean;
  requireLights?: boolean;
  minHeight?: number;
}

export interface MissionDef {
  id: MissionId;
  title: string;
  badge: string;
  description: string;
  hint: string;
  preferredTime?: TimeOfDay;
  startPos: [number, number, number]; // x, z, heading
  checkpoints: Checkpoint[];
}

export const MISSIONS: readonly MissionDef[] = [
  {
    id: 'hump_summit',
    title: '驼峰登顶',
    badge: '登山勇士',
    description: '驾车冲上东侧大驼峰顶峰！',
    hint: '如果爬不上去，去「改一改」换大脚轮或 V8 试试',
    startPos: [14, -8.5, -Math.PI / 2],
    checkpoints: [
      { x: 31, z: -8.5, radius: 3.4, label: '驼峰顶峰', minHeight: 1.0 },
    ],
  },
  {
    id: 'water_rescue',
    title: '涉水救援',
    badge: '涉水先锋',
    description: '打开车灯，安全穿过南侧浅水池抵达营地！',
    hint: '记得开灯，升高底盘趟水更轻松',
    startPos: [0, 12, Math.PI],
    checkpoints: [
      { x: 0, z: 29, radius: 4.5, label: '浅水池中央', requireLights: true },
      { x: 0, z: 42, radius: 4.2, label: '南岸救援营地', requireLights: true },
    ],
  },
  {
    id: 'night_camp',
    title: '星夜露营',
    badge: '夜行探险家',
    description: '在星光夜晚开着大灯到达露营地并稳稳停下！',
    hint: '跟着发光灯柱走，到点踩刹车停稳',
    preferredTime: 'night',
    startPos: [6, -6, -Math.PI / 3],
    checkpoints: [
      { x: 20, z: -22, radius: 4.2, label: '林间路标', requireLights: true },
      { x: 31, z: -20, radius: 4.2, label: '星空露营地', requireLights: true, requireStop: true },
    ],
  },
  {
    id: 'perfect_park',
    title: '精准倒车入库',
    badge: '泊车大师',
    description: '把爱车稳稳停进出发坪的白线车位里！',
    hint: '开进发光车位框内并完全停稳',
    startPos: [4, -4, Math.PI * 0.75],
    checkpoints: [
      { x: -5.8, z: 5.2, radius: 2.6, label: '白线车位', requireStop: true },
    ],
  },
  {
    id: 'rock_crawl',
    title: '乱石攀爬',
    badge: '攀岩专家',
    description: '依次通过西侧乱石攀爬区的 3 处路标！',
    hint: '越野轮或大脚轮在碎石路上更稳',
    startPos: [-14, -10, Math.PI / 2],
    checkpoints: [
      { x: -26, z: -9, radius: 4.0, label: '乱石口 1' },
      { x: -32, z: 0, radius: 4.2, label: '碎石高地 2' },
      { x: -26, z: 9, radius: 4.0, label: '乱石出口 3' },
    ],
  },
  {
    id: 'flag_rally',
    title: '试车场打卡赛',
    badge: '全能车手',
    description: '依次穿过全场 5 面彩旗检查点！',
    hint: '按光柱方向自由规划最快路线',
    startPos: [0, 0, 0],
    checkpoints: [
      { x: 0, z: -28, radius: 4.5, label: '北 · 波浪路' },
      { x: 24, z: -10, radius: 4.5, label: '东 · 驼峰口' },
      { x: 0, z: 29, radius: 4.8, label: '南 · 涉水池' },
      { x: -28, z: 0, radius: 4.5, label: '西 · 乱石区' },
      { x: 0, z: 0, radius: 4.5, label: '中央终点' },
    ],
  },
] as const;

export const MISSION_IDS = new Set<string>(MISSIONS.map((m) => m.id));

export function findMission(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}

export interface MissionProgress {
  mission: MissionDef;
  stepIndex: number;
  totalSteps: number;
  elapsed: number;
  completed: boolean;
  distanceToTarget: number;
  nextLabel: string;
  needLightsHint: boolean;
  needStopHint: boolean;
}

export class MissionRunner {
  private active: MissionDef | null = null;
  private step = 0;
  private elapsed = 0;
  private completed = false;

  get current(): MissionDef | null {
    return this.active;
  }

  get isCompleted(): boolean {
    return this.completed;
  }

  start(id: MissionId): MissionDef | null {
    const def = findMission(id);
    if (!def) return null;
    this.active = def;
    this.step = 0;
    this.elapsed = 0;
    this.completed = false;
    return def;
  }

  stop(): void {
    this.active = null;
    this.step = 0;
    this.elapsed = 0;
    this.completed = false;
  }

  get currentCheckpoint(): Checkpoint | null {
    if (!this.active || this.completed) return null;
    return this.active.checkpoints[this.step] ?? null;
  }

  update(
    dt: number,
    drive: DrivePhysicsState,
    lightsOn: boolean,
  ): { progress: MissionProgress | null; justAdvanced: boolean; justCompleted: boolean } {
    if (!this.active) return { progress: null, justAdvanced: false, justCompleted: false };
    if (this.completed) {
      return {
        progress: {
          mission: this.active,
          stepIndex: this.active.checkpoints.length,
          totalSteps: this.active.checkpoints.length,
          elapsed: this.elapsed,
          completed: true,
          distanceToTarget: 0,
          nextLabel: '任务完成',
          needLightsHint: false,
          needStopHint: false,
        },
        justAdvanced: false,
        justCompleted: false,
      };
    }

    this.elapsed += Math.max(0, Math.min(dt, 0.1));
    const cp = this.active.checkpoints[this.step];
    const dist = Math.hypot(drive.x - cp.x, drive.z - cp.z);
    const inRadius = dist <= cp.radius;
    const heightOk = cp.minHeight === undefined || drive.y >= cp.minHeight;
    const lightsOk = !cp.requireLights || lightsOn;
    const stopOk = !cp.requireStop || Math.abs(drive.speed) < 0.45;

    let justAdvanced = false;
    let justCompleted = false;

    if (inRadius && heightOk && lightsOk && stopOk) {
      this.step += 1;
      justAdvanced = true;
      if (this.step >= this.active.checkpoints.length) {
        this.completed = true;
        justCompleted = true;
      }
    }

    const nextCp = this.active.checkpoints[this.step];
    const nextDist = nextCp ? Math.hypot(drive.x - nextCp.x, drive.z - nextCp.z) : 0;

    return {
      progress: {
        mission: this.active,
        stepIndex: this.step,
        totalSteps: this.active.checkpoints.length,
        elapsed: this.elapsed,
        completed: this.completed,
        distanceToTarget: nextDist,
        nextLabel: nextCp ? nextCp.label : '任务完成',
        needLightsHint: Boolean(inRadius && cp.requireLights && !lightsOk),
        needStopHint: Boolean(inRadius && cp.requireStop && !stopOk),
      },
      justAdvanced,
      justCompleted,
    };
  }
}
