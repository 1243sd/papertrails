/**
 * 软装小摆件：炉台两侧的红白拐杖糖、左下的毛绒小熊、右下角的黄铜提灯与两只复古格纹礼盒。
 */
import * as THREE from 'three';
import { onDaylight } from '../../app/daylight';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { CANDY_CANES, CORNER_GIFTS, FIREPLACE, PLUSH } from '../../config/layout';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { radialTexture } from '../../textures/procedural';
import { candyStripeTexture } from '../../textures/toys';
import { candleFlame } from '../Candle';
import { addGlow, createGlowUniforms, mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { buildModel } from '../../models/polyhaven';
import lanternData from '../../models/data/Lantern_01';
import { markDynamic } from '../mergeStatic';
import { giftBox, giftMaterials } from '../Presents';
import { ribbonBow } from '../ribbon';
import { addFur } from '../fur';
import { plushTintTexture } from '../../textures/plush';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ */
/* 拐杖糖                                                               */
/* ------------------------------------------------------------------ */

function velvetBow(scale: number): THREE.Mesh {
  return ribbonBow(materials().velvet, { width: 0.032 * scale, loopScale: 2.2 });
}

export class CandyCanes {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];

  constructor() {
    this.group.name = 'candy-canes';
    const tex = candyStripeTexture().clone();
    tex.needsUpdate = true;
    tex.repeat.set(12, 1);
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18 });
    for (const [i, c] of CANDY_CANES.entries()) {
      const r = 0.075;
      const H = c.height;
      const path = new THREE.CurvePath<THREE.Vector3>();
      path.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, H - r, 0)));
      path.add(
        new THREE.CubicBezierCurve3(
          new THREE.Vector3(0, H - r, 0),
          new THREE.Vector3(0, H + r * 0.33, 0),
          new THREE.Vector3(2 * r, H + r * 0.33, 0),
          new THREE.Vector3(2 * r, H - r, 0),
        ),
      );
      path.add(new THREE.LineCurve3(new THREE.Vector3(2 * r, H - r, 0), new THREE.Vector3(2 * r, H - r - 0.07, 0)));
      const cane = new THREE.Group();
      cane.add(mesh(taperedTube(path, 120, 16, 0.021), mat));
      const bow = velvetBow(0.9);
      bow.position.set(0.004, H - r - 0.03, 0.022);
      cane.add(bow);
      const hb = hitbox(new THREE.BoxGeometry(0.22, H + 0.05, 0.12), r * 0.8, H / 2, 0);
      cane.add(hb);
      cane.position.set(c.x, FIREPLACE.hearthHeight, c.z);
      cane.rotation.set(0, c.rotY, c.lean);
      this.group.add(markDynamic(cane));
      let wobbling = false;
      this.interactives.push({
        id: `cane-${i}`,
        hitboxes: [hb],
        shots: ['overview'],
        hint: () => '拐杖糖 · 敲一敲',
        onClick: () => {
          audio.play('tap');
          if (wobbling) return;
          wobbling = true;
          const base = c.lean;
          animator.tween({
            duration: 1.1,
            ease: ease.linear,
            onUpdate: (_k, t) => (cane.rotation.z = base + Math.sin(t * Math.PI * 5) * 0.06 * (1 - t)),
            onComplete: () => {
              cane.rotation.z = base;
              wobbling = false;
            },
          });
        },
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* 毛绒小熊                                                             */
/* ------------------------------------------------------------------ */

interface BearStyle {
  fur: string;
  sheen: string;
  light: string;
  scarf: THREE.Material;
}

/**
 * 提灯的暖光：不加真实点光源（会给全场每个材质的光照循环多一盏灯），
 * 用零开销的高斯衰减反射光照亮旁边的格纹礼盒，地板上再铺一层加法混合的光斑。
 */
const lanternGlow = createGlowUniforms(new THREE.Vector3(PLUSH.lantern.x, 0.14, PLUSH.lantern.z), '#ffa050', new THREE.Vector3(0.55, 0.45, 0.55));
lanternGlow.uGlowStrength.value = 0.9;
onDaylight((d) => (lanternGlow.uGlowStrength.value = 0.9 * Math.min(1, d.candles * 1.6)));

/**
 * 坐姿泰迪熊（经典关节熊的比例）：梨形身体、略宽的圆头 + 前凸的浅色口鼻、刺绣鼻头和“人”字嘴线、
 * 玻璃珠眼睛、杯状圆耳（内侧浅色）、自然下垂的手臂与向前伸的腿、椭圆浅色脚掌垫，脖子上系缎带领结。
 * 毛绒质感：身体 / 头 / 口鼻都加壳层绒毛（马海毛），颜色带细微色差。
 */
function buildBear(style: BearStyle): { group: THREE.Group; head: THREE.Group } {
  const g = new THREE.Group();
  const tint = plushTintTexture();
  const furProps = { map: tint, roughness: 1, sheen: 1, sheenRoughness: 0.55 };
  const fur = new THREE.MeshPhysicalMaterial({ color: style.fur, sheenColor: new THREE.Color(style.sheen), ...furProps });
  const light = new THREE.MeshPhysicalMaterial({ color: style.light, sheenColor: new THREE.Color('#fff2e0'), ...furProps });
  const bead = new THREE.MeshPhysicalMaterial({ color: '#0a0705', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 });
  const thread = new THREE.MeshStandardMaterial({ color: '#24140c', roughness: 0.8 });
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // —— 身体 + 四肢合成一个网格（一起被捏、一起长毛） ——
  const torso = new THREE.LatheGeometry(
    [
      [0, 0.02],
      [0.07, 0.022],
      [0.118, 0.06],
      [0.13, 0.11],
      [0.12, 0.17],
      [0.095, 0.225],
      [0.062, 0.265],
      [0, 0.282],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    40,
  );
  torso.scale(1, 1, 0.88);
  const limbs: THREE.BufferGeometry[] = [torso];
  for (const s of [-1, 1]) {
    // 手臂：从肩部垂下、手掌朝里收
    limbs.push(taperedTube(new THREE.CatmullRomCurve3([V(s * 0.085, 0.235, 0.0), V(s * 0.135, 0.18, 0.045), V(s * 0.118, 0.115, 0.088)]), 20, 16, (t) => 0.037 - 0.006 * t));
    // 腿：坐姿向前伸
    limbs.push(taperedTube(new THREE.CatmullRomCurve3([V(s * 0.065, 0.07, 0.02), V(s * 0.082, 0.052, 0.11), V(s * 0.09, 0.05, 0.17)]), 20, 16, (t) => 0.05 - 0.006 * t));
    // 脚掌（略向上翘的椭球）
    const foot = new THREE.SphereGeometry(1, 24, 18);
    foot.scale(0.046, 0.056, 0.036);
    foot.rotateX(-0.25);
    foot.translate(s * 0.092, 0.058, 0.185);
    limbs.push(foot);
  }
  const bodyMesh = mesh(mergeGeometries(limbs)!, fur);
  g.add(bodyMesh);
  addFur(bodyMesh, { length: 0.0055, density: [180, 140], layers: 10, gravity: 0.0012, rootShade: 0.45 });
  // 脚掌垫 + 手掌垫（浅色短绒布）
  for (const s of [-1, 1]) {
    const pad = mesh(new THREE.SphereGeometry(1, 20, 14), light, { cast: false });
    pad.scale.set(0.034, 0.042, 0.008);
    pad.position.set(s * 0.093, 0.06, 0.218);
    pad.rotation.x = -0.25;
    g.add(pad);
    const palm = mesh(new THREE.SphereGeometry(1, 16, 12), light, { cast: false });
    palm.scale.set(0.022, 0.026, 0.008);
    palm.position.set(s * 0.108, 0.108, 0.118);
    palm.rotation.set(-0.5, -s * 0.5, 0);
    g.add(palm);
  }

  // —— 头 ——
  const head = new THREE.Group();
  const skull = new THREE.SphereGeometry(0.1, 40, 30);
  skull.scale(1.08, 0.95, 0.96);
  const headMesh = mesh(skull, fur);
  head.add(headMesh);
  addFur(headMesh, { length: 0.005, density: [220, 110], layers: 10, rootShade: 0.45 });
  const snoutMesh = mesh(new THREE.SphereGeometry(0.048, 28, 20), light);
  snoutMesh.scale.set(1.1, 0.82, 0.95);
  snoutMesh.position.set(0, -0.03, 0.078);
  head.add(snoutMesh);
  addFur(snoutMesh, { length: 0.0025, density: [110, 55], layers: 8, rootShade: 0.5 });
  // 刺绣鼻头：圆角倒三角
  const noseGeo = new THREE.SphereGeometry(1, 20, 14);
  const np = noseGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < np.count; i++) {
    const y = np.getY(i);
    np.setX(i, np.getX(i) * (0.75 + 0.35 * (y + 1) * 0.5));
  }
  noseGeo.computeVertexNormals();
  const nose = mesh(noseGeo, thread, { cast: false });
  nose.scale.set(0.02, 0.014, 0.011);
  nose.position.set(0, -0.016, 0.122);
  head.add(nose);
  // 嘴线：人字形两针
  const mouth = new THREE.CatmullRomCurve3([V(-0.016, -0.05, 0.112), V(-0.006, -0.046, 0.12), V(0, -0.036, 0.122), V(0.006, -0.046, 0.12), V(0.016, -0.05, 0.112)]);
  head.add(mesh(new THREE.TubeGeometry(mouth, 20, 0.0016, 5), thread, { cast: false }));
  const philtrum = new THREE.LineCurve3(V(0, -0.024, 0.124), V(0, -0.037, 0.122));
  head.add(mesh(new THREE.TubeGeometry(philtrum, 4, 0.0015, 5), thread, { cast: false }));
  for (const s of [-1, 1]) {
    // 玻璃珠眼睛（略陷进去）
    const eye = mesh(new THREE.SphereGeometry(0.0115, 16, 12), bead, { cast: false });
    eye.position.set(s * 0.043, 0.016, 0.085);
    head.add(eye);
    // 杯状圆耳：外侧毛面半球 + 内侧浅色
    const earGeo = new THREE.SphereGeometry(0.042, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    earGeo.rotateX(-Math.PI / 2);
    earGeo.scale(1, 1, 0.5);
    const ear = mesh(earGeo, fur);
    ear.material = fur.clone();
    (ear.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
    ear.position.set(s * 0.078, 0.072, -0.012);
    ear.rotation.set(0, -s * 0.3, -s * 0.35);
    head.add(ear);
    const inner = mesh(new THREE.CircleGeometry(0.034, 24), light, { cast: false });
    inner.position.set(s * 0.078, 0.072, -0.009);
    inner.rotation.set(0, -s * 0.3, -s * 0.35);
    head.add(inner);
  }
  head.position.set(0, 0.36, 0.012);
  head.rotation.set(0.08, 0, 0.06);
  g.add(markDynamic(head));

  // —— 缎带领结 ——
  const collar = mesh(new THREE.TorusGeometry(0.072, 0.009, 8, 40), style.scarf, { cast: false });
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, 0.9, 0.55);
  collar.position.y = 0.272;
  g.add(collar);
  const bowMesh = ribbonBow(style.scarf, { width: 0.028, loopScale: 2.1 });
  bowMesh.position.set(0, 0.272, 0.07);
  g.add(bowMesh);
  return { group: g, head };
}

export class Plushies {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];

  constructor() {
    this.group.name = 'plushies';
    const M = materials();
    const specs = [{ spec: PLUSH.left, style: { fur: '#6a3e22', sheen: '#e8b080', light: '#c89a70', scarf: M.velvetGreen } }];
    for (const [i, { spec, style }] of specs.entries()) {
      const { group, head } = buildBear(style);
      group.position.set(spec.x, 0, spec.z);
      group.rotation.y = spec.rotY;
      group.scale.setScalar(spec.scale);
      markDynamic(group);
      const hb = hitbox(new THREE.BoxGeometry(0.32, 0.48, 0.3), 0, 0.22, 0.03);
      group.add(hb);
      this.group.add(group);
      let squishing = false;
      this.interactives.push({
        id: `bear-${i}`,
        hitboxes: [hb],
        shots: ['overview'],
        hint: () => '抱抱小熊',
        onClick: () => {
          audio.play('plush');
          const hp = new THREE.Vector3();
          head.getWorldPosition(hp);
          particles().burst(hp.add(new THREE.Vector3(0, 0.12, 0)), { count: 3, mix: [0, 0, 1], dir: new THREE.Vector3(0, 1, 0), spread: 0.5, speed: [0.1, 0.2] });
          if (squishing) return;
          squishing = true;
          const s0 = spec.scale;
          animator.tween({
            duration: 0.75,
            ease: ease.linear,
            onUpdate: (_k, t) => {
              const q = Math.sin(t * Math.PI * 2.5) * Math.exp(-t * 3.5);
              group.scale.set(s0 * (1 + q * 0.08), s0 * (1 - q * 0.12), s0 * (1 + q * 0.08));
            },
            onComplete: () => {
              group.scale.setScalar(s0);
              squishing = false;
            },
          });
        },
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* 窗下角落的格纹礼盒                                                   */
/* ------------------------------------------------------------------ */

/** 两只叠放的复古格纹礼盒，接收提灯的暖光（材质单独一份，不影响树下礼物堆的着色器） */
export function buildCornerGifts(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'corner-gifts';
  const lib = giftMaterials();
  const M = materials();
  const lit = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const withGlow = (m: THREE.MeshStandardMaterial) => {
    if (!lit.has(m)) {
      const c = m.clone();
      addGlow(c, lanternGlow);
      lit.set(m, c);
    }
    return lit.get(m)!;
  };
  const ribbons = { gold: M.gold, redRibbon: lib.redRibbon };
  for (const s of CORNER_GIFTS) {
    const box = giftBox({ w: s.w, h: s.h, d: s.d, paper: withGlow(lib[s.paper]), ribbon: withGlow(ribbons[s.ribbon]) });
    box.position.set(s.x, s.y, s.z);
    box.rotation.y = s.rotY;
    g.add(box);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* 黄铜提灯                                                             */
/* ------------------------------------------------------------------ */

/** 窗下角落那盏（只摆着，不可点） */
export function buildLantern(): THREE.Group {
  const l = brassLantern(9.3);
  l.group.position.set(PLUSH.lantern.x, 0, PLUSH.lantern.z);
  l.group.rotation.y = 0.4;
  return l.group;
}

export interface BrassLantern {
  group: THREE.Group;
  /** 火苗（可以缩放做「火苗窜高」） */
  flame: THREE.Mesh;
  /** 地板光斑和灯罩光晕的亮度倍数（1 = 平时；黄昏前自动为 0） */
  setBoost: (k: number) => void;
}

/**
 * 黄铜马灯（全场景地板提灯的唯一实现：窗下角落一盏、左下角地板一盏）。
 * Poly Haven「Lantern_01」（CC0）：黄铜防风马灯（约 29 cm 高），玻璃灯罩里点一朵小火苗；
 * 灯罩里一团柔和的光晕（远看也认得出是一盏亮着的灯），地板上一片暖色光斑。
 * 都是加法混合的面片，不加真实光源、不参与光照计算；黄昏后随蜡烛一起亮。
 * poolScale：地板光斑的亮度倍数（左下角那盏要把一整块暗地板照暖，比窗下那盏亮）。
 */
export function brassLantern(seed: number, poolScale = 1): BrassLantern {
  const g = new THREE.Group();
  g.name = 'lantern';
  const lamp = buildModel(lanternData, { materials: { Lantern_01_brass: { fallback: '#6a5028' }, Lantern_01_glass: 'glass' } });
  g.add(lamp);
  const flame = markDynamic(candleFlame(0.03, 0.06, seed));
  flame.position.y = 0.085;
  g.add(flame);
  const add = { map: radialTexture(), color: new THREE.Color(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const poolMat = new THREE.MeshBasicMaterial(add);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), poolMat);
  pool.rotation.x = -Math.PI / 2;
  // 比地毯面（12 mm）高一点：放在地毯上时光斑不会被地毯盖住
  pool.position.y = 0.016;
  pool.renderOrder = 1;
  g.add(markDynamic(pool));
  const haloMat = new THREE.SpriteMaterial({ ...add, depthTest: true });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(0.13);
  halo.position.y = 0.095;
  halo.renderOrder = 5;
  g.add(halo);
  const poolBase = new THREE.Color('#ff9a48').multiplyScalar(0.22 * poolScale);
  const haloBase = new THREE.Color('#ffb060').multiplyScalar(0.95);
  let lit = 0;
  let boost = 1;
  const apply = () => {
    poolMat.color.copy(poolBase).multiplyScalar(lit * boost);
    haloMat.color.copy(haloBase).multiplyScalar(lit * boost);
  };
  onDaylight((d) => {
    lit = Math.min(1, d.candles * 1.6);
    apply();
  });
  return {
    group: g,
    flame,
    setBoost: (k) => {
      boost = k;
      apply();
    },
  };
}
