/**
 * 彩带 / 星光 / 爱心粒子：全工程共用一个对象池（启动时一次性分配 N 个粒子的缓冲区，环形复用）。
 *   - 爆发时只改写被复用的那一段槽位，并用 addUpdateRange 只上传这一段到 GPU
 *   - 运动轨迹完全在顶点着色器里按“出生时间 + 初速度”解析计算，CPU 每帧零开销
 *   - 预乘 alpha 混合：纸片彩带正常遮挡（alpha=1），星光/爱心光晕为加法（alpha=0），一个绘制调用搞定
 *   - 四种粒子：纸片彩带、星光、爱心、音符（留声机放歌时从喇叭口飘出）
 */
import * as THREE from 'three';
import { animator } from '../app/Animator';
import { shared } from '../shaders/common';

const N = 768;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
attribute vec3 aVel;
attribute float aBirth;
attribute vec4 aInfo; // kind, color, size, seed
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vRot;
varying float vFlip;

vec3 confettiColor(float k) {
  vec3 c = vec3(0.92, 0.86, 0.74);
  if (k < 0.82) c = vec3(0.1, 0.36, 0.17);
  if (k < 0.62) c = vec3(0.86, 0.62, 0.22);
  if (k < 0.36) c = vec3(0.72, 0.06, 0.08);
  return c;
}

void main() {
  float kind = aInfo.x;
  float seed = aInfo.w;
  float life = 3.4;
  if (kind > 0.5) life = 1.7;
  if (kind > 1.5) life = 2.6;
  if (kind > 2.5) life = 3.6;
  float age = uTime - aBirth;
  float alive = step(0.0, age) * step(age, life);
  float t = clamp(age, 0.0, life);
  vec3 p = position;
  float size;
  if (kind < 0.5) {
    // 纸片：初速度 + 空气阻力，之后以终端速度飘落，左右摆动
    float drag = 2.4;
    p += aVel * (1.0 - exp(-drag * t)) / drag;
    float vt = 0.34;
    p.y -= vt * (t - (1.0 - exp(-drag * t)) / drag);
    p.x += sin(t * 5.5 + seed * 20.0) * 0.035 * t;
    p.z += cos(t * 4.3 + seed * 13.0) * 0.03 * t;
    p.y = max(p.y, 0.05);
    vColor = confettiColor(aInfo.y) * 0.62;
    vRot = seed * 6.283 + t * (3.0 + seed * 5.0);
    vFlip = abs(sin(t * (6.0 + seed * 4.0) + seed * 30.0));
    vColor *= 0.55 + 0.45 * vFlip;
    size = 0.024 + aInfo.z * 0.016;
  } else if (kind < 1.5) {
    // 星光：向外迸散后缓缓上飘
    p += aVel * (1.0 - exp(-3.0 * t)) / 3.0;
    p.y += 0.06 * t;
    vColor = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.92, 0.75), aInfo.y) * 2.6;
    vRot = seed * 3.0;
    vFlip = 1.0;
    size = (0.045 + aInfo.z * 0.05) * (0.6 + 0.4 * sin(t * 9.0 + seed * 40.0));
  } else if (kind > 2.5) {
    // 音符：从喇叭口慢慢飘起，左右摇摆、轻轻转动
    p += aVel * (1.0 - exp(-1.5 * t)) / 1.5;
    p.y += 0.05 * t;
    p.x += sin(t * 1.8 + seed * 9.0) * 0.035;
    vColor = mix(vec3(1.0, 0.8, 0.45), vec3(1.0, 0.9, 0.7), aInfo.y) * 1.7;
    vRot = sin(t * 1.6 + seed * 5.0) * 0.35;
    vFlip = step(0.5, aInfo.z);
    size = 0.055 * smoothstep(0.0, 0.4, t);
  } else {
    // 爱心：慢慢升起、左右轻摆
    p += aVel * (1.0 - exp(-2.0 * t)) / 2.0;
    p.y += 0.11 * t;
    p.x += sin(t * 2.4 + seed * 9.0) * 0.03;
    vColor = mix(vec3(1.0, 0.26, 0.34), vec3(1.0, 0.55, 0.5), aInfo.y) * 1.5;
    vRot = sin(t * 2.0 + seed * 7.0) * 0.25;
    vFlip = 1.0;
    size = (0.05 + aInfo.z * 0.035) * smoothstep(0.0, 0.35, t);
  }
  vKind = kind;
  vAlpha = alive * (1.0 - smoothstep(life * 0.7, life, t)) * smoothstep(0.0, 0.04, t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = alive > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = alive * size * uPointScale / max(0.05, -mv.z);
}`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vRot;
varying float vFlip;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  vec2 q = mat2(c, -s, s, c) * p;
  vec4 outc = vec4(0.0);
  if (vKind < 0.5) {
    q.y /= max(0.18, vFlip);
    float a = step(abs(q.x), 0.34) * step(abs(q.y), 0.2) * vAlpha;
    outc = vec4(vColor * a, a);
  } else if (vKind < 1.5) {
    vec2 r2 = q * 2.0;
    float r = length(r2);
    float rays = exp(-abs(r2.x) * 16.0) * exp(-abs(r2.y) * 2.2) + exp(-abs(r2.y) * 16.0) * exp(-abs(r2.x) * 2.2);
    float k = (rays * 0.8 + exp(-r * r * 18.0) * 1.4) * (1.0 - smoothstep(0.5, 1.0, r)) * vAlpha;
    outc = vec4(vColor * k, 0.0);
  } else if (vKind > 2.5) {
    // 音符：椭圆符头 + 符干 + 符尾（vFlip 选单个八分音符或两个连音）
    vec2 u = q + vec2(0.06, 0.0);
    float head = (1.0 - smoothstep(-0.02, 0.02, length((u - vec2(-0.08, 0.2)) * vec2(1.0, 1.45)) - 0.11));
    float stem = step(abs(u.x - 0.02), 0.025) * step(-0.3, u.y) * step(u.y, 0.2);
    float flag = step(abs(u.y + 0.27 - (u.x - 0.02) * 0.6), 0.05) * step(0.02, u.x) * step(u.x, 0.2);
    if (vFlip > 0.5) {
      head += (1.0 - smoothstep(-0.02, 0.02, length((u - vec2(0.18, 0.13)) * vec2(1.0, 1.45)) - 0.1));
      stem += step(abs(u.x - 0.27), 0.025) * step(-0.36, u.y) * step(u.y, 0.13);
      flag = step(abs(u.y + 0.3 + (u.x - 0.02) * 0.25), 0.045) * step(0.0, u.x) * step(u.x, 0.29);
    }
    float a = clamp(head + stem + flag, 0.0, 1.0) * vAlpha;
    float glow = exp(-dot(q, q) * 9.0) * 0.25 * vAlpha;
    outc = vec4(vColor * (a + glow), a * 0.85);
  } else {
    vec2 h = q * 2.7;
    h.y = -h.y + 0.15;
    // 心形曲线 (x²+y²-1)³ - x²y³：底数可能为负，用乘法而不是 pow（pow(负数) 在着色器里是 NaN）
    float r2 = h.x * h.x + h.y * h.y - 1.0;
    float f = r2 * r2 * r2 - h.x * h.x * h.y * h.y * h.y;
    float a = (1.0 - smoothstep(-0.03, 0.03, f)) * vAlpha;
    float glow = exp(-dot(q, q) * 10.0) * 0.35 * vAlpha;
    outc = vec4(vColor * (a + glow), a * 0.9);
  }
  if (outc.a <= 0.0 && dot(outc.rgb, outc.rgb) < 1e-6) discard;
  gl_FragColor = outc;
}`;

export interface BurstOptions {
  count: number;
  /** 各类粒子权重 [纸片, 星光, 爱心, 音符（可省略）] */
  mix: [number, number, number] | [number, number, number, number];
  /** 主方向（会归一化） */
  dir: THREE.Vector3;
  /** 圆锥半角（弧度） */
  spread: number;
  speed: [number, number];
  /** 出生点随机偏移半径（米） */
  jitter?: number;
  /** 粒子大小上限（0..1，默认 1 = 原尺寸范围） */
  size?: number;
  /** 是否临时升到 60 FPS（默认是；悬停微光这类细小反馈不升帧） */
  boost?: boolean;
}

const tmpDir = new THREE.Vector3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

class ParticlePool {
  readonly points: THREE.Points;
  private pos: THREE.BufferAttribute;
  private vel: THREE.BufferAttribute;
  private birth: THREE.BufferAttribute;
  private info: THREE.BufferAttribute;
  private cursor = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.vel = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.birth = new THREE.BufferAttribute(new Float32Array(N).fill(-1e4), 1).setUsage(THREE.DynamicDrawUsage);
    this.info = new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('aVel', this.vel);
    g.setAttribute('aBirth', this.birth);
    g.setAttribute('aInfo', this.info);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.name = 'particle-pool';
  }

  burst(origin: THREE.Vector3, o: BurstOptions): void {
    const n = Math.min(o.count, N);
    const now = shared.uTime.value;
    const total = o.mix.reduce((a, b) => a + b, 0);
    tmpDir.copy(o.dir).normalize();
    // 圆锥采样用的正交基
    tmpA.set(Math.abs(tmpDir.y) < 0.9 ? 0 : 1, Math.abs(tmpDir.y) < 0.9 ? 1 : 0, 0).cross(tmpDir).normalize();
    tmpB.crossVectors(tmpDir, tmpA);
    const jitter = o.jitter ?? 0.03;
    const start = this.cursor;
    for (let i = 0; i < n; i++) {
      const idx = (start + i) % N;
      const r = Math.random() * total;
      let kind = 0;
      for (let acc = o.mix[0]; kind < o.mix.length - 1 && r >= acc; ) acc += o.mix[++kind];
      const phi = Math.random() * Math.PI * 2;
      const th = Math.acos(1 - Math.random() * (1 - Math.cos(o.spread)));
      const sp = o.speed[0] + Math.random() * (o.speed[1] - o.speed[0]);
      const st = Math.sin(th);
      const vx = (tmpDir.x * Math.cos(th) + (tmpA.x * Math.cos(phi) + tmpB.x * Math.sin(phi)) * st) * sp;
      const vy = (tmpDir.y * Math.cos(th) + (tmpA.y * Math.cos(phi) + tmpB.y * Math.sin(phi)) * st) * sp;
      const vz = (tmpDir.z * Math.cos(th) + (tmpA.z * Math.cos(phi) + tmpB.z * Math.sin(phi)) * st) * sp;
      this.pos.setXYZ(idx, origin.x + (Math.random() - 0.5) * jitter * 2, origin.y + (Math.random() - 0.5) * jitter * 2, origin.z + (Math.random() - 0.5) * jitter * 2);
      this.vel.setXYZ(idx, vx, vy, vz);
      this.birth.setX(idx, now + Math.random() * 0.08);
      this.info.setXYZW(idx, kind, Math.random(), Math.random() * (o.size ?? 1), Math.random());
    }
    this.cursor = (start + n) % N;
    // 只上传被改写的槽位（环形缓冲可能跨越末尾，拆成两段）
    const first = Math.min(n, N - start);
    for (const attr of [this.pos, this.vel, this.birth, this.info]) {
      attr.addUpdateRange(start * attr.itemSize, first * attr.itemSize);
      if (n > first) attr.addUpdateRange(0, (n - first) * attr.itemSize);
      attr.needsUpdate = true;
    }
    if (o.boost !== false) animator.boostFor(3600);
  }
}

let pool: ParticlePool | null = null;
export function particles(): ParticlePool {
  if (!pool) pool = new ParticlePool();
  return pool;
}
