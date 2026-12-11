/**
 * 拱形窗：深色木窗框 + 窗棂（拱顶放射状）+ 霜花玻璃 + 窗台 + 窗上花环，
 * 窗外：极光夜空背景板（远山、松林剪影、星空；极光是会打褶的帘幕 + 流动的竖向光柱 + 底边亮线和粉边，
 * 点窗时换色并有一道亮光扫过整片极光，屋里被极光的颜色映亮一下）+ GPU 飘雪。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { animator, ease } from '../app/Animator';
import { day, onDaylight } from '../app/daylight';
import { settings } from '../app/settings';
import { audio } from '../audio/AudioEngine';
import { ROOM, SKY, WINDOW } from '../config/layout';
import { PALETTE } from '../config/palette';
import { particles } from '../effects/Particles';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { NOISE_GLSL, shared } from '../shaders/common';
import { frostTexture, makeCanvas, toTexture } from '../textures/procedural';
import { Rng } from '../utils/random';
import { createFairyLights, createSprigs, type SprigPlacement } from './Foliage';
import { mesh, worldUV } from './helpers';
import { materials } from './materials';
import { archPath } from './Room';

const SKY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** 窗口在背景板上可见的 UV 范围约为 u∈[0.36,0.71]，v∈[0.24,0.8] */
const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAurora;
uniform float uBurst;
uniform vec3 uAurA;
uniform vec3 uAurB;
uniform vec3 uAurC;
// 一天的光（app/daylight.ts）：天色、太阳、云、星星多少、雪地被照亮的程度
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
uniform vec3 uSunColor;
uniform vec2 uSun;
uniform float uSunI;
uniform float uStars;
uniform float uCloud;
uniform vec3 uCloudColor;
uniform float uLand;
varying vec2 vUv;
${NOISE_GLSL}
#define AUR_STEPS 50.0

// —— 极光（nimitz「Auroras」2017，见 main 里的注释）——
mat2 aurMm2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
const mat2 aurM2 = mat2(0.95534, 0.29552, -0.29552, 0.95534);
float aurTri(float x) { return clamp(abs(fract(x) - 0.5), 0.01, 0.49); }
vec2 aurTri2(vec2 p) { return vec2(aurTri(p.x) + aurTri(p.y), aurTri(p.y + aurTri(p.x))); }
float aurNoise(vec2 p, float spd) {
  float z = 1.8;
  float z2 = 2.5;
  float rz = 0.0;
  p *= aurMm2(p.x * 0.06);
  vec2 bp = p;
  for (float i = 0.0; i < 5.0; i++) {
    vec2 dg = aurTri2(bp * 1.85) * 0.75;
    dg *= aurMm2(uTime * spd);
    p -= dg / z2;
    bp *= 1.3;
    z2 *= 0.45;
    z *= 0.42;
    p *= 1.21 + (rz - 1.0) * 0.02;
    rz += aurTri(p.x + aurTri(p.y)) * z;
    p *= -aurM2;
  }
  return clamp(1.0 / pow(rz * 29.0, 1.3), 0.0, 0.55);
}
float aurHash(vec2 n) { return fract(sin(dot(n, vec2(12.9898, 4.1414))) * 43758.5453); }
// 原作的颜色是 sin 调色板（低层绿、往上青、再往上紫）；这里换成三段 uniform 色，默认配色和原作一致
vec4 aurora(vec3 ro, vec3 rd) {
  vec4 col = vec4(0.0);
  vec4 avgCol = vec4(0.0);
  float jit = aurHash(gl_FragCoord.xy);
  for (float i = 0.0; i < AUR_STEPS; i++) {
    float of = 0.006 * jit * smoothstep(0.0, 15.0, i);
    float pt = ((0.8 + pow(i, 1.4) * 0.002) - ro.y) / (rd.y * 2.0 + 0.4);
    pt -= of;
    vec3 bpos = ro + pt * rd;
    float rzt = aurNoise(bpos.zx, 0.06);
    float h = i / AUR_STEPS;
    vec3 c = mix(uAurA, uAurB, smoothstep(0.05, 0.45, h));
    c = mix(c, uAurC, smoothstep(0.4, 0.95, h));
    vec4 col2 = vec4(c * rzt, rzt);
    avgCol = mix(avgCol, col2, 0.5);
    col += avgCol * exp2(-i * 0.065 - 2.5) * smoothstep(0.0, 5.0, i);
  }
  col *= clamp(rd.y * 15.0 + 0.4, 0.0, 1.0);
  return col * 1.8;
}
void main() {
  vec2 p = vUv;
  vec3 col = mix(uSkyHor, uSkyTop, smoothstep(0.32, 0.95, p.y));
  // 太阳：小而亮的日轮 + 大片柔和的光晕（地平线以下时只剩晕）
  vec2 sd = (p - uSun) * vec2(1.0, 1.15);
  float sdl = length(sd);
  col += uSunColor * uSunI * (exp(-sdl * sdl * 1400.0) * 2.4 + exp(-sdl * 7.0) * 0.32);
  // 云：几条缓慢移动的横向云带，被太阳那一侧照亮
  float cn = fbm3(vec2(p.x * 2.6 + uTime * 0.003, p.y * 9.0)) * 0.7 + fbm3(vec2(p.x * 7.0 - uTime * 0.002, p.y * 18.0)) * 0.3;
  float cmask = smoothstep(0.48, 0.72, cn) * smoothstep(0.4, 0.58, p.y) * uCloud;
  vec3 cc = uCloudColor * (0.75 + 0.35 * exp(-sdl * 3.0));
  col = mix(col, cc, cmask * 0.85);

  // 星空
  vec2 sp = p * vec2(230.0, 220.0);
  vec2 cell = floor(sp);
  vec2 f = fract(sp) - 0.5;
  float h = hash12(cell);
  vec2 off = vec2(hash12(cell + 1.7), hash12(cell + 9.2)) - 0.5;
  float star = step(0.975, h) * (1.0 - smoothstep(0.0, 0.16, length(f - off * 0.6)));
  star *= 0.55 + 0.45 * sin(uTime * (0.8 + h * 2.5) + h * 60.0);
  col += vec3(0.75, 0.82, 1.0) * star * (0.6 + 1.2 * step(0.995, h)) * smoothstep(0.4, 0.6, p.y) * uStars * (1.0 - cmask);

  // 极光：移植自 Shadertoy「Auroras」by nimitz 2017（@stormoid，https://www.shadertoy.com/view/XtGGRt，CC BY-NC-SA 3.0）。
  // 把背景板上这一点当成从窗口往外看的视线方向，沿视线在极光层里步进采样三角波噪声，叠出会流动、会扭转的帘幕。
  // 颜色由 uniform 三段色提供（点窗时换色）；uBurst：点窗后一道亮光从左往右扫过
  vec3 ac = vec3(0.0);
  {
    vec2 q = (p - vec2(0.535, 0.405)) * vec2(2.6, 1.35);
    vec3 rd = normalize(vec3(q, 1.3));
    rd.xz *= aurMm2(sin(uTime * 0.05) * 0.2);
    if (rd.y > 0.0) {
      vec4 aur = smoothstep(0.0, 1.5, aurora(vec3(0.0, 0.0, -6.7), rd));
      float burstX = 0.25 + uBurst * 0.15;
      float burst = exp(-uBurst * 0.25) * step(0.0, uBurst);
      float wave = 1.0 + 1.1 * burst * exp(-pow((p.x - burstX) * 12.0, 2.0));
      ac = aur.rgb * wave;
      // 极光挡住它后面的星星
      col *= 1.0 - aur.a * 0.6 * uAurora;
    }
  }
  ac *= uAurora;
  col += ac * 0.95;

  // 远山（被极光微微染色）
  float m1 = 0.375 + 0.05 * fbm3(vec2(p.x * 6.0, 1.3)) + 0.025 * sin(p.x * 17.0);
  vec3 mcol = vec3(0.045, 0.06, 0.1) + ac * 0.1 + vec3(0.02, 0.03, 0.05) * smoothstep(m1 - 0.04, m1, p.y);
  // 白天：远山是被雾气冲淡的蓝灰，染上一点天边的颜色
  mcol = mix(mcol, mix(uSkyHor, vec3(0.42, 0.5, 0.62), 0.55) * 0.75, uLand);
  col = mix(col, mcol, (1.0 - smoothstep(-0.002, 0.002, p.y - m1)));

  // 近处雪地
  float m2 = 0.33 + 0.012 * sin(p.x * 23.0) + 0.01 * fbm3(vec2(p.x * 12.0, 4.0));
  vec3 gcol = mix(vec3(0.05, 0.065, 0.11), vec3(0.11, 0.14, 0.22), smoothstep(m2 - 0.12, m2, p.y)) + ac * 0.16;
  // 白天的雪地：近处偏蓝的阴影 → 远处被阳光照亮的暖白
  vec3 snowDay = mix(vec3(0.5, 0.58, 0.72), vec3(0.92, 0.9, 0.88), smoothstep(m2 - 0.14, m2, p.y)) * mix(vec3(1.0), uSunColor, 0.35);
  gcol = mix(gcol, snowDay, uLand);
  col = mix(col, gcol, (1.0 - smoothstep(-0.002, 0.002, p.y - m2)));

  // 松林剪影
  float px = p.x * 70.0;
  float id = floor(px);
  float fx = fract(px) - 0.5 + (hash12(vec2(id, 2.0)) - 0.5) * 0.4;
  float th = 0.03 + 0.06 * hash12(vec2(id, 7.0));
  float present = step(0.35, hash12(vec2(id, 11.0)));
  float tb = m2 + 0.004;
  float ty = (p.y - tb) / th;
  float tier = fract(ty * 4.0);
  float halfW = (1.0 - ty) * 0.48 * (0.75 + 0.25 * tier);
  float tree = present * step(0.0, ty) * step(ty, 1.0) * step(abs(fx), halfW);
  col = mix(col, mix(vec3(0.008, 0.014, 0.02) + ac * 0.03, vec3(0.06, 0.1, 0.08), uLand), tree);

  // 远处小屋的暖窗点
  vec2 cab = (p - vec2(0.61, 0.343)) * vec2(1.0, 1.6);
  float cabinLit = 1.0 - uLand * 0.85;
  col += vec3(1.0, 0.6, 0.25) * exp(-dot(cab, cab) * 90000.0) * 2.5 * cabinLit;
  col += vec3(1.0, 0.55, 0.2) * exp(-dot(cab, cab) * 2500.0) * 0.05 * cabinLit;

  gl_FragColor = vec4(col, 1.0);
}`;

const SNOW_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uFade;
/** 0..1：圣诞当天的大雪（更多、更大、落得更快） */
uniform float uHeavy;
uniform vec3 uSnowTint;
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float speed = (0.16 + aSeed.w * 0.24) * (1.0 + 0.35 * uHeavy);
  // 平时只显示约 6 成的雪花，大雪时全部显示
  float shown = step(fract(aSeed.x * 7.13 + aSeed.z * 3.71), mix(0.62, 1.0, uHeavy));
  vec3 p;
  p.y = uBoxMin.y + mod(aSeed.y * uBoxSize.y - uTime * speed, uBoxSize.y);
  float sway = sin(uTime * (0.5 + aSeed.w) + aSeed.x * 40.0) * 0.07;
  p.x = uBoxMin.x + mod(aSeed.x * uBoxSize.x + uTime * 0.035 + sway, uBoxSize.x);
  p.z = uBoxMin.z + aSeed.z * uBoxSize.z;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float near = 1.0 - aSeed.z;
  vColor = uSnowTint * (0.55 + 0.6 * near);
  vAlpha = uFade * (0.5 + 0.5 * near) * (1.0 + 0.4 * uHeavy);
  gl_PointSize = shown * (0.016 + aSeed.w * 0.02) * (1.0 + 0.35 * uHeavy) * uPointScale / -mv.z;
}`;

const SNOW_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float a = (1.0 - smoothstep(0.2, 1.0, r));
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

const GLASS_FRAG = /* glsl */ `
uniform sampler2D uFrost;
uniform vec4 uFrostRect; // x0, y0, width, height（世界坐标，米）
uniform float uFrostGrow; // 清晨结霜：0 = 平时，1 = 霜花从窗格边缘长满一圈
uniform float uFrostLit;  // 白天霜花被天光照亮（0 = 夜里的冷蓝，1 = 白天的亮白）
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  // 底部与两侧的霜花：启动时烘焙好的静态遮罩
  vec2 fuv = (vWorld.xy - uFrostRect.xy) / uFrostRect.zw;
  float frost = texture2D(uFrost, fuv).r;
  frost = clamp(frost * (1.0 + uFrostGrow * 0.9) + uFrostGrow * 0.18 * smoothstep(0.02, 0.3, frost), 0.0, 1.0);
  // 室内暖光在玻璃上的淡淡反光（斜向条纹）
  float sheen = (1.0 - smoothstep(0.0, 0.45, abs(vWorld.x - ${WINDOW.x.toFixed(3)} + (vWorld.y - 2.0) * 0.55 - 0.1))) * 0.035;
  vec3 col = mix(vec3(0.55, 0.62, 0.75) * 0.32, vec3(0.92, 0.95, 1.0) * 0.85, uFrostLit) * frost + vec3(1.0, 0.6, 0.3) * sheen;
  // 霜花里的冰晶被阳光照到时一闪一闪（只在白天、只在霜厚的地方）
  vec2 cell = floor(vWorld.xy * 190.0);
  float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  float tw = max(0.0, 0.5 + 0.5 * sin(uTime * (1.2 + h * 2.5) + h * 40.0));
  float spark = step(0.985, h) * smoothstep(0.25, 0.6, frost) * uFrostLit * pow(tw, 8.0);
  col += vec3(1.0, 0.97, 0.9) * spark * 2.2;
  gl_FragColor = vec4(col, clamp(max(frost * 0.55 + sheen, spark), 0.0, 1.0));
}`;

const GLASS_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** 极光配色：[底边, 中段, 顶端]（线性 RGB） */
const AURORA_PALETTES: [number, number, number][][] = [
  [
    [0.12, 1.0, 0.5],
    [0.05, 0.65, 0.85],
    [0.5, 0.18, 0.85],
  ],
  [
    [1.0, 0.3, 0.6],
    [0.62, 0.24, 1.0],
    [0.22, 0.42, 1.0],
  ],
  [
    [0.2, 0.92, 1.0],
    [0.3, 0.5, 1.0],
    [0.8, 0.7, 1.0],
  ],
  [
    [0.72, 1.0, 0.3],
    [0.15, 0.95, 0.55],
    [0.95, 0.3, 0.6],
  ],
];

/** 雪橇尾部星光（常量，飞行中每两帧复用一次，不在帧循环里 new） */
const SLEIGH_DUST = { count: 1, mix: [0, 1, 0] as [number, number, number], dir: new THREE.Vector3(-0.3, -1, 0), spread: 0.6, speed: [0.05, 0.15] as [number, number], jitter: 0.03 };

const SLEIGH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uFade;
uniform float uGain; // 一天的光：夜里 1，白天约 0.5
varying vec2 vUv;
void main() {
  // 贴图 alpha：轮廓本体 = 1，外圈模糊晕 ≤ 0.45；RGB 是颜色（白，鲁道夫的鼻子是红）
  vec4 t = texture2D(uMap, vUv);
  float body = smoothstep(0.55, 0.9, t.a);
  float halo = t.a * (1.0 - body);
  // 魔法般的金色光：轮廓发亮、外面一圈柔和的辉光（加法混合）
  vec3 tint = mix(vec3(1.0), t.rgb * vec3(1.0, 0.55, 0.5), step(t.g, 0.5) * body);
  vec3 col = tint * (vec3(1.0, 0.8, 0.46) * body * 1.05 + vec3(1.0, 0.68, 0.32) * halo * 0.9);
  gl_FragColor = vec4(col * uFade * uGain, 1.0);
}`;

/** 圣诞老人的雪橇 + 四只奔跑的驯鹿（右侧领头的是红鼻子鲁道夫），外加一圈模糊光晕（着色器里做金色辉光） */
function sleighTexture(): THREE.Texture {
  // 2048×512：画布越大，飞过窗口时轮廓越干净
  const W = 2048;
  const H = 512;
  const { c, ctx } = makeCanvas(W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  /** 一只奔跑中的驯鹿（朝右）：身体、拱起的脖子、头和口鼻、耳朵、分叉鹿角、前腿前伸 / 后腿后蹬、上翘的短尾 */
  const reindeer = (x: number, y: number, s: number, phase: number, red: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    // 身体
    ctx.beginPath();
    ctx.moveTo(62, -6);
    ctx.bezierCurveTo(50, -30, -10, -30, -52, -22);
    ctx.bezierCurveTo(-72, -18, -78, 4, -66, 16);
    ctx.bezierCurveTo(-40, 26, 20, 26, 48, 20);
    ctx.bezierCurveTo(66, 16, 70, 6, 62, -6);
    ctx.fill();
    // 脖子 + 头
    ctx.beginPath();
    ctx.moveTo(40, -18);
    ctx.bezierCurveTo(58, -40, 70, -66, 86, -80);
    ctx.lineTo(102, -70);
    ctx.bezierCurveTo(88, -52, 76, -24, 64, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(98, -78, 20, 12, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(118, -68, 12, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // 耳朵
    ctx.beginPath();
    ctx.moveTo(86, -86);
    ctx.lineTo(74, -100);
    ctx.lineTo(90, -92);
    ctx.fill();
    // 鹿角：主枝 + 三个分叉
    ctx.lineWidth = 5;
    for (const side of [0, 1]) {
      const ox = side ? 4 : -6;
      ctx.beginPath();
      ctx.moveTo(92 + ox, -88);
      ctx.bezierCurveTo(88 + ox, -110, 78 + ox, -126, 62 + ox, -136);
      ctx.moveTo(86 + ox, -106);
      ctx.lineTo(100 + ox, -122);
      ctx.moveTo(78 + ox, -122);
      ctx.lineTo(86 + ox, -142);
      ctx.moveTo(68 + ox, -131);
      ctx.lineTo(58 + ox, -146);
      ctx.stroke();
    }
    // 腿：前腿向前伸、后腿向后蹬（相位让四只的步子错开）
    ctx.lineWidth = 9;
    const kick = Math.sin(phase) * 8;
    const leg = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(bx, by, cx, cy);
      ctx.stroke();
    };
    leg(46, 12, 74, 30 + kick, 92, 22 + kick);
    leg(36, 14, 60, 40 - kick, 82, 40 - kick);
    leg(-50, 12, -80, 26 - kick, -104, 22 - kick);
    leg(-56, 10, -76, 36 + kick, -98, 40 + kick);
    // 小尾巴
    ctx.lineWidth = 7;
    leg(-68, -12, -80, -22, -84, -30);
    ctx.restore();
    if (red) {
      // 鲁道夫的红鼻子（RGB 里画成红色，着色器按颜色上色 → 发红光）
      // save/restore：红色只用于鼻子，不能漏给后面画的雪橇、礼物袋和圣诞老人
      ctx.save();
      ctx.fillStyle = '#ff2a20';
      ctx.beginPath();
      ctx.arc(x + 130 * s, y - 70 * s, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const draw = () => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    // 四只驯鹿，两两错开一点高度，领头的是鲁道夫
    const deer: [number, number, number][] = [
      [1180, 250, 0.9],
      [1430, 226, 0.9],
      [1680, 204, 0.9],
      [1925, 182, 0.88],
    ];
    deer.forEach(([x, y, s], i) => reindeer(x, y, s, i * 1.7, i === deer.length - 1));
    // 缰绳：从圣诞老人手里分到每只驯鹿的胸前
    ctx.lineWidth = 3;
    for (const [x, y, s] of deer) {
      ctx.beginPath();
      ctx.moveTo(760, 236);
      ctx.quadraticCurveTo((760 + x) / 2, 300, x + 50 * s, y - 2 * s);
      ctx.stroke();
    }
    // 雪橇车身：后高前低，前端向上卷起
    ctx.beginPath();
    ctx.moveTo(300, 330);
    ctx.bezierCurveTo(290, 250, 320, 190, 380, 186);
    ctx.lineTo(420, 186);
    ctx.bezierCurveTo(430, 230, 470, 250, 560, 252);
    ctx.lineTo(760, 252);
    ctx.bezierCurveTo(820, 252, 850, 220, 846, 186);
    ctx.bezierCurveTo(844, 160, 816, 152, 806, 170);
    ctx.bezierCurveTo(798, 184, 820, 196, 826, 186);
    ctx.bezierCurveTo(830, 260, 790, 330, 700, 336);
    ctx.lineTo(360, 340);
    ctx.closePath();
    ctx.fill();
    // 滑橇：两根支柱 + 前端卷起的长滑板
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(250, 392);
    ctx.lineTo(820, 392);
    ctx.bezierCurveTo(900, 392, 930, 340, 896, 314);
    ctx.bezierCurveTo(874, 298, 852, 320, 872, 334);
    ctx.stroke();
    ctx.lineWidth = 8;
    for (const sx of [400, 640]) {
      ctx.beginPath();
      ctx.moveTo(sx, 336);
      ctx.lineTo(sx - 12, 392);
      ctx.stroke();
    }
    // 身后鼓鼓的礼物袋（扎口）
    ctx.beginPath();
    ctx.moveTo(330, 200);
    ctx.bezierCurveTo(250, 120, 300, 30, 400, 40);
    ctx.bezierCurveTo(470, 50, 500, 140, 470, 196);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(392, 44);
    ctx.lineTo(372, 12);
    ctx.lineTo(416, 22);
    ctx.fill();
    // 圣诞老人：圆滚滚的身子、伸向前的手臂（握缰绳）、脑袋、胡子、往后飘的帽子 + 毛球
    ctx.beginPath();
    ctx.ellipse(610, 180, 82, 76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(650, 170);
    ctx.quadraticCurveTo(720, 200, 760, 236);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(762, 238, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(640, 84, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(612, 96);
    ctx.bezierCurveTo(630, 150, 690, 150, 676, 92);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(604, 70);
    ctx.bezierCurveTo(600, 30, 640, 20, 676, 54);
    ctx.bezierCurveTo(620, 30, 560, 40, 520, 76);
    ctx.lineTo(604, 70);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(516, 80, 15, 0, Math.PI * 2);
    ctx.fill();
  };
  /** 在实心轮廓上刻出细缝（擦掉 alpha）：大块发光面被分成几块，细节才读得出来 */
  const carve = () => {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    const cut = (w: number, path: () => void) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      path();
      ctx.stroke();
    };
    // 雪橇上沿：把圣诞老人和礼物袋从车身上分开
    cut(7, () => {
      ctx.moveTo(300, 252);
      ctx.bezierCurveTo(300, 210, 330, 190, 380, 190);
      ctx.lineTo(420, 190);
      ctx.bezierCurveTo(432, 234, 472, 256, 560, 258);
      ctx.lineTo(770, 258);
    });
    // 车身侧面的卷草纹
    cut(5, () => {
      ctx.moveTo(350, 312);
      ctx.bezierCurveTo(440, 326, 600, 326, 730, 300);
      ctx.moveTo(760, 288);
      ctx.arc(744, 288, 16, 0, Math.PI * 1.6);
    });
    // 圣诞老人：腰带、胡子下缘、帽檐、手臂下缘
    cut(7, () => {
      ctx.moveTo(532, 200);
      ctx.quadraticCurveTo(610, 222, 690, 196);
    });
    cut(5, () => {
      ctx.moveTo(604, 106);
      ctx.quadraticCurveTo(640, 122, 680, 102);
      ctx.moveTo(598, 72);
      ctx.quadraticCurveTo(640, 56, 682, 70);
      ctx.moveTo(660, 192);
      ctx.quadraticCurveTo(712, 216, 744, 248);
    });
    // 礼物袋扎口
    cut(6, () => {
      ctx.moveTo(374, 50);
      ctx.lineTo(420, 42);
    });
    ctx.restore();
  };
  // 外圈柔光晕（模糊、半透明）+ 清晰轮廓：着色器里轮廓发金光、光晕做柔和的辉光
  ctx.filter = 'blur(16px)';
  ctx.globalAlpha = 0.45;
  draw();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  draw();
  carve();
  return toTexture(c, { repeat: false, aniso: true });
}

export class ArchedWindow {
  readonly group = new THREE.Group();
  readonly moonLight: THREE.SpotLight;
  private skyMat: THREE.ShaderMaterial;
  private snowMat: THREE.ShaderMaterial;
  private snow: THREE.Points;
  private auroraTarget = 1;
  private snowTarget = 1;
  /** 当前极光三段色（直接作为 uniform 的值，渐变时原地修改） */
  private aur = AURORA_PALETTES[0].map((c) => new THREE.Color(...c));
  private palette = 0;
  private auroraBoost = 1;
  /** 窗户进来的光：一天的光给的底色 / 强度；夜里再叠一层极光的颜色（点窗极光爆发时更亮） */
  private readonly winBase = new THREE.Color();
  private winI = 0;
  private burstGlow = 0;
  private readonly tmpCol = new THREE.Color();
  private sleigh: THREE.Mesh;
  private flying = false;
  /** 圣诞当天：大雪 + 雪橇每半小时自己飞过一次（不响铃，不打扰） */
  private christmas = false;
  private heavyTarget = 0;
  private sleighTimer = 0;
  readonly interactive: Interactive;
  /** 点窗户时额外通知（窗外正在放烟花时多放一朵，由 App 接） */
  onWish: (() => void) | null = null;

  constructor() {
    this.group.name = 'arched-window';
    const M = materials();
    const W = WINDOW;
    const zWall = ROOM.backZ;
    const frameMat = M.paintedTrim;

    // —— 窗框（拱形外框，挤出） ——
    const ft = 0.07;
    const outer = new THREE.Shape();
    archPath(outer, W.x, W.halfWidth + 0.02, W.sillY, W.springY);
    const innerHole = new THREE.Path();
    archPath(innerHole, W.x, W.halfWidth - ft, W.sillY + ft, W.springY, true);
    outer.holes.push(innerHole);
    const frameGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 40 });
    const frame = mesh(frameGeo, frameMat);
    frame.position.z = zWall - 0.12;
    this.group.add(frame);

    // 室内侧装饰贴脸（拱形线脚）
    const casing = new THREE.Shape();
    archPath(casing, W.x, W.halfWidth + 0.1, W.sillY, W.springY);
    const casingHole = new THREE.Path();
    archPath(casingHole, W.x, W.halfWidth, W.sillY, W.springY, true);
    casing.holes.push(casingHole);
    const casingGeo = new THREE.ExtrudeGeometry(casing, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 40 });
    worldUV(casingGeo, 'y');
    const casingMesh = mesh(casingGeo, M.wainscot);
    casingMesh.position.z = zWall;
    this.group.add(casingMesh);
    // 拱心石
    const key = mesh(new THREE.BoxGeometry(0.12, 0.16, 0.05), M.wainscot);
    key.position.set(W.x, W.topY + 0.06, zWall + 0.03);
    this.group.add(key);

    // —— 窗棂 ——
    const bars: THREE.BufferGeometry[] = [];
    const bw = 0.028;
    const zb = zWall - 0.09;
    const addBar = (x: number, y: number, len: number, rotZ: number) => {
      const b = new THREE.BoxGeometry(bw, len, 0.035);
      b.rotateZ(rotZ);
      b.translate(x, y, zb);
      bars.push(b);
    };
    const innerHalf = W.halfWidth - ft;
    addBar(W.x, (W.sillY + W.springY) / 2, W.springY - W.sillY, 0);
    for (const fy of [0.33, 0.66]) {
      const y = W.sillY + (W.springY - W.sillY) * fy;
      addBar(W.x, y, innerHalf * 2, Math.PI / 2);
    }
    addBar(W.x, W.springY, innerHalf * 2, Math.PI / 2);
    for (const a of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
      const len = innerHalf;
      addBar(W.x + Math.cos(a) * len * 0.5, W.springY + Math.sin(a) * len * 0.5, len, a - Math.PI / 2);
    }
    const hub = new THREE.TorusGeometry(innerHalf * 0.34, bw * 0.5, 6, 24, Math.PI);
    hub.translate(W.x, W.springY, zb);
    bars.push(hub);
    this.group.add(mesh(mergeGeometries(bars), frameMat));

    // —— 窗台 ——
    const sill = mesh(worldUV(new THREE.BoxGeometry(W.halfWidth * 2 + 0.3, 0.045, 0.32), 'x'), M.walnutGloss);
    sill.position.set(W.x, W.sillY - 0.02, zWall - 0.02);
    this.group.add(sill);
    // 窗外积雪
    const snowLedge = mesh(new THREE.BoxGeometry(W.halfWidth * 2, 0.05, 0.12), new THREE.MeshStandardMaterial({ color: '#c8d4ea', roughness: 0.9, emissive: '#223355', emissiveIntensity: 0.25 }), { cast: false });
    snowLedge.position.set(W.x, W.sillY + 0.01, zWall - 0.2);
    this.group.add(snowLedge);

    // —— 玻璃（霜花 + 反光） ——
    const glassW = (W.halfWidth - ft) * 2;
    const glassH = W.topY - ft - (W.sillY + ft);
    const glassShape = new THREE.Shape();
    archPath(glassShape, W.x, W.halfWidth - ft + 0.01, W.sillY + ft - 0.01, W.springY);
    const glass = new THREE.Mesh(
      new THREE.ShapeGeometry(glassShape, 32),
      new THREE.ShaderMaterial({
        uniforms: {
          uFrost: { value: frostTexture(glassW, glassH) },
          uFrostRect: { value: new THREE.Vector4(W.x - glassW / 2, W.sillY + ft, glassW, glassH) },
          uFrostGrow: { value: 0 },
          uFrostLit: { value: 0 },
          uTime: shared.uTime,
        },
        vertexShader: GLASS_VERT,
        fragmentShader: GLASS_FRAG,
        transparent: true,
        depthWrite: false,
      }),
    );
    glass.position.z = zWall - 0.1;
    glass.renderOrder = 2;
    this.group.add(glass);
    // 一天的光：清晨 5–7 点霜花慢慢长满窗格边缘，8:30 以后太阳出来渐渐化掉
    const gu = (glass.material as THREE.ShaderMaterial).uniforms;
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    onDaylight((d) => {
      gu.uFrostGrow.value = smooth(4.5, 7.0, d.hour) * (1 - smooth(8.5, 10.5, d.hour));
      gu.uFrostLit.value = d.land;
    });

    // —— 窗外：夜空背景板 ——
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uAurora: { value: 1 },
        uBurst: { value: 1000 },
        uAurA: { value: this.aur[0] },
        uAurB: { value: this.aur[1] },
        uAurC: { value: this.aur[2] },
        // 直接引用一天的光的状态对象（每帧原地更新）：不需要逐帧拷贝
        uSkyTop: { value: day.skyTop },
        uSkyHor: { value: day.skyHor },
        uSunColor: { value: day.sun },
        uSun: { value: new THREE.Vector2() },
        uSunI: { value: 0 },
        uStars: { value: 1 },
        uCloud: { value: 0 },
        uCloudColor: { value: day.cloudColor },
        uLand: { value: 0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(SKY.width, SKY.height), this.skyMat);
    sky.position.copy(SKY.center);
    this.group.add(sky);

    // —— 窗外飘雪 ——
    const N = 680;
    const rng = new Rng(1212);
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) seeds[i] = rng.float();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    const boxMin = new THREE.Vector3(W.x - 1.6, 0.4, SKY.center.z + 0.3);
    const boxSize = new THREE.Vector3(3.6, 3.6, zWall - 0.3 - boxMin.z);
    g.boundingSphere = new THREE.Sphere(boxMin.clone().addScaledVector(boxSize, 0.5), boxSize.length() * 0.6);
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uPointScale: shared.uPointScale,
        uFade: { value: 1 },
        uHeavy: { value: 0 },
        uSnowTint: { value: day.snow },
        uBoxMin: { value: boxMin },
        uBoxSize: { value: boxSize },
      },
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snow = new THREE.Points(g, this.snowMat);
    this.snow.renderOrder = 1;
    this.group.add(this.snow);

    // —— 窗上花环 ——
    this.buildWreath();

    // —— 月光（冷色，从窗口斜射入室内，无阴影） ——
    this.moonLight = new THREE.SpotLight(PALETTE.moon, 5, 6, 0.55, 1, 2);
    this.moonLight.position.set(W.x, 2.7, zWall + 0.1);
    this.moonLight.target.position.set(W.x - 0.7, 0, zWall + 1.9);
    this.group.add(this.moonLight, this.moonLight.target);

    settings.watch('aurora', (v) => (this.auroraTarget = v ? 1 : 0));
    settings.watch('snow', (v) => (this.snowTarget = v ? 1 : 0));
    // 一天的光：窗外天色 / 太阳 / 云 / 星星，窗户进来的光（夜里是冷月光，白天是阳光）
    onDaylight((d) => {
      const u = this.skyMat.uniforms;
      u.uSun.value.set(d.sunX, d.sunY);
      u.uSunI.value = d.sunI;
      u.uStars.value = d.stars;
      u.uCloud.value = d.cloud;
      u.uLand.value = d.land;
      this.winBase.copy(d.win);
      this.winI = d.winI;
    });

    // —— 圣诞雪橇（窗外远处飞过，只透过窗洞可见；平时隐藏，不参与绘制） ——
    this.sleigh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.275),
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: sleighTexture() }, uFade: { value: 0 }, uGain: { value: 1 } },
        vertexShader: SKY_VERT,
        fragmentShader: SLEIGH_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.sleigh.visible = false;
    this.sleigh.renderOrder = 1;
    this.group.add(this.sleigh);
    // 白天亮天空上的加法辉光收一半，不像第二个太阳
    onDaylight((d) => ((this.sleigh.material as THREE.ShaderMaterial).uniforms.uGain.value = 1 - 0.5 * d.land));

    // —— 点窗：换一片极光 + 召唤雪橇 ——
    const hb = hitbox(new THREE.BoxGeometry(W.halfWidth * 2 + 0.1, W.topY - W.sillY + 0.1, 0.2), W.x, (W.sillY + W.topY) / 2, zWall - 0.05);
    this.group.add(hb);
    this.interactive = {
      id: 'window',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => '窗外 · 换一片极光，看看谁会飞过',
      onClick: () => this.wish(),
    };
  }

  /** 节日模式（由 App 按日历切换） */
  setChristmas(on: boolean): void {
    this.christmas = on;
    this.heavyTarget = on ? 1 : 0;
    // 进入圣诞模式 20 秒后先飞一次
    this.sleighTimer = 20;
  }

  private wish(): void {
    audio.play('magic');
    this.onWish?.();
    // 极光换色：2.4 秒渐变，过程中亮度微微上扬
    const from = this.aur.map((c) => c.clone());
    this.palette = (this.palette + 1) % AURORA_PALETTES.length;
    const to = AURORA_PALETTES[this.palette].map((c) => new THREE.Color(...c));
    animator.tween({
      duration: 2.4,
      ease: ease.inOutSine,
      onUpdate: (k, t) => {
        for (let i = 0; i < 3; i++) this.aur[i].copy(from[i]).lerp(to[i], k);
        this.auroraBoost = 1 + Math.sin(t * Math.PI) * 0.25;
      },
      onComplete: () => (this.auroraBoost = 1),
    });
    // 极光爆发：一道亮光从左往右扫过整片极光，屋里被极光的颜色映亮一下
    const burst = this.skyMat.uniforms.uBurst;
    animator.tween({
      duration: 7,
      ease: ease.linear,
      onUpdate: (_k, t) => {
        burst.value = t * 7;
        this.burstGlow = Math.min(1, t * 7 / 0.8) * Math.exp(-t * 7 * 0.3);
      },
      onComplete: () => {
        burst.value = 1000;
        this.burstGlow = 0;
      },
    });
    this.flySleigh(true);
  }

  /** 雪橇从窗外飞过；bells = 是否响铃（自动飞过时不出声） */
  private flySleigh(bells: boolean): void {
    if (this.flying) return;
    this.flying = true;
    if (bells) window.setTimeout(() => audio.play('bells'), 500);
    const mat = this.sleigh.material as THREE.ShaderMaterial;
    const z = SKY.center.z + 1.1;
    const x0 = WINDOW.x - 1.6;
    const x1 = WINDOW.x + 2.8;
    const tail = new THREE.Vector3();
    this.sleigh.visible = true;
    let frame = 0;
    animator.tween({
      duration: 7.5,
      ease: ease.linear,
      onUpdate: (_k, t) => {
        const x = x0 + (x1 - x0) * t;
        const y = 2.35 + Math.sin(t * Math.PI) * 0.55 + Math.sin(t * 19) * 0.015;
        this.sleigh.position.set(x, y, z);
        this.sleigh.rotation.z = Math.cos(t * Math.PI) * 0.12;
        mat.uniforms.uFade.value = Math.min(1, t * 6, (1 - t) * 6);
        // 雪橇尾部撒下星光（复用全局粒子池，每两帧一颗）
        if (frame++ % 2 === 0) {
          tail.set(x - 0.42, y - 0.06, z + 0.05);
          particles().burst(tail, SLEIGH_DUST);
        }
      },
      onComplete: () => {
        this.sleigh.visible = false;
        this.flying = false;
      },
    });
  }

  private buildWreath(): void {
    const W = WINDOW;
    const rng = new Rng(3131);
    const cx = W.x;
    const cy = W.sillY + (W.springY - W.sillY) * 0.66;
    const z = ROOM.backZ - 0.05;
    const R = 0.2;
    const sprigs: SprigPlacement[] = [];
    for (let i = 0; i < 110; i++) {
      const a = rng.range(0, Math.PI * 2);
      const rr = R + rng.range(-0.04, 0.04);
      const tangent = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
      const dir = tangent.clone().multiplyScalar(rng.chance(0.5) ? 1 : -1).add(new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(rng.range(-0.4, 0.6))).add(new THREE.Vector3(0, 0, rng.range(0.1, 0.6))).normalize();
      sprigs.push({
        base: new THREE.Vector3(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z + rng.range(0, 0.04)),
        dir,
        up: new THREE.Vector3(0, 0, 1),
        length: rng.range(0.1, 0.15),
        width: rng.range(0.07, 0.1),
        tint: rng.range(0.55, 0.85),
        twist: rng.range(-0.6, 0.6),
      });
    }
    this.group.add(createSprigs(sprigs, '#e4eedc'));
    // 红浆果
    const berries = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#9a0f14', roughness: 0.3 }), 26);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 26; i++) {
      const a = rng.range(0, Math.PI * 2);
      const rr = R + rng.range(-0.05, 0.05);
      const s = rng.range(0.012, 0.018);
      m4.makeScale(s, s, s).setPosition(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z + 0.06);
      berries.setMatrixAt(i, m4);
    }
    this.group.add(berries);
    // 小灯
    const lights: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + rng.range(-0.1, 0.1);
      lights.push(new THREE.Vector3(cx + Math.cos(a) * (R + 0.02), cy + Math.sin(a) * (R + 0.02), z + 0.08));
    }
    this.group.add(createFairyLights(lights, () => rng.float()));
    // 丝绒蝴蝶结
    const M = materials();
    for (const s of [-1, 1]) {
      const loop = mesh(new THREE.TorusGeometry(0.05, 0.018, 8, 16), M.velvet);
      loop.position.set(cx + s * 0.05, cy - R - 0.02, z + 0.07);
      loop.scale.set(1, 0.7, 0.5);
      this.group.add(loop);
      const tail = mesh(new THREE.BoxGeometry(0.03, 0.12, 0.012), M.velvet);
      tail.position.set(cx + s * 0.03, cy - R - 0.1, z + 0.06);
      tail.rotation.z = s * 0.25;
      this.group.add(tail);
    }
    const knot = mesh(new THREE.SphereGeometry(0.022, 10, 8), M.velvet);
    knot.position.set(cx, cy - R - 0.02, z + 0.08);
    this.group.add(knot);
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 1.5);
    const a = this.skyMat.uniforms.uAurora;
    a.value += (this.auroraTarget * this.auroraBoost * day.aurora - a.value) * k;
    // 窗户进来的光：夜里染上一点极光的颜色（极光关掉 / 白天时就是原来的月光 / 阳光）
    const night = 1 - (this.skyMat.uniforms.uLand.value as number);
    const ak = Math.min(1, a.value) * night;
    this.tmpCol.copy(this.aur[0]).lerp(this.aur[1], 0.5);
    this.moonLight.color.copy(this.winBase).lerp(this.tmpCol, 0.4 * ak + 0.3 * this.burstGlow * night);
    this.moonLight.intensity = this.winI * (1 + 0.3 * ak + 1.2 * this.burstGlow * night);
    const s = this.snowMat.uniforms.uFade;
    s.value += (this.snowTarget - s.value) * k;
    this.snow.visible = s.value > 0.01;
    const h = this.snowMat.uniforms.uHeavy;
    h.value += (this.heavyTarget - h.value) * k * 0.3;
    if (this.christmas) {
      this.sleighTimer -= dt;
      if (this.sleighTimer <= 0) {
        this.sleighTimer = 1800;
        this.flySleigh(false);
      }
    }
  }
}
