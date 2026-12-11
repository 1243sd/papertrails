/**
 * 空气浮尘：GPU 缓慢漂移的微粒，只在暖光（炉火、树、落地灯）附近被“照亮”，
 * 远离光源时几乎不可见 → 呈现光柱里浮尘的感觉。启动时一次性分配。
 */
import * as THREE from 'three';
import { FIREPLACE, LAMP, TREE } from '../config/layout';
import { settings } from '../app/settings';
import { shared } from '../shaders/common';
import { Rng } from '../utils/random';

const VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uFade;
uniform vec3 uFire;
uniform vec3 uTree;
uniform vec3 uLamp;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position;
  float t = uTime * (0.05 + aSeed.w * 0.05);
  p.x += sin(t * 2.1 + aSeed.x * 30.0) * 0.25;
  p.y += sin(t * 1.3 + aSeed.y * 30.0) * 0.18 + mod(uTime * 0.006 * (0.5 + aSeed.z), 0.4) - 0.2;
  p.z += cos(t * 1.7 + aSeed.z * 30.0) * 0.22;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float lf = exp(-pow(length(p - uFire) / 1.6, 2.0)) * 1.4;
  float lt = exp(-pow(length(p - uTree) / 1.5, 2.0));
  float ll = exp(-pow(length(p - uLamp) / 0.9, 2.0)) * 0.6;
  vec3 c = vec3(1.0, 0.55, 0.25) * lf + vec3(1.0, 0.75, 0.45) * lt + vec3(1.0, 0.7, 0.45) * ll;
  float tw = 0.6 + 0.4 * sin(uTime * (0.6 + aSeed.w) + aSeed.x * 50.0);
  vColor = c * 0.9;
  vAlpha = uFade * tw;
  gl_PointSize = (0.007 + aSeed.w * 0.007) * uPointScale / -mv.z;
}`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.0, 1.0, r)) * vAlpha, 1.0);
}`;

export class DustMotes {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private target = 1;

  constructor() {
    const N = 240;
    const rng = new Rng(616);
    const pos = new Float32Array(N * 3);
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rng.range(-3.2, 4.0);
      pos[i * 3 + 1] = rng.range(0.2, 2.9);
      pos[i * 3 + 2] = rng.range(-3.5, 0.8);
      for (let k = 0; k < 4; k++) seeds[i * 4 + k] = rng.float();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.computeBoundingSphere();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uPointScale: shared.uPointScale,
        uFade: { value: 1 },
        uFire: { value: new THREE.Vector3(FIREPLACE.x, 0.6, FIREPLACE.brickFront + 0.4) },
        uTree: { value: new THREE.Vector3(TREE.x, 1.4, TREE.z + 0.6) },
        uLamp: { value: new THREE.Vector3(LAMP.x, LAMP.height - 0.3, LAMP.z) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.renderOrder = 7;
    settings.watch('dust', (v) => (this.target = v ? 1 : 0));
  }

  update(dt: number): void {
    const u = this.mat.uniforms.uFade;
    u.value += (this.target - u.value) * (1 - Math.exp(-dt * 1.5));
    this.points.visible = u.value > 0.01;
  }
}
