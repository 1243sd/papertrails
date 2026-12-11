/**
 * 透窗的体积光（屏幕空间“丁达尔光束”），取代原来几块竖条状的光束面片。
 *   1. 光源：只取窗洞里的天空——每个像素反推视线，和后墙所在平面求交，落在拱形窗洞里、且足够亮的才算
 *      （窗格、花环、窗帘、窗前的家具本身是暗的，自然被挖掉：光束里会有窗格的淡影）
 *   2. 沿“远离太阳”的方向做径向模糊（两遍，1/4 分辨率）：真实的光束在画面上就是从太阳的方向散开的，
 *      所以光束方向永远和窗外的太阳、地上的光斑对得上
 *   3. 结果在 Final 里叠加到画面上（色调映射前，按太阳颜色和强度）
 * 夜里 / 看不到的时候整个跳过，不花任何开销。
 */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { ROOM, WINDOW } from '../config/layout';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const MASK_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
/** 窗洞：中心 x、半宽、窗台高、起拱高 */
uniform vec4 uWin;
uniform float uWallZ;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  float t = (uWallZ - uCamPos.z) / min(dir.z, -1e-4);
  vec3 p = uCamPos + dir * t;
  float dx = p.x - uWin.x;
  float arch = p.y < uWin.w ? 1.0 : step(length(vec2(dx, p.y - uWin.w)), uWin.y);
  float inside = step(abs(dx), uWin.y) * step(uWin.z, p.y) * arch;
  vec3 c = texture2D(tScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(c * inside * smoothstep(uThreshold * 0.6, uThreshold * 1.4, l), 1.0);
}`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tIn;
uniform vec2 uSun;
uniform float uAspect;
uniform float uLen;
uniform float uMaxLen;
varying vec2 vUv;
#define N 24
void main() {
  // 朝太阳的方向回溯采样：路上经过的窗洞亮处越多，这里就越亮 → 光束从窗口朝远离太阳的方向伸出去
  vec2 d = vUv - uSun;
  float L = length(d * vec2(uAspect, 1.0));
  vec2 stepv = d / max(L, 1e-4) * min(L, uMaxLen) * uLen / float(N);
  // 交错抖动起点：没有条纹状的采样断层
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 p = vUv - stepv * jit;
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < N; i++) {
    float w = 1.0 - float(i) / float(N);
    acc += texture2D(tIn, p).rgb * w;
    wsum += w;
    p -= stepv;
  }
  gl_FragColor = vec4(acc / wsum, 1.0);
}`;

export class SunShaftsPass extends Pass {
  /** 0 = 关（整个跳过） */
  strength = 0;
  /** 指向太阳的单位向量（daylight.sunDir） */
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  private readonly rtMask: THREE.WebGLRenderTarget;
  private readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly maskMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.needsSwap = false;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rtMask = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rtA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.maskMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uWin: { value: new THREE.Vector4(WINDOW.x, WINDOW.halfWidth, WINDOW.sillY, WINDOW.springY) },
        uWallZ: { value: ROOM.backZ },
        uThreshold: { value: 0.5 },
      },
      vertexShader: VERT,
      fragmentShader: MASK_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tIn: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 16 / 9 }, uLen: { value: 1 }, uMaxLen: { value: 0.75 } },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.maskMat);
  }

  /** 光束贴图（Final 里叠加） */
  get texture(): THREE.Texture {
    return this.rtB.texture;
  }

  get active(): boolean {
    return this.strength > 0.002;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width / 4));
    const h = Math.max(1, Math.round(height / 4));
    this.rtMask.setSize(w, h);
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.blurMat.uniforms.uAspect.value = width / Math.max(1, height);
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    if (!this.active) return;
    const cam = this.camera;
    const mu = this.maskMat.uniforms;
    mu.tScene.value = read.texture;
    mu.uInvProj.value.copy(cam.projectionMatrixInverse);
    mu.uCamWorld.value.copy(cam.matrixWorld);
    mu.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    // 太阳在屏幕上的位置（可以在屏幕外，太阳总在后墙外面、镜头前方）
    this.tmp.copy(mu.uCamPos.value).addScaledVector(this.sunDir, 1000).project(cam);
    this.blurMat.uniforms.uSun.value.set((this.tmp.x + 1) / 2, (this.tmp.y + 1) / 2);

    const prev = renderer.getRenderTarget();
    this.quad.material = this.maskMat;
    renderer.setRenderTarget(this.rtMask);
    this.quad.render(renderer);
    // 第一遍：整段长度；第二遍：只有一个步长，把第一遍的采样间隙抹平
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tIn.value = this.rtMask.texture;
    this.blurMat.uniforms.uLen.value = 1;
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
    this.blurMat.uniforms.tIn.value = this.rtA.texture;
    this.blurMat.uniforms.uLen.value = 1 / 24;
    renderer.setRenderTarget(this.rtB);
    this.quad.render(renderer);
    renderer.setRenderTarget(prev);
  }

  dispose(): void {
    this.rtMask.dispose();
    this.rtA.dispose();
    this.rtB.dispose();
    this.maskMat.dispose();
    this.blurMat.dispose();
    this.quad.dispose();
  }
}
