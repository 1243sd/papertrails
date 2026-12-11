/**
 * 生日蛋糕（只在 personal.js 写的生日那一天出现，整天都在）：
 * 茶几上饼干盘的位置换成一只白瓷高脚蛋糕托 + 奶油小蛋糕（裱花边、树莓、冬青叶、金色糖珠）+ 三根点着的条纹蜡烛。
 *   - 点蛋糕：吹灭蜡烛（火苗一下缩没、冒一缕青烟），冒出小爱心和星光，一声铃音；30 秒后蜡烛自己重新点着，可以再吹
 *   - 火苗用和烛台同一个着色器（Candle.flameMaterial），不跟一天的光走：生日当天白天也点着
 *   - 只在茶几特写里可点（全景里茶几整体是「推近」的入口）
 * 全部网格启动时建好，不在生日时临时 new；不过生日时整组隐藏，不画。
 */
import * as THREE from 'three';
import { animator } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { flameMaterial } from '../Candle';
import { mesh } from '../helpers';
import { markDynamic } from '../mergeStatic';

const CAKE_R = 0.068;
const CAKE_H = 0.056;
const STAND_H = 0.045;
const RELIGHT_S = 30;
const UP = new THREE.Vector3(0, 1, 0);

export class BirthdayCake {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private flames: THREE.ShaderMaterial[] = [];
  private flameTips: THREE.Vector3[] = [];
  private lit = true;
  private relightAt = 0;
  private clock = 0;

  constructor() {
    const g = this.group;
    g.name = 'birthday-cake';
    // 整组平时隐藏、生日才显示：不能并进静态合批（合批后就没法单独藏起来了）
    markDynamic(g);
    const porcelain = new THREE.MeshStandardMaterial({ color: '#f1ebe0', roughness: 0.28, metalness: 0, emissive: '#3a2616', emissiveIntensity: 0.4 });
    const gold = new THREE.MeshStandardMaterial({ color: '#b38a3c', metalness: 0.85, roughness: 0.35 });

    // —— 白瓷高脚蛋糕托：底座 + 细柄 + 托盘（金边） ——
    const standGeo = new THREE.LatheGeometry(
      [
        [0, 0],
        [0.05, 0],
        [0.052, 0.004],
        [0.03, 0.01],
        [0.012, 0.018],
        [0.01, 0.034],
        [0.02, 0.039],
        [0.095, 0.041],
        [0.1, 0.045],
        [0.096, 0.047],
        [0, 0.044],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      40,
    );
    g.add(mesh(standGeo, porcelain, { cast: false }));
    const rim = mesh(new THREE.TorusGeometry(0.098, 0.0018, 6, 48), gold, { cast: false });
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.0455;
    g.add(rim);

    // —— 蛋糕主体：奶油白，侧面一圈淡淡的抹痕；顶面略收边 ——
    // 奶油有一点点自发光：茶几上唯一的近光源（玻璃罐蜡烛）在蛋糕后面，不加的话朝镜头的侧面整片发黑；
    // 真实的白奶油在暖光屋里本来就是亮的（大量漫反射）。不加实时光源
    const frosting = new THREE.MeshStandardMaterial({ map: frostingTexture(), color: '#fbf3e6', roughness: 0.62, emissive: '#5a3c24', emissiveIntensity: 0.55 });
    const body = mesh(new THREE.CylinderGeometry(CAKE_R, CAKE_R * 1.01, CAKE_H, 48), frosting, { cast: false });
    body.position.y = STAND_H + CAKE_H / 2;
    g.add(body);
    const top = STAND_H + CAKE_H;

    // 裱花：顶边一圈小奶油花 + 底边一圈小珠
    const cream = new THREE.MeshStandardMaterial({ color: '#fff7ec', roughness: 0.55, emissive: '#5a3c24', emissiveIntensity: 0.5 });
    const rosette = new THREE.SphereGeometry(0.0085, 10, 8);
    const pearl = new THREE.SphereGeometry(0.0048, 8, 6);
    const rosettes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      rosettes.push(rosette.clone().scale(1, 0.75, 1).translate(Math.cos(a) * (CAKE_R - 0.006), top + 0.002, Math.sin(a) * (CAKE_R - 0.006)));
    }
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      rosettes.push(pearl.clone().translate(Math.cos(a) * (CAKE_R + 0.002), STAND_H + 0.004, Math.sin(a) * (CAKE_R + 0.002)));
    }
    g.add(mesh(mergeAll(rosettes), cream, { cast: false }));

    // 树莓（深红小球，表面颗粒用法线贴图式的噪点着色省掉：直接用几颗挤在一起的小球）+ 冬青叶 + 金色糖珠
    const rng = new Rng(218);
    const berryMat = new THREE.MeshStandardMaterial({ color: '#8e1020', roughness: 0.42 });
    const berries: THREE.BufferGeometry[] = [];
    const drupelet = new THREE.SphereGeometry(0.0034, 7, 5);
    const berrySpots = [
      [0.026, 0.02],
      [-0.03, 0.012],
      [0.004, -0.032],
      [-0.012, 0.03],
      [0.033, -0.018],
    ];
    for (const [bx, bz] of berrySpots) {
      for (let k = 0; k < 9; k++) {
        const u = rng.range(0, Math.PI * 2);
        const v = rng.range(0.2, 1.4);
        berries.push(drupelet.clone().translate(bx + Math.cos(u) * Math.sin(v) * 0.006, top + 0.008 + Math.cos(v) * 0.006, bz + Math.sin(u) * Math.sin(v) * 0.006));
      }
    }
    g.add(mesh(mergeAll(berries), berryMat, { cast: false }));
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1f4a2a', roughness: 0.5, side: THREE.DoubleSide });
    const leaves: THREE.BufferGeometry[] = [];
    for (const [bx, bz] of berrySpots.slice(0, 4)) {
      for (const s of [-1, 1]) {
        const leaf = new THREE.PlaneGeometry(0.016, 0.007);
        leaf.rotateX(-Math.PI / 2 + 0.25);
        leaf.rotateY(rng.range(0, Math.PI * 2));
        leaf.translate(bx + s * 0.008, top + 0.004, bz + rng.range(-0.004, 0.004));
        leaves.push(leaf);
      }
    }
    g.add(mesh(mergeAll(leaves), leafMat, { cast: false }));
    const sugar: THREE.BufferGeometry[] = [];
    const bead = new THREE.SphereGeometry(0.0016, 6, 4);
    for (let i = 0; i < 26; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.01, CAKE_R - 0.016);
      sugar.push(bead.clone().translate(Math.cos(a) * r, top + 0.0012, Math.sin(a) * r));
    }
    g.add(mesh(mergeAll(sugar), gold, { cast: false }));

    // —— 三根条纹蜡烛 + 烛芯 + 火苗（火苗面片朝前，茶几特写和全景都是从前方看） ——
    const stripe = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.6 });
    const wick = new THREE.MeshBasicMaterial({ color: '#1b120c' });
    const candleSpots = [
      [-0.016, -0.008, 0.052],
      [0.012, 0.004, 0.058],
      [-0.002, 0.02, 0.048],
    ];
    candleSpots.forEach(([cx, cz, h], i) => {
      const c = mesh(new THREE.CylinderGeometry(0.0034, 0.0034, h, 10), stripe, { cast: false });
      c.position.set(cx, top + h / 2, cz);
      g.add(c);
      const w = mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 0.006, 4), wick, { cast: false });
      w.position.set(cx, top + h + 0.003, cz);
      g.add(w);
      const mat = flameMaterial(31 + i * 7);
      const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.03), mat);
      flame.position.set(cx, top + h + 0.013, cz);
      flame.renderOrder = 4;
      g.add(markDynamic(flame));
      this.flames.push(mat);
      this.flameTips.push(new THREE.Vector3(cx, top + h + 0.02, cz));
    });

    const hb = hitbox(new THREE.CylinderGeometry(0.1, 0.1, 0.17, 12), 0, 0.085, 0);
    g.add(hb);
    this.interactive = {
      id: 'birthday-cake',
      hitboxes: [hb],
      shots: ['table'],
      enabled: () => this.group.visible,
      hint: () => (this.lit ? '生日蛋糕 · 吹蜡烛' : '生日蛋糕'),
      onClick: () => this.blow(),
    };
    g.visible = false;
  }

  /** 生日当天显示（整天） */
  setVisible(v: boolean): void {
    this.group.visible = v;
    if (v) this.setLit(true);
  }

  private setLit(on: boolean): void {
    this.lit = on;
    for (const m of this.flames) m.uniforms.uBright.value = on ? 1 : 0;
  }

  private tmp = new THREE.Vector3();

  private blow(): void {
    if (!this.lit) {
      // 已经吹灭了：再点一下也给一点反馈（几颗星光），不重复冒烟
      this.group.localToWorld(this.tmp.set(0, STAND_H + CAKE_H + 0.03, 0));
      particles().burst(this.tmp, { count: 5, mix: [0, 1, 0], dir: UP, spread: 0.8, speed: [0.05, 0.12], jitter: 0.02, size: 0.4 });
      return;
    }
    audio.play('magic');
    // 火苗 0.35 秒里缩没（补间期间自动 60 帧）
    animator.tween({
      duration: 0.35,
      onUpdate: (k) => {
        for (const m of this.flames) m.uniforms.uBright.value = 1 - k;
      },
      onComplete: () => this.setLit(false),
    });
    this.lit = false;
    this.relightAt = this.clock + RELIGHT_S;
    // 每根烛芯冒一点「青烟」（灰白小星光慢慢上飘）+ 蛋糕上方一小捧爱心和星光
    for (const tip of this.flameTips) {
      this.group.localToWorld(this.tmp.copy(tip));
      particles().burst(this.tmp, { count: 2, mix: [0, 1, 0], dir: UP, spread: 0.25, speed: [0.03, 0.06], jitter: 0.004, size: 0.3 });
    }
    this.group.localToWorld(this.tmp.set(0, STAND_H + CAKE_H + 0.05, 0));
    particles().burst(this.tmp, { count: 22, mix: [0.2, 0.4, 0.4], dir: UP, spread: 0.9, speed: [0.25, 0.55], jitter: 0.03, size: 0.55 });
  }

  update(dt: number): void {
    this.clock += dt;
    if (!this.group.visible) return;
    if (!this.lit && this.clock >= this.relightAt && this.relightAt > 0) {
      this.relightAt = 0;
      this.lit = true;
      animator.tween({
        duration: 1.2,
        onUpdate: (k) => {
          for (const m of this.flames) m.uniforms.uBright.value = k;
        },
      });
    }
  }
}

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // 都是同类几何（球 / 面片），属性一致：手动合并，不引 BufferGeometryUtils
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = nonIndexed.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    uv.set(g.attributes.uv.array as Float32Array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/** 奶油侧面：竖向的抹刀痕（很淡）+ 一点点颗粒 */
function frostingTexture(): THREE.Texture {
  const { c, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 64);
  const rng = new Rng(7);
  for (let i = 0; i < 40; i++) {
    const x = rng.range(0, 256);
    ctx.fillStyle = `rgba(225,210,190,${rng.range(0.08, 0.2)})`;
    ctx.fillRect(x, 0, rng.range(2, 6), 64);
  }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(200,180,160,${rng.range(0.05, 0.15)})`;
    ctx.fillRect(rng.range(0, 256), rng.range(0, 64), 1, 1);
  }
  return toTexture(c);
}

/** 蜡烛：红白斜条纹 */
function stripeTexture(): THREE.Texture {
  const { c, ctx } = makeCanvas(32, 64);
  ctx.fillStyle = '#f6efe2';
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = '#b3202b';
  for (let y = -32; y < 96; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(32, y + 12);
    ctx.lineTo(32, y + 18);
    ctx.lineTo(0, y + 6);
    ctx.fill();
  }
  return toTexture(c);
}
