/**
 * 鼠标拖尾「暖金星尘」：指针划过时身后留下一串很小的金色光尘，像金粉一样轻轻散开、缓缓往下落，一秒多后熄灭。
 *
 * 为什么不是换鼠标指针：Wallpaper Engine 里网页壁纸画在桌面图标层后面，屏幕上的指针是 Windows 自己画的，
 * 网页改 CSS cursor 不会生效；所以「换鼠标」做成场景里跟着指针的光效（属性栏可关）。
 *
 * 开销：
 *   - 64 个点的环形缓冲，启动时一次分配；划动时只改写缓冲里的几个槽位，不新建任何对象
 *   - 全部动画在顶点着色器里按出生时间计算；鼠标不动就不产生新的点，旧的一秒多后自己透明
 *   - 不升帧：拖尾本来就是慢慢飘的光尘，30 帧足够（鼠标移动不应该让显卡升频）
 *   - 屏幕空间绘制（直接给裁剪坐标），和镜头、视差、运镜无关；走后期泛光，带一点点光晕
 */
import * as THREE from 'three';
import { settings } from '../app/settings';
import { shared } from '../shaders/common';
import { markDynamic } from '../scene/mergeStatic';

const N = 64;
/** 指针每划过「屏幕高度 / SPACING_DIV」像素留一颗；一次移动事件最多留 MAX_PER_EVENT 颗 */
const SPACING_DIV = 90;
const MAX_PER_EVENT = 4;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uViewH;
uniform float uAspect;
attribute float aSeed;
varying float vA;
varying float vTw;
void main() {
  float age = uTime - position.z;
  float life = 1.2 + 0.8 * fract(aSeed * 7.13);
  float k = age / life;
  if (age < 0.0 || k >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vA = 0.0;
    vTw = 0.0;
    return;
  }
  // 先向四周轻轻散开，再像金粉一样慢慢往下落
  float a = aSeed * 6.2831853;
  vec2 drift = vec2(cos(a), sin(a)) * 0.014 * sqrt(k) + vec2(0.0, -0.04 * k * k);
  drift.x /= uAspect;
  gl_Position = vec4(position.xy + drift, 0.0, 1.0);
  float size = (3.2 + 4.0 * fract(aSeed * 3.7)) * (1.0 - 0.5 * k) * (uViewH / 1080.0);
  gl_PointSize = size * 3.0;
  vA = (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.06, k);
  // 一闪一闪：每颗频率、相位不同
  vTw = 0.55 + 0.45 * sin(uTime * (8.0 + 7.0 * fract(aSeed * 11.3)) + aSeed * 40.0);
}`;

const FRAG = /* glsl */ `
varying float vA;
varying float vTw;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  float core = exp(-r2 * 16.0);
  float halo = exp(-r2 * 3.5) * 0.22;
  // 细细的十字星芒（只在亮的那一下明显）
  float rays = (exp(-abs(p.x) * 22.0) * exp(-p.y * p.y * 2.5) + exp(-abs(p.y) * 22.0) * exp(-p.x * p.x * 2.5)) * 0.4 * vTw;
  float i = (core + halo + rays) * vA * (0.6 + 0.4 * vTw);
  gl_FragColor = vec4(vec3(1.0, 0.74, 0.4) * i * 2.6, 1.0);
}`;

export class CursorTrail {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(N * 3);
  private readonly seed = new Float32Array(N);
  private readonly posAttr: THREE.BufferAttribute;
  private readonly mat: THREE.ShaderMaterial;
  private cursor = 0;
  private enabled = true;
  private last = { x: 0, y: 0, has: false };
  private carry = 0;

  constructor() {
    // 出生时间先放到很久以前 = 全部熄灭
    for (let i = 0; i < N; i++) {
      this.pos[i * 3 + 2] = -1e4;
      this.seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uViewH: { value: 1080 }, uAspect: { value: 16 / 9 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = markDynamic(new THREE.Points(g, this.mat));
    this.points.name = 'cursor-trail';
    this.points.frustumCulled = false;
    this.points.renderOrder = 40;

    settings.watch('cursorTrail', (v) => {
      this.enabled = v;
      this.points.visible = v;
      this.last.has = false;
    });
    window.addEventListener('pointermove', this.onMove, { passive: true });
    // 指针离开窗口（移到任务栏 / 别的屏幕）：下次回来不要从离开的地方连一串过去
    document.addEventListener('pointerleave', () => (this.last.has = false));
  }

  /** 每帧：渲染缓冲高度（像素）与屏幕宽高比 */
  update(viewH: number, aspect: number): void {
    this.mat.uniforms.uViewH.value = viewH;
    this.mat.uniforms.uAspect.value = aspect;
  }

  private onMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const x = e.clientX;
    const y = e.clientY;
    if (!this.last.has) {
      this.last.x = x;
      this.last.y = y;
      this.last.has = true;
      this.carry = 0;
      return;
    }
    const dx = x - this.last.x;
    const dy = y - this.last.y;
    const dist = Math.hypot(dx, dy);
    const spacing = window.innerHeight / SPACING_DIV;
    // 一下子跳很远（触屏点按、切换屏幕）：不拖尾
    if (dist > window.innerHeight * 0.25) {
      this.last.x = x;
      this.last.y = y;
      this.carry = 0;
      return;
    }
    let travelled = this.carry + dist;
    let n = 0;
    while (travelled >= spacing && n < MAX_PER_EVENT) {
      travelled -= spacing;
      const t = dist > 0 ? 1 - travelled / dist : 1;
      this.emit(this.last.x + dx * t, this.last.y + dy * t);
      n++;
    }
    this.carry = n === MAX_PER_EVENT ? 0 : travelled;
    this.last.x = x;
    this.last.y = y;
  };

  private emit(px: number, py: number): void {
    const i = this.cursor;
    this.cursor = (i + 1) % N;
    this.pos[i * 3] = (px / window.innerWidth) * 2 - 1;
    this.pos[i * 3 + 1] = 1 - (py / window.innerHeight) * 2;
    // 同一帧里留下的几颗错开一点出生时间，不会同时熄灭
    this.pos[i * 3 + 2] = shared.uTime.value - Math.random() * 0.08;
    this.posAttr.needsUpdate = true;
  }
}
