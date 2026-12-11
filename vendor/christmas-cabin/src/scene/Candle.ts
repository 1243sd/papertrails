/** 蜡烛：黄铜烛台 + 蜡烛 + 着色器烛焰（加法混合、轻微摇曳）。 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { shared } from '../shaders/common';
import { materials } from './materials';

const FLAME_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uBright;
varying vec2 vUv;
void main() {
  vec2 p = vUv - vec2(0.5, 0.3);
  float sway = sin(uTime * 2.3 + uSeed) * 0.035 + sin(uTime * 6.1 + uSeed * 2.0) * 0.015;
  p.x -= sway * max(0.0, p.y + 0.1) * 2.0;
  float w = mix(0.17, 0.035, smoothstep(-0.1, 0.55, p.y));
  float d = length(vec2(p.x / w, p.y / (p.y > 0.0 ? 0.5 : 0.16)));
  float core = (1.0 - smoothstep(0.0, 1.0, d));
  float inner = (1.0 - smoothstep(0.0, 0.55, d));
  vec3 col = mix(vec3(1.0, 0.38, 0.06), vec3(1.0, 0.86, 0.6), inner);
  col = mix(col, vec3(0.25, 0.35, 1.0), (1.0 - smoothstep(-0.12, 0.0, p.y)) * 0.5);
  vec2 g = vUv - vec2(0.5, 0.38);
  float glow = exp(-dot(g, g) * 16.0) * 0.28;
  float flick = 0.92 + 0.08 * sin(uTime * 11.0 + uSeed * 3.0);
  gl_FragColor = vec4((col * core * 4.2 + vec3(1.0, 0.55, 0.2) * glow) * uBright * flick, 1.0);
}`;

let flameMat: THREE.ShaderMaterial | null = null;
/** 场景里所有的火苗（每根一个材质克隆）：黄昏按各自的“点灯时刻”依次亮起，清晨依次熄灭 */
const flames: { mat: THREE.ShaderMaterial; at: number }[] = [];
let flamesWatched = false;

function watchFlames(): void {
  if (flamesWatched) return;
  flamesWatched = true;
  onDaylight((d) => {
    for (const f of flames) {
      // candles 从 0 升到 1 的过程中，第 i 根在自己的时刻 at 附近用 0.12 的跨度点亮
      const k = Math.min(1, Math.max(0, (d.candles - f.at) / 0.12));
      f.mat.uniforms.uBright.value = k * k * (3 - 2 * k);
      f.mat.visible = k > 0.001;
    }
  });
}

/** 火苗材质（烛台 / 生日蛋糕共用同一个着色器）：uBright 0..1 控制点着 / 熄灭，不跟一天的光走 */
export function flameMaterial(seed: number): THREE.ShaderMaterial {
  if (!flameMat) {
    flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uSeed: { value: 0 }, uBright: { value: 1 } },
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }
  const mat = flameMat.clone();
  mat.uniforms.uTime = shared.uTime;
  mat.uniforms.uSeed = { value: seed };
  mat.uniforms.uBright = { value: 1 };
  return mat;
}

export function candleFlame(width: number, height: number, seed: number): THREE.Mesh {
  const mat = flameMaterial(seed);
  // 点灯时刻：由种子打散到 0..0.86（同一组蜡烛不会同时亮）
  flames.push({ mat, at: (Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1) * 0.86 });
  watchFlames();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  m.renderOrder = 4;
  return m;
}

/** 黄铜烛台 + 蜡烛，原点在台面，返回 { group, flameY } */
export function candlestick(seed: number, candleH = 0.2): { group: THREE.Group; flameTop: number } {
  const M = materials();
  const g = new THREE.Group();
  const profile = [
    [0.0, 0.0],
    [0.055, 0.0],
    [0.058, 0.01],
    [0.04, 0.025],
    [0.016, 0.04],
    [0.012, 0.1],
    [0.022, 0.12],
    [0.012, 0.135],
    [0.012, 0.2],
    [0.028, 0.21],
    [0.03, 0.222],
    [0.0, 0.222],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const stick = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), M.brass);
  stick.castShadow = true;
  g.add(stick);
  const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.018, candleH, 16), M.wax);
  candle.position.y = 0.222 + candleH / 2;
  candle.castShadow = true;
  g.add(candle);
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.012, 4), M.blackIron);
  wick.position.y = 0.222 + candleH + 0.006;
  g.add(wick);
  const flame = candleFlame(0.06, 0.12, seed);
  flame.position.y = 0.222 + candleH + 0.04;
  g.add(flame);
  return { group: g, flameTop: 0.222 + candleH + 0.04 };
}
