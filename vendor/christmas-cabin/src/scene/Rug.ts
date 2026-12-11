/**
 * 波斯地毯：写实贴图 public/textures/rug.jpg（读不到时用程序化纹样占位）+ 两端流苏。
 * 质感：高粗糙度哑光羊毛绒面，贴图亮度当作凹凸做出织纹起伏；着色器里把四周边缘压暗（厚地毯边缘的自阴影）。
 *
 * 看清花纹（以前整块被炉火照成一片橙褐）：
 *   - 室内光几乎全是暖橙色，藏青花纹在橙光下变成深褐、和红底分不开 → 着色器里给贴图加饱和度和明暗对比
 *   - 原来的丝绒 sheen 在掠射角下罩了一层灰雾 → 降到很淡
 *   - 窗外的冷月光斜照在地毯上（带窗格影子）：冷光把藏青和米白花纹“照”回来，和炉火形成冷暖对比。
 *     月光窗影直接算在地毯着色器里（世界坐标 → 窗影坐标），不加实时光源
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { RUG } from '../config/layout';
import { fringeTexture, rugTexture } from '../textures/procedural';
import { swapInLocalTexture } from '../textures/localImage';
import { mesh } from './helpers';

/**
 * 月光窗影在地面上的位置（世界坐标 xz）：O + s·U + t·V，s 沿窗宽，t 从窗台的影子（靠炉火）走到拱顶的影子（靠镜头）；
 * 月亮在右上方，所以影子整体向左前方斜。
 */
const MOON_PATCH = {
  o: [0.62, -2.05] as const,
  u: [0.9, 0.0] as const,
  v: [-0.45, 1.02] as const,
  color: [0.6, 0.74, 1.0] as const,
  strength: 4.2,
};

/** rug.jpg 里地毯本体在整张图中的范围（去掉四周白底和图里自带的流苏，流苏由 3D 面片负责） */
const RUG_CROP = { u0: 0.012, u1: 0.988, v0: 0.009, v1: 0.991 };

export function buildRug(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'rug';
  const placeholder = rugTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    map: placeholder,
    // 占位贴图也作凹凸贴图：真实贴图到位后只换贴图，着色器分支不变，不会在运行中重新编译
    bumpMap: placeholder,
    bumpScale: 0.35,
    color: '#c9bdb6',
    roughness: 0.92,
    sheen: 0.06,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color('#b07a52'),
  });
  addRugShading(mat);
  swapInLocalTexture(mat, 'textures/rug.jpg', '地毯', (tex) => {
    tex.offset.set(RUG_CROP.u0, RUG_CROP.v0);
    tex.repeat.set(RUG_CROP.u1 - RUG_CROP.u0, RUG_CROP.v1 - RUG_CROP.v0);
    mat.bumpMap = tex;
    mat.color.set('#e6dcd2');
  });

  const rug = mesh(new THREE.BoxGeometry(RUG.width, 0.012, RUG.depth), mat, { cast: false });
  rug.position.set(RUG.x, 0.006, RUG.z);
  g.add(rug);

  const fringeMat = new THREE.MeshStandardMaterial({ map: fringeTexture(), color: '#b8ac98', alphaTest: 0.4, roughness: 0.95, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const f = mesh(new THREE.PlaneGeometry(RUG.depth, 0.07), fringeMat, { cast: false });
    f.rotation.x = -Math.PI / 2;
    f.rotation.z = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    f.position.set(RUG.x + s * (RUG.width / 2 + 0.035), 0.004, RUG.z);
    g.add(f);
  }
  return g;
}

const RUG_VERT_COMMON = /* glsl */ `#include <common>
varying vec2 vRugUv;
varying vec3 vRugWorld;`;

const RUG_FRAG_COMMON = /* glsl */ `#include <common>
varying vec2 vRugUv;
varying vec3 vRugWorld;
uniform vec2 uMoonO;
uniform mat3 uMoonInv;
uniform vec3 uMoonColor;`;

const RUG_MAP = /* glsl */ `#include <map_fragment>
{
  // 花纹对比：饱和度 ×1.35，暗处更暗、亮处更亮（藏青 / 米白从红底里分出来）
  vec3 c = diffuseColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.35), 0.0);
  c *= mix(0.78, 1.3, smoothstep(0.015, 0.2, l));
  // 边缘压暗：按盒子顶面的原始 UV（0..1，与贴图裁切无关）算到最近边的距离；BoxGeometry 顶面 v=0 在 +z（靠镜头）
  float e = min(min(vRugUv.x, 1.0 - vRugUv.x), min(vRugUv.y, 1.0 - vRugUv.y));
  float shade = mix(0.72, 1.0, smoothstep(0.0, 0.1, e));
  shade *= mix(0.9, 1.0, smoothstep(0.0, 0.25, vRugUv.y));
  diffuseColor.rgb = c * shade;
}`;

const RUG_MOON = /* glsl */ `#include <emissivemap_fragment>
{
  // 月光窗影：(s, t) ∈ [0,1]²，边缘柔和；中间一道竖窗棂、两道横档，远端（拱顶的影子）收成半圆
  vec2 st = (uMoonInv * vec3(vRugWorld.xz - uMoonO, 0.0)).xy;
  float m = smoothstep(-0.05, 0.05, st.x) * (1.0 - smoothstep(0.95, 1.05, st.x)) * smoothstep(-0.05, 0.04, st.y) * (1.0 - smoothstep(0.95, 1.04, st.y));
  float archT = clamp((st.y - 0.67) / 0.33, 0.0, 1.0);
  m *= (1.0 - smoothstep(0.94, 1.06, length(vec2((st.x - 0.5) / 0.5, archT))));
  m *= 1.0 - 0.85 * (1.0 - smoothstep(0.012, 0.03, abs(st.x - 0.5)));
  m *= 1.0 - 0.85 * (1.0 - smoothstep(0.012, 0.03, abs(st.y - 0.67)));
  m *= 1.0 - 0.7 * (1.0 - smoothstep(0.01, 0.025, abs(st.y - 0.33)));
  // 照在花纹上的月光（随地毯颜色）+ 一层很淡的冷色漫射（让它读起来是“冷”的月光，而不是又一块暖光）
  totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * uMoonColor * m;
}`;

/** 地毯着色：花纹对比 + 边缘压暗 + 月光窗影 */
function addRugShading(mat: THREE.MeshPhysicalMaterial): void {
  const prev = mat.onBeforeCompile;
  const baseKey = mat.customProgramCacheKey();
  const uniforms = {
    uMoonO: { value: new THREE.Vector2(...MOON_PATCH.o) },
    uMoonInv: { value: new THREE.Matrix3() },
    uMoonColor: { value: new THREE.Color(...MOON_PATCH.color).multiplyScalar(MOON_PATCH.strength) },
  };
  // 一天的光：窗影的颜色 / 强度随时间变（夜里冷月光、白天暖白阳光、黄昏金橘）；
  // 太阳越低影子拉得越长（V 方向放大）
  let lastLen = -1;
  onDaylight((d) => {
    uniforms.uMoonColor.value.copy(d.patch).multiplyScalar(d.patchI);
    if (Math.abs(d.patchLen - lastLen) < 0.002) return;
    lastLen = d.patchLen;
    const [ux, uz] = MOON_PATCH.u;
    const vx = MOON_PATCH.v[0] * d.patchLen;
    const vz = MOON_PATCH.v[1] * d.patchLen;
    const det = ux * vz - uz * vx;
    // 世界 xz − O → (s, t)：[U V]⁻¹（Matrix3.set 按行填写）
    uniforms.uMoonInv.value.set(vz / det, -vx / det, 0, -uz / det, ux / det, 0, 0, 0, 1);
  });
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', RUG_VERT_COMMON)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRugUv = uv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRugWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', RUG_FRAG_COMMON).replace('#include <map_fragment>', RUG_MAP).replace('#include <emissivemap_fragment>', RUG_MOON);
  };
  mat.customProgramCacheKey = () => `${baseKey}|rug-shading`;
}
