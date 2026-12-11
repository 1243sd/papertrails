/**
 * 动态变频渲染循环（全工程唯一的 rAF 循环）。
 *
 * 目标帧率 = min(WE 属性栏 fps 上限, 有动画 ? 60 : 30)
 *   - 静置观赏：30 FPS，让显卡保持低温低转速
 *   - 动画期间：调用 acquireBoost() 拿到一个释放函数，所有持有者都释放后自动回落 30
 *   - boostFor(ms)：短动画的便捷写法
 *   - setPaused(true)：彻底停掉 rAF（不是空转跳帧），恢复时重置时钟，避免动画跳变
 */

export type FrameCallback = (dt: number, elapsed: number) => void;

export class FrameScheduler {
  idleFps = 30;
  activeFps = 60;

  private capFps = 60;
  private boostTokens = 0;
  private boostUntil = 0;
  private paused = false;
  private hidden = false;
  private rafId = 0;
  private lastFrame = 0;
  private elapsed = 0;
  private running = false;
  private callback: FrameCallback | null = null;

  /** 最近 1 秒实际渲染的帧数（供 ?stats 面板） */
  measuredFps = 0;
  /** 累计渲染帧数（调试 / 自动化验收用） */
  totalFrames = 0;
  private frameCount = 0;
  private fpsWindowStart = 0;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      this.syncRunning();
    });
  }

  start(cb: FrameCallback): void {
    this.callback = cb;
    this.running = false;
    this.syncRunning();
  }

  /** Wallpaper Engine applyGeneralProperties.fps */
  setFpsCap(fps: number): void {
    this.capFps = Math.max(1, Math.min(240, Math.round(fps)));
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncRunning();
  }

  get isPaused(): boolean {
    return this.paused || this.hidden;
  }

  acquireBoost(): () => void {
    this.boostTokens++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.boostTokens = Math.max(0, this.boostTokens - 1);
    };
  }

  boostFor(ms: number): void {
    this.boostUntil = Math.max(this.boostUntil, performance.now() + ms);
  }

  get targetFps(): number {
    const boosted = this.boostTokens > 0 || performance.now() < this.boostUntil;
    return Math.min(this.capFps, boosted ? this.activeFps : this.idleFps);
  }

  /** 暂停状态（WE setPaused 或页面隐藏）变化时回调：音频跟着挂起 / 恢复，与渲染同一个来源 */
  onPauseChange: ((paused: boolean) => void) | null = null;
  private lastPaused = false;

  private syncRunning(): void {
    const paused = this.paused || this.hidden;
    if (paused !== this.lastPaused) {
      this.lastPaused = paused;
      this.onPauseChange?.(paused);
    }
    const shouldRun = !!this.callback && !this.paused && !this.hidden;
    if (shouldRun && !this.running) {
      this.running = true;
      this.lastFrame = 0;
      this.rafId = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.running) {
      this.running = false;
      cancelAnimationFrame(this.rafId);
    }
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    if (this.lastFrame === 0) {
      // 首帧 / 恢复后的首帧：只对齐时钟，不推进动画
      this.lastFrame = now;
      this.fpsWindowStart = now;
      this.callback!(0, this.elapsed);
      return;
    }

    const interval = 1000 / this.targetFps;
    const delta = now - this.lastFrame;
    // 2ms 容差：避免 60Hz 屏上 30fps 目标因时间抖动掉成 20fps
    if (delta < interval - 2) return;

    // 对齐到间隔网格，长期平均帧率稳定。
    // 注意：容差内提前到达（delta 略小于 interval）时不能取模，否则 lastFrame 会被拉回上一帧之前，
    // 导致下一次 rAF 立刻又渲染（实测 30 目标跑出 42fps）。
    this.lastFrame = delta >= interval ? now - (delta % interval) : now;
    const dt = Math.min(delta / 1000, 0.1);
    this.elapsed += dt;
    this.callback!(dt, this.elapsed);

    this.frameCount++;
    this.totalFrames++;
    if (now - this.fpsWindowStart >= 1000) {
      this.measuredFps = (this.frameCount * 1000) / (now - this.fpsWindowStart);
      this.frameCount = 0;
      this.fpsWindowStart = now;
    }
  };
}
