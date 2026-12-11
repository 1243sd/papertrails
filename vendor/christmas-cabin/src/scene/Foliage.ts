/**
 * 松枝与彩灯的公共实现（圣诞树、壁炉花环、窗上花环共用）：
 *   - 松枝：十字交叉的 alpha 裁切面片，InstancedMesh 一次绘制，法线朝外做“体积感”着色
 *   - 彩灯：Points + 着色器，三种灯效（暖金 / 复古彩灯 / 呼吸）在 GPU 内切换与过渡
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { settings, type TreeMode } from '../app/settings';
import { GLOW_POINT_FRAG, shared } from '../shaders/common';
import { sprigTexture } from '../textures/procedural';
import { stepAudioLevel } from '../app/audioReactive';

export interface SprigPlacement {
  base: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  length: number;
  width: number;
  tint: number;
  twist: number;
}

let sprigGeo: THREE.BufferGeometry | null = null;
function sprigGeometry(): THREE.BufferGeometry {
  if (sprigGeo) return sprigGeo;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const quad = (axis: 'x' | 'z') => {
    const o = pos.length / 3;
    for (const [s, t] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const w = s - 0.5;
      if (axis === 'x') pos.push(w, t, 0);
      else pos.push(0, t, w);
      uv.push(s, t);
    }
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); // 正面
    idx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1); // 背面
  };
  quad('x');
  quad('z');
  const n = new THREE.Vector3(0, 0.78, 0.62).normalize();
  const normals: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) normals.push(n.x, n.y, n.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  sprigGeo = g;
  return g;
}

let sprigMat: THREE.MeshStandardMaterial | null = null;
export function sprigMaterial(): THREE.MeshStandardMaterial {
  if (sprigMat) return sprigMat;
  sprigMat = new THREE.MeshStandardMaterial({
    map: sprigTexture(),
    alphaTest: 0.42,
    alphaToCoverage: true,
    roughness: 0.95,
    envMapIntensity: 0.35,
    color: '#ffffff',
  });
  return sprigMat;
}

/**
 * baseColor 是对松针贴图的“轻微色偏”（接近白色），绿色本身来自贴图；
 * 不能再乘一遍深绿，否则反照率过低、高光与环境反射占主导，松针会发灰。
 */
export function createSprigs(list: SprigPlacement[], baseColor: THREE.ColorRepresentation = '#ffffff'): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(sprigGeometry(), sprigMaterial(), list.length);
  const m = new THREE.Matrix4();
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const c = new THREE.Color(baseColor);
  const tmp = new THREE.Color();
  list.forEach((p, i) => {
    Y.copy(p.dir).normalize();
    Z.copy(p.up).addScaledVector(Y, -p.up.dot(Y));
    if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
    Z.normalize().applyAxisAngle(Y, p.twist);
    X.crossVectors(Y, Z).normalize();
    m.makeBasis(X.multiplyScalar(p.width), Y.multiplyScalar(p.length), Z.multiplyScalar(p.width));
    m.setPosition(p.base);
    im.setMatrixAt(i, m);
    // 每簇一点点色相差（偏黄绿 / 偏蓝绿），整棵树不再是同一种绿；由位置决定，每次启动一样
    const h = Math.sin(p.base.x * 12.9898 + p.base.y * 78.233 + p.base.z * 37.719) * 43758.5453;
    const k = h - Math.floor(h);
    tmp.copy(c).multiplyScalar(p.tint);
    tmp.r *= 0.94 + 0.12 * k;
    tmp.b *= 1.06 - 0.12 * k;
    im.setColorAt(i, tmp);
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/* ------------------------------------------------------------------ */
/* 彩灯                                                                 */
/* ------------------------------------------------------------------ */

const LIGHTS_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uMode;
uniform float uPrevMode;
uniform float uMix;
uniform float uBright;
/** 音乐律动 0..1（app/audioReactive.ts） */
uniform float uMusic;
/** 开场亮灯 0..1：从下往上一圈圈亮起来（1 = 全亮） */
uniform float uPower;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;

// 注意：这些函数都写成“单出口”。多个 if-return 经 ANGLE 转成 HLSL 后会报
// “potentially uninitialized variable” 警告（Windows / Wallpaper Engine 走的正是 D3D11 后端）。
vec3 vintage(float k) {
  k = floor(k * 5.0);
  vec3 c = vec3(0.95, 0.28, 0.62);
  if (k < 4.0) c = vec3(1.0, 0.58, 0.1);
  if (k < 3.0) c = vec3(0.25, 0.42, 1.0);
  if (k < 2.0) c = vec3(0.22, 0.9, 0.32);
  if (k < 1.0) c = vec3(1.0, 0.16, 0.08);
  return c;
}
// 暖金模式（默认）：约 85% 暖金（金 / 香槟金两档交错），15% 极克制的琥珀与暗酒红点缀；不掺冷色
vec3 warmTone(float k) {
  vec3 c = vec3(0.78, 0.16, 0.09);
  if (k < 0.93) c = vec3(1.0, 0.5, 0.16);
  if (k < 0.85) c = vec3(1.0, 0.78, 0.48);
  if (k < 0.55) c = vec3(1.0, 0.64, 0.3);
  return c;
}
vec3 modeColor(float m) {
  vec3 c = vec3(1.0, 0.72, 0.4);
  if (m < 1.5) c = vintage(aSeed.y);
  if (m < 0.5) c = warmTone(aSeed.y);
  return c;
}
float modeIntensity(float m, vec3 wp) {
  float w = 0.5 + 0.5 * sin(uTime * 1.05 - wp.y * 2.2 + aSeed.x * 0.5);
  float v = 0.12 + 0.95 * w * w;
  if (m < 1.5) v = 0.8 + 0.2 * sin(uTime * 0.8 + aSeed.x * 6.283);
  if (m < 0.5) {
    float tw = 0.8 + 0.2 * sin(uTime * 1.6 + aSeed.x * 6.283);
    float sparkle = pow(max(0.0, sin(uTime * 0.55 + aSeed.x * 53.0)), 48.0);
    v = tw + sparkle * 1.2;
  }
  return v;
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  vec3 a = modeColor(uPrevMode) * modeIntensity(uPrevMode, wp.xyz);
  vec3 b = modeColor(uMode) * modeIntensity(uMode, wp.xyz);
  // 开场：灯按高度从下往上亮起（同一高度的灯前后错开一点，不是一刀切）
  float h = wp.y + aSeed.x * 0.35;
  float on = smoothstep(h - 0.12, h + 0.12, uPower * 3.9 - 0.2);
  // 音乐律动：每颗灯被推亮的幅度不同，整体最多亮 ~50%
  float beat = 1.0 + uMusic * (0.15 + 0.45 * fract(aSeed.x * 13.17));
  vColor = mix(a, b, uMix) * uBright * on * beat;
  vAlpha = 1.0;
  gl_PointSize = (0.03 + aSeed.z * 0.016) * uPointScale / -mv.z;
}`;

const MODE_INDEX: Record<TreeMode, number> = { warm: 0, vintage: 1, breathe: 2 };

/** 所有彩灯共用一个材质：灯效切换一次，树、壁炉花环、窗上花环同步 */
class FairyLightMaterial {
  readonly material: THREE.ShaderMaterial;
  private mix = 1;
  private transitioning = false;
  onTransition: ((active: boolean) => void) | null = null;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uPointScale: shared.uPointScale,
        uMode: { value: 0 },
        uPrevMode: { value: 0 },
        uMix: { value: 1 },
        uBright: { value: 3.6 },
        uMusic: { value: 0 },
        uPower: { value: 1 },
      },
      vertexShader: LIGHTS_VERT,
      fragmentShader: GLOW_POINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    // 一天的光：白天屋里亮，树灯相对弱一点（day.tree，夜里 = 1）
    onDaylight((d) => (this.material.uniforms.uBright.value = 3.6 * (0.45 + 0.55 * d.tree)));
    settings.watch('treeMode', (mode, prev) => {
      const u = this.material.uniforms;
      if (mode === prev) {
        u.uMode.value = u.uPrevMode.value = MODE_INDEX[mode];
        return;
      }
      u.uPrevMode.value = u.uMode.value;
      u.uMode.value = MODE_INDEX[mode];
      this.mix = 0;
      u.uMix.value = 0;
      this.setTransition(true);
    });
  }

  private setTransition(active: boolean): void {
    if (this.transitioning === active) return;
    this.transitioning = active;
    this.onTransition?.(active);
  }

  /** 开场亮灯进度（App 的开场动画写入） */
  set power(v: number) {
    this.material.uniforms.uPower.value = v;
  }

  update(dt: number): void {
    this.material.uniforms.uMusic.value = stepAudioLevel(dt);
    if (this.mix >= 1) return;
    this.mix = Math.min(1, this.mix + dt / 1.2);
    const s = this.mix * this.mix * (3 - 2 * this.mix);
    this.material.uniforms.uMix.value = s;
    if (this.mix >= 1) this.setTransition(false);
  }

  /** 当前灯效对应的环境补光颜色（给树内点光源） */
  modeTint(out: THREE.Color): THREE.Color {
    const u = this.material.uniforms;
    // 每帧调用：用常量，不在帧循环里 new Color
    const col = (m: number) => (m === 1 ? TINT_VINTAGE : TINT_WARM);
    return out.copy(col(u.uPrevMode.value)).lerp(col(u.uMode.value), u.uMix.value);
  }
}

const TINT_WARM = new THREE.Color(1.0, 0.7, 0.4);
const TINT_VINTAGE = new THREE.Color(1.0, 0.62, 0.5);

let lightsMat: FairyLightMaterial | null = null;
export function fairyLightMaterial(): FairyLightMaterial {
  if (!lightsMat) lightsMat = new FairyLightMaterial();
  return lightsMat;
}

export function createFairyLights(positions: THREE.Vector3[], seed: () => number): THREE.Points {
  const pos = new Float32Array(positions.length * 3);
  const seeds = new Float32Array(positions.length * 4);
  positions.forEach((p, i) => {
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = p.y;
    pos[i * 3 + 2] = p.z;
    seeds[i * 4] = seed();
    seeds[i * 4 + 1] = seed();
    seeds[i * 4 + 2] = seed();
    seeds[i * 4 + 3] = seed();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  g.computeBoundingSphere();
  const pts = new THREE.Points(g, fairyLightMaterial().material);
  pts.renderOrder = 3;
  return pts;
}
