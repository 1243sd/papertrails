/**
 * 茶几上的圣诞水晶球（全工程唯一的水晶球）。
 *
 *   底座：深色胡桃木车削身 + 做旧暗金的底脚、雕花腰带、托球领口；底下一块接触阴影，
 *         桌面上一圈极淡的暖色焦散（烛光透过球体聚在桌面上，亮度跟着蜡烛走）
 *   球内：起伏的雪地、一棵挂着暖金小灯的迷你圣诞树（顶上一颗金星）、一座窗户透出暖橙光的小木屋，
 *         两棵小松、一段小篱笆——比例按真实水晶球做，精致不杂乱
 *   玻璃：MeshPhysicalMaterial 的真实反射（环境里的炉火 / 树灯 + 蜡烛点光源的锐利高光），预乘混合：
 *         反射直接加上去、透明度只表示挡光；轮廓一圈深色厚边 + 内侧细亮线（厚玻璃），正面一扇斜向窗影。
 *         不用 transmission（那会让整个场景再渲染一遍）
 *   雪花：GPU 粒子（雪花 + 1/4 金色亮片），位置全在着色器里按“距上次摇晃多少秒”算出来，启动时一次性分配，运行时零 new；
 *         任何时候都夹在玻璃内壁以内。平时少数几片极慢地飘、落在雪地上的亮片偶尔一闪；
 *         点一下：球像被拿起来摇了几下，雪花和亮片卷成涡流，一边左右摆一边在 5.4–8.8 秒内带着液体阻尼沉回雪地
 *         （涡流总共正好转两圈，落定后和摇之前的位置接得上）；亮片闪成带星芒的小星，
 *         球里的树灯、小屋窗光、桌上的焦散一起亮起来，随雪落下慢慢暗回去
 *
 * 点击在茶几特写里生效（全景里点茶几先推近）；摇晃期间 animator.tween 自动升到 60 帧，结束回落 30 帧。
 * 球和雪花不投影（静态阴影永远不用重画）；只有底座参与启动时那一次阴影烘焙。
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { animator } from '../../app/Animator';
import { onDaylight } from '../../app/daylight';
import { audio } from '../../audio/AudioEngine';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { shared } from '../../shaders/common';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { createSprigs, type SprigPlacement } from '../Foliage';
import { mesh, worldUV } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';
import { contactShadow } from './HearthCorner';

/** 尺寸（米）：底座高、球半径、球心高度（球有一小截嵌在领口里） */
const BASE_H = 0.074;
const R = 0.094;
const CY = BASE_H + R * 0.78;
/** 雪地平面在球心以下多少 */
const GROUND = CY - R * 0.42;
const GROUND_R = Math.sqrt(R * R - (GROUND - CY) ** 2) * 0.985;

/** 雪地起伏（JS 和着色器用同一个公式：雪花落定时贴着地面） */
const TERRAIN_GLSL = /* glsl */ `
float terrain(vec2 p) {
  float back = 1.0 - smoothstep(-0.06, 0.02, p.y);
  return 0.0035 * (0.5 + 0.5 * sin(p.x * 70.0 + 1.3) * cos(p.y * 60.0 + 0.4)) + 0.012 * back * (0.6 + 0.4 * sin(p.x * 40.0));
}`;
function terrain(x: number, z: number): number {
  const s = (a: number, b: number, t: number) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const back = s(0.02, -0.06, z);
  return 0.0035 * (0.5 + 0.5 * Math.sin(x * 70 + 1.3) * Math.cos(z * 60 + 0.4)) + 0.012 * back * (0.6 + 0.4 * Math.sin(x * 40));
}

/* —————————————————— 雪花 —————————————————— */

/**
 * 两种粒子共用一个着色器（一次绘制）：
 *   - 雪花（约 3/4）：柔边小圆点，飘落时左右轻轻摆
 *   - 金色亮片（约 1/4）：小而硬，翻转时一闪一闪（闪到最亮时是一颗带十字星芒的小星，亮度超过泛光阈值）
 * 靠近迷你树的粒子被树灯照成暖金色；摇完那几秒（uStorm）亮片闪得更勤、更亮。
 * 所有粒子最后都夹在玻璃内壁以内（扣掉粒子自身的半径），任何时候都不会出到球外。
 */
const FLAKE_VERT = /* glsl */ `
uniform float uTime;
uniform float uS;          // 距上次摇晃的秒数（平时是个很大的数）
uniform float uShakeAt;    // 摇晃那一刻的 uTime（飘雪的雪花从当时的位置被卷起，不跳）
uniform float uStorm;
uniform float uPointScale;
uniform float uGround;
uniform float uCy;
uniform float uR;
uniform vec3 uTree;
uniform vec3 uTint;
uniform vec3 uGlit;
attribute vec4 aSeed;      // x 角度 / y 半径 / z 高度与是否“平时飘雪” / w 快慢
varying vec3 vCol;
varying float vA;
varying float vStar;
${TERRAIN_GLSL}
const float TAU = 6.2831853;
float idleHeight(float t) {
  return 1.0 - fract(t * (0.010 + 0.008 * aSeed.w) + aSeed.y * 3.7);
}
void main() {
  float s = uS;
  float glit = step(0.75, fract(aSeed.x * 17.31 + aSeed.w * 3.1));
  float drifter = step(0.84, aSeed.z);              // 约 16% 的粒子平时在极慢地飘
  float up = smoothstep(0.0, 0.4, s);               // 0.4 秒内卷起
  float T = 5.4 + 2.6 * aSeed.w + 0.8 * glit;       // 各自 5.4–8.8 秒落地（亮片更轻、落得更慢）
  float f = clamp((s - 0.4) / (T - 0.4), 0.0, 1.0);
  // 液体阻尼：刚卷起时还被涡流托着、下沉很慢，中段匀速，落地前轻轻减速
  float fall = mix(f, f * f * (3.0 - 2.0 * f), 0.7);
  float hTop = 0.25 + 0.75 * fract(aSeed.z * 5.3);
  float h0 = drifter * idleHeight(uShakeAt);
  float h = mix(h0, hTop, up) * (1.0 - fall);
  // 涡流：转速指数衰减，总共正好两圈（落定后和摇之前的位置接得上）
  float tau = 1.1 + 0.9 * aSeed.w;
  float th = aSeed.x * TAU + 2.0 * TAU * (1.0 - exp(-s / tau));
  float storm = up * (1.0 - fall);
  float r0 = 0.12 + 0.86 * sqrt(aSeed.y);
  float r = r0 * (1.0 + 0.22 * storm * sin(s * 2.3 + aSeed.x * 20.0));
  h += 0.05 * storm * sin(s * 3.1 + aSeed.y * 30.0);

  // 平时飘雪的那些：风暴结束后从各自的位置淡入、继续极慢地飘
  float calm = smoothstep(8.9, 10.0, s);
  float a = 1.0;
  if (drifter > 0.5) {
    float hi = idleHeight(uTime);
    float edge = smoothstep(0.0, 0.08, hi) * (1.0 - smoothstep(0.85, 1.0, hi));
    if (s < 8.9) {
      a = 1.0 - smoothstep(0.85, 1.0, fall);      // 风暴里落到地上前淡出（它们平时不躺在雪地上）
    } else {
      h = hi;
      a = calm * edge;
      r = r0;
      th = aSeed.x * TAU + uTime * (0.02 + 0.02 * aSeed.w);
      storm = 0.25 * edge;                        // 平时飘着的也轻轻摆
    }
  }

  float top = uCy + uR * 0.86;
  float yGround = uGround + 0.0018;
  float y = yGround + max(h, 0.0) * (top - yGround);
  float rMax = sqrt(max(uR * uR * 0.81 - (y - uCy) * (y - uCy), 0.0));
  vec2 xz = vec2(cos(th), sin(th)) * min(r, 1.0) * rMax;
  // 飘落时左右摆（像雪片在水里翻着往下落）；落地时正好摆回原位
  float flut = 0.006 * storm * (1.0 + glit);
  xz += flut * vec2(sin(s * (1.6 + aSeed.w) + aSeed.y * 40.0), cos(s * (1.3 + aSeed.z) + aSeed.x * 40.0));
  if (h <= 0.001) y = yGround + terrain(xz);

  // 粒子大小（米）：亮片小一点，闪的时候放大成星芒
  float size = mix(0.0021 + 0.0016 * aSeed.w, 0.0016, glit);
  float tw = 0.0;
  if (glit > 0.5) {
    float rate = 4.0 + 6.0 * aSeed.w + 6.0 * storm;
    tw = pow(max(sin(uTime * rate + aSeed.y * 60.0), 0.0), 14.0);
    tw *= 0.35 + 0.65 * max(uStorm, storm);
    size *= 1.0 + 2.6 * tw;
  }
  // 夹在玻璃内壁以内：球心到粒子的距离 + 粒子半径 ≤ 内壁
  vec3 c = vec3(xz.x, y - uCy, xz.y);
  float lim = uR * 0.93 - size * 0.5;
  float lc = length(c);
  if (lc > lim) c *= lim / lc;
  vec3 pos = c + vec3(0.0, uCy, 0.0);

  // 颜色：树灯附近暖、亮片是金色；摇完那几秒整体被球里的光提亮
  vec3 dt = pos - uTree;
  float nearTree = exp(-dot(dt, dt) / 0.0011);
  vec3 col = mix(uTint, vec3(1.0, 0.72, 0.4), nearTree * 0.75) * (1.0 + 0.6 * nearTree * (0.4 + uStorm));
  col = mix(col, uGlit * (0.9 + 3.6 * tw), glit);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, size * uPointScale / -mv.z);
  vCol = col;
  vStar = glit * tw;
  vA = a * mix(0.75 + 0.25 * storm, 1.0, glit);
}`;

const FLAKE_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vA;
varying float vStar;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float core = 1.0 - smoothstep(0.12, 0.5, length(d) * (1.0 + 2.2 * vStar));
  // 星芒：一横一竖两道细光
  float rays = (exp(-abs(d.x) * 60.0) * (1.0 - smoothstep(0.1, 0.5, abs(d.y))) + exp(-abs(d.y) * 60.0) * (1.0 - smoothstep(0.1, 0.5, abs(d.x)))) * vStar;
  float a = clamp(core + rays, 0.0, 1.0) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol, a);
}`;

/* —————————————————— 玻璃 —————————————————— */

/**
 * 玻璃罩：MeshPhysicalMaterial 的真实反射（场景环境贴图里的炉火 / 树灯 / 顶部暖光 + 蜡烛点光源的锐利高光，
 * 菲涅尔按 ior 1.5 算），但不用 transmission（那会让整个场景再渲染一遍）。
 * 混合方式是「预乘」：颜色 = 反射光（直接加上去，不被透明度削弱），alpha = 玻璃挡掉多少背后的光。
 * 这样玻璃本身有存在感：
 *   - 整体略吸光（背后和球里的东西暗一点点），越往边缘越不透明
 *   - 轮廓处一圈带一点绿灰的深色厚边 + 内侧一道细亮线（厚玻璃在边缘的折射 / 全反射），一眼看出是实心的厚玻璃
 *   - 正面多一扇斜向窗影反光（白天亮、夜里是淡淡的冷月光）
 * 背面内壁用同一个材质（side = BackSide，法线自动翻向球心），只更淡、不画厚边和窗影。
 */
const GLASS_HEAD = /* glsl */ `
uniform vec3 uWinCol;
uniform float uBack;
uniform float uRefl;
`;

const GLASS_OUT = /* glsl */ `
{
  vec3 n = normalize(geometryNormal);
  vec3 v = geometryViewDir;
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fr = pow(1.0 - ndv, 4.0);
  vec3 col = outgoingLight * uRefl;
  float a;
  if (uBack < 0.5) {
    // 厚边：轮廓那一圈几乎不透光（深色、带一点玻璃的绿灰），内侧一道细亮线
    float rim = 1.0 - smoothstep(0.0, 0.16, ndv);
    float line = exp(-pow((ndv - 0.24) / 0.05, 2.0));
    col += vec3(0.018, 0.024, 0.02) * rim + vec3(0.55, 0.42, 0.3) * line * (0.05 + uRefl * 0.06);
    a = 0.07 + 0.3 * fr + 0.45 * rim;
    // 一扇窗的反光：观察空间左上方的一块柔边矩形 + 十字窗格（斜着，像斜照进来的窗框）
    vec3 rv = reflect(-v, n);
    vec3 wd = normalize(vec3(-0.42, 0.5, 0.76));
    vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), wd));
    vec3 ty = cross(wd, tx);
    float c = cos(0.35), s = sin(0.35);
    vec2 q = vec2(dot(rv, tx), dot(rv, ty));
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    float facing = smoothstep(0.55, 0.8, dot(rv, wd));
    float pane = (1.0 - smoothstep(0.08, 0.19, abs(q.x))) * (1.0 - smoothstep(0.14, 0.29, abs(q.y))) * facing;
    float bars = min(smoothstep(0.008, 0.02, abs(q.x)), smoothstep(0.008, 0.02, abs(q.y - 0.04)));
    float win = pane * bars;
    col += uWinCol * win;
    a += win * 0.2;
  } else {
    col *= 0.55;
    a = 0.03 + 0.12 * fr;
  }
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.92));
}
`;

function glassMaterial(back: boolean, shared: { uWinCol: { value: THREE.Color }; uRefl: { value: number } }): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    roughness: 0.04,
    metalness: 0,
    ior: 1.5,
    specularIntensity: 1,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: back ? THREE.BackSide : THREE.FrontSide,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWinCol = shared.uWinCol;
    shader.uniforms.uRefl = shared.uRefl;
    shader.uniforms.uBack = { value: back ? 1 : 0 };
    shader.fragmentShader = GLASS_HEAD + shader.fragmentShader.replace('#include <opaque_fragment>', GLASS_OUT).replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'snow-globe-glass';
  return m;
}

/* —————————————————— 树灯 / 桌面焦散 —————————————————— */

const BULB_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
attribute float aSeed;
varying float vA;
void main() {
  vA = 0.55 + 0.45 * sin(uTime * (0.8 + aSeed * 1.7) + aSeed * 40.0);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, 0.0056 * uPointScale / -mv.z);
}`;

const BULB_FRAG = /* glsl */ `
uniform float uOn;
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = 1.0 - smoothstep(0.0, 0.5, length(d));
  gl_FragColor = vec4(vec3(1.0, 0.68, 0.3) * a * a * vA * uOn * 1.6, 1.0);
}`;

const CAUSTIC_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const CAUSTIC_FRAG = /* glsl */ `
uniform float uI;
uniform vec2 uAway;   // 台面平面里“背向蜡烛”的方向：光透过球聚在这一侧
varying vec2 vP;
void main() {
  float r = length(vP);
  // 一圈很柔的暖光环（底座外缘之外），背向光源那一侧多一块聚焦的亮斑
  float ring = exp(-pow((r - 0.11) / 0.03, 2.0)) * 0.35;
  vec2 c = uAway * 0.13;
  float spot = exp(-dot(vP - c, vP - c) / 0.0011);
  float a = (ring + spot) * uI;
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * a, 1.0);
}`;

/* —————————————————— 底座雕花 —————————————————— */

/** 暗金腰带上的卷草纹（凹凸贴图，一圈重复 10 次） */
function scrollBump(): THREE.Texture {
  const { c, ctx } = makeCanvas(512, 64);
  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, 512, 64);
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const x0 = i * 51.2;
    ctx.strokeStyle = '#d8d8d8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, 46);
    ctx.bezierCurveTo(x0 + 14, 8, x0 + 34, 8, x0 + 30, 30);
    ctx.bezierCurveTo(x0 + 28, 42, x0 + 18, 38, x0 + 22, 30);
    ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 30, 30);
    ctx.bezierCurveTo(x0 + 40, 54, x0 + 50, 44, x0 + 50, 20);
    ctx.stroke();
    ctx.fillStyle = '#ececec';
    ctx.beginPath();
    ctx.arc(x0 + 44, 50, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // 上下两道细边
  ctx.fillStyle = '#e0e0e0';
  ctx.fillRect(0, 2, 512, 4);
  ctx.fillRect(0, 58, 512, 4);
  const t = toTexture(c, { srgb: false });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const lathe = (pts: number[][], seg = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export class SnowGlobe {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  /** 晃动的部分（底座 + 球，绕底面轻轻摇） */
  private readonly rocker = new THREE.Group();
  private readonly flakeMat: THREE.ShaderMaterial;
  private busy = false;
  /** 摇晃后球里的光有多亮（0 = 平时，1 = 刚摇完），雪花亮片 / 树灯 / 窗光 / 焦散共用 */
  private readonly storm: { value: number };
  private readonly glowUpdate: () => void;

  /** warmFrom：蜡烛相对水晶球的位置（同一个父坐标系），决定烛光高光和焦散的方向 */
  constructor(warmFrom: THREE.Vector3) {
    this.group.name = 'snow-globe';
    const M = materials();
    const g = this.rocker;
    this.group.add(g);

    // —— 底座 ——
    const gold = new THREE.MeshStandardMaterial({ color: '#7d5c28', metalness: 0.85, roughness: 0.46 });
    const goldEtched = new THREE.MeshStandardMaterial({ color: '#7a5a27', metalness: 0.85, roughness: 0.5, bumpMap: scrollBump(), bumpScale: 2.2 });
    const body = mesh(
      worldUV(
        lathe([
          [0.0, 0.012],
          [0.084, 0.012],
          [0.08, 0.02],
          [0.075, 0.028],
          [0.075, 0.052],
          [0.079, 0.058],
          [0.072, 0.066],
          [0.064, BASE_H - 0.004],
          [0.0, BASE_H - 0.004],
        ]),
        'y',
      ),
      M.walnutGloss,
    );
    g.add(body);
    const foot = mesh(
      lathe([
        [0.0, 0.0],
        [0.088, 0.0],
        [0.09, 0.004],
        [0.088, 0.01],
        [0.084, 0.013],
        [0.0, 0.013],
      ]),
      gold,
    );
    g.add(foot);
    // 雕花腰带：一圈开口圆柱，UV 绕一圈正好对上 512 宽的纹样
    const band = mesh(new THREE.CylinderGeometry(0.0765, 0.0765, 0.022, 64, 1, true), goldEtched);
    band.position.y = 0.04;
    g.add(band);
    const collar = mesh(
      lathe([
        [0.05, BASE_H - 0.006],
        [0.068, BASE_H - 0.006],
        [0.07, BASE_H - 0.002],
        [0.066, BASE_H + 0.004],
        [0.058, BASE_H + 0.008],
        [0.05, BASE_H + 0.008],
      ]),
      gold,
    );
    g.add(collar);
    const shadow = contactShadow(0.27, 0.27, 0.6, 0.0022);
    this.group.add(shadow);

    // 桌面焦散微光
    const awayV = new THREE.Vector2(-warmFrom.x, -warmFrom.z);
    if (awayV.lengthSq() < 1e-6) awayV.set(1, 0);
    awayV.normalize();
    const causticMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 }, uAway: { value: new THREE.Vector2(awayV.x, -awayV.y) } },
      vertexShader: CAUSTIC_VERT,
      fragmentShader: CAUSTIC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const caustic = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), causticMat);
    caustic.rotation.x = -Math.PI / 2;
    caustic.position.y = 0.0026;
    caustic.renderOrder = 2;
    this.group.add(caustic);

    // —— 球内微缩雪景 ——
    const snow = new THREE.MeshStandardMaterial({ color: '#dcd8d0', roughness: 0.95 });
    const groundGeo = new THREE.CircleGeometry(GROUND_R, 64, 0, Math.PI * 2);
    groundGeo.rotateX(-Math.PI / 2);
    const gp = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) gp.setY(i, terrain(gp.getX(i), gp.getZ(i)));
    groundGeo.computeVertexNormals();
    const ground = mesh(groundGeo, snow, { cast: false });
    ground.position.y = GROUND;
    // 雪地以下：一整块积雪填满球底。法线改成水平朝外（像从侧面看一圈雪壁）：
    // 原始法线朝下 → 全黑；朝上 → 被近处的蜡烛照得像一只发亮的碗
    const capGeo = new THREE.SphereGeometry(R * 0.985, 48, 10, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36);
    const cn = capGeo.attributes.normal as THREE.BufferAttribute;
    const cpos = capGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cn.count; i++) {
      const l = Math.hypot(cpos.getX(i), cpos.getZ(i)) || 1;
      cn.setXYZ(i, cpos.getX(i) / l, 0.15, cpos.getZ(i) / l);
    }
    // 颜色压暗：它在雪地下面，透过玻璃看是背光的积雪（同样受光的话会像一只发亮的碗）
    const cap = mesh(capGeo, new THREE.MeshStandardMaterial({ color: '#7a756e', roughness: 0.95 }), { cast: false });
    cap.position.y = CY;
    const scene = new THREE.Group();
    scene.add(ground, cap);

    // 迷你圣诞树 + 两棵小松：和大圣诞树同一套针叶簇（实例化，一次绘制；材质共用，不新增着色器）
    const rng = new Rng(2412);
    const sprigs: SprigPlacement[] = [];
    const fir = (x: number, z: number, height: number, radius: number, tint: number, density: number) => {
      const y0 = GROUND + terrain(x, z);
      const rows = Math.round(height / 0.0055);
      for (let k = 0; k < rows; k++) {
        const t = k / (rows - 1);
        const y = y0 + 0.008 * (height / 0.08) + t * height * 0.9;
        const rr = radius * Math.pow(1 - t, 0.95) + 0.002;
        const n = Math.max(3, Math.round(density * (5 + 9 * (1 - t))));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + k * 0.9 + rng.range(-0.25, 0.25);
          const dir = new THREE.Vector3(Math.cos(a), -0.35 - 0.25 * (1 - t), Math.sin(a));
          sprigs.push({
            base: new THREE.Vector3(x + Math.cos(a) * 0.0015, y, z + Math.sin(a) * 0.0015),
            dir,
            up: new THREE.Vector3(0, 1, 0),
            length: rr * rng.range(1.0, 1.2),
            width: rr * rng.range(0.55, 0.7),
            tint: tint * rng.range(0.85, 1.1),
            twist: rng.range(-0.4, 0.4),
          });
        }
      }
      // 树尖：一簇朝上
      sprigs.push({ base: new THREE.Vector3(x, y0 + height * 0.88, z), dir: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, 1), length: height * 0.12, width: height * 0.06, tint, twist: 0 });
    };
    const treeX = -0.024;
    const treeZ = -0.014;
    const treeH = 0.082;
    fir(treeX, treeZ, treeH, 0.025, 0.9, 1);
    fir(0.0, -0.05, 0.042, 0.015, 0.7, 1.1);
    fir(0.05, -0.03, 0.034, 0.013, 0.75, 1.1);
    fir(-0.056, 0.02, 0.03, 0.012, 0.72, 1.1);
    const firs = createSprigs(sprigs, '#ffffff');
    firs.castShadow = false;
    firs.receiveShadow = false;
    scene.add(firs);
    const trunkM = mesh(new THREE.CylinderGeometry(0.0022, 0.003, 0.012, 8), new THREE.MeshStandardMaterial({ color: '#3a2414', roughness: 1 }), { cast: false });
    trunkM.position.set(treeX, GROUND + terrain(treeX, treeZ) + 0.006, treeZ);
    scene.add(trunkM);
    // 树顶金星（做旧金，微微自发光）
    const star = mesh(new THREE.OctahedronGeometry(0.0045, 0), new THREE.MeshStandardMaterial({ color: '#8a6a2a', metalness: 0.8, roughness: 0.35, emissive: '#ffb347', emissiveIntensity: 0.7 }), { cast: false });
    star.position.set(treeX, GROUND + terrain(treeX, treeZ) + treeH + 0.005, treeZ);
    star.scale.set(1, 1.35, 0.45);
    scene.add(star);
    // 树灯：沿树冠绕几圈的暖金小光点（一点点在针叶外面）
    const NB = 28;
    const bpos = new Float32Array(NB * 3);
    const bseed = new Float32Array(NB);
    const ty0 = GROUND + terrain(treeX, treeZ);
    for (let i = 0; i < NB; i++) {
      const t = (i + 0.5) / NB;
      const y = ty0 + 0.012 + t * treeH * 0.78;
      const rr = 0.027 * Math.pow(1 - t, 0.95) + 0.002;
      const a = t * Math.PI * 2 * 3.3 + rng.range(-0.25, 0.25);
      bpos.set([treeX + Math.cos(a) * rr, y, treeZ + Math.sin(a) * rr], i * 3);
      bseed[i] = rng.float();
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    bg.setAttribute('aSeed', new THREE.BufferAttribute(bseed, 1));
    const bulbMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale, uOn: { value: 1 } },
      vertexShader: BULB_VERT,
      fragmentShader: BULB_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bulbs = new THREE.Points(bg, bulbMat);
    bulbs.renderOrder = 2;
    scene.add(bulbs);

    // 小木屋
    const cabX = 0.026;
    const cabZ = 0.014;
    const cabin = buildCabin(snow);
    cabin.position.set(cabX, GROUND + terrain(cabX, cabZ) - 0.0012, cabZ);
    cabin.rotation.y = -0.55;
    scene.add(cabin);
    // 窗里透出的暖光洒在门前的雪地上（一小块加法光斑，亮度跟着窗光走）
    const spillMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 1 } },
      vertexShader: CAUSTIC_VERT,
      fragmentShader: /* glsl */ `
        uniform float uI;
        varying vec2 vP;
        void main() {
          float a = exp(-dot(vP * vec2(1.0, 1.6), vP * vec2(1.0, 1.6)) / 0.00022) * uI;
          gl_FragColor = vec4(vec3(1.0, 0.55, 0.22) * a * 0.55, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), spillMat);
    spill.rotation.x = -Math.PI / 2;
    const spillLocal = new THREE.Vector3(0, 0, 0.024).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.55);
    spill.position.set(cabX + spillLocal.x, GROUND + terrain(cabX + spillLocal.x, cabZ + spillLocal.z) + 0.0008, cabZ + spillLocal.z);
    spill.renderOrder = 2;
    scene.add(spill);

    // 一段小篱笆
    const fence: THREE.BufferGeometry[] = [];
    const fenceMat = new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.9 });
    const fa0 = 2.15;
    const fa1 = 2.15 + 4 * 0.16;
    for (let i = 0; i < 5; i++) {
      const a = fa0 + i * 0.16;
      const x = Math.cos(a) * GROUND_R * 0.74;
      const z = Math.sin(a) * GROUND_R * 0.74;
      fence.push(new THREE.BoxGeometry(0.0022, 0.012, 0.0022).translate(x, GROUND + terrain(x, z) + 0.005, z));
    }
    {
      const p0 = new THREE.Vector3(Math.cos(fa0) * GROUND_R * 0.74, 0, Math.sin(fa0) * GROUND_R * 0.74);
      const p1 = new THREE.Vector3(Math.cos(fa1) * GROUND_R * 0.74, 0, Math.sin(fa1) * GROUND_R * 0.74);
      const len = p0.distanceTo(p1);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const ang = Math.atan2(p1.z - p0.z, p1.x - p0.x);
      for (const yy of [0.006, 0.0095]) {
        fence.push(new THREE.BoxGeometry(len, 0.0014, 0.0014).rotateY(-ang).translate(mid.x, GROUND + terrain(mid.x, mid.z) + yy, mid.z));
      }
    }
    scene.add(mesh(mergeGeometries(fence)!, fenceMat, { cast: false }));
    g.add(scene);

    // —— 雪花 + 金银亮片 ——
    const N = 640;
    const fr = new Rng(1225);
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) seeds[i] = fr.float();
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    fg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    fg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, CY, 0), R);
    this.storm = { value: 0 };
    this.flakeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uS: { value: 1000 },
        uShakeAt: { value: 0 },
        uStorm: this.storm,
        uPointScale: shared.uPointScale,
        uGround: { value: GROUND },
        uCy: { value: CY },
        uR: { value: R },
        uTree: { value: new THREE.Vector3(treeX, ty0 + treeH * 0.45, treeZ) },
        uTint: { value: new THREE.Color('#e8e2d6') },
        uGlit: { value: new THREE.Color('#ffcf7a') },
      },
      vertexShader: FLAKE_VERT,
      fragmentShader: FLAKE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const flakes = new THREE.Points(fg, this.flakeMat);
    flakes.renderOrder = 3;
    g.add(flakes);

    // —— 玻璃：背面内壁 + 正面 ——
    const glassUniforms = { uWinCol: { value: new THREE.Color() }, uRefl: { value: 2.4 } };
    const sphere = new THREE.SphereGeometry(R, 64, 48);
    const back = new THREE.Mesh(sphere, glassMaterial(true, glassUniforms));
    back.position.y = CY;
    back.renderOrder = 1;
    const front = new THREE.Mesh(sphere, glassMaterial(false, glassUniforms));
    front.position.y = CY;
    front.renderOrder = 5;
    g.add(back, front);

    // 一天的光：窗影白天亮、夜里是淡淡的冷月光；焦散 / 树灯跟着蜡烛（摇的时候树灯和窗光一起亮起来）；雪花颜色跟着室内光
    const cool = new THREE.Color('#9fb4d8');
    const dayWin = new THREE.Color('#f2ece0');
    let candles = 1;
    this.glowUpdate = () => {
      const st = this.storm.value;
      causticMat.uniforms.uI.value = (0.22 + 0.25 * st) * candles;
      bulbMat.uniforms.uOn.value = (0.7 + 0.3 * candles) * (1 + 1.6 * st);
      spillMat.uniforms.uI.value = 1 + 1.2 * st;
    };
    onDaylight((d) => {
      const k = d.land;
      candles = d.candles;
      glassUniforms.uWinCol.value.copy(cool).multiplyScalar(0.3).lerp(dayWin.clone().multiplyScalar(0.4), k);
      (this.flakeMat.uniforms.uTint.value as THREE.Color).setRGB(0.78, 0.75, 0.7).lerp(new THREE.Color(0.9, 0.91, 0.92), k);
      this.glowUpdate();
    });

    markDynamic(this.group);

    // —— 点击：拿起来摇几下 + 暴风雪（只在茶几特写里；碰撞盒只包住球和底座，不挡旁边的摆件） ——
    const hb = hitbox(new THREE.CylinderGeometry(0.095, 0.095, CY + R, 12), 0, (CY + R) / 2, 0);
    this.group.add(hb);
    this.interactive = {
      id: 'snow-globe',
      hitboxes: [hb],
      shots: ['table'],
      hint: () => (this.busy ? '水晶球 · 雪还在落' : '水晶球 · 摇一摇'),
      onClick: () => this.shake(),
    };
  }

  private shake(): void {
    if (this.busy) return;
    this.busy = true;
    audio.play('globe');
    audio.play('magic');
    const u = this.flakeMat.uniforms;
    u.uShakeAt.value = shared.uTime.value;
    // 雪花落定（最慢 8 秒）+ 平时飘雪淡入完（到 10 秒）都在升帧期间完成
    animator.tween({
      duration: 10,
      onUpdate: (_k, t) => {
        const s = t * 10;
        u.uS.value = s;
        // 像被人拿起来摇了几下：微微离开桌面、左右晃三四下、放回去时轻轻一顿
        const env = Math.exp(-s * 2.4);
        const lift = s < 1.1 ? Math.sin((s / 1.1) * Math.PI) : 0;
        this.rocker.position.y = 0.007 * lift;
        this.rocker.position.x = 0.004 * Math.sin(s * 13) * env;
        this.rocker.rotation.z = 0.085 * Math.sin(s * 13 + 0.6) * env;
        this.rocker.rotation.x = 0.03 * Math.sin(s * 9.5 + 1) * env;
        // 球里的光：摇起来时树灯、窗光、桌上的焦散一起亮起来，随雪落下慢慢回到平时
        this.storm.value = Math.min(1, s / 0.35) * Math.exp(-Math.max(0, s - 0.6) / 3.2);
        this.glowUpdate();
      },
      onComplete: () => {
        u.uS.value = 1000;
        this.storm.value = 0;
        this.glowUpdate();
        this.rocker.position.set(0, 0, 0);
        this.rocker.rotation.set(0, 0, 0);
        this.busy = false;
      },
    });
  }
}

/* —————————————————— 球里的小木屋 —————————————————— */

/** 原木墙：一根根横放的圆木（中间亮、上下缘暗的明暗 + 深色接缝 + 一点木纹） */
function logTexture(): THREE.Texture {
  const { c, ctx } = makeCanvas(128, 128);
  const rows = 7;
  const h = 128 / rows;
  const rng = new Rng(77);
  for (let i = 0; i < rows; i++) {
    const y = i * h;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    const base = 0.85 + rng.range(-0.08, 0.08);
    const col = (k: number) => `rgb(${Math.round(92 * base * k)},${Math.round(56 * base * k)},${Math.round(32 * base * k)})`;
    g.addColorStop(0, col(0.45));
    g.addColorStop(0.35, col(1.05));
    g.addColorStop(0.7, col(0.85));
    g.addColorStop(1, col(0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 128, h);
    ctx.strokeStyle = 'rgba(30,16,8,0.35)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const yy = y + h * rng.range(0.3, 0.7);
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(40, yy + rng.range(-1.5, 1.5), 90, yy + rng.range(-1.5, 1.5), 128, yy);
      ctx.stroke();
    }
  }
  return toTexture(c);
}

/** 亮着灯的小窗：暖光（中心更亮）+ 深色窗框和十字窗格 */
function windowTexture(): THREE.Texture {
  const { c, ctx } = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 36, 4, 32, 36, 40);
  g.addColorStop(0, '#ffd08a');
  g.addColorStop(0.6, '#f59a40');
  g.addColorStop(1, '#a8501c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#2a170c';
  ctx.fillRect(0, 0, 64, 7);
  ctx.fillRect(0, 57, 64, 7);
  ctx.fillRect(0, 0, 7, 64);
  ctx.fillRect(57, 0, 7, 64);
  ctx.fillRect(29, 0, 6, 64);
  ctx.fillRect(0, 29, 64, 6);
  return toTexture(c, { repeat: false });
}

/** 原木小屋：墙 + 山墙 + 带出檐的木屋顶盖一层厚雪 + 石砌烟囱 + 亮灯的窗 + 木门。原点在地面中心，正面朝 +z */
function buildCabin(snow: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const W = 0.034;
  const D = 0.026;
  const H = 0.02;
  const rise = 0.012;
  const logMat = new THREE.MeshStandardMaterial({ map: logTexture(), roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#2e1a0e', roughness: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(W, H, D).translate(0, H / 2, 0), logMat, { cast: false }));
  // 山墙（两端的三角）：一根横贯的三棱柱
  const gable = new THREE.Shape();
  gable.moveTo(-D / 2, 0);
  gable.lineTo(D / 2, 0);
  gable.lineTo(0, rise);
  gable.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: W, bevelEnabled: false });
  gableGeo.translate(0, 0, -W / 2);
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(0, H, 0);
  g.add(mesh(gableGeo, logMat, { cast: false }));
  // 四角立柱
  const posts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) posts.push(new THREE.BoxGeometry(0.003, H + 0.001, 0.003).translate((sx * W) / 2, H / 2, (sz * D) / 2));
  g.add(mesh(mergeGeometries(posts)!, darkWood, { cast: false }));
  // 屋顶：两坡，每坡一块薄木板 + 一层圆角厚雪，四周出檐
  const slope = Math.atan2(rise, D / 2);
  const run = Math.hypot(rise, D / 2) + 0.004;
  for (const s of [-1, 1]) {
    const side = new THREE.Group();
    const board = mesh(new THREE.BoxGeometry(W + 0.007, 0.0014, run), darkWood, { cast: false });
    const cap = mesh(new RoundedBoxGeometry(W + 0.008, 0.0042, run + 0.001, 2, 0.0016), snow, { cast: false });
    cap.position.y = 0.0026;
    side.add(board, cap);
    // 坡的中点（从檐口到屋脊），再沿坡向外挪一点做出檐
    side.position.set(0, H + rise / 2 - 0.0006, (s * D) / 4 + s * 0.0016);
    side.rotation.x = s * slope;
    g.add(side);
  }
  // 石砌烟囱 + 雪帽
  const chim = mesh(new THREE.BoxGeometry(0.0048, 0.014, 0.0048).translate(0.009, H + 0.009, -0.005), new THREE.MeshStandardMaterial({ color: '#5a524a', roughness: 0.95 }), { cast: false });
  g.add(chim);
  const chimCap = mesh(new RoundedBoxGeometry(0.0058, 0.002, 0.0058, 1, 0.0008), snow, { cast: false });
  chimCap.position.set(0.009, H + 0.0165, -0.005);
  g.add(chimCap);
  // 窗：正面两扇 + 侧面一扇；门在正面中间偏左
  const winMat = new THREE.MeshBasicMaterial({ map: windowTexture(), color: new THREE.Color(1.35, 1.35, 1.35) });
  const wins: THREE.BufferGeometry[] = [];
  for (const x of [-0.0105, 0.0085]) wins.push(new THREE.PlaneGeometry(0.0058, 0.0058).translate(x, 0.0115, D / 2 + 0.0003));
  wins.push(new THREE.PlaneGeometry(0.0058, 0.0058).rotateY(Math.PI / 2).translate(W / 2 + 0.0003, 0.0115, 0.003));
  g.add(mesh(mergeGeometries(wins)!, winMat, { cast: false }));
  g.add(mesh(new THREE.PlaneGeometry(0.0062, 0.0108).translate(-0.0012, 0.0054, D / 2 + 0.0003), darkWood, { cast: false }));
  return g;
}
