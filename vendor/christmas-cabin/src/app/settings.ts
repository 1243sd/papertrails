/**
 * 全局唯一的用户设置状态源。
 * Wallpaper Engine 属性栏（以及场景里的点击，比如点树换灯）只写这里；场景模块只订阅这里。
 */

export type TreeMode = 'warm' | 'vintage' | 'breathe';
/** 实际渲染档位 */
export type RenderTier = 'high' | 'medium' | 'low';
/** 属性栏的画质选项：自动 = 从高开始，跑不动就自己降档 */
export type Quality = 'auto' | RenderTier;
/** 一天的变化：跟随电脑时间 / 永远夜晚 / 永远白天 / 永远黄昏 */
export type DayMode = 'follow' | 'night' | 'day' | 'dusk';

/** 左侧落地灯没开（默认）时，左侧桌面图标区的压暗强度；点亮落地灯 = 不压暗 */
export const ICON_SHADE = 0.55;
/** 背景音乐（留声机）：壁纸启动就放 / 点留声机才放 */
export type BgmMode = 'auto' | 'click';
/** 留声机歌单：我的歌 + 内置唱片 / 只放我的歌 / 只放内置唱片（「我的歌」= personal.js 的 records） */
export type PlaylistMode = 'all' | 'mine' | 'builtin';

export interface SettingsState {
  treeMode: TreeMode;
  dayMode: DayMode;
  /** 0..1，0 = 只剩余烬 */
  fireLevel: number;
  aurora: boolean;
  auroraPalette: number;
  snow: boolean;
  dust: boolean;
  /** 壁炉台小黑板上写日期 + 倒计时（关掉只画一棵小树） */
  chalkboard: boolean;
  parallax: boolean;
  /** 鼠标拖尾「暖金星尘」 */
  cursorTrail: boolean;
  /** 树灯跟着电脑里正在放的音乐轻轻律动（Wallpaper Engine 音频采样） */
  audioReact: boolean;
  quality: Quality;
  /** 左侧落地灯点亮（点灯切换，记在本机）：亮 = 照亮书架角、左侧不压暗；灭 = 压暗给白色桌面图标字 */
  leftLamp: boolean;
  /** 0..1 总音量 */
  volume: number;
  /** 0..1 音乐（留声机 / 八音盒）音量 */
  musicVolume: number;
  /** 0..1 环境声（炉火噼啪 + 窗外风雪）音量，0 = 关 */
  ambience: number;
  /** 背景音乐：启动就放 / 点留声机才放 */
  bgm: BgmMode;
  playlist: PlaylistMode;
  /** 交互音效 */
  sound: boolean;
  /** 无人操作多少分钟后声音淡出（让电脑能按时睡眠）；0 = 不自动停 */
  soundIdle: number;

  // —— 属性栏里的“零代码定制”（空值 = 沿用 personal.js 里的内容） ——
  /** 属性栏的一个自定义倒计时：标题，如「距她的生日」 */
  countdownLabel: string;
  /** 倒计时日期，「月-日」，如 12-25 */
  countdownDate: string;
  /** 倒计时当天显示的祝福 */
  countdownToday: string;
  /** 落款 */
  signature: string;
  /** 属性栏「照片文件夹」里的图片（完整路径，已按文件名排序）；空 = 用 personal.js 的照片 */
  photoFiles: readonly (string | { name: string; src: string })[];
}

export const DEFAULT_SETTINGS: SettingsState = {
  treeMode: 'warm',
  dayMode: 'follow',
  fireLevel: 0.7,
  aurora: true,
  auroraPalette: 0,
  snow: true,
  dust: true,
  chalkboard: true,
  parallax: true,
  cursorTrail: true,
  audioReact: true,
  quality: 'auto',
  leftLamp: false,
  volume: 0.5,
  musicVolume: 0.6,
  ambience: 0.6,
  bgm: 'auto',
  playlist: 'all',
  sound: true,
  soundIdle: 30,
  countdownLabel: '',
  countdownDate: '',
  countdownToday: '',
  signature: '',
  photoFiles: [],
};

type Listener<K extends keyof SettingsState> = (value: SettingsState[K], prev: SettingsState[K]) => void;

class SettingsStore {
  private state: SettingsState = { ...DEFAULT_SETTINGS };
  private listeners = new Map<keyof SettingsState, Set<Listener<never>>>();

  get<K extends keyof SettingsState>(key: K): SettingsState[K] {
    return this.state[key];
  }

  set<K extends keyof SettingsState>(key: K, value: SettingsState[K]): void {
    const prev = this.state[key];
    if (Object.is(prev, value)) return;
    this.state[key] = value;
    const set = this.listeners.get(key);
    if (set) for (const fn of set) (fn as Listener<K>)(value, prev);
  }

  /** 订阅并立即以当前值回调一次，返回取消订阅函数 */
  watch<K extends keyof SettingsState>(key: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(fn as Listener<never>);
    fn(this.state[key], this.state[key]);
    return () => set!.delete(fn as Listener<never>);
  }
}

export const settings = new SettingsStore();
