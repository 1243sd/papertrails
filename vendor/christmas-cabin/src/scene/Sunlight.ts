/**
 * 白天的太阳（设计稿 docs/设计稿-白天与早晨.png ①③）：
 *   - 一盏投影的平行光，从拱形窗外照进来。后墙 / 侧墙 / 天花板都投影，只有窗洞透光 →
 *     地上一块真实的窗格形光斑、家具和礼盒的影子、物体边缘被逆光勾出金边。
 *     方向 = daylight 的太阳方向（sunAz / sunEl，和窗外画的日轮同一个来源）：太阳在窗外偏右，光就往左照
 *   - 阴影不每帧重画：太阳方向变了超过约 0.25°（正常跟随电脑时间约几分钟一次），
 *     且距上次重画至少 2 秒，才请求重画一次（App 帧循环里读 takeShadowRequest）
 *   - 透窗的光束是屏幕空间体积光（app/SunShafts.ts），这里只放光束里的浮尘：只有落在光柱里的那些才亮
 * 夜里强度为 0，但灯和投影设置一直在（避免黄昏时增删光源导致全场景着色器重编译）。
 */
import * as THREE from 'three';
import { onDaylight, type DayState } from '../app/daylight';
import { ROOM, WINDOW } from '../config/layout';
import { NOISE_GLSL, shared } from '../shaders/common';
import { Rng } from '../utils/random';
import { markDynamic } from './mergeStatic';

/** 窗洞中心（墙的外侧）：光线从这里射进来 */
const WIN_CENTER = new THREE.Vector3(WINDOW.x, (WINDOW.sillY + WINDOW.topY) / 2, ROOM.backZ - 0.1);
/** 阴影相机对准的位置（画面里能看到的房间中部） */
const AIM = new THREE.Vector3(0, 1.2, -1.3);

const MOTE_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform vec3 uOrigin;
uniform vec3 uDir;
uniform float uRadius;
uniform float uStrength;
attribute vec3 aSeed;
varying float vA;
${NOISE_GLSL}
void main() {
  // 在一个包住光柱的盒子里缓慢漂浮
  vec3 p = position;
  p.x += 0.12 * sin(uTime * (0.05 + aSeed.x * 0.06) + aSeed.y * 30.0);
  p.y += 0.1 * sin(uTime * (0.04 + aSeed.y * 0.05) + aSeed.z * 20.0) + mod(uTime * 0.006 * (0.4 + aSeed.z), 0.3) - 0.15;
  p.z += 0.12 * cos(uTime * (0.05 + aSeed.z * 0.05) + aSeed.x * 25.0);
  // 离光柱中轴的距离：在光柱里才亮
  vec3 d = p - uOrigin;
  float t = dot(d, uDir);
  float dist = length(d - uDir * t);
  float inBeam = (1.0 - smoothstep(uRadius * 0.35, uRadius, dist)) * step(0.0, t);
  vA = inBeam * uStrength * (0.5 + 0.5 * sin(uTime * (0.7 + aSeed.x) + aSeed.y * 40.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, (0.006 + 0.006 * aSeed.z) * uPointScale / -mv.z);
}`;

const MOTE_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = (1.0 - smoothstep(0.0, 0.5, length(d))) * vA;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

export class Sunlight {
  readonly group = new THREE.Group();
  readonly light: THREE.DirectionalLight;
  private readonly motes: THREE.Points;
  private readonly moteMat: THREE.ShaderMaterial;
  /** 光线的行进方向（= 指向太阳的反方向） */
  private readonly dir = new THREE.Vector3(0, -1, 0);
  private readonly lastDir = new THREE.Vector3(0, 0, 0);
  private shadowDirty = true;
  private lastShadowAt = -1e9;

  constructor() {
    this.group.name = 'sunlight';
    const L = new THREE.DirectionalLight('#ffd9a8', 0);
    L.castShadow = true;
    L.shadow.mapSize.set(2048, 2048);
    Object.assign(L.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 34 });
    L.shadow.bias = -0.0004;
    L.shadow.normalBias = 0.03;
    this.light = L;
    this.group.add(L, L.target);

    // —— 光柱里的浮尘 ——
    const N = 180;
    const rng = new Rng(515);
    const pos = new Float32Array(N * 3);
    const seeds = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      // 窗口到屋子中前部之间的大致区域（具体亮不亮由着色器按离光柱轴的距离决定）
      pos[i * 3] = rng.range(-0.8, 3.8);
      pos[i * 3 + 1] = rng.range(0.2, 2.9);
      pos[i * 3 + 2] = rng.range(-3.9, 0.6);
      seeds[i * 3] = rng.float();
      seeds[i * 3 + 1] = rng.float();
      seeds[i * 3 + 2] = rng.float();
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    mg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    this.moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uPointScale: shared.uPointScale,
        uOrigin: { value: WIN_CENTER.clone() },
        uDir: { value: new THREE.Vector3(0, -1, 0) },
        uRadius: { value: 0.75 },
        uStrength: { value: 0 },
        uColor: { value: new THREE.Color('#fff0d8') },
      },
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motes = new THREE.Points(mg, this.moteMat);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 6;
    this.group.add(this.motes);
    markDynamic(this.group);

    onDaylight((d) => this.apply(d));
  }

  private apply(d: DayState): void {
    const L = this.light;
    L.color.copy(d.sunLightColor);
    L.intensity = d.sunLight;
    this.dir.copy(d.sunDir).negate();
    L.target.position.copy(AIM);
    L.position.copy(AIM).addScaledVector(this.dir, -16);
    L.target.updateMatrixWorld();
    L.updateMatrixWorld();
    // 方向变了约 0.25° 以上才重画阴影
    if (this.dir.dot(this.lastDir) < 0.99999) {
      this.lastDir.copy(this.dir);
      this.shadowDirty = true;
    }
    const strength = 0.9 * d.beams * Math.min(1, d.sunLight / 3);
    this.moteMat.uniforms.uDir.value.copy(this.dir);
    this.moteMat.uniforms.uStrength.value = strength;
    this.moteMat.uniforms.uColor.value.copy(d.sunLightColor);
    this.motes.visible = strength > 0.002;
  }

  /** 帧循环调用：要不要重画阴影（太阳挪动了，且距上次至少 2 秒） */
  takeShadowRequest(time: number): boolean {
    if (!this.shadowDirty || time - this.lastShadowAt < 2) return false;
    this.shadowDirty = false;
    this.lastShadowAt = time;
    return true;
  }
}
