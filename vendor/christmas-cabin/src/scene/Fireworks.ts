/**
 * 窗外烟花：元旦和春节零点前后（浓度由 app/calendar.fireworksLevel 决定：跨年夜 21 点起零星几朵，零点最密，凌晨 1 点前散去）。
 *   - 放在窗外天空背景板前面一点：只从拱形窗里看得见（墙挡住其余部分），远远的、小小的，不抢屋里的戏
 *   - 颜色偏旧照片的暖调：暖金、玫瑰红、淡松绿、银白，不用饱和的霓虹色
 *   - 烟花放着的时候点窗户，会多放一朵
 * 开销：8 朵 × 72 颗的环形对象池，启动时一次分配；每朵烟花只改写自己的 72 个槽位；
 * 轨迹（带空气阻力的散开 + 下坠 + 尾段闪烁）全在顶点着色器里算。没有烟花时整个 Points 不画。
 */
import * as THREE from 'three';
import { fireworksLevel, onMinute } from '../app/calendar';
import { shared } from '../shaders/common';
import { SKY, WINDOW } from '../config/layout';
import { markDynamic } from './mergeStatic';

const SHELLS = 8;
const PER = 72;
const N = SHELLS * PER;

/** 调色板的颜色数（暖金 / 玫瑰红 / 淡松绿 / 银白 / 琥珀，颜色本身写在着色器 palette() 里） */
const COLORS = 5;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
attribute vec4 aDir;   // xyz 方向，w 速度
attribute vec4 aInfo;  // x 出生时间，y 颜色，z 大小，w 是否为爆心闪光
varying vec3 vColor;
varying float vAlpha;
vec3 palette(float k) {
  vec3 c = vec3(1.0, 0.56, 0.2);
  if (k < 3.5) c = vec3(0.92, 0.9, 1.0);
  if (k < 2.5) c = vec3(0.55, 0.95, 0.7);
  if (k < 1.5) c = vec3(1.0, 0.42, 0.4);
  if (k < 0.5) c = vec3(1.0, 0.74, 0.36);
  return c;
}
void main() {
  float t = uTime - aInfo.x;
  float flash = aInfo.w;
  float life = mix(1.9, 0.22, flash);
  float alive = step(0.0, t) * step(t, life);
  // 带阻力的散开：位移 = v (1 - e^{-kt}) / k；再加重力
  float k = 2.4;
  vec3 p = position + aDir.xyz * aDir.w * (1.0 - exp(-k * t)) / k;
  p.y -= 0.09 * t * t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = alive > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  float f = clamp(t / life, 0.0, 1.0);
  // 尾段闪烁（像镁粉的噼啪闪）
  float tw = 0.65 + 0.35 * sin(uTime * 40.0 + aDir.x * 91.0 + aDir.y * 37.0);
  vAlpha = alive * mix(pow(1.0 - f, 1.6) * mix(1.0, tw, smoothstep(0.45, 0.8, f)), (1.0 - f) * (1.0 - f) * 0.5, flash);
  vColor = mix(palette(aInfo.y), vec3(1.0, 0.9, 0.75), 0.25 * (1.0 - f) + 0.6 * flash);
  gl_PointSize = aInfo.z * mix(1.0, 2.0, flash) * uPointScale / -mv.z;
}`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  // 实心小亮点 + 很窄的一圈光晕（太软会像失焦的光斑，不像火花）
  float a = (exp(-r * r * 14.0) + 0.25 * exp(-r * r * 4.0)) * vAlpha;
  gl_FragColor = vec4(vColor * a * 3.8, 1.0);
}`;

export class Fireworks {
  readonly points: THREE.Points;
  private readonly center = new Float32Array(N * 3);
  private readonly dir = new Float32Array(N * 4);
  private readonly info = new Float32Array(N * 4);
  private readonly attrs: THREE.BufferAttribute[];
  private shell = 0;
  private level = 0;
  private wait = 0;
  private lastBurstAt = -1e4;
  /** 爆点范围（世界坐标）：从全景镜头穿过拱形窗看到的那一块天空 */
  private readonly box = {
    x0: WINDOW.x + 0.55,
    x1: WINDOW.x + 1.75,
    y0: 2.35,
    y1: 3.25,
    z: SKY.center.z + 0.45,
  };

  constructor() {
    for (let i = 0; i < N; i++) this.info[i * 4] = -1e4;
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(this.center, 3).setUsage(THREE.DynamicDrawUsage);
    const dir = new THREE.BufferAttribute(this.dir, 4).setUsage(THREE.DynamicDrawUsage);
    const info = new THREE.BufferAttribute(this.info, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pos);
    g.setAttribute('aDir', dir);
    g.setAttribute('aInfo', info);
    this.attrs = [pos, dir, info];
    this.points = markDynamic(
      new THREE.Points(
        g,
        new THREE.ShaderMaterial({
          uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale },
          vertexShader: VERT,
          fragmentShader: FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.points.name = 'fireworks';
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.points.visible = false;
    onMinute((at) => (this.level = fireworksLevel(at)));
  }

  /** 正在放烟花（点窗户时多放一朵） */
  get active(): boolean {
    return this.level > 0;
  }

  /** 放一朵：选一个爆点、一种颜色，写入下一组 72 个槽位 */
  launch(): void {
    const t = shared.uTime.value;
    const b = this.box;
    const cx = b.x0 + Math.random() * (b.x1 - b.x0);
    const cy = b.y0 + Math.random() * (b.y1 - b.y0);
    const color = Math.floor(Math.random() * COLORS);
    const speed = 1.0 + Math.random() * 0.4;
    const size = 0.05 + Math.random() * 0.018;
    const base = this.shell * PER;
    this.shell = (this.shell + 1) % SHELLS;
    for (let j = 0; j < PER; j++) {
      const i = base + j;
      this.center[i * 3] = cx;
      this.center[i * 3 + 1] = cy;
      this.center[i * 3 + 2] = b.z;
      // 球面上均匀分布的方向（斐波那契球），每颗速度略有不同
      const u = (j + 0.5) / PER;
      const phi = Math.acos(1 - 2 * u);
      const th = j * 2.39996 + color;
      const v = j === 0 ? 0 : speed * (0.85 + Math.random() * 0.3);
      this.dir[i * 4] = Math.sin(phi) * Math.cos(th);
      this.dir[i * 4 + 1] = Math.cos(phi);
      // 深度方向压扁：从屋里看过去是一个平面上的圆，不会有颗粒「扎」进墙里
      this.dir[i * 4 + 2] = Math.sin(phi) * Math.sin(th) * 0.4;
      this.dir[i * 4 + 3] = v;
      this.info[i * 4] = t + Math.random() * 0.03;
      this.info[i * 4 + 1] = color;
      this.info[i * 4 + 2] = size;
      this.info[i * 4 + 3] = j === 0 ? 1 : 0;
    }
    for (const a of this.attrs) a.needsUpdate = true;
    this.lastBurstAt = t;
    this.points.visible = true;
  }

  update(dt: number): void {
    const t = shared.uTime.value;
    if (this.level > 0) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.launch();
        // 平均间隔：零点 ~1.1 秒一朵，零星时 ~8 秒一朵；偶尔连发两朵
        const mean = 1.1 / Math.max(0.12, this.level);
        this.wait = Math.random() < 0.2 ? 0.25 : mean * (0.5 + Math.random());
      }
    }
    // 最后一朵烧完就不画了
    if (this.points.visible && t - this.lastBurstAt > 2.2 && this.level <= 0) this.points.visible = false;
  }
}
