/**
 * 暖金发光圣诞树：
 *   - 暗色内芯锥体（挡住枝叶缝隙）
 *   - ~3900 张松枝卡片（只生成朝向镜头的 230° 扇区，正面密度相当于整圈 6000 张）（InstancedMesh 一次绘制）：每根枝条由 2–4 张短卡片串成，末端上翘并带侧枝，
 *     比“一根枝一张长卡片”立体得多，中下部不再像一片片平铺的纸
 *   - ~1460 颗彩灯（同上，正面密度相当于整圈 2300 颗）（表层 + 枝叶深处一层，深处的被松枝半遮，形成纵深的光层次）
 *   - 十字星芒闪光层（少量，缓慢此起彼伏）、金色珠链、金属装饰球、发光星星
 *   - 树裙、树干；树前一盏暖光补光（无阴影）
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { settings, type TreeMode } from '../app/settings';
import { audio } from '../audio/AudioEngine';
import { CAMERA, TREE } from '../config/layout';
import { particles } from '../effects/Particles';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { PALETTE } from '../config/palette';
import { shared } from '../shaders/common';
import { Rng } from '../utils/random';
import { createFairyLights, createSprigs, fairyLightMaterial, type SprigPlacement } from './Foliage';
import { mesh } from './helpers';
import { materials } from './materials';
import { CEILING_GLOW, ceilingGlow } from './ceilingGlow';

const GLINT_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
attribute vec4 aSeed;
varying float vPulse;
varying float vRot;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // 每颗星芒按自己的节奏缓慢亮起又熄灭，任意时刻只有一小部分在闪
  float ph = uTime * (0.22 + aSeed.y * 0.35) + aSeed.x * 37.0;
  float tw = pow(max(0.0, sin(ph)), 10.0);
  vPulse = tw * (0.7 + 0.6 * aSeed.w);
  vRot = aSeed.z * 0.6;
  gl_PointSize = (0.08 + aSeed.z * 0.08) * (0.55 + 0.45 * tw) * uPointScale / -mv.z;
}`;
const GLINT_FRAG = /* glsl */ `
uniform vec3 uTint;
varying float vPulse;
varying float vRot;
void main() {
  if (vPulse < 0.01) discard;
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float c = cos(vRot), s = sin(vRot);
  p = mat2(c, -s, s, c) * p;
  float r = length(p);
  float rays = exp(-abs(p.x) * 30.0) * exp(-abs(p.y) * 2.4) + exp(-abs(p.y) * 30.0) * exp(-abs(p.x) * 2.4);
  float core = exp(-r * r * 28.0);
  float k = (rays * 0.9 + core * 1.4) * vPulse * (1.0 - smoothstep(0.55, 1.0, r));
  gl_FragColor = vec4(uTint * k * 1.6, 1.0);
}`;

const STAR_GLINT_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
varying float vPulse;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vPulse = 0.85 + 0.15 * sin(uTime * 1.3);
  gl_PointSize = 0.42 * uPointScale / -mv.z;
}`;
const STAR_GLINT_FRAG = /* glsl */ `
varying float vPulse;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float r = length(p);
  float rays = exp(-abs(p.x) * 38.0) * exp(-abs(p.y) * 2.6) + exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 2.6);
  vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.7071;
  rays += 0.35 * (exp(-abs(q.x) * 40.0) * exp(-abs(q.y) * 5.0) + exp(-abs(q.y) * 40.0) * exp(-abs(q.x) * 5.0));
  float core = exp(-r * r * 30.0);
  float k = (rays * 0.9 + core * 1.6) * vPulse * (1.0 - smoothstep(0.6, 1.0, r));
  gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * k * 1.4, 1.0);
}`;

/**
 * 只在“朝向镜头的 230° 扇区”里生成松枝 / 彩灯 / 装饰球 / 珠链：
 * 树背面贴着墙，任何机位（全景、拍立得特写）都看不到，生成了也只是白白多画几千张 alpha 卡片。
 * 数量按扇区比例缩减，正面密度与全圆生成时完全相同。
 */
const FRONT_THETA = Math.atan2(CAMERA.position.z - TREE.z, CAMERA.position.x - TREE.x);
const WEDGE = 2.0; // 半角（弧度）≈ 115°，轮廓边缘外还留了余量
const WEDGE_FRACTION = WEDGE / Math.PI;
const frontTheta = (rng: Rng) => FRONT_THETA + rng.range(-WEDGE, WEDGE);
const inWedge = (theta: number) => Math.abs(Math.atan2(Math.sin(theta - FRONT_THETA), Math.cos(theta - FRONT_THETA))) <= WEDGE;

export class ChristmasTree {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  readonly interactive: Interactive;
  private tint = new THREE.Color();
  private glintMat: THREE.ShaderMaterial;

  /** 树冠半径随高度的轮廓（带轮生层次起伏） */
  static radiusAt(y: number): number {
    const y0 = TREE.trunkHeight;
    const y1 = TREE.height;
    const f = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);
    const layers = 1 + 0.07 * Math.sin(f * Math.PI * 2 * 6.5);
    return (TREE.baseRadius * Math.pow(1 - f, 0.95) + 0.035) * layers;
  }

  constructor() {
    this.group.name = 'christmas-tree';
    const M = materials();
    const rng = new Rng(2512);
    const cx = TREE.x;
    const cz = TREE.z;
    const y0 = TREE.trunkHeight;
    const y1 = TREE.height;
    const R = ChristmasTree.radiusAt;
    const maxR = R(y0);

    // 树干 + 树裙
    const trunk = mesh(new THREE.CylinderGeometry(0.06, 0.085, y0 + 0.4, 10), new THREE.MeshStandardMaterial({ color: '#3a2618', roughness: 0.95 }));
    trunk.position.set(cx, (y0 + 0.4) / 2, cz);
    this.group.add(trunk);
    const skirt = mesh(new THREE.CircleGeometry(1.05, 48), M.velvet, { cast: false });
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.set(cx, 0.006, cz);
    this.group.add(skirt);
    const trimRing = mesh(new THREE.TorusGeometry(1.05, 0.04, 8, 64), M.fur, { cast: false });
    trimRing.rotation.x = -Math.PI / 2;
    trimRing.position.set(cx, 0.02, cz);
    trimRing.scale.z = 0.5;
    this.group.add(trimRing);

    // 内芯
    const core = mesh(
      new THREE.ConeGeometry(R(y0) * 0.72, y1 - y0, 28, 1, true),
      new THREE.MeshStandardMaterial({ color: '#08140b', roughness: 1 }),
    );
    core.position.set(cx, y0 + (y1 - y0) / 2, cz);
    this.group.add(core);

    this.group.add(createSprigs(this.buildBranches(rng), '#c8dcc0'));

    // 彩灯：72% 贴着树冠表层，28% 藏在枝叶深处（被松枝半遮，透出纵深感）
    const lights: THREE.Vector3[] = [];
    let guard = 0;
    while (lights.length < Math.round(2300 * WEDGE_FRACTION) && guard++ < 40000) {
      const y = rng.range(y0 + 0.05, y1 - 0.1);
      const r = R(y);
      if (rng.float() > r / maxR + 0.12) continue;
      const theta = frontTheta(rng);
      const rr = r * (rng.chance(0.28) ? rng.range(0.55, 0.8) : rng.range(0.84, 1.03));
      lights.push(new THREE.Vector3(cx + Math.cos(theta) * rr, y + rng.range(-0.02, 0.02), cz + Math.sin(theta) * rr));
    }
    this.group.add(createFairyLights(lights, () => rng.float()));

    // 十字星芒：只挑朝向镜头一侧的表层灯
    const glintPos: number[] = [];
    const glintSeed: number[] = [];
    for (const p of lights) {
      if (glintPos.length / 3 >= 90) break;
      const facing = (p.z - cz) / Math.max(0.01, Math.hypot(p.x - cx, p.z - cz));
      if (facing < 0.1 || rng.float() > 0.12) continue;
      glintPos.push(p.x, p.y, p.z + 0.01);
      glintSeed.push(rng.float(), rng.float(), rng.float(), rng.float());
    }
    const glintGeo = new THREE.BufferGeometry();
    glintGeo.setAttribute('position', new THREE.Float32BufferAttribute(glintPos, 3));
    glintGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(glintSeed, 4));
    glintGeo.computeBoundingSphere();
    this.glintMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale, uTint: { value: new THREE.Color(1.0, 0.82, 0.55) } },
      vertexShader: GLINT_VERT,
      fragmentShader: GLINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glints = new THREE.Points(glintGeo, this.glintMat);
    glints.renderOrder = 5;
    this.group.add(glints);

    // 金色珠链：绕树 2.6 圈，在挂点之间自然下垂
    this.buildBeadGarland(rng);

    // 装饰球
    const ballCount = Math.round(130 * WEDGE_FRACTION);
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.24 }), ballCount);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8), M.gold, ballCount);
    // 古董金为主（多种金调交错，避免一片单色），少量暗酒红与琥珀金点缀
    const palette = ['#c8a04c', '#8a6a2c', '#d9c49c', '#6e1016', '#b8863a', '#e0c070', '#a67c32', '#c98a2e', '#d4b06a', '#8c1219', '#b89250', '#9a7434', '#e6d2a0'].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4();
    const capM = new THREE.Matrix4();
    let placed = 0;
    guard = 0;
    while (placed < ballCount && guard++ < 10000) {
      const y = rng.range(y0 + 0.1, y1 - 0.3);
      const r = R(y);
      if (rng.float() > r / maxR + 0.15) continue;
      const theta = frontTheta(rng);
      const rr = r * rng.range(0.86, 0.98);
      const size = rng.range(0.03, 0.058) * (0.8 + 0.4 * (r / maxR)) * (rng.chance(0.12) ? 1.35 : 1);
      const x = cx + Math.cos(theta) * rr;
      const z = cz + Math.sin(theta) * rr;
      m4.makeScale(size, size, size).setPosition(x, y, z);
      balls.setMatrixAt(placed, m4);
      balls.setColorAt(placed, palette[placed % palette.length]);
      capM.makeScale(size, size, size).setPosition(x, y + size * 1.05, z);
      caps.setMatrixAt(placed, capM);
      placed++;
    }
    balls.count = placed;
    caps.count = placed;
    balls.castShadow = true;
    this.group.add(balls, caps);

    // 树顶星
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const rr = i % 2 ? 0.062 : 0.15;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) star.moveTo(x, y);
      else star.lineTo(x, y);
    }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    starGeo.center();
    const starMat = new THREE.MeshStandardMaterial({ color: '#e0b45a', metalness: 0.9, roughness: 0.25, emissive: '#ffbe5a', emissiveIntensity: 1.3 });
    const starMesh = mesh(starGeo, starMat, { cast: false });
    starMesh.position.set(cx, y1 + 0.12, cz + 0.02);
    this.group.add(starMesh);
    const starGlintGeo = new THREE.BufferGeometry();
    starGlintGeo.setAttribute('position', new THREE.Float32BufferAttribute([cx, y1 + 0.12, cz + 0.08], 3));
    const starGlint = new THREE.Points(
      starGlintGeo,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale },
        vertexShader: STAR_GLINT_VERT,
        fragmentShader: STAR_GLINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    starGlint.renderOrder = 6;
    this.group.add(starGlint);

    // 树的暖光补光（照亮礼物与周边地面，无阴影）
    this.light = new THREE.PointLight(PALETTE.treeWarm, 3.8, 5.5, 2);
    // 放在树前下方：主要照亮礼物堆和地面；离树冠表面足够远，挂在树上的拍立得不会被近距离照得过曝
    this.light.position.set(cx + 0.2, 0.82, cz + 1.3);
    this.group.add(this.light);
    onDaylight((d) => {
      this.light.intensity = 3.8 * (0.4 + 0.6 * d.tree);
      ceilingGlow.tree.uGlowStrength.value = CEILING_GLOW.tree * (0.25 + 0.75 * d.tree);
    });

    // —— 点树：切换灯效，树顶星迸出星光 ——
    const hb = hitbox(new THREE.ConeGeometry(TREE.baseRadius * 0.92, y1 - y0 + 0.25, 10), cx, y0 + (y1 - y0) / 2 + 0.1, cz);
    this.group.add(hb);
    const starTop = new THREE.Vector3(cx, y1 + 0.12, cz + 0.06);
    this.interactive = {
      id: 'tree',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => `圣诞树 · 换一种灯光（现在：${MODE_LABEL[settings.get('treeMode')]}）`,
      onClick: () => {
        const i = MODES.indexOf(settings.get('treeMode'));
        settings.set('treeMode', MODES[(i + 1) % MODES.length]);
        audio.play('chime');
        particles().burst(starTop, { count: 34, mix: [0, 1, 0], dir: new THREE.Vector3(0, 0.4, 1), spread: 1.3, speed: [0.3, 0.9], jitter: 0.04 });
      },
    };
  }

  /** 枝条：每根由 2–4 张短卡片沿枝条串成，越往外越平、末端微翘，中段长出侧枝 */
  private buildBranches(rng: Rng): SprigPlacement[] {
    const cx = TREE.x;
    const cz = TREE.z;
    const y0 = TREE.trunkHeight;
    const y1 = TREE.height;
    const R = ChristmasTree.radiusAt;
    const maxR = R(y0);
    const up = new THREE.Vector3(0, 1, 0);
    const sprigs: SprigPlacement[] = [];
    const MAX = Math.round(6000 * WEDGE_FRACTION);
    const dir = new THREE.Vector3();
    const pos = new THREE.Vector3();
    let guard = 0;
    while (sprigs.length < MAX - 12 && guard++ < 40000) {
      const y = rng.range(y0, y1 - 0.05);
      const r = R(y);
      if (rng.float() > r / maxR + 0.08) continue;
      const theta = frontTheta(rng);
      const f = (y - y0) / (y1 - y0);
      const droop0 = rng.range(0.14, 0.5) * (1 - f * 0.55) - 0.04;
      const r0 = r * rng.range(0.28, 0.58);
      const reach = Math.max(0.08, r * rng.range(0.96, 1.1) - r0);
      const segs = Math.max(1, Math.min(4, Math.round(reach / 0.17)));
      const segLen = reach / segs;
      pos.set(cx + Math.cos(theta) * r0, y, cz + Math.sin(theta) * r0);
      let yaw = theta;
      for (let s = 0; s < segs; s++) {
        const tip = (s + 1) / segs;
        // 越往外越平，最末一节随机微微上翘（冷杉枝的典型姿态）
        const pitch = droop0 * (1 - 0.75 * tip) - (s === segs - 1 ? rng.range(0, 0.2) : 0);
        yaw += rng.range(-0.18, 0.18);
        dir.set(Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
        const radial = (r0 + segLen * (s + 0.5)) / r;
        const ao = 0.48 + 0.52 * THREE.MathUtils.smoothstep(radial, 0.25, 0.9);
        const len = segLen * rng.range(1.2, 1.45) + 0.03;
        if (s === segs - 1 && segs > 1) {
          // 枝梢：三张短卡片扇形散开、各自下垂或上翘——侧看是一圈蓬松的毛边，而不是一条拉长的横条
          for (const fan of [-0.45, 0, 0.45]) {
            const a = yaw + fan + rng.range(-0.12, 0.12);
            const p = pitch + rng.range(-0.28, 0.3);
            const l = len * rng.range(0.6, 0.85);
            sprigs.push({
              base: pos.clone(),
              dir: new THREE.Vector3(Math.cos(a) * Math.cos(p), -Math.sin(p), Math.sin(a) * Math.cos(p)),
              up,
              length: l,
              width: THREE.MathUtils.clamp(l * rng.range(0.8, 1.0), 0.06, 0.17),
              tint: ao * rng.range(0.8, 1.08),
              twist: rng.range(0, Math.PI),
            });
          }
          break;
        }
        sprigs.push({
          base: pos.clone(),
          dir: dir.clone(),
          up,
          length: len,
          width: THREE.MathUtils.clamp(len * rng.range(0.72, 0.92), 0.07, 0.2),
          tint: ao * rng.range(0.76, 1.06),
          twist: rng.range(0, Math.PI), // 两张交叉卡片绕枝条随机滚转：没有哪个朝向占多数，侧看不再叠成一层层横条
        });
        // 侧枝
        if ((s > 0 || segs === 1) && rng.chance(0.6)) {
          const side = rng.chance(0.5) ? 1 : -1;
          const a = yaw + side * rng.range(0.55, 1.0);
          const p2 = pitch * 0.6 + rng.range(-0.08, 0.1);
          const sideLen = len * rng.range(0.55, 0.75);
          sprigs.push({
            base: pos.clone().addScaledVector(dir, segLen * rng.range(0.2, 0.6)),
            dir: new THREE.Vector3(Math.cos(a) * Math.cos(p2), -Math.sin(p2), Math.sin(a) * Math.cos(p2)),
            up,
            length: sideLen,
            width: THREE.MathUtils.clamp(sideLen * 0.85, 0.06, 0.16),
            tint: ao * rng.range(0.82, 1.1),
            twist: rng.range(0, Math.PI),
          });
        }
        pos.addScaledVector(dir, segLen);
      }
    }
    // 树顶领导枝
    for (let i = 0; i < 8; i++) {
      sprigs.push({
        base: new THREE.Vector3(cx, y1 - 0.24, cz),
        dir: new THREE.Vector3(rng.range(-0.25, 0.25), 1, rng.range(-0.25, 0.25)).normalize(),
        up: new THREE.Vector3(0, 0, 1),
        length: rng.range(0.22, 0.3),
        width: 0.1,
        tint: 0.9,
        twist: rng.range(0, Math.PI),
      });
    }
    return sprigs;
  }

  private buildBeadGarland(rng: Rng): void {
    const cx = TREE.x;
    const cz = TREE.z;
    const R = ChristmasTree.radiusAt;
    const yTop = TREE.height - 0.45;
    const yBot = TREE.trunkHeight + 0.3;
    const turns = 2.6;
    const anchors = 7; // 每圈挂点数
    const pts: THREE.Vector3[] = [];
    const steps = 1400;
    const start = rng.range(0, Math.PI * 2);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = start + u * turns * Math.PI * 2;
      const seg = (u * turns * anchors) % 1;
      const sag = Math.sin(seg * Math.PI) * 0.07;
      const y = yTop - u * (yTop - yBot) - sag;
      const r = R(y) * 0.99 + 0.012;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r));
    }
    // 按弧长等距放珠子
    const beads: THREE.Vector3[] = [];
    let acc = 0;
    const spacing = 0.021;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]);
      if (acc >= spacing) {
        acc = 0;
        if (inWedge(Math.atan2(pts[i].z - cz, pts[i].x - cx))) beads.push(pts[i]);
      }
    }
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), materials().gold, beads.length);
    const m4 = new THREE.Matrix4();
    beads.forEach((p, i) => {
      const s = i % 5 === 0 ? 0.011 : 0.0075;
      m4.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      im.setMatrixAt(i, m4);
    });
    im.computeBoundingSphere();
    this.group.add(im);
  }

  update(dt: number): void {
    const fl = fairyLightMaterial();
    fl.update(dt);
    fl.modeTint(this.tint);
    this.light.color.copy(this.tint);
    ceilingGlow.tree.uGlowColor.value.copy(this.tint);
    (this.glintMat.uniforms.uTint.value as THREE.Color).copy(this.tint).lerp(WHITE, 0.35);
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const MODES: TreeMode[] = ['warm', 'vintage', 'breathe'];
const MODE_LABEL: Record<TreeMode, string> = { warm: '暖金', vintage: '复古彩灯', breathe: '呼吸' };
