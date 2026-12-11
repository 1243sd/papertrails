/**
 * 「自动」画质：从高画质开始，长时间跑不到目标帧率就降一档（高 → 中 → 低），只降不升。
 *
 * 为什么只降不升：升档后如果又跑不动会再降，来回切换时每次都要重建多重采样缓冲，画面会闪；
 * 壁纸一挂就是一整天，降一次就够了。换了属性栏的画质选项（或重新载入壁纸）会从头再来。
 *
 * 判定：每秒取一次「实际帧率 / 目标帧率」，连续 WINDOW 秒的平均值低于 THRESHOLD 才降档。
 *   - 启动 / 刚换档后 WARMUP 秒内不判（着色器编译、贴图上传会让头几秒掉帧）
 *   - 暂停（WE 切到全屏程序、页面隐藏）期间 rAF 停了，恢复后重新计时，不把暂停算成卡顿
 *   - 目标帧率本身就跟着 WE 的 fps 上限走：用户把上限设成 15，跑满 15 就算达标
 */
import type { FrameScheduler } from './FrameScheduler';
import type { Quality, RenderTier } from './settings';

const WARMUP = 15;
const WINDOW = 10;
const THRESHOLD = 0.8;
const ORDER: RenderTier[] = ['high', 'medium', 'low'];

export class AutoQuality {
  private mode: Quality = 'auto';
  private tier: RenderTier = 'high';
  private since = 0;
  private lastSample = 0;
  private samples: number[] = [];

  constructor(
    private readonly scheduler: FrameScheduler,
    private readonly apply: (tier: RenderTier) => void,
  ) {}

  /** 属性栏的画质选项 */
  setMode(mode: Quality): void {
    this.mode = mode;
    this.setTier(mode === 'auto' ? 'high' : mode);
  }

  get current(): RenderTier {
    return this.tier;
  }

  /** 每个渲染帧调用一次（now = performance.now()） */
  frame(now: number): void {
    if (this.mode !== 'auto' || this.tier === 'low') return;
    // 距上次采样超过 3 秒 = 中间暂停过：重新计时
    if (now - this.lastSample > 3000) {
      this.since = now;
      this.samples.length = 0;
      this.lastSample = now;
      return;
    }
    if (now - this.lastSample < 1000) return;
    this.lastSample = now;
    if (now - this.since < WARMUP * 1000) return;
    this.samples.push(this.scheduler.measuredFps / Math.max(1, this.scheduler.targetFps));
    if (this.samples.length > WINDOW) this.samples.shift();
    if (this.samples.length < WINDOW) return;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    if (avg < THRESHOLD) {
      const next = ORDER[ORDER.indexOf(this.tier) + 1];
      console.info(`[画质] 自动：最近 ${WINDOW} 秒平均只跑到目标帧率的 ${Math.round(avg * 100)}%，${this.tier} → ${next}`);
      this.setTier(next);
    }
  }

  private setTier(tier: RenderTier): void {
    this.tier = tier;
    this.samples.length = 0;
    this.since = this.lastSample = performance.now();
    this.apply(tier);
  }
}
