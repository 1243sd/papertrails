/**
 * Wallpaper Engine 属性栏桥接。
 * 必须在脚本最早期注册 window.wallpaperPropertyListener，WE 加载完页面后会立即回调。
 * 先到的系统事件（fps / paused）缓存起来，等 FrameScheduler 创建后再应用。
 * 属性 key 与 public/project.json 一一对应。
 */
import { settings, type DayMode, type Quality, type TreeMode } from './settings';
import { applyHostLanguage, applyLanguagePref } from './i18n';

interface WEProp {
  value: unknown;
}
type WEProps = Record<string, WEProp | undefined>;

interface WallpaperPropertyListener {
  applyUserProperties?: (props: WEProps) => void;
  /** 目录属性（fetchall 模式）：文件夹里新增 / 修改的文件（完整路径） */
  userDirectoryFilesAddedOrChanged?: (propertyName: string, changedFiles: string[]) => void;
  userDirectoryFilesRemoved?: (propertyName: string, removedFiles: string[]) => void;
  applyGeneralProperties?: (props: { fps?: number; language?: string }) => void;
  setPaused?: (paused: boolean) => void;
}

declare global {
  interface Window {
    wallpaperPropertyListener?: WallpaperPropertyListener;
  }
}

interface SystemSink {
  setFpsCap(fps: number): void;
  setPaused(paused: boolean): void;
}

let sink: SystemSink | null = null;
let pendingFps: number | null = null;
let pendingPaused: boolean | null = null;

export const isWallpaperEngine = (): boolean => /wallpaper\s*engine/i.test(navigator.userAgent) || pendingFps !== null;

const num = (p: WEProp | undefined): number | undefined => (p && typeof p.value === 'number' ? p.value : undefined);
const bool = (p: WEProp | undefined): boolean | undefined => (p && typeof p.value === 'boolean' ? p.value : undefined);
const str = (p: WEProp | undefined): string | undefined => (p && p.value != null ? String(p.value) : undefined);

export function applyUserProperties(p: WEProps): void {
  const treeMode = str(p.treemode);
  if (treeMode === 'warm' || treeMode === 'vintage' || treeMode === 'breathe') settings.set('treeMode', treeMode as TreeMode);

  const dayMode = str(p.daymode);
  if (dayMode === 'follow' || dayMode === 'night' || dayMode === 'day' || dayMode === 'dusk') settings.set('dayMode', dayMode as DayMode);

  const fire = num(p.firelevel);
  if (fire !== undefined) settings.set('fireLevel', Math.max(0, Math.min(1, fire / 100)));

  const aurora = bool(p.aurora);
  if (aurora !== undefined) settings.set('aurora', aurora);

  const snow = bool(p.snow);
  if (snow !== undefined) settings.set('snow', snow);

  const dust = bool(p.dust);
  if (dust !== undefined) settings.set('dust', dust);

  const board = bool(p.chalkboard);
  if (board !== undefined) settings.set('chalkboard', board);


  const parallax = bool(p.parallax);
  if (parallax !== undefined) settings.set('parallax', parallax);

  const lang = str(p.language);
  if (lang === 'auto' || lang === 'zh' || lang === 'en') applyLanguagePref(lang);
  const react = bool(p.audioreact);
  if (react !== undefined) settings.set('audioReact', react);
  const trail = bool(p.cursortrail);
  if (trail !== undefined) settings.set('cursorTrail', trail);

  const quality = str(p.quality);
  if (quality === 'auto' || quality === 'high' || quality === 'medium' || quality === 'low') settings.set('quality', quality as Quality);

  // —— 声音 ——（左侧压暗不在属性栏：点画面里的落地灯切换）
  const pct = (v: number) => Math.max(0, Math.min(1, v / 100));
  const volume = num(p.volume);
  if (volume !== undefined) settings.set('volume', pct(volume));
  const musicVolume = num(p.musicvolume);
  if (musicVolume !== undefined) settings.set('musicVolume', pct(musicVolume));
  const ambience = num(p.ambience);
  if (ambience !== undefined) settings.set('ambience', pct(ambience));
  const bgm = str(p.bgm);
  if (bgm === 'auto' || bgm === 'click') settings.set('bgm', bgm);
  const playlist = str(p.playlist);
  if (playlist === 'all' || playlist === 'mine' || playlist === 'builtin') settings.set('playlist', playlist);
  const sound = bool(p.sound);
  if (sound !== undefined) settings.set('sound', sound);
  const idle = str(p.soundidle);
  if (idle !== undefined && /^\d+$/.test(idle)) settings.set('soundIdle', Number(idle));

  // —— 零代码定制（「自定义内容」勾选框只控制属性栏里这几项的显示，本身不影响画面）——
  // 倒计时三项 = 一个自定义的日子，和内置节日一起参与黑板倒计时（见 app/calendar.ts）
  // 关掉「自定义内容」时 WE 只是隐藏这些输入框，值仍会传过来：属性栏里填过的内容照样生效，清空才会回到 personal.js
  const cdLabel = str(p.cdlabel);
  if (cdLabel !== undefined) settings.set('countdownLabel', cdLabel);
  const cdDate = str(p.cddate);
  if (cdDate !== undefined) settings.set('countdownDate', cdDate);
  const cdToday = str(p.cdtoday);
  if (cdToday !== undefined) settings.set('countdownToday', cdToday);
  const signature = str(p.signature);
  if (signature !== undefined) settings.set('signature', signature);

  const dir = str(p.photodir);
  if (dir !== undefined && dir !== photoDir) {
    // 换了文件夹 / 清空：旧文件夹的照片立即作废，新文件夹的文件随后由 userDirectoryFilesAddedOrChanged 送来
    photoDir = dir;
    photoSet.clear();
    publishPhotos();
  }
}

/* —— 照片文件夹（directory 属性，fetchall 模式）—— */
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
const photoSet = new Set<string>();
let photoDir = '';
const norm = (f: string) => f.replace(/\\/g, '/').replace(/^file:\/+/i, '').toLowerCase();
const baseName = (f: string) => f.split(/[\\/]/).pop() ?? f;

function publishPhotos(): void {
  const prefix = norm(photoDir);
  const list = [...photoSet]
    .filter((f) => IMAGE_EXT.test(f) && (!prefix || norm(f).startsWith(prefix)))
    .sort((a, b) => baseName(a).localeCompare(baseName(b), 'zh-CN', { numeric: true }));
  if (list.join('|') !== settings.get('photoFiles').join('|')) settings.set('photoFiles', list);
}

const fileList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' && v ? [v] : []);


window.wallpaperPropertyListener = {
  applyUserProperties,
  userDirectoryFilesAddedOrChanged(name, files) {
    if (name !== 'photodir') return;
    for (const f of fileList(files)) photoSet.add(f);
    publishPhotos();
  },
  userDirectoryFilesRemoved(name, files) {
    if (name !== 'photodir') return;
    for (const f of fileList(files)) photoSet.delete(f);
    publishPhotos();
  },
  applyGeneralProperties(props) {
    // 壁纸引擎的界面语言（文档里场景壁纸的通用设置带 language；网页壁纸带不带没有实测，带了就用）
    if (typeof props.language === 'string' && props.language) applyHostLanguage(props.language);
    if (typeof props.fps === 'number' && props.fps > 0) {
      pendingFps = props.fps;
      sink?.setFpsCap(props.fps);
    }
  },
  setPaused(paused) {
    pendingPaused = paused;
    sink?.setPaused(paused);
  },
};

export function connectWallpaperSystem(target: SystemSink): void {
  sink = target;
  if (pendingFps !== null) target.setFpsCap(pendingFps);
  if (pendingPaused !== null) target.setPaused(pendingPaused);
}
