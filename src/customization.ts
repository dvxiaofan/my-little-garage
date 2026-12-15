export const BODIES = [
  { id: 'offroader', label: '越7 经典' },
  { id: 'gclass', label: '大G 圆灯' },
  { id: 'pickup', label: '猛禽皮卡' },
  { id: 'swat', label: '猛士特警' },
  { id: 'sport', label: '流线运动' },
  { id: 'monster', label: '大脚怪兽' },
] as const;

export const PAINTS = [
  { id: 'orange', label: '大地金', color: '#cd9d46' },
  { id: 'blue', label: '天空蓝', color: '#6196ba' },
  { id: 'green', label: '森林绿', color: '#6b9271' },
  { id: 'red', label: '番茄红', color: '#c8594a' },
  { id: 'yellow', label: '太阳黄', color: '#e8c04a' },
  { id: 'obsidian', label: '特警黑', color: '#2b3136' },
  { id: 'snow', label: '救援白', color: '#eceae2' },
  { id: 'sand', label: '沙漠棕', color: '#c4ae82' },
] as const;

export const WHEELS = [
  { id: 'road', label: '公路轮', radius: 0.52, track: 1.12, width: 0.94 },
  { id: 'trail', label: '越野轮', radius: 0.60, track: 1.12, width: 1 },
  { id: 'crawler', label: '大脚轮', radius: 0.72, track: 1.30, width: 1.1 },
] as const;

export const HEIGHTS = [
  { id: 'normal', label: '原来高', lift: 0 },
  { id: 'raised', label: '高一点', lift: 0.18 },
  { id: 'high', label: '再高点', lift: 0.34 },
] as const;

export const ROOFS = [
  { id: 'none', label: '不装', extraHeight: 0 },
  { id: 'cargo', label: '行李箱', extraHeight: 0.34 },
  { id: 'tent', label: '小帐篷', extraHeight: 0.69 },
  { id: 'lightbar', label: '红蓝警灯', extraHeight: 0.28 },
  { id: 'spotlight', label: '探照射灯', extraHeight: 0.26 },
] as const;

export const BUMPERS = [
  { id: 'standard', label: '原厂杠' },
  { id: 'bullbar', label: '防撞牛栏' },
  { id: 'winch', label: '越野绞盘' },
] as const;

export const ENGINES = [
  { id: 'electric', label: '静音电驱' },
  { id: 'v6', label: '越野 V6' },
  { id: 'v8', label: '澎湃 V8' },
] as const;

export const DECALS = [
  { id: 'none', label: '纯色' },
  { id: 'stripes', label: '赛车条纹' },
  { id: 'swat', label: '特警徽标' },
  { id: 'lightning', label: '闪电拉花' },
  { id: 'explorer', label: '探险标' },
] as const;

export type BodyId = typeof BODIES[number]['id'];
export type PaintId = typeof PAINTS[number]['id'];
export type WheelId = typeof WHEELS[number]['id'];
export type HeightId = typeof HEIGHTS[number]['id'];
export type RoofId = typeof ROOFS[number]['id'];
export type BumperId = typeof BUMPERS[number]['id'];
export type EngineId = typeof ENGINES[number]['id'];
export type DecalId = typeof DECALS[number]['id'];
export type DesignPart = 'body' | 'paint' | 'wheels' | 'height' | 'roof' | 'bumper' | 'engine' | 'decal';

export interface CarDesign {
  name: string;
  body: BodyId;
  paint: PaintId;
  wheels: WheelId;
  height: HeightId;
  roof: RoofId;
  bumper: BumperId;
  engine: EngineId;
  decal: DecalId;
  plate: string;
}

export const DEFAULT_DESIGN: Readonly<CarDesign> = {
  name: '越野小勇士',
  body: 'offroader',
  paint: 'orange',
  wheels: 'trail',
  height: 'normal',
  roof: 'none',
  bumper: 'standard',
  engine: 'v6',
  decal: 'none',
  plate: 'LITTLE',
};

export function normalizeName(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_DESIGN.name;
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 12).join('') || DEFAULT_DESIGN.name;
}

export function normalizePlate(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_DESIGN.plate;
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 8).join('').toUpperCase() || DEFAULT_DESIGN.plate;
}

function validId<T extends string>(options: readonly { id: T }[], value: unknown, fallback: T): T {
  return options.find((option) => option.id === value)?.id ?? fallback;
}

/** Storage is optional and may contain v1 or incomplete data. Only known choices enter the model. */
export function normalizeDesign(value: unknown): CarDesign {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    name: normalizeName(source.name),
    body: validId(BODIES, source.body, DEFAULT_DESIGN.body),
    paint: validId(PAINTS, source.paint, DEFAULT_DESIGN.paint),
    wheels: validId(WHEELS, source.wheels, DEFAULT_DESIGN.wheels),
    height: validId(HEIGHTS, source.height, DEFAULT_DESIGN.height),
    roof: validId(ROOFS, source.roof, DEFAULT_DESIGN.roof),
    bumper: validId(BUMPERS, source.bumper, DEFAULT_DESIGN.bumper),
    engine: validId(ENGINES, source.engine, DEFAULT_DESIGN.engine),
    decal: validId(DECALS, source.decal, DEFAULT_DESIGN.decal),
    plate: normalizePlate(source.plate),
  };
}

export function designMeasurements(design: CarDesign) {
  const wheel = WHEELS.find((item) => item.id === design.wheels)!;
  const baseLift = HEIGHTS.find((item) => item.id === design.height)!.lift;
  const lift = baseLift + (design.body === 'monster' ? 0.14 : 0);
  const roof = ROOFS.find((item) => item.id === design.roof)!;
  return { wheel, lift, extraHeight: wheel.radius - 0.60 + lift + roof.extraHeight };
}

export function sameDesign(a: CarDesign, b: CarDesign): boolean {
  return (
    a.name === b.name &&
    a.body === b.body &&
    a.paint === b.paint &&
    a.wheels === b.wheels &&
    a.height === b.height &&
    a.roof === b.roof &&
    a.bumper === b.bumper &&
    a.engine === b.engine &&
    a.decal === b.decal &&
    a.plate === b.plate
  );
}

export function suggestName(design: CarDesign, turn: number): string {
  const colors: Record<PaintId, string> = {
    orange: '金沙', blue: '蓝天', green: '森林', red: '红豆', yellow: '太阳',
    obsidian: '暗影', snow: '雪原', sand: '荒漠',
  };
  const endings = design.body === 'swat' ? ['特警猛士', '巡逻队长', '守护神']
    : design.body === 'gclass' ? ['大G勇士', '方盒传奇', '圆灯骑士']
      : design.body === 'pickup' ? ['猛禽皮卡', '救援先锋', '运输官']
        : design.body === 'sport' ? ['流线猎手', '风驰号', '极速旅者']
          : design.body === 'monster' ? ['大脚怪兽', '飞跃巨人', '震撼号']
            : design.roof === 'tent' ? ['露营家', '旅行家', '探险号']
              : design.wheels === 'crawler' ? ['大脚怪', '登山家', '小巨人']
                : ['小勇士', '探险家', '小闪电'];
  return colors[design.paint] + endings[turn % endings.length];
}
