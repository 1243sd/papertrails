/**
 * 炉火：GLSL 噪声火焰面片 + 余烬床 + 木柴（裂纹自发光）+ GPU 火星粒子 + 闪烁点光源。
 * 点光源的阴影只在启动时烘焙一次；这里每帧只改光强，绝不触发阴影重绘。
 */
import * as THREE from 'three';
import { day, onDaylight } from '../app/daylight';
import { FIREPLACE } from '../config/layout';
import { PALETTE } from '../config/palette';
import { settings } from '../app/settings';
import { NOISE_GLSL, GLOW_POINT_FRAG, shared } from '../shaders/common';
import { barkTextures } from '../textures/procedural';
import { Rng } from '../utils/random';
import type { GlowUniforms } from './helpers';
import { CEILING_GLOW, ceilingGlow } from './ceilingGlow';

const FLAME_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLevel;
uniform float uSeed;
uniform float uFlicker;
varying vec2 vUv;
${NOISE_GLSL}
// 一整片沿木柴排开的火：横向噪声决定每一处火舌多高（随时间起伏、换位），向上翻滚的湍流撕碎火舌边缘，
// 根部连成一片——不是一根根分开的「蜡烛火苗」。颜色从根部的金白 → 橙 → 舌尖的暗红
void main() {
  vec2 uv = vUv;
  float t = uTime * (1.0 + uSeed * 0.02);
  float wob = (vnoise(vec2(uv.y * 4.0 - t * 2.2, uSeed)) - 0.5) * 0.16 * uv.y;
  float x = uv.x + wob;
  float tongue = smoothstep(0.28, 0.72, fbm3(vec2(x * 5.5 + uSeed, t * 0.55 + uSeed * 0.3)));
  float ends = smoothstep(0.0, 0.2, uv.x) * (1.0 - smoothstep(0.8, 1.0, uv.x));
  float h = (0.25 + 0.75 * tongue) * ends * mix(0.42, 1.0, uLevel);
  float n = fbm(vec2(x * 7.0 + uSeed * 3.1, uv.y * 3.2 - t * 2.4));
  float d = 1.0 - uv.y / max(h, 0.02);
  d += (n - 0.5) * 0.9 * smoothstep(0.0, 0.5, uv.y);
  d = clamp(d, 0.0, 1.0);
  vec3 col = vec3(0.9, 0.17, 0.02) * smoothstep(0.0, 0.22, d)
           + vec3(0.8, 0.42, 0.06) * smoothstep(0.15, 0.55, d)
           + vec3(0.5, 0.48, 0.3) * smoothstep(0.55, 0.95, d);
  float a = smoothstep(0.0, 0.12, d) * smoothstep(0.0, 0.05, uv.y);
  gl_FragColor = vec4(col * a * (0.85 + 0.75 * uLevel) * uFlicker, 1.0);
}`;

const EMBER_BED_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLevel;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = vUv;
  float n = fbm(p * vec2(10.0, 5.0) + vec2(0.0, uTime * 0.04));
  float n2 = fbm(p * vec2(22.0, 11.0) - vec2(uTime * 0.03, 0.0));
  float cracks = smoothstep(0.48, 0.72, n) * (0.6 + 0.4 * n2);
  float pulse = 0.65 + 0.35 * sin(uTime * 1.1 + n * 14.0);
  vec3 coal = vec3(0.03, 0.02, 0.018);
  vec3 glow = vec3(1.0, 0.3, 0.05) * (1.2 + 2.6 * uLevel) * pulse;
  float edge = (1.0 - smoothstep(0.18, 0.5, length((p - 0.5) * vec2(1.0, 1.7))));
  vec3 col = mix(coal, glow, cracks * edge);
  gl_FragColor = vec4(col, edge);
}`;

const SPARK_VERT = /* glsl */ `
uniform float uTime;
uniform float uLevel;
uniform float uPointScale;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float life = 1.3 + aSeed.y * 1.8;
  float t = mod(uTime + aSeed.x * 17.0, life) / life;
  vec3 p = position;
  p.y += t * (0.32 + aSeed.y * 0.5) * (0.55 + uLevel * 0.8);
  p.x += sin(t * 7.0 + aSeed.x * 21.0) * 0.035 * aSeed.z + (aSeed.z - 0.5) * 0.18 * t;
  p.z += cos(t * 5.0 + aSeed.x * 13.0) * 0.025;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float alive = step(aSeed.w, uLevel * 0.85 + 0.12);
  vAlpha = (1.0 - t) * smoothstep(0.0, 0.06, t) * alive;
  vColor = mix(vec3(4.0, 1.8, 0.45), vec3(2.6, 0.55, 0.08), t);
  gl_PointSize = (0.011 + aSeed.z * 0.008) * uPointScale / -mv.z;
}`;

const SMOKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SMOKE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSmoke;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 q = vUv;
  float t = uTime * 0.12;
  // 一股略微摆动、越往上越散开的烟柱，里面是缓慢上升的絮状噪声
  float cx = q.x - 0.5 - 0.07 * sin(q.y * 5.0 + t * 2.2);
  float w = 0.1 + 0.2 * q.y;
  float column = exp(-(cx * cx) / (w * w));
  float n = fbm3(vec2(q.x * 3.0 + sin(q.y * 4.0 + t * 3.0) * 0.3, q.y * 2.4 - t * 1.6));
  float a = smoothstep(0.42, 0.85, n) * column * smoothstep(0.0, 0.25, q.y) * (1.0 - smoothstep(0.55, 1.0, q.y)) * uSmoke;
  gl_FragColor = vec4(vec3(0.6, 0.58, 0.56), a);
}`;

export class Fire {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  /**
   * 炉火漫反射（不投影）：放在炉口外、略高于火床。主火光在炉膛里只能从炉口洒出、被砖墙挡住大半，
   * 这一盏补上火光照亮炉前砖面、壁炉架、地毯、睡猫和茶几暖调的那部分；和主火光一起随火力、闪烁变化。
   */
  readonly bounce: THREE.PointLight;
  private bounceBase = 5;
  /** 炉膛内砖、炉台等材质共用的“火光反射”uniform，由这里驱动闪烁 */
  readonly glow: GlowUniforms;

  private flameMats: THREE.ShaderMaterial[] = [];
  private bedMat: THREE.ShaderMaterial;
  private sparkMat: THREE.ShaderMaterial;
  private logMat: THREE.MeshStandardMaterial;
  private level = { value: settings.get('fireLevel') };
  private targetLevel = settings.get('fireLevel');
  /** 火力逼近目标的速度：平时 2.5（切换约 1.2 秒）；开场点火时放慢，火从余烬慢慢烧旺 */
  private rate = 2.5;
  /**
   * 衰减指数 1.5（而不是物理点光源的 2）：真实炉火是半米宽的体积光源，不是一个点。
   * 平方反比会让炉口正前方 0.5 m 内的炉台/地毯亮度比 3 m 处高 70 倍以上而过曝发白；
   * 1.5 次方 + 光源抬高后移，近场只高 ~10 倍，3 m 处（地毯中央、茶几）亮度与原来一致。
   */
  private baseIntensity = 21;
  private static readonly DECAY = 1.5;

  constructor(glow: GlowUniforms) {
    this.glow = glow;
    this.group.name = 'fire';
    const fx = FIREPLACE.x;
    const zc = (FIREPLACE.brickFront + FIREPLACE.fireboxBackZ) / 2;
    const floorY = 0.035;

    // —— 炉架（铁） ——
    const iron = new THREE.MeshStandardMaterial({ color: '#16120f', metalness: 0.7, roughness: 0.5 });
    const grate = new THREE.Group();
    for (const dx of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, 0.26), iron);
      leg.position.set(fx + dx, floorY + 0.035, zc);
      grate.add(leg);
    }
    for (let i = 0; i < 5; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 6), iron);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(fx, floorY + 0.07, zc - 0.11 + i * 0.055);
      grate.add(bar);
    }
    this.group.add(grate);

    // —— 余烬床 ——
    this.bedMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uLevel: this.level },
      vertexShader: FLAME_VERT,
      fragmentShader: EMBER_BED_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.3), this.bedMat);
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(fx, floorY + 0.012, zc);
    bed.renderOrder = 1;
    this.group.add(bed);

    // —— 木柴 ——
    const bark = barkTextures();
    this.logMat = new THREE.MeshStandardMaterial({
      map: bark.map,
      emissiveMap: bark.emissive,
      emissive: new THREE.Color(PALETTE.emberOrange),
      emissiveIntensity: 2.5,
      roughness: 0.95,
    });
    const endMat = new THREE.MeshStandardMaterial({ map: bark.endGrain, roughness: 0.9, emissive: '#ff5a1a', emissiveIntensity: 0.08 });
    const logs: [number, number, number, number, number, number][] = [
      // x, y, z, rotY, radius, length
      [-0.04, 0.12, -0.05, 0.06, 0.06, 0.62],
      [0.02, 0.125, 0.07, -0.08, 0.055, 0.58],
      [-0.02, 0.215, 0.0, 0.42, 0.05, 0.5],
    ];
    for (const [x, y, z, ry, r, len] of logs) {
      const geo = new THREE.CylinderGeometry(r, r * 1.08, len, 14, 1);
      const log = new THREE.Mesh(geo, [this.logMat, endMat, endMat]);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = ry;
      log.position.set(fx + x, floorY + y, zc + z);
      log.castShadow = false;
      log.receiveShadow = false;
      this.group.add(log);
    }

    // —— 火焰：三层整片火幕前后错开（后高前低），每层的火舌位置各不相同，叠起来有纵深 ——
    const flames: [number, number, number, number, number][] = [
      // x, zOffset, width, height, seed
      [0.0, -0.07, 0.74, 0.66, 0.13],
      [0.03, 0.0, 0.66, 0.56, 0.47],
      [-0.03, 0.07, 0.56, 0.4, 0.82],
    ];
    for (const [x, dz, w, h, seed] of flames) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: shared.uTime,
          uLevel: this.level,
          uSeed: { value: seed * 10 },
          uFlicker: { value: 1 },
        },
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.flameMats.push(mat);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(fx + x, floorY + 0.09 + h / 2, zc + dz);
      m.renderOrder = 2;
      this.group.add(m);
    }

    // —— 青烟：白天光线下才看得见的一缕烟，从火焰上方升进烟道（夜里透明，夜景不变） ——
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uSmoke: { value: 0 } },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const smoke = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.75), smokeMat);
    onDaylight((d) => {
      smokeMat.uniforms.uSmoke.value = 0.75 * d.land;
      smoke.visible = d.land > 0.01;
    });
    smoke.position.set(fx, floorY + 0.55 + 0.375, zc - 0.1);
    smoke.renderOrder = 1;
    this.group.add(smoke);

    // —— 火星（GPU 驱动，启动时一次性分配） ——
    const N = 70;
    const rng = new Rng(4242);
    const pos = new Float32Array(N * 3);
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = fx + rng.range(-0.25, 0.25);
      pos[i * 3 + 1] = floorY + rng.range(0.12, 0.22);
      pos[i * 3 + 2] = zc + rng.range(-0.1, 0.1);
      seeds[i * 4] = rng.float();
      seeds[i * 4 + 1] = rng.float();
      seeds[i * 4 + 2] = rng.float();
      seeds[i * 4 + 3] = rng.float();
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(fx, 0.6, zc), 1.2);
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uLevel: this.level, uPointScale: shared.uPointScale },
      vertexShader: SPARK_VERT,
      fragmentShader: GLOW_POINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, this.sparkMat);
    sparks.renderOrder = 3;
    this.group.add(sparks);

    // —— 火光（唯一投影光源，阴影启动时烘焙一次） ——
    this.light = new THREE.PointLight(PALETTE.fireLight, this.baseIntensity, 14, Fire.DECAY);
    // 光源放在炉膛里（砖面之后）：砖面不被直射，火光只从炉口洒向房间，并由炉口轮廓投出阴影。
    // 放在火焰中部高度、靠炉膛后部：离炉台更远，近场不再出现过曝光斑
    this.light.position.set(fx, 0.5, FIREPLACE.brickFront - 0.2);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.camera.near = 0.05;
    this.light.shadow.camera.far = 14;
    this.light.shadow.bias = -0.004;
    this.light.shadow.normalBias = 0.02;
    // 炉火是半米宽的一片火，不是一个点：炉口投到地毯上的那块亮区边缘要虚（3 时边缘锐利，地毯中央像贴了一块方形贴纸）
    this.light.shadow.radius = 8;
    this.group.add(this.light);

    this.bounce = new THREE.PointLight('#ff8c40', this.bounceBase, 9, 1.25);
    // 低一点、靠前一点：主要照炉前砖面、炉台、地毯和睡猫，不把壁炉架上的圣诞袜从下往上打白
    this.bounce.position.set(fx, 0.38, FIREPLACE.hearthFront + 0.38);
    this.group.add(this.bounce);

    settings.watch('fireLevel', (v) => {
      this.targetLevel = v;
    });
  }

  /** 开场：从余烬开始，约 3 秒烧到属性栏的火力 */
  kindle(): void {
    this.level.value = 0.03;
    this.rate = 0.9;
  }

  update(t: number, dt: number): void {
    // 火力切换平滑过渡（约 1.2 秒）
    const k = 1 - Math.exp(-dt * this.rate);
    this.level.value += (this.targetLevel - this.level.value) * k;
    if (this.rate < 2.5 && Math.abs(this.targetLevel - this.level.value) < 0.03) this.rate = 2.5;
    const lv = this.level.value;

    // 多频叠加的有机闪烁（不用随机数，避免频闪）
    const f =
      0.82 +
      0.08 * Math.sin(t * 7.3) +
      0.06 * Math.sin(t * 13.1 + 1.3) +
      0.05 * Math.sin(t * 3.7 + 0.5) +
      0.04 * Math.sin(t * 23.0 + 2.1);
    // 白天屋里亮，炉火照明相对弱一点（day.fire，夜里 = 1）
    this.light.intensity = this.baseIntensity * (0.18 + 0.82 * lv) * f * day.fire;
    // 漫反射比直射光滞后、柔和：闪烁幅度减半
    this.bounce.intensity = this.bounceBase * (0.25 + 0.75 * lv) * (0.5 + 0.5 * f) * day.fire;
    for (let i = 0; i < this.flameMats.length; i++) {
      this.flameMats[i].uniforms.uFlicker.value = 0.92 + 0.08 * Math.sin(t * (5.0 + i * 1.7) + i);
    }
    this.logMat.emissiveIntensity = (1.6 + 2.2 * lv) * (0.85 + 0.15 * Math.sin(t * 1.3));
    this.glow.uGlowStrength.value = (0.3 + 1.4 * lv) * f;
    // 天花板上的火光反光：和炉火漫反射同一套节奏
    ceilingGlow.fire.uGlowStrength.value = CEILING_GLOW.fire * (0.3 + 0.7 * lv) * (0.6 + 0.4 * f) * day.fire;
  }
}
