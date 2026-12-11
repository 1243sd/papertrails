/**
 * 电脑上「别的程序在出声」的检测（唯一来源）。壁纸只是壁纸：别人在放歌、放视频、开会、打游戏时，壁纸的声音一律让路。
 *
 * Wallpaper Engine 给网页壁纸两路信息，这里是全工程唯一注册它们的地方（WE 每种监听只保留一个回调）：
 *   1. 媒体集成（wallpaperRegisterMediaPlaybackListener）：Windows 全局媒体会话的播放状态——网易云 / QQ 音乐 / Spotify、
 *      浏览器里的 B 站 / YouTube 视频等会报「正在播放 / 暂停 / 停止」。准，但要 WE 设置里开着「媒体集成」，且不是所有程序都报。
 *   2. 系统声音频谱（wallpaperRegisterAudioListener，约 30 次/秒，128 个频段）：电脑正在输出的声音。
 *      壁纸自己出声时频谱里可能混着自己的声音，分不清是谁的——所以只在壁纸自己完全静音时才拿它判断
 *      （启动前、闲置醒来前、让路期间等别人停下）。
 *
 * 规则：
 *   - 让路：媒体会话在播放，或者壁纸静音时频谱里持续有声音（累计 0.6 秒以上，一声提示音不算）
 *   - 恢复：别的声音停下后连续安静 8 秒（歌与歌之间的空档、视频里短暂的安静不会让壁纸插进来），再由 AudioEngine 慢慢淡入
 *   - 开口前先听：壁纸从完全静音要开始出声时（启动、闲置醒来、切回桌面），先安静地听约 1 秒（30 帧频谱），有别的声音就不开口
 *   - 自己的回声保护：如果「媒体在播放」总是在壁纸自己刚开始出声时出现（宿主把壁纸自己的声音也报成了媒体会话），
 *     出现两次后就不再信媒体这一路，只用频谱，免得壁纸被自己吓得一开一关
 *   - 普通浏览器里两路都没有：不让路，开口前只等 1.5 秒确认收不到频谱
 */

type AudioListener = (data: number[]) => void;
interface MediaPlaybackEvent {
  state: number;
}
interface MediaStatusEvent {
  enabled: boolean;
}
declare global {
  interface Window {
    wallpaperRegisterAudioListener?: (cb: AudioListener) => void;
    wallpaperRegisterMediaPlaybackListener?: (cb: (e: MediaPlaybackEvent) => void) => void;
    wallpaperRegisterMediaStatusListener?: (cb: (e: MediaStatusEvent) => void) => void;
    wallpaperMediaIntegration?: { PLAYBACK_PLAYING?: number; PLAYBACK_PAUSED?: number; PLAYBACK_STOPPED?: number };
  }
}

/** 频谱里任何一个频段超过它就算「有声音」（WE 安静时送的是 0） */
const LOUD = 0.035;
/** 壁纸静音后频谱多久才算干净（WE 的频谱比实际声音晚一点） */
const SETTLE_MS = 600;
/** 别人的声音持续多久才让路（秒，泄漏累加） */
const TRIGGER_S = 0.6;
/** 别人停下后安静多久才恢复 */
export const RESUME_QUIET_MS = 8000;
/** 从静音开口前要先听到多少帧安静的频谱（约 30 帧/秒 → 1 秒） */
const LISTEN_SAMPLES = 30;
/** 多久没收到频谱，树灯律动就当作没有这一路 */
const STALE_MS = 1500;
/**
 * AudioEngine 正常走了这么多次检查（每次 100 ms）都没收到一帧频谱，才当作「没有频谱这一路 / 电脑没在出声」。
 * 用检查次数而不是时钟：启动时主线程忙着搭场景、几秒收不到回调，不能误当成没有频谱
 */
const ABSENT_TICKS = 15;
/** 「媒体在播放」紧跟着壁纸自己开口出现，在这个时间内算可疑的回声 */
const ECHO_MS = 1500;

const now = (): number => performance.now();

/* —— 频谱 —— */
let bass = 0;
let peak = 0;
let spectrumAt = -Infinity;
let loudAcc = 0;
/** 壁纸静音以来连续收到的安静频谱帧数 */
let quietRun = 0;
/** 上一帧频谱以来 AudioEngine 检查了几次 */
let ticksSinceSpectrum = 0;

/* —— 媒体会话 —— */
const PLAYING = (): number => window.wallpaperMediaIntegration?.PLAYBACK_PLAYING ?? 1;
let mediaEnabled = true;
let mediaPlaying = false;
let mediaUntrusted = false;
let echoCount = 0;

/* —— 壁纸自己 —— */
/** AudioEngine 提供：壁纸此刻是否一点声音都没有（媒体事件随时会来，要实时问） */
let selfProbe: (() => boolean) | null = null;
let selfSilent = true;
let selfSilentSince = now();
let selfStartAt = -Infinity;

/** 最近一次确认「别人在出声」的时间 */
let otherAt = -Infinity;

function onSpectrum(data: number[]): void {
  const t = now();
  const dt = Math.min(0.2, (t - spectrumAt) / 1000);
  spectrumAt = t;
  ticksSinceSpectrum = 0;
  // 128 个数：左声道 64 个频段 + 右声道 64 个，从低到高
  let b = 0;
  for (let i = 0; i < 6; i++) b += (data[i] || 0) + (data[64 + i] || 0);
  bass = b / 12;
  let p = 0;
  for (let i = 0; i < 128; i++) p = Math.max(p, data[i] || 0);
  peak = p;
  judgeSpectrum(t, dt);
}

function judgeSpectrum(t: number, dt: number): void {
  if (!clean(t)) {
    loudAcc = 0;
    quietRun = 0;
    return;
  }
  const loud = peak > LOUD;
  quietRun = loud ? 0 : quietRun + 1;
  loudAcc = Math.max(0, Math.min(1.5, loudAcc + (loud ? dt : -dt * 0.5)));
  // 已经在让路：任何一下声音都把「安静计时」清零；还没让路：要持续一阵才算
  if (loud && (yielding(t) || loudAcc > TRIGGER_S)) otherAt = t;
}

if (typeof window.wallpaperRegisterAudioListener === 'function') window.wallpaperRegisterAudioListener(onSpectrum);
if (typeof window.wallpaperRegisterMediaStatusListener === 'function')
  window.wallpaperRegisterMediaStatusListener((e) => {
    mediaEnabled = !!e.enabled;
    if (!mediaEnabled) mediaPlaying = false;
  });
if (typeof window.wallpaperRegisterMediaPlaybackListener === 'function')
  window.wallpaperRegisterMediaPlaybackListener((e) => onMedia(e.state === PLAYING()));

function onMedia(playing: boolean): void {
  const t = now();
  // 壁纸刚开口（还没来得及汇报的也算）紧接着就来了「正在播放」：可疑的回声
  const silentNow = selfProbe ? selfProbe() : selfSilent;
  if (playing && !mediaPlaying && !silentNow && (selfSilent || t - selfStartAt < ECHO_MS)) {
    echoCount++;
    if (echoCount >= 2 && !mediaUntrusted) {
      mediaUntrusted = true;
      console.warn('[声音让路] 媒体会话的「正在播放」总跟着壁纸自己出声出现，像是壁纸自己的声音，之后只用系统频谱判断');
    }
  }
  mediaPlaying = playing;
  if (playing && !mediaUntrusted && mediaEnabled) otherAt = t;
}

const hasSpectrum = (t: number): boolean => t - spectrumAt < STALE_MS;
const clean = (t: number): boolean => selfSilent && t - selfSilentSince > SETTLE_MS;
const mediaOther = (): boolean => mediaPlaying && mediaEnabled && !mediaUntrusted;

function yielding(t: number): boolean {
  if (mediaOther()) otherAt = t;
  return t - otherAt < RESUME_QUIET_MS;
}

export const systemAudio = {
  /** 低频能量（树灯律动用），频谱这一路断了返回 0 */
  get bass(): number {
    return hasSpectrum(now()) ? bass : 0;
  },
  get spectrumLive(): boolean {
    return hasSpectrum(now());
  },

  /** AudioEngine 每次检查时告诉这里：壁纸自己此刻有没有任何声音在放 */
  reportSelf(silent: boolean): void {
    ticksSinceSpectrum++;
    if (silent === selfSilent) return;
    const t = now();
    selfSilent = silent;
    if (silent) selfSilentSince = t;
    else selfStartAt = t;
  },

  /** 现在该让路吗（别人在出声，或者别人刚停还没安静够 8 秒） */
  shouldYield(): boolean {
    return yielding(now());
  },

  /**
   * 壁纸从完全静音开口之前：先安静地听一会儿。
   * 有频谱：壁纸静音、频谱干净的时间够 LISTEN_MS 且这期间没人出声；没有频谱：启动后等 STALE_MS 确认真的没有这一路
   */
  mayStart(): boolean {
    const t = now();
    if (yielding(t)) return false;
    // 一直收不到频谱（普通浏览器 / WE 安静时不送）：没人出声，可以开口
    if (ticksSinceSpectrum >= ABSENT_TICKS) return true;
    return clean(t) && quietRun >= LISTEN_SAMPLES;
  },

  /** AudioEngine 启动时绑定：实时查询壁纸自己是否完全静音 */
  bindSelf(probe: () => boolean): void {
    selfProbe = probe;
  },

  get debug(): Record<string, unknown> {
    const t = now();
    return {
      spectrum: hasSpectrum(t),
      peak: +peak.toFixed(3),
      mediaEnabled,
      mediaPlaying,
      mediaUntrusted,
      selfSilent,
      yielding: yielding(t),
      quietFor: Number.isFinite(otherAt) ? Math.round(t - otherAt) : null,
    };
  },

  /** 自动化验收用：模拟一帧频谱（level 填进所有频段） */
  debugSpectrum(level: number): void {
    const data = new Array<number>(128).fill(level);
    onSpectrum(data);
  },
  /** 自动化验收用：模拟媒体会话播放 / 暂停 */
  debugMedia(playing: boolean): void {
    onMedia(playing);
  },
};
