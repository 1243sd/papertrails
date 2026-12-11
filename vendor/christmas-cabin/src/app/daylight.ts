/**
 * 一天的光（全工程唯一的“现在是一天中的什么时候、光应该是什么样”来源）。
 *   - 跟着电脑时间走（日历 now()，?date= 时跟着固定时刻），在几个关键时刻之间平滑插值：
 *     深夜 → 黎明前 → 清晨 → 上午 → 中午 → 下午 → 金色时刻 → 黄昏 → 蓝调 → 夜晚
 *   - 属性栏「一天的变化」：跟随电脑时间 / 永远夜晚 / 永远白天 / 永远黄昏；?time=08:30 只给验收截图用
 *   - 每帧 update(dt)：目标值按时间算出（时间本身走得很慢），实际值向目标指数逼近——切换模式时 2～3 秒柔和过渡
 *   - 各模块用 onDaylight 订阅，每帧拿到同一份状态去设灯光 / 天空 / 材质参数（只改 uniform 和灯光强度，不重编译、不加光源）
 *
 * 夜晚这一组参数 = 之前一直在用的夜景，保证“永远夜晚”和原来一模一样。
 */
import * as THREE from 'three';
import { CAMERA, SKY } from '../config/layout';
import { now } from './calendar';
import { settings, type DayMode } from './settings';

type RGB = [number, number, number];

interface Key {
  h: number;
  exposure: number;
  bloom: number;
  /** 室内环境底光（半球光）：天空色 / 地面色（sRGB 十六进制）/ 强度 */
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  env: number;
  /** 房间右侧暖色溢光的倍数 */
  fill: number;
  /** 炉火照明的倍数（白天屋里亮，火光相对弱） */
  fire: number;
  /** 窗户进来的光：颜色 / 强度 */
  win: string;
  winI: number;
  /** 地毯上的窗影：颜色（线性）/ 强度 / 长度倍数（太阳越低影子越长） */
  patch: RGB;
  patchI: number;
  patchLen: number;
  /** 窗外天空（线性 RGB，着色器直接用） */
  skyTop: RGB;
  skyHor: RGB;
  sun: RGB;
  sunI: number;
  /**
   * 太阳的方向（全工程唯一来源）：方位角（度，0 = 正对窗外 / 后墙外，正 = 偏右）、高度角（度，负 = 地平线以下）。
   * 窗外背景板上画的日轮位置、照进屋里的平行光（光斑 / 影子 / 光束）都由它算出来，不会再对不上：
   * 太阳在窗外偏右，光就往左照；太阳够高时在窗框上沿以外看不到日轮，只有那一侧的天更亮
   */
  sunAz: number;
  sunEl: number;
  stars: number;
  aurora: number;
  cloud: number;
  cloudColor: RGB;
  /** 0 = 夜里的雪地松林，1 = 白天被照亮的雪地 */
  land: number;
  /** 0..1：蜡烛 / 提灯（黄昏依次点亮，清晨熄灭）、落地灯、树灯 */
  candles: number;
  lamps: number;
  tree: number;
  snow: RGB;
  /**
   * 白天的主光：镜头身后（画面外左上方）一扇窗进来的柔和天光，照亮所有朝向镜头的面。
   * 画面里的拱形窗在后墙上，它的光只照到家具背面，单靠它白天屋里永远是暗的。夜里 0
   */
  dayLight: number;
  dayColor: string;
  /** 画面暗角强度（夜里重，白天轻） */
  vignette: number;
  /**
   * 真实的太阳（窗外的平行光，投影，方向 = sunAz / sunEl）：强度 / 颜色。
   * 后墙挡光、只有窗洞透光 → 地上一块窗格形的光斑和家具影子，光斑随太阳移动
   */
  sunLight: number;
  sunLightColor: string;
  /** 透窗体积光（屏幕空间光束）的亮度（0 = 不显示） */
  beams: number;
  /** 胶片调色：饱和度倍数、对比度倍数、冷暖分离（暗部偏冷、高光偏暖）强度。夜里 1 / 1 / 0 = 原样 */
  sat: number;
  contrast: number;
  split: number;
}

const NIGHT: Omit<Key, 'h'> = {
  exposure: 1,
  bloom: 1,
  hemiSky: '#4a3426',
  hemiGround: '#2a160c',
  hemiI: 0.55,
  env: 0.42,
  fill: 1,
  fire: 1,
  win: '#86a4ff',
  winI: 5,
  patch: [0.6, 0.74, 1.0],
  patchI: 4.2,
  patchLen: 1,
  skyTop: [0.003, 0.006, 0.022],
  skyHor: [0.02, 0.04, 0.09],
  sun: [1, 1, 1],
  sunI: 0,
  sunAz: 30,
  sunEl: -12,
  stars: 1,
  aurora: 1,
  cloud: 0,
  cloudColor: [0.5, 0.5, 0.6],
  land: 0,
  candles: 1,
  lamps: 1,
  tree: 1,
  snow: [0.75, 0.82, 1.0],
  dayLight: 0,
  dayColor: '#ffffff',
  vignette: 0.6,
  sunLight: 0,
  sunLightColor: '#ffd9a8',
  beams: 0,
  sat: 1,
  contrast: 1,
  split: 0,
};

const KEYS: Key[] = [
  { h: 0, ...NIGHT },
  { h: 5.6, ...NIGHT, aurora: 0.35, stars: 0.8, skyHor: [0.03, 0.05, 0.12] },
  {
    h: 7.0,
    ...NIGHT,
    exposure: 1.15,
    bloom: 0.85,
    hemiSky: '#8a7a88',
    hemiGround: '#2a1a14',
    hemiI: 1.7,
    env: 0.7,
    fill: 0.8,
    win: '#ffb49a',
    winI: 6,
    patch: [1.0, 0.62, 0.55],
    patchI: 1.2,
    patchLen: 1.4,
    skyTop: [0.04, 0.05, 0.17],
    skyHor: [0.92, 0.42, 0.38],
    sun: [1, 0.55, 0.4],
    sunI: 1,
    sunAz: 58,
    sunEl: 2,
    stars: 0.08,
    aurora: 0,
    cloud: 0.45,
    cloudColor: [0.9, 0.5, 0.45],
    land: 0.45,
    candles: 0.5,
    lamps: 0.6,
    tree: 0.9,
    snow: [0.95, 0.88, 0.95],
    dayLight: 1.4,
    dayColor: '#d8d6ea',
    vignette: 0.5,
    sunLight: 1.6,
    sunLightColor: '#ffb27a',
    beams: 0.5,
    sat: 0.86,
    contrast: 0.96,
    split: 0.6,
  },
  {
    h: 8.5,
    ...NIGHT,
    exposure: 1.24,
    bloom: 0.7,
    hemiSky: '#c4c6cc',
    hemiGround: '#5a4636',
    hemiI: 2.6,
    env: 0.9,
    fill: 0.6,
    fire: 0.9,
    win: '#ffe2c4',
    winI: 7,
    patch: [1.0, 0.86, 0.68],
    patchI: 0,
    patchLen: 1.3,
    skyTop: [0.12, 0.25, 0.6],
    skyHor: [0.7, 0.75, 0.85],
    sun: [1, 0.9, 0.75],
    sunI: 0.9,
    sunAz: 52,
    sunEl: 16,
    stars: 0,
    aurora: 0,
    cloud: 0.35,
    cloudColor: [0.95, 0.95, 1.0],
    land: 1,
    candles: 0,
    lamps: 0,
    tree: 0.6,
    snow: [1, 1, 1],
    dayLight: 2.7,
    dayColor: '#dfe6f4',
    vignette: 0.34,
    sunLight: 7.2,
    sunLightColor: '#ffd2a0',
    beams: 0.85,
    sat: 0.8,
    contrast: 0.95,
    split: 0.75,
  },
  {
    h: 11.0,
    ...NIGHT,
    exposure: 1.26,
    bloom: 0.6,
    hemiSky: '#d2d8e2',
    hemiGround: '#5e4a3a',
    hemiI: 3,
    env: 0.9,
    fill: 0.5,
    fire: 0.85,
    win: '#fff3e2',
    winI: 8,
    patch: [1.0, 0.92, 0.8],
    patchI: 0,
    patchLen: 1.0,
    skyTop: [0.05, 0.18, 0.58],
    skyHor: [0.34, 0.5, 0.78],
    sun: [1, 0.95, 0.85],
    sunI: 0.7,
    sunAz: 40,
    sunEl: 25,
    stars: 0,
    aurora: 0,
    cloud: 0.3,
    cloudColor: [0.97, 0.97, 1.0],
    land: 1,
    candles: 0,
    lamps: 0,
    tree: 0.55,
    snow: [1, 1, 1],
    dayLight: 3.6,
    dayColor: '#e2eaf8',
    vignette: 0.28,
    sunLight: 6.6,
    sunLightColor: '#fff0dc',
    beams: 0.4,
    sat: 0.8,
    contrast: 0.95,
    split: 0.65,
  },
  {
    h: 13.0,
    ...NIGHT,
    exposure: 1.26,
    bloom: 0.6,
    hemiSky: '#d2d8e2',
    hemiGround: '#5e4a3a',
    hemiI: 3,
    env: 0.9,
    fill: 0.5,
    fire: 0.85,
    win: '#fff1dc',
    winI: 8,
    patch: [1.0, 0.9, 0.76],
    patchI: 0,
    patchLen: 0.85,
    skyTop: [0.05, 0.18, 0.58],
    skyHor: [0.34, 0.5, 0.78],
    sun: [1, 0.95, 0.85],
    sunI: 0.7,
    sunAz: 30,
    sunEl: 26,
    stars: 0,
    aurora: 0,
    cloud: 0.32,
    cloudColor: [0.97, 0.97, 1.0],
    land: 1,
    candles: 0,
    lamps: 0,
    tree: 0.55,
    snow: [1, 1, 1],
    dayLight: 3.6,
    dayColor: '#e2eaf8',
    vignette: 0.28,
    sunLight: 6.4,
    sunLightColor: '#fff3e4',
    beams: 0.3,
    sat: 0.8,
    contrast: 0.95,
    split: 0.65,
  },
  {
    h: 15.5,
    ...NIGHT,
    exposure: 1.24,
    bloom: 0.65,
    hemiSky: '#d8cfc4',
    hemiGround: '#5e4430',
    hemiI: 2.6,
    env: 0.85,
    fill: 0.6,
    fire: 0.9,
    win: '#ffd9a6',
    winI: 7,
    patch: [1.0, 0.8, 0.55],
    patchI: 0,
    patchLen: 1.25,
    skyTop: [0.12, 0.24, 0.55],
    skyHor: [0.85, 0.75, 0.6],
    sun: [1, 0.82, 0.55],
    sunI: 0.9,
    sunAz: 27,
    sunEl: 19,
    stars: 0,
    aurora: 0,
    cloud: 0.4,
    cloudColor: [1.0, 0.9, 0.8],
    land: 1,
    candles: 0,
    lamps: 0,
    tree: 0.65,
    snow: [1, 0.97, 0.92],
    dayLight: 3.1,
    dayColor: '#e6e4ee',
    vignette: 0.3,
    sunLight: 3.8,
    sunLightColor: '#ffdcae',
    beams: 0.18,
    sat: 0.8,
    contrast: 0.95,
    split: 0.75,
  },
  {
    h: 16.75,
    ...NIGHT,
    exposure: 1.3,
    bloom: 0.8,
    hemiSky: '#c09078',
    hemiGround: '#4a2e1e',
    hemiI: 2.3,
    env: 0.8,
    fill: 0.8,
    win: '#ffae66',
    winI: 6,
    patch: [1.0, 0.62, 0.32],
    patchI: 0,
    patchLen: 1.45,
    skyTop: [0.09, 0.11, 0.3],
    skyHor: [1.0, 0.4, 0.1],
    sun: [1, 0.5, 0.15],
    sunI: 1.3,
    sunAz: 21,
    sunEl: 4,
    stars: 0,
    aurora: 0,
    cloud: 0.55,
    cloudColor: [1.0, 0.5, 0.28],
    land: 0.8,
    candles: 0,
    lamps: 0.3,
    tree: 0.8,
    snow: [1, 0.85, 0.75],
    dayLight: 1.9,
    dayColor: '#d8c8d0',
    vignette: 0.4,
    sunLight: 3.6,
    sunLightColor: '#ffab66',
    beams: 0.7,
    sat: 0.84,
    contrast: 0.96,
    split: 0.85,
  },
  {
    h: 17.7,
    ...NIGHT,
    exposure: 1.05,
    bloom: 0.95,
    hemiSky: '#7a5a64',
    hemiGround: '#2a170e',
    hemiI: 1,
    env: 0.65,
    fill: 0.95,
    win: '#c58aa8',
    winI: 6,
    patch: [0.85, 0.55, 0.7],
    patchI: 2.5,
    patchLen: 1.5,
    skyTop: [0.02, 0.025, 0.09],
    skyHor: [0.78, 0.22, 0.24],
    sun: [1, 0.4, 0.25],
    sunI: 0.6,
    sunAz: 19,
    sunEl: -2,
    stars: 0.2,
    aurora: 0,
    cloud: 0.4,
    cloudColor: [0.8, 0.4, 0.45],
    land: 0.4,
    candles: 1,
    lamps: 1,
    tree: 1,
    snow: [0.9, 0.8, 0.9],
    dayLight: 0.35,
    dayColor: '#d8a4b4',
    vignette: 0.55,
    sunLight: 0,
    sunLightColor: '#ff9a60',
    beams: 0,
    sat: 0.92,
    contrast: 0.98,
    split: 0.4,
  },
  { h: 18.7, ...NIGHT, aurora: 0.5, stars: 0.7, skyTop: [0.01, 0.015, 0.05], skyHor: [0.05, 0.08, 0.2], land: 0.12, winI: 4.2 },
  { h: 21, ...NIGHT, aurora: 0.9 },
];

/** 固定模式对应的时刻 */
const FIXED: Record<Exclude<DayMode, 'follow'>, number> = { night: 0, day: 11.5, dusk: 17.7 };


export interface DayState {
  hour: number;
  exposure: number;
  bloom: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiI: number;
  env: number;
  fill: number;
  fire: number;
  win: THREE.Color;
  winI: number;
  patch: THREE.Color;
  patchI: number;
  patchLen: number;
  skyTop: THREE.Color;
  skyHor: THREE.Color;
  sun: THREE.Color;
  sunI: number;
  sunAz: number;
  sunEl: number;
  /** 由 sunAz / sunEl 算出：指向太阳的单位向量（世界坐标） */
  sunDir: THREE.Vector3;
  /** 由太阳方向算出：日轮画在窗外背景板上的位置（0..1，可以在背景板外 = 看不到） */
  sunX: number;
  sunY: number;
  stars: number;
  aurora: number;
  cloud: number;
  cloudColor: THREE.Color;
  land: number;
  candles: number;
  lamps: number;
  tree: number;
  snow: THREE.Color;
  dayLight: number;
  dayColor: THREE.Color;
  vignette: number;
  sunLight: number;
  sunLightColor: THREE.Color;
  beams: number;
  sat: number;
  contrast: number;
  split: number;
}

const COLOR_HEX = ['hemiSky', 'hemiGround', 'win', 'dayColor', 'sunLightColor'] as const;
const COLOR_RGB = ['patch', 'skyTop', 'skyHor', 'sun', 'cloudColor', 'snow'] as const;
const NUMS = ['exposure', 'bloom', 'hemiI', 'env', 'fill', 'fire', 'winI', 'patchI', 'patchLen', 'sunI', 'sunAz', 'sunEl', 'stars', 'aurora', 'cloud', 'land', 'candles', 'lamps', 'tree', 'dayLight', 'vignette', 'sunLight', 'beams', 'sat', 'contrast', 'split'] as const;

function blank(): DayState {
  const c = () => new THREE.Color();
  return {
    hour: 0,
    exposure: 1,
    bloom: 1,
    hemiSky: c(),
    hemiGround: c(),
    hemiI: 0,
    env: 0,
    fill: 1,
    fire: 1,
    win: c(),
    winI: 0,
    patch: c(),
    patchI: 0,
    patchLen: 1,
    skyTop: c(),
    skyHor: c(),
    sun: c(),
    sunI: 0,
    sunAz: 30,
    sunEl: -12,
    sunDir: new THREE.Vector3(0, -1, 0),
    sunX: 0.5,
    sunY: 0.5,
    stars: 0,
    aurora: 0,
    cloud: 0,
    cloudColor: c(),
    land: 0,
    candles: 0,
    lamps: 0,
    tree: 1,
    snow: c(),
    dayLight: 0,
    dayColor: c(),
    vignette: 0.6,
    sunLight: 0,
    sunLightColor: c(),
    beams: 0,
    sat: 1,
    contrast: 1,
    split: 0,
  };
}

const D2R = Math.PI / 180;
/**
 * 由太阳方向算出 sunDir 和日轮在背景板上的位置：从全景机位顺着太阳方向看出去，视线落在背景板的哪一点。
 * （背景板画的地平线正好在机位视线高度，所以高度角 0° 就落在远山上）
 */
function deriveSun(st: DayState): void {
  const az = st.sunAz * D2R;
  const el = st.sunEl * D2R;
  st.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const C = CAMERA.position;
  const t = (SKY.center.z - C.z) / Math.min(st.sunDir.z, -1e-3);
  st.sunX = (C.x + st.sunDir.x * t - (SKY.center.x - SKY.width / 2)) / SKY.width;
  st.sunY = (C.y + st.sunDir.y * t - (SKY.center.y - SKY.height / 2)) / SKY.height;
}

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

/** 某个时刻（0..24）的目标光照 */
function sample(hour: number, out: DayState): DayState {
  const h = ((hour % 24) + 24) % 24;
  let i = KEYS.length - 1;
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= h) i = k;
  const a = KEYS[i];
  const b = KEYS[(i + 1) % KEYS.length];
  const span = (b.h <= a.h ? b.h + 24 : b.h) - a.h;
  const tt = Math.min(1, Math.max(0, (h - a.h) / span));
  const t = tt * tt * (3 - 2 * tt);
  out.hour = h;
  for (const k of NUMS) out[k] = a[k] + (b[k] - a[k]) * t;
  for (const k of COLOR_HEX) out[k].copy(tmpA.set(a[k])).lerp(tmpB.set(b[k]), t);
  for (const k of COLOR_RGB) out[k].setRGB(...a[k], THREE.LinearSRGBColorSpace).lerp(tmpB.setRGB(...b[k], THREE.LinearSRGBColorSpace), t);
  deriveSun(out);
  return out;
}

const timeOverride = (() => {
  // 「08:30」或网址编码后的「08%3A30」
  const m = location.search.match(/[?&]time=(\d{1,2})(?::|%3A)?(\d{2})?/i);
  return m ? Number(m[1]) + Number(m[2] ?? 0) / 60 : null;
})();

/** 现在应该按一天中的哪个时刻来打光 */
export function currentHour(): number {
  if (timeOverride !== null) return timeOverride;
  const mode = settings.get('dayMode');
  if (mode !== 'follow') return FIXED[mode];
  const t = now();
  return t.getHours() + t.getMinutes() / 60 + t.getSeconds() / 3600;
}

/** 当前（平滑后的）光照状态：各模块只读 */
export const day: DayState = sample(currentHour(), blank());
const target = blank();
const subs = new Set<(d: DayState) => void>();

/** 订阅：立即以当前状态回调一次，之后每帧回调 */
export function onDaylight(fn: (d: DayState) => void): void {
  subs.add(fn);
  fn(day);
}

export function resetDaylight(): void {
  sample(currentHour(), day);
  for (const fn of subs) fn(day);
}

/** 每帧：目标值 → 平滑逼近 → 通知订阅者 */
export function updateDaylight(dt: number): void {
  sample(currentHour(), target);
  const k = 1 - Math.exp(-dt / 0.8);
  day.hour = target.hour;
  for (const key of NUMS) day[key] += (target[key] - day[key]) * k;
  for (const key of [...COLOR_HEX, ...COLOR_RGB]) day[key].lerp(target[key], k);
  deriveSun(day);
  for (const fn of subs) fn(day);
}
