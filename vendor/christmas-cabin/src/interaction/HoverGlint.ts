/**
 * 无字的悬停反馈（替代默认关闭的文字提示）：
 * 指针在一个可交互物体上“停住”（不是划过）约 0.7 秒，停留点轻轻升起两三颗很小的金色星光，1.7 秒后自己消失。
 *   - 日常划过桌面不会触发：指针一动（超过 10px）就重新计时
 *   - 同一个物体在指针离开之前只闪一次，不会反复冒
 *   - 用全场景共用的粒子池，不升帧、不新建任何对象
 * 睡猫另有自己的反馈（悬停时耳朵抖一下），也是无字的。
 */
import * as THREE from 'three';
import { particles } from '../effects/Particles';
import type { Interactive } from './Interaction';

const DWELL = 0.7;
const STILL_PX = 10;
const UP = new THREE.Vector3(0, 1, 0);

export class HoverGlint {
  private item: Interactive | null = null;
  private wait = 0;
  private fired = false;
  private anchor = { x: 0, y: 0 };
  private pointer = { x: 0, y: 0 };

  constructor() {
    window.addEventListener('pointermove', (e) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
    });
  }

  update(item: Interactive | null, point: THREE.Vector3, dt: number): void {
    if (item !== this.item) {
      this.item = item;
      this.fired = false;
      this.restart();
    }
    if (!item || this.fired) return;
    if (Math.hypot(this.pointer.x - this.anchor.x, this.pointer.y - this.anchor.y) > STILL_PX) {
      this.restart();
      return;
    }
    this.wait += dt;
    if (this.wait < DWELL) return;
    this.fired = true;
    particles().burst(point, { count: 3, mix: [0, 1, 0], dir: UP, spread: 0.7, speed: [0.03, 0.08], jitter: 0.02, size: 0.25, boost: false });
  }

  private restart(): void {
    this.wait = 0;
    this.anchor.x = this.pointer.x;
    this.anchor.y = this.pointer.y;
  }
}
