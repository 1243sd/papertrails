/**
 * 音乐律动：Wallpaper Engine 每秒约 30 次把电脑正在放的声音的频谱送给壁纸
 * （注册在 audio/systemAudio.ts，那里是唯一的入口；project.json 要 supportsaudioprocessing: true），
 * 这里取低频能量，平滑成 0..1 的「律动」值；树灯每帧读它，跟着节拍轻轻亮一下。
 *
 * - 只在 Wallpaper Engine 里有（普通浏览器没有这个接口，值恒为 0）
 * - 属性栏「树灯跟着音乐律动」关掉、或半秒没收到数据（没在放歌 / 壁纸暂停）→ 慢慢回到 0
 * - 起音快、落下慢（像灯被音乐「推」亮再慢慢暗回去），幅度刻意很小，不会变成蹦迪灯
 * - 不升帧、不新建对象
 */
import { systemAudio } from '../audio/systemAudio';
import { audio } from '../audio/AudioEngine';
import { settings } from './settings';

let value = 0;
/** 自动化验收用的模拟值（< 0 = 不模拟） */
let fake = -1;
let fakeAt = 0;

/** 每帧调用一次：返回平滑后的律动值 0..1 */
export function stepAudioLevel(dt: number): number {
  const faking = fake >= 0 && performance.now() - fakeAt < 500;
  const raw = faking ? fake : systemAudio.spectrumLive ? systemAudio.bass : audio.musicBass;
  const live = settings.get('audioReact');
  const target = live ? Math.min(1, Math.max(0, (raw - 0.04) / 0.45)) : 0;
  const rate = target > value ? 14 : 2.6;
  value += (target - value) * (1 - Math.exp(-dt * rate));
  return value;
}

/** 自动化验收用：模拟一帧频谱 */
export function debugFeedAudio(level: number): void {
  fake = level;
  fakeAt = performance.now();
}
