/**
 * 壁炉前红丝绒猫窝里蜷成一圈睡觉的橘色虎斑猫。
 *   - 身体：沿 280° 圆弧扫掠的脊柱（脖子细 → 肚子圆 → 臀部最胖），截面上圆下扁、贴住垫子；
 *     臀部外侧鼓起后腿，两只前爪伸到下巴底下
 *   - 头：枕在前爪上、朝臀部方向埋着，额头 M 纹、闭眼线、奶油色口鼻、粉鼻头、胡须
 *   - 尾巴：从臀部绕到身前，尾尖搭在前爪旁
 *   - 毛：身体 / 头 / 尾巴都加壳层绒毛（scene/fur.ts），轮廓是毛茸茸的而不是光滑硬壳
 *   - 日常：慢慢呼吸；悬停时耳朵抖一下；点击（摸摸它）：呼噜声、抬头、甩尾巴、冒小爱心
 */
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { CAT_BED } from '../../config/layout';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { catBodyTexture, catHeadTexture, catTailTexture, plushTintTexture, type CatCoat } from '../../textures/plush';
import { addFur } from '../fur';
import { addGlow, createGlowUniforms, mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

/** 脊柱：圆弧半径、起点角（头端，右前方）、扫过的角度（经后方绕到左前方的臀部） */
const RB = 0.096;
const TH0 = (50 / 180) * Math.PI;
const SWEEP = (282 / 180) * Math.PI;
/** 身体底面高度（略陷进垫子） */
const YB = 0.086;
/** 截面半宽 / 半高关键帧：[t, 宽, 高] */
const PROFILE: [number, number, number][] = [
  [0, 0.052, 0.054],
  [0.14, 0.072, 0.068],
  [0.45, 0.09, 0.078],
  [0.78, 0.1, 0.088],
  [1, 0.096, 0.084],
];

function profileAt(t: number): [number, number] {
  let i = 0;
  while (i < PROFILE.length - 2 && t > PROFILE[i + 1][0]) i++;
  const [t0, w0, h0] = PROFILE[i];
  const [t1, w1, h1] = PROFILE[i + 1];
  const k = THREE.MathUtils.smoothstep(t, t0, t1);
  let w = w0 + (w1 - w0) * k;
  let h = h0 + (h1 - h0) * k;
  // 两端收成圆头（头端藏在头下面，尾端是圆润的屁股）
  const cap = t < 0.07 ? Math.sqrt(1 - ((0.07 - t) / 0.07) ** 2) : t > 0.84 ? Math.sqrt(Math.max(0, 1 - ((t - 0.84) / 0.16) ** 2)) : 1;
  w *= cap;
  h *= cap;
  return [w, h];
}

/** 脊柱上 t 处的点、径向外方向 */
function spine(t: number): { p: THREE.Vector3; out: THREE.Vector3; w: number; h: number } {
  const th = TH0 - t * SWEEP;
  const rb = RB * (1 + 0.08 * Math.sin(Math.PI * t));
  const [w, h] = profileAt(t);
  const out = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
  return { p: new THREE.Vector3(out.x * rb, YB + h * 0.5, out.z * rb), out, w, h };
}

/** 把一段几何的 UV 压进身体贴图的某个矩形区域（让后腿 / 前爪取到合适的毛色） */
function remapUV(g: THREE.BufferGeometry, u0: number, u1: number, v0: number, v1: number): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
}

export class SleepingCat {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private body: THREE.Mesh;
  private head = new THREE.Group();
  private ears: THREE.Group[] = [];
  /** 圣诞当天戴的小圣诞帽（平时隐藏） */
  private hat = new THREE.Group();
  private tail = new THREE.Group();
  private busy = false;
  private headLift = 0;
  private headBase = new THREE.Vector3();

  constructor(coat: CatCoat, bed: { x: number; z: number; radius: number } = CAT_BED) {
    const tabby = coat === 'tabby';
    this.group.name = tabby ? 'sleeping-cat-tabby' : 'sleeping-cat';
    this.head.name = 'cat-head';
    const M = materials();
    const blackCoat = coat === 'black';
    const coatColor = blackCoat ? '#333038' : 0xffffff;
    const furProps = { roughness: 0.95, sheen: tabby ? 0.28 : 0.55, sheenRoughness: 0.7, sheenColor: new THREE.Color(blackCoat || tabby ? '#a99a96' : '#ffd7a8') };
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: coatColor, map: blackCoat ? plushTintTexture() : catBodyTexture(tabby), ...furProps });
    const headMat = new THREE.MeshPhysicalMaterial({ map: catHeadTexture(coat), ...furProps });
    const tailMat = new THREE.MeshPhysicalMaterial({ color: coatColor, map: blackCoat ? plushTintTexture() : catTailTexture(tabby), ...furProps });
    const earColors = { black: '#302d35', ginger: '#c3732f', tabby: '#3a3027' };
    const earMat = new THREE.MeshPhysicalMaterial({ color: earColors[coat], ...furProps });
    const innerEarMat = new THREE.MeshStandardMaterial({ color: blackCoat ? '#765961' : '#d8968c', roughness: 0.7 });
    const whiskerMat = new THREE.MeshStandardMaterial({ color: blackCoat ? '#c9bcb1' : '#f4ece0', roughness: 0.4 });
    // 猫背对炉火：正面只有地毯反射回来的火光。用零开销的高斯反射光模拟（猫窝前方、贴地），毛的壳层一起接收
    const rugBounce = createGlowUniforms(new THREE.Vector3(bed.x + 0.05, 0.05, bed.z + 0.45), '#ff9a50', new THREE.Vector3(0.55, 0.4, 0.55));
    rugBounce.uGlowStrength.value = 0.42;
    for (const m of [bodyMat, headMat, tailMat, earMat]) addGlow(m, rugBounce);

    // —— 猫窝：蓬松圆垫，中间下凹（车削轮廓自下而上，法线朝外） ——
    const cushion = mesh(
      new THREE.LatheGeometry(
        [
          [0, 0.0],
          [0.27, 0.0],
          [0.302, 0.018],
          [0.316, 0.05],
          [0.31, 0.08],
          [0.288, 0.1],
          [0.25, 0.106],
          [0.21, 0.098],
          [0.12, 0.08],
          [0, 0.076],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      // 猫窝单独一份更哑的丝绒：只在掠射角有一点绒光，不像塑料一样反光
      new THREE.MeshPhysicalMaterial({
        color: tabby ? '#374c3a' : '#6e0d14', roughness: 1, sheen: 0.8, sheenRoughness: 0.75,
        sheenColor: new THREE.Color(tabby ? '#879167' : '#d4605a'),
      }),
    );
    this.group.add(cushion);
    const piping = mesh(new THREE.TorusGeometry(0.315, 0.0045, 6, 96), M.brass, { cast: false });
    piping.rotation.x = Math.PI / 2;
    piping.position.y = 0.05;
    this.group.add(piping);

    // —— 身体：扫掠面 + 后腿 + 前爪，合成一个网格（一起呼吸、一起长毛） ——
    const torso = new ParametricGeometry(
      (u, v, target) => {
        const { p, out, w, h } = spine(u);
        const phi = v * Math.PI * 2;
        const cx = Math.cos(phi);
        let cy = Math.sin(phi) * h;
        if (cy < 0) cy *= 0.45; // 底面压扁
        target.set(p.x + out.x * w * cx, p.y + cy, p.z + out.z * w * cx);
      },
      72,
      32,
    );
    const hip = spine(0.8);
    const haunch = remapUV(new THREE.SphereGeometry(1, 28, 20), 0.8, 0.96, 0.12, 0.38);
    haunch.scale(0.066, 0.058, 0.08);
    haunch.rotateY(-Math.atan2(hip.out.z, hip.out.x) + Math.PI / 2);
    haunch.translate(hip.p.x + hip.out.x * hip.w * 0.55, hip.p.y + 0.004, hip.p.z + hip.out.z * hip.w * 0.55);
    const paws: THREE.BufferGeometry[] = [];
    for (const [x, z, rot] of [
      [0.05, 0.19, -0.55],
      [0.12, 0.2, -0.3],
    ]) {
      const paw = remapUV(new THREE.CapsuleGeometry(0.019, 0.07, 6, 14), 0.02, 0.06, 0.7, 0.8);
      paw.rotateX(Math.PI / 2);
      paw.scale(1.05, 0.72, 1);
      paw.rotateY(rot);
      paw.translate(x, YB + 0.012, z);
      paws.push(paw);
    }
    const bodyGeo = mergeGeometries([torso, haunch, ...paws], false)!;
    bodyGeo.computeVertexNormals();
    this.body = mesh(bodyGeo, bodyMat);
    this.body.name = 'cat-body';
    this.group.add(this.body);
    addFur(this.body, { length: 0.0075, density: [360, 260], layers: 11, gravity: 0.0012, rootShade: 0.32, glow: rugBounce });

    // —— 头：变形球面（两腮外扩、口鼻前凸），枕在前爪上，朝臀部方向埋着 ——
    const skull = new THREE.SphereGeometry(0.074, 48, 32);
    const sp = skull.getAttribute('position') as THREE.BufferAttribute;
    const muzzleDir = new THREE.Vector3(0, -0.42, 1).normalize();
    const v = new THREE.Vector3();
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i);
      const d = v.clone().normalize();
      v.x *= 1.14;
      v.y *= 0.9;
      v.z *= 0.92;
      const m = THREE.MathUtils.smoothstep(d.dot(muzzleDir), 0.72, 0.97);
      v.addScaledVector(d, m * 0.014);
      // 两腮下沿更饱满
      const cheek = THREE.MathUtils.smoothstep(Math.abs(d.x), 0.55, 0.9) * THREE.MathUtils.smoothstep(-d.y, -0.1, 0.4);
      v.x += Math.sign(d.x) * cheek * 0.006;
      sp.setXYZ(i, v.x, v.y, v.z);
    }
    skull.computeVertexNormals();
    const headMesh = mesh(skull, headMat);
    this.head.add(headMesh);
    addFur(headMesh, { length: 0.0045, density: [300, 150], layers: 10, rootShade: 0.3, glow: rugBounce });
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      // 宽底、短、圆尖的三角耳（不是细长圆锥），外侧也长毛
      const earGeo = new THREE.ConeGeometry(0.03, 0.036, 32, 4);
      const ep = earGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < ep.count; i++) {
        const y = ep.getY(i);
        const k = (y + 0.018) / 0.036;
        // 尖端变圆：越靠尖越向外鼓一点；耳背微凸、耳内凹（z 方向压扁）
        ep.setX(i, ep.getX(i) * (1 + 0.25 * k * (1 - k)));
        ep.setZ(i, ep.getZ(i) * 0.42);
      }
      earGeo.computeVertexNormals();
      const outer = mesh(earGeo, earMat);
      outer.position.y = 0.016;
      ear.add(outer);
      addFur(outer, { length: 0.003, density: [120, 40], layers: 8, rootShade: 0.5, glow: rugBounce });
      const inner = mesh(new THREE.ConeGeometry(0.02, 0.026, 20), innerEarMat, { cast: false });
      inner.position.set(0, 0.012, 0.006);
      inner.scale.z = 0.3;
      ear.add(inner);
      ear.position.set(s * 0.048, 0.05, -0.016);
      ear.rotation.set(-0.3, 0, -s * 0.5);
      this.head.add(ear);
      this.ears.push(markDynamic(ear));
    }
    // 胡须：每侧三根细弧
    const whiskers: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const y0 = -0.018 - k * 0.005;
        const c = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(s * 0.022, y0, 0.07),
          new THREE.Vector3(s * 0.06, y0 + 0.004 - k * 0.002, 0.07),
          new THREE.Vector3(s * 0.095, y0 - 0.006 - k * 0.006, 0.05),
        );
        whiskers.push(new THREE.TubeGeometry(c, 8, 0.0006, 3));
      }
    }
    this.head.add(mesh(mergeGeometries(whiskers)!, whiskerMat, { cast: false }));

    const neck = spine(0);
    this.headBase.set(neck.p.x + neck.out.x * 0.035, YB + 0.064, neck.p.z + neck.out.z * 0.035 + 0.05);
    this.head.position.copy(this.headBase);
    // 下巴压在前爪上、脸朝向臀部（-x）埋着，脸颊微微侧躺
    this.head.rotation.set(0.2, -0.42, 0.2, 'YXZ');
    this.group.add(markDynamic(this.head));
    this.buildHat();

    // —— 尾巴：从臀部绕到身前，尾尖搭在前爪旁 ——
    const rump = spine(0.97);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rump.p.x, YB + 0.03, rump.p.z),
      new THREE.Vector3(-0.13, YB + 0.022, 0.15),
      new THREE.Vector3(-0.07, YB + 0.02, 0.225),
      new THREE.Vector3(0.01, YB + 0.02, 0.245),
      new THREE.Vector3(0.06, YB + 0.022, 0.24),
    ]);
    const tailMesh = mesh(taperedTube(tailCurve, 56, 16, (t) => 0.026 - 0.011 * t), tailMat);
    this.tail.add(tailMesh);
    addFur(tailMesh, { length: 0.0072, density: [260, 70], layers: 11, gravity: 0.0015, rootShade: 0.32, glow: rugBounce });
    this.group.add(markDynamic(this.tail));

    // 猫窝离炉火低矮光源很近：投影会在地毯上拖出一条长长的暗带 → 只接收阴影、不投射
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
    this.group.position.set(bed.x, 0, bed.z);
    this.group.rotation.y = tabby ? -0.48 : 0.15;
    this.group.scale.setScalar(bed.radius / 0.3);

    const hb = hitbox(new THREE.BoxGeometry(0.66, 0.32, 0.66), 0, 0.15, 0);
    this.group.add(hb);
    this.interactive = {
      id: tabby ? 'cat-tabby' : 'cat',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => `嘘… 摸摸${tabby ? '狸花猫' : blackCoat ? '玄猫' : '睡着的猫咪'}`,
      onHover: (on) => {
        if (on) this.twitchEars(0.25);
      },
      onClick: () => this.pet(),
    };
  }

  /** 节日模式：圣诞当天戴上圣诞帽 */
  setHat(on: boolean): void {
    this.hat.visible = on;
  }

  /**
   * 小圣诞帽：红丝绒软塌塌的帽身（尖端垂向一侧）+ 白绒帽檐 + 毛球。
   * 戴在两耳之间、略靠后，帽檐压住耳根（头的局部坐标：+y 头顶，+z 脸朝向）。
   */
  private buildHat(): void {
    const velvet = new THREE.MeshPhysicalMaterial({ color: '#a8121b', roughness: 0.78, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff8a8a') });
    const white = new THREE.MeshStandardMaterial({ color: '#f2ede4', roughness: 1 });
    const body = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.002, 0.045, -0.004),
      new THREE.Vector3(0.022, 0.078, -0.016),
      new THREE.Vector3(0.05, 0.072, -0.03),
      new THREE.Vector3(0.064, 0.052, -0.034),
    ]);
    this.hat.add(mesh(taperedTube(body, 28, 18, (t) => 0.04 * Math.pow(1 - t, 0.85) + 0.004), velvet));
    const brim = mesh(new THREE.TorusGeometry(0.038, 0.011, 12, 36), white);
    brim.rotation.x = Math.PI / 2;
    brim.scale.set(1, 1, 0.8);
    this.hat.add(brim);
    addFur(brim, { length: 0.006, density: [140, 30], layers: 8, rootShade: 0.25, sparse: 0.05 });
    const pom = mesh(new THREE.SphereGeometry(0.012, 16, 12), white);
    pom.position.copy(body.getPoint(1));
    this.hat.add(pom);
    addFur(pom, { length: 0.005, density: [40, 24], layers: 8, rootShade: 0.25, sparse: 0.05 });
    this.hat.position.set(0.004, 0.056, -0.03);
    this.hat.rotation.set(-0.42, 0.2, 0.18);
    this.hat.visible = false;
    this.head.add(this.hat);
  }

  private twitchEars(amount: number): void {
    for (const [i, ear] of this.ears.entries()) {
      const base = ear.rotation.z;
      animator.tween({
        duration: 0.45,
        delay: i * 0.05,
        ease: ease.linear,
        onUpdate: (_k, t) => (ear.rotation.z = base + Math.sin(t * Math.PI * 3) * amount * (1 - t)),
        onComplete: () => (ear.rotation.z = base),
      });
    }
  }

  private pet(): void {
    audio.play('purr');
    this.twitchEars(0.35);
    const hp = new THREE.Vector3();
    this.head.getWorldPosition(hp);
    particles().burst(hp.add(new THREE.Vector3(0, 0.08, 0)), { count: 5, mix: [0, 0, 1], dir: new THREE.Vector3(0, 1, 0.2), spread: 0.6, speed: [0.12, 0.25], jitter: 0.04 });
    if (this.busy) return;
    this.busy = true;
    // 抬一下头，再慢慢趴回去；尾巴甩两下
    animator.tween({
      duration: 2.8,
      ease: ease.linear,
      onUpdate: (_k, t) => {
        this.headLift = Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * (1 - ease.inOutSine(Math.max(0, (t - 0.55) / 0.45)));
        this.tail.rotation.y = Math.sin(t * Math.PI * 4) * 0.06 * (1 - t);
      },
      onComplete: () => {
        this.headLift = 0;
        this.tail.rotation.y = 0;
        this.busy = false;
      },
    });
  }

  update(t: number): void {
    // 呼吸：约 3.4 秒一次（身体微微鼓起，头跟着轻轻起伏）
    const b = Math.sin((t * Math.PI * 2) / 3.4);
    this.body.scale.set(1 + 0.008 * b, 1 + 0.022 * b, 1 + 0.008 * b);
    this.head.position.set(this.headBase.x, this.headBase.y + 0.002 * b + this.headLift * 0.04, this.headBase.z);
    this.head.rotation.x = 0.2 - this.headLift * 0.45;
  }
}
