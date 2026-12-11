/**
 * 场景尺寸与构图的唯一来源（单位：米）。
 * 坐标系：x 向右，y 向上，z 指向镜头；后墙在 z = ROOM.backZ。
 *
 * 构图（16:9 屏幕从左到右）：
 *   0–17%  暗调书架（桌面图标安全区）
 *   17–22% 落地灯
 *   22–47% 圣诞树 + 礼物
 *   47–72% 砖砌壁炉 + 壁炉架座钟 + 油画
 *   72–98% 拱形窗 + 红丝绒窗帘
 *   右下前景：茶几
 */
import { Vector3 } from 'three';

export const ROOM = {
  minX: -5.0,
  maxX: 5.2,
  backZ: -4.0,
  frontZ: 6.0,
  /**
   * 层高 4.2 m（高挑的老客厅）：主流屏幕比例（16:9、16:10、3:2、21:9，连 4:3 也是）的全景画面顶边都落在墙上，
   * 画面里看不到天花板。3.5 m 时画面顶上是一条棕色木天花压在绿色墙纸上，颜色和材质硬生硬地撞在一起，
   * 16:10 上还会露出一整条空天花板
   */
  height: 4.2,
  chairRail: 0.95,
  wallThickness: 0.22,
} as const;

const overviewX = import.meta.env.MODE === 'papertrails' ? -0.12 : 0.15;
export const CAMERA = {
  position: new Vector3(overviewX, 1.45, 4.6),
  target: new Vector3(overviewX, 1.2, -4.0),
  /** 16:9 下的垂直视场角；更窄的屏幕会自动加大以保证水平构图不被裁掉 */
  fov: import.meta.env.MODE === 'papertrails' ? 37 : 33,
  designAspect: 16 / 9,
  /** 鼠标视差的最大位移（米），刻意很小，只为增加纵深感 */
  parallax: new Vector3(0.09, 0.045, 0),
} as const;

const breastFront = ROOM.backZ + 0.28;

export const FIREPLACE = {
  x: 0.85,
  breastHalfWidth: 1.15,
  breastFront,
  /** 壁柱 */
  pilasterInner: 0.78,
  pilasterOuter: 1.04,
  pilasterHeight: 0.98,
  pilasterFront: breastFront + 0.18,
  /** 砖面（壁柱之间、壁炉口四周） */
  brickFront: breastFront + 0.08,
  openingHalfWidth: 0.48,
  openingHeight: 0.78,
  openingArchRise: 0.07,
  fireboxBackZ: ROOM.backZ + 0.02,
  fireboxBackHalfWidth: 0.36,
  /** 檐壁与壁炉架台面 */
  friezeTop: 1.24,
  shelfTop: 1.31,
  shelfHalfWidth: 1.22,
  shelfFront: breastFront + 0.34,
  hearthFront: breastFront + 0.62,
  hearthHalfWidth: 1.3,
  hearthHeight: 0.045,
} as const;

export const MANTEL_Z = (FIREPLACE.breastFront + FIREPLACE.shelfFront) / 2;

export const TREE = {
  x: import.meta.env.MODE === 'papertrails' ? -1.22 : -1.55,
  z: import.meta.env.MODE === 'papertrails' ? -2.88 : -2.75,
  height: 2.85,
  baseRadius: 1.02,
  trunkHeight: 0.3,
} as const;

export const WINDOW = {
  x: 3.35,
  halfWidth: 0.7,
  sillY: ROOM.chairRail,
  springY: 2.4,
  get archRadius(): number {
    return this.halfWidth;
  },
  get topY(): number {
    return this.springY + this.halfWidth;
  },
} as const;

export const CURTAIN = {
  rodY: 3.27,
  rodZ: ROOM.backZ + 0.13,
  leftOuter: 2.2,
  rightOuter: 4.5,
  panelWidth: 0.6,
} as const;

export const SHELF = {
  minX: -5.0,
  maxX: -3.12,
  height: 3.05,
  depth: 0.42,
} as const;

export const LAMP = {
  x: import.meta.env.MODE === 'papertrails' ? -2.42 : -2.82,
  z: import.meta.env.MODE === 'papertrails' ? -3.46 : -3.35,
  height: 1.56,
} as const;

/** 地毯：中心的大圆形花纹落在猫窝和炉前「两人角」之间（画面正中下方），不被坐垫盖住 */
export const RUG = {
  x: 0.45,
  z: -1.25,
  width: 4.4,
  depth: 3.1,
} as const;

export const TABLE = {
  x: 1.45,
  z: 0.55,
  width: 1.3,
  depth: 0.72,
  height: 0.46,
} as const;

export const PAINTING = {
  x: FIREPLACE.x,
  y: 2.36,
  width: 0.96,
  height: 0.72,
} as const;

/** 壁炉前的红丝绒猫窝（睡猫）：在炉口左前方，猫的头顶低于火焰底边，不挡火 */
export const CAT_BED = {
  x: 0.22,
  z: -2.2,
  radius: 0.3,
} as const;

/** 狸花猫的小窝挨在玄猫右边，略靠炉前地毯的外侧。 */
export const TABBY_BED = { x: 0.91, z: -2.15, radius: 0.285 } as const;

/** 炉台两侧的拐杖糖 */
export const CANDY_CANES = [
  { x: FIREPLACE.x - FIREPLACE.hearthHalfWidth + 0.08, z: FIREPLACE.hearthFront - 0.14, height: 0.72, rotY: 0.5, lean: 0.06 },
  { x: FIREPLACE.x + FIREPLACE.hearthHalfWidth - 0.06, z: FIREPLACE.hearthFront - 0.12, height: 0.66, rotY: Math.PI - 0.4, lean: -0.05 },
] as const;

/** 左下的毛绒小熊 + 窗下角落的黄铜提灯 */
export const PLUSH = {
  left: { x: -2.12, z: -1.5, rotY: 0.55, scale: 0.85 },
  lantern: { x: 3.12, z: -3.3 },
} as const;

/**
 * 左下角地板（小熊前面、针织矮凳左边那块空地板）：一盏黄铜马灯。
 * 和右下角茶几上的蜡烛、窗下角落的提灯左右呼应——原来画面的暖光全压在右边，左下角是一块发黑的空地板。
 * 位置按 16:10 / 16:9 全景里的落点选的：在桌面图标前三列的右边、任务栏上方
 */
export const FLOOR_CORNER = {
  lantern: { x: -1.53, z: -0.3, rotY: 0.55, scale: 1 },
  /**
   * 毛绒雪人（Snowman.ts）：马灯右边、礼物堆前面的空地板。16:10 下这块地板露得最多；
   * 16:9 下雪人头顶低于后面礼物盲盒的点击中心，不挡礼物
   */
  snowman: { x: -1.21, z: -0.2, rotY: 0.35, scale: 0.95 },
} as const;

/** 窗下角落、提灯旁的两只复古格纹礼盒（压住右下角；地板更靠前的位置会被茶几上的摆件挡住） */
export const CORNER_GIFTS = [
  { x: 3.6, z: -3.18, y: 0, w: 0.36, h: 0.26, d: 0.3, rotY: -0.42, paper: 'tartan', ribbon: 'gold' },
  { x: 3.58, z: -3.2, y: 0.26, w: 0.2, h: 0.15, d: 0.18, rotY: 0.18, paper: 'tartanGreen', ribbon: 'redRibbon' },
] as const;

/** 中景软装：右侧扶手椅、壁炉右侧柴火筐、炉台左右的松果与蜡烛、树和茶几之间的针织矮凳 + 灯串玻璃罐 */
export const MIDGROUND = {
  armchair: { x: 3.08, z: -1.78, rotY: -0.78 },
  logBasket: { x: 2.44, z: -3.02 },
  hearthCandles: { x: FIREPLACE.x + 0.78, z: FIREPLACE.hearthFront - 0.2 },
  hearthCones: { x: FIREPLACE.x - 0.86, z: FIREPLACE.hearthFront - 0.16 },
  pouf: { x: -0.78, z: -0.8 },
} as const;

/**
 * 天花（Room.ts 的木搁栅和横向主梁）：主流比例的全景里看不到（见 ROOM.height），
 * 只有竖屏 / 手机这类很「高」的屏幕和特写机位里可能露出一点。
 */
export const CEILING = {
  joistSpacing: 1.15,
  beamZ: [-3.2, -1.0, 1.4],
  beamHeight: 0.26,
  beamDepth: 0.3,
} as const;

/**
 * 墙顶垂花（WallGarland.ts）：沿墙顶一圈，从左墙到右墙，遇到壁炉烟囱就绕过它的两个转角；挂在墙上的小铜钩上，挂点打红丝绒蝴蝶结。
 * 高度按全景画面的顶边定：16:9 / 21:9 顶边在墙上约 3.72 m、16:10 约 3.81 m、3:2 约 3.85 m，
 * 挂点在 3.52 m（16:9 顶边留出约 4% 的墙，蝴蝶结不贴边），垂下最低处在油画画灯（约 3.05 m）和窗帘杆（3.27 m）之上
 */
export const WALL_GARLAND = { hookY: 3.52, sag: 0.17, spacing: 1.05 } as const;

/**
 * 黄铜壁烛台（全部用 WallSconces 同一个实现）：
 *   - 右边一盏在后墙上、窗帘外沿和墙角之间（16:9 画面右边缘刚好在它左边，只在更宽的屏幕上露出来）：21:9 带鱼屏右端那块空墙
 *   - 左边一盏在左侧墙上：32:9 超宽屏左端露出的侧墙（21:9 的左端是桌面图标区，保持暗）
 * rotY：朝向（0 = 在后墙上朝镜头；π/2 = 在左侧墙上朝房间）；scale：大小
 */
export const SCONCES = [
  { x: ROOM.minX, z: -2.45, y: 1.78, rotY: Math.PI / 2, scale: 1 },
  { x: 4.88, z: ROOM.backZ, y: 1.78, rotY: 0, scale: 1 },
] as const;

/** 扶手椅旁边几上的留声机：柴火筐和扶手椅之间的空当。正面（喇叭口）朝本地 +z */
export const GRAMOPHONE = { x: 2.66, z: -2.58, rotY: -0.5 } as const;

/** 留声机本地坐标 → 世界坐标（留声机特写机位、两摞唱片都按它摆） */
export function gramophoneLocal(x: number, y: number, z: number): Vector3 {
  const c = Math.cos(GRAMOPHONE.rotY);
  const s = Math.sin(GRAMOPHONE.rotY);
  return new Vector3(GRAMOPHONE.x + c * x + s * z, y, GRAMOPHONE.z - s * x + c * z);
}

/**
 * 镜头机位（唯一来源）。overview = 全景；其余为特写。
 * fov 为 16:9 下的垂直视场角，更窄的屏幕由 CameraRig 统一换算。
 */
export const SHOTS = {
  overview: { position: CAMERA.position, target: CAMERA.target, fov: CAMERA.fov },
  /**
   * 茶几特写：低机位、略带仰角从右前方斜拍——前景是台面摆件，背景露出炉火、睡猫、礼物堆和圣诞树。
   * 画面左边缘落在书架上（再往左就是空的房间侧墙，看起来是一大片空白）
   */
  table: { position: new Vector3(2.15, 1.05, 2.3), target: new Vector3(0.32, 0.45, -2.6), fov: 37 },
  book: { position: new Vector3(1.26, 1.02, 1.12), target: new Vector3(1.28, 0.47, 0.66), fov: 34 },
  photo: { position: new Vector3(-0.72, 1.52, 0.35), target: new Vector3(-1.48, 1.32, -2.6), fov: 34 },
  /** 留声机特写：正前方略高处，画面里是留声机 + 边几前地板上左右两摞唱片册（上一首 / 下一首）+ 中间靠着立柱的唱片封套（曲名） */
  gramophone: { position: gramophoneLocal(-0.45, 1.42, 2.3), target: gramophoneLocal(-0.02, 0.6, 0.12), fov: 36 },
  /** 阅读纸片（兑换券 / 圣诞信）：镜头就在全景位置不动，只是这一层里场景物体不可点 */
  card: { position: CAMERA.position, target: CAMERA.target, fov: CAMERA.fov },
} as const;
export type ShotName = keyof typeof SHOTS;

/** 窗外夜空背景板（只在窗洞内可见） */
export const SKY = {
  center: new Vector3(WINDOW.x + 0.75, 2.1, -7.2),
  width: 5.2,
  height: 5.0,
} as const;
