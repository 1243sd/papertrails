/** ?stats 调试面板：实际帧率、目标帧率、绘制调用、三角形、DPR 与内部分辨率、每帧 CPU 耗时。 */
import { Vector2 } from 'three';
import type { FrameScheduler } from '../app/FrameScheduler';
import type { RenderPipeline } from '../app/RenderPipeline';

const TMP = new Vector2();

export class Stats {
  private el: HTMLDivElement;
  private last = 0;
  private cpu = 0;
  private n = 0;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'stats';
    container.appendChild(this.el);
  }

  frame(s: FrameScheduler, p: RenderPipeline, cpuMs: number): void {
    this.cpu += cpuMs;
    this.n++;
    const now = performance.now();
    if (now - this.last < 1000) return;
    this.last = now;
    const info = p.renderer.info;
    const r = p.renderer.getDrawingBufferSize(TMP);
    this.el.textContent =
      `FPS ${s.measuredFps.toFixed(1)} / 目标 ${s.targetFps}` +
      ` · 绘制 ${info.render.calls} · 三角 ${(info.render.triangles / 1000).toFixed(0)}k` +
      ` · 画质 ${p.tier} · DPR ${p.pixelRatio.toFixed(2)} · ${r.x}×${r.y}` +
      ` · CPU ${(this.cpu / this.n).toFixed(2)}ms`;
    this.cpu = 0;
    this.n = 0;
  }
}
