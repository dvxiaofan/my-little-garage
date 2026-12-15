export type ExplodeLayerId =
  | 'roof'
  | 'shell'
  | 'doorLeft'
  | 'doorRight'
  | 'hood'
  | 'trunk'
  | 'interior'
  | 'engine'
  | 'radiator'
  | 'drivetrain'
  | 'suspension'
  | 'brakeLeft'
  | 'brakeRight'
  | 'wheelLeft'
  | 'wheelRight'
  | 'chassis';

export type CarPartId =
  | 'engine'
  | 'radiator'
  | 'drivetrain'
  | 'diff'
  | 'suspension'
  | 'brake'
  | 'wheel'
  | 'frame'
  | 'steering'
  | 'exhaust'
  | 'lights'
  | 'doors';

export type PartDemoAction =
  | 'spin-fan'
  | 'spin-drive'
  | 'compress-spring'
  | 'steer-wheels'
  | 'clamp-brake'
  | 'open-doors'
  | 'flash-lights';

export interface CarPartGuide {
  id: CarPartId;
  name: string;
  category: string;
  kidSummary: string;
  funFact: string;
  demoAction: PartDemoAction;
  demoLabel: string;
  focusPoint: [number, number, number];
  cameraOffset: [number, number, number];
}

/** Max local displacement [dx, dy, dz] at explodeFactor = 1.0 (meters). */
export const EXPLODE_VECTORS: Record<ExplodeLayerId, [number, number, number]> = {
  roof: [0, 2.35, 0],
  shell: [0, 1.35, 0],
  doorLeft: [-1.55, 0.35, 0],
  doorRight: [1.55, 0.35, 0],
  hood: [0, 1.15, -1.45],
  trunk: [0, 0.72, 1.55],
  interior: [0, 0.62, 0],
  engine: [0, 0.25, -0.58],
  radiator: [0, 0.12, -1.18],
  drivetrain: [0, -0.10, 0],
  suspension: [0, -0.05, 0],
  brakeLeft: [-0.62, -0.08, 0],
  brakeRight: [0.62, -0.08, 0],
  wheelLeft: [-1.42, -0.08, 0],
  wheelRight: [1.42, -0.08, 0],
  chassis: [0, -0.45, 0],
};

export function computeExplodeOffset(
  layer: ExplodeLayerId,
  factor: number,
): [number, number, number] {
  const f = Math.max(0, Math.min(1, factor));
  if (f === 0) return [0, 0, 0];
  const ease = f * f * (3 - 2 * f);
  const [x, y, z] = EXPLODE_VECTORS[layer];
  return [x * ease, y * ease, z * ease];
}

export const CAR_PART_GUIDES: readonly CarPartGuide[] = [
  {
    id: 'engine',
    name: 'V6 / V8 发动机',
    category: '动力心脏',
    kidSummary: '它是越野车的心脏，把能量变成强大的旋转力气，推动整辆车爬坡越障！',
    funFact: 'V8 发动机的 8 个气缸排成 V 字形，所以声音听起来格外浑厚有力。',
    demoAction: 'spin-fan',
    demoLabel: '发动引擎看看',
    focusPoint: [0, 1.85, -1.9],
    cameraOffset: [-2.8, 1.6, -3.4],
  },
  {
    id: 'radiator',
    name: '散热水箱与风扇',
    category: '冷却系统',
    kidSummary: '发动机工作时会很烫，水箱和旋转大风扇负责不停吹风帮它降温！',
    funFact: '车头前面的进气格栅就是专门给水箱迎面送凉风的窗口。',
    demoAction: 'spin-fan',
    demoLabel: '转一转风扇',
    focusPoint: [0, 1.68, -2.9],
    cameraOffset: [2.2, 1.1, -3.2],
  },
  {
    id: 'drivetrain',
    name: '变速箱与传动轴',
    category: '四驱传动',
    kidSummary: '像接力棒一样，把发动机的力气一路传给前轮和后轮，让四个轮子一起发力！',
    funFact: '爬大坡时变速箱会换成低挡位，速度变慢但力气变得特别大。',
    demoAction: 'spin-drive',
    demoLabel: '转动传动轴',
    focusPoint: [0, 0.95, 0],
    cameraOffset: [-4.2, 1.2, 2.2],
  },
  {
    id: 'diff',
    name: '前后桥差速器',
    category: '越野核心',
    kidSummary: '车桥中间鼓鼓的铁球！拐弯时它能让外侧轮子转得比内侧快，转弯更顺滑。',
    funFact: '硬派越野车还有“差速锁”，陷进泥坑时锁住它就能帮车脱困。',
    demoAction: 'spin-drive',
    demoLabel: '看看车桥运转',
    focusPoint: [0.1, 0.65, 1.5],
    cameraOffset: [-2.8, 0.9, 3.6],
  },
  {
    id: 'suspension',
    name: '四轮独立避震弹簧',
    category: '底盘悬挂',
    kidSummary: '四根粗壮的黄弹簧和液压筒，开过石头和坑洼时负责吸收震动，坐着不颠！',
    funFact: '每个轮子都能独立上下伸缩，一个轮子踩石头时，另外三个轮子还能贴地。',
    demoAction: 'compress-spring',
    demoLabel: '压一压减震',
    focusPoint: [-1.0, 1.0, -0.6],
    cameraOffset: [-4.2, 1.1, -2.0],
  },
  {
    id: 'brake',
    name: '通风刹车盘与红卡钳',
    category: '制动安全',
    kidSummary: '踩下刹车时，红色卡钳就像大力钳一样紧紧夹住金属圆盘，让车稳稳停住！',
    funFact: '刹车盘上的小孔能帮助散热，连续下大坡刹车也不容易发烫。',
    demoAction: 'clamp-brake',
    demoLabel: '演示紧急刹车',
    focusPoint: [-1.75, 0.65, -1.5],
    cameraOffset: [-3.4, 0.9, -2.4],
  },
  {
    id: 'wheel',
    name: '越野轮胎与防脱轮毂',
    category: '抓地行走',
    kidSummary: '轮胎上深深的凹凸花纹像登山鞋底，能牢牢咬住泥土、沙子和碎石不打滑！',
    funFact: '轮毂外圈那一圈小铆钉叫“防脱圈”，能防止激烈越野时轮胎脱框。',
    demoAction: 'spin-drive',
    demoLabel: '转一转大轮子',
    focusPoint: [-2.55, 0.65, -1.5],
    cameraOffset: [-4.4, 1.1, -3.2],
  },
  {
    id: 'frame',
    name: '梯形非承载式大梁',
    category: '钢铁脊梁',
    kidSummary: '两根贯穿车头到车尾的粗钢梁，是硬派越野车扛住重重落地和颠簸的骨架！',
    funFact: '普通轿车大多没有大梁，真正去野外的硬派越野车和皮卡才用梯形大梁。',
    demoAction: 'compress-spring',
    demoLabel: '观察大梁承重',
    focusPoint: [0, 0.65, 0],
    cameraOffset: [-5.2, 1.0, 3.6],
  },
  {
    id: 'steering',
    name: '方向盘与转向系统',
    category: '精准掌控',
    kidSummary: '左右转动方向盘，转向拉杆就会同步推动前面两个轮子一起向左或向右偏转！',
    funFact: '越野车开在崎岖路面时，方向盘和前轮的配合决定了能不能绕开大石头。',
    demoAction: 'steer-wheels',
    demoLabel: '左右打方向',
    focusPoint: [-0.5, 2.55, -0.3],
    cameraOffset: [-3.4, 2.4, -2.8],
  },
  {
    id: 'exhaust',
    name: '排气管与消音鼓',
    category: '声浪与排气',
    kidSummary: '把发动机工作后的废气引到车尾排出，中间圆鼓鼓的消音器让声音浑厚不吵耳。',
    funFact: '涉水时排气管只要一直保持排气压力，水就不容易倒灌进发动机里。',
    demoAction: 'spin-fan',
    demoLabel: '听听排气声浪',
    focusPoint: [-0.45, 0.75, 1.75],
    cameraOffset: [-3.2, 0.8, 4.2],
  },
  {
    id: 'lights',
    name: 'LED 透镜车灯系统',
    category: '夜间视野',
    kidSummary: '车头大灯照亮前方黑夜，车尾红灯在踩刹车时自动变亮提醒后面的车！',
    funFact: '倒车时车尾还会亮起白色倒车灯，告诉大家小车正在往后退。',
    demoAction: 'flash-lights',
    demoLabel: '闪烁车灯试试',
    focusPoint: [0, 1.85, -2.6],
    cameraOffset: [-2.8, 1.4, -4.6],
  },
  {
    id: 'doors',
    name: '四扇车门与横开尾门',
    category: '车身覆盖件',
    kidSummary: '真越野车的尾门挂着沉重的备胎，所以采用右侧铰链横向打开，开起来更省力！',
    funFact: '底盘升高后，开门时车底的电动侧踏板还会自动伸出来方便上下车。',
    demoAction: 'open-doors',
    demoLabel: '开关车门看看',
    focusPoint: [-2.5, 2.1, 0],
    cameraOffset: [-5.6, 2.0, -3.2],
  },
] as const;

export function findCarPart(id: string): CarPartGuide | undefined {
  return CAR_PART_GUIDES.find((item) => item.id === id);
}
