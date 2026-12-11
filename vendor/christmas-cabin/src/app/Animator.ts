/**
 * 全工程唯一的补间动画器（由 FrameScheduler 的帧循环驱动，不另开计时器）。
 * 每个运行中的补间都持有一个“升帧令牌”：有动画时自动 60 FPS，全部结束后自动回落 30 FPS。
 * 补间对象只在用户点击时创建（不在帧循环里 new），结束后由 GC 回收。
 */
import type { FrameScheduler } from './FrameScheduler';

export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number) => t * t * t,
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => {
    const c1 = 1.5;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
} satisfies Record<string, Ease>;

export interface TweenOptions {
  duration: number;
  delay?: number;
  ease?: Ease;
  /** k = 缓动后的进度 0..1，t = 线性进度 */
  onUpdate: (k: number, t: number) => void;
  onComplete?: () => void;
}

export class Tween {
  private elapsed = 0;
  done = false;

  constructor(
    private readonly o: TweenOptions,
    private readonly release: () => void,
  ) {}

  /** 返回 true 表示已结束 */
  step(dt: number): boolean {
    if (this.done) return true;
    this.elapsed += dt;
    const local = this.elapsed - (this.o.delay ?? 0);
    if (local < 0) return false;
    const t = Math.min(1, local / Math.max(1e-4, this.o.duration));
    this.o.onUpdate((this.o.ease ?? ease.inOutCubic)(t), t);
    if (t >= 1) {
      this.finish();
      this.o.onComplete?.();
      return true;
    }
    return false;
  }

  /** 中途取消：不触发 onComplete */
  cancel(): void {
    this.finish();
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.release();
  }
}

class AnimatorImpl {
  private scheduler: FrameScheduler | null = null;
  private tweens: Tween[] = [];

  bind(scheduler: FrameScheduler): void {
    this.scheduler = scheduler;
  }

  tween(o: TweenOptions): Tween {
    const release = this.scheduler ? this.scheduler.acquireBoost() : () => {};
    const tw = new Tween(o, release);
    this.tweens.push(tw);
    return tw;
  }

  /** 持续性动画（转动中的旋转木马等）期间保持 60 FPS，返回释放函数 */
  hold(): () => void {
    return this.scheduler ? this.scheduler.acquireBoost() : () => {};
  }

  /** 短暂升帧（粒子爆发等无需逐帧回调的效果） */
  boostFor(ms: number): void {
    this.scheduler?.boostFor(ms);
  }

  update(dt: number): void {
    // 倒序遍历：回调里新建的补间会追加在末尾，本帧不执行，下一帧开始
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      if (this.tweens[i].step(dt)) this.tweens.splice(i, 1);
    }
  }

  get active(): number {
    return this.tweens.length;
  }
}

export const animator = new AnimatorImpl();
