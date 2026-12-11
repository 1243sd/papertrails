/**
 * 树下礼物堆：14 个装饰礼盒（含叠放、帽盒）+ 前排 3 个可以拆开的“盲盒”。
 * 盲盒：盒盖独立，点击后盒子轻跳、盒盖弹起、星光迸散，随后弹出定制兑换券卡片；关闭卡片后盒盖落回。
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { animator, ease } from '../app/Animator';
import { audio } from '../audio/AudioEngine';
import { TREE } from '../config/layout';
import { particles } from '../effects/Particles';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { makeCanvas, toTexture, wrappingTexture } from '../textures/procedural';
import { HAND_EN } from '../textures/romance';
import { mesh } from './helpers';
import { ribbonBow } from './ribbon';
import { materials } from './materials';
import { markDynamic } from './mergeStatic';

interface PresentSpec extends GiftBoxSpec {
  dx: number;
  dz: number;
  y?: number;
  rot: number;
}

/** 礼盒顶上的缎带蝴蝶结（飘带平铺在盒盖上） */
function bow(ribbon: THREE.Material, rw: number): THREE.Mesh {
  return ribbonBow(ribbon, { width: rw * 1.1, tailsFlat: true, loopScale: 2.1 });
}

/** 纸板内衬：只渲染朝里的面（从盒口往里看得到四壁和底，从外面看不到）；带一点盒底暖光映上来的自发光 */
const LINING = new THREE.MeshStandardMaterial({ color: '#e9dcc4', roughness: 0.95, side: THREE.BackSide, emissive: '#ffad5c', emissiveIntensity: 0.32 });

/** 一圈有壁厚的圆角围壁（外圆角矩形挖掉内圆角矩形，竖直拉伸 height），底面在 y = 0 */
function hollowRing(w: number, d: number, wall: number, height: number, r: number): THREE.BufferGeometry {
  const rr = (W: number, D: number, R: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(-W / 2 + R, -D / 2);
    sh.lineTo(W / 2 - R, -D / 2);
    sh.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + R);
    sh.lineTo(W / 2, D / 2 - R);
    sh.quadraticCurveTo(W / 2, D / 2, W / 2 - R, D / 2);
    sh.lineTo(-W / 2 + R, D / 2);
    sh.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - R);
    sh.lineTo(-W / 2, -D / 2 + R);
    sh.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + R, -D / 2);
    return sh;
  };
  const outer = rr(w, d, r);
  outer.holes.push(new THREE.Path(rr(w - wall * 2, d - wall * 2, Math.max(0.001, r - wall)).getPoints(6)));
  const g = new THREE.ExtrudeGeometry(outer, { depth: height, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function giftTag(text: string): THREE.Mesh {
  const { c, ctx } = makeCanvas(128, 80);
  ctx.fillStyle = '#efe4c8';
  ctx.fillRect(0, 0, 128, 80);
  ctx.strokeStyle = '#b88a3e';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 118, 70);
  ctx.fillStyle = '#8a1c22';
  ctx.font = `bold 30px ${HAND_EN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 42);
  const m = mesh(new THREE.PlaneGeometry(0.06, 0.0375), new THREE.MeshStandardMaterial({ map: toTexture(c, { repeat: false }), roughness: 0.8, side: THREE.DoubleSide }), { cast: false });
  return m;
}

/** 礼盒包装纸与丝带材质（全场景共用一份：树下礼物堆、窗下角落的格纹礼盒） */
export function giftMaterials() {
  if (!giftLib) {
    const paper = (kind: Parameters<typeof wrappingTexture>[0], rough = 0.7) => new THREE.MeshStandardMaterial({ map: wrappingTexture(kind), roughness: rough });
    giftLib = {
      tartan: paper('tartan', 0.85),
      tartanGreen: paper('tartanGreen', 0.85),
      dots: paper('dots'),
      stripes: paper('stripes'),
      stars: paper('stars'),
      goldFoil: new THREE.MeshStandardMaterial({ color: '#b88a3e', metalness: 0.85, roughness: 0.35 }),
      ivoryRibbon: new THREE.MeshStandardMaterial({ color: '#e6dcc4', roughness: 0.45 }),
      redRibbon: new THREE.MeshStandardMaterial({ color: '#8c141b', roughness: 0.4, metalness: 0.1 }),
    };
  }
  return giftLib;
}
let giftLib: {
  tartan: THREE.MeshStandardMaterial;
  tartanGreen: THREE.MeshStandardMaterial;
  dots: THREE.MeshStandardMaterial;
  stripes: THREE.MeshStandardMaterial;
  stars: THREE.MeshStandardMaterial;
  goldFoil: THREE.MeshStandardMaterial;
  ivoryRibbon: THREE.MeshStandardMaterial;
  redRibbon: THREE.MeshStandardMaterial;
} | null = null;

export interface GiftBoxSpec {
  w: number;
  h: number;
  d: number;
  paper: THREE.Material;
  ribbon: THREE.Material;
  round?: boolean;
}

/** 装饰礼盒（方盒十字丝带 / 圆帽盒 + 蝴蝶结），原点在盒底中心 */
export function giftBox(s: GiftBoxSpec): THREE.Group {
  const box = new THREE.Group();
  const rw = Math.min(s.w, s.d) * 0.14;
  if (s.round) {
    const r = s.w / 2;
    const body = mesh(new THREE.CylinderGeometry(r, r, s.h, 32), s.paper);
    body.position.y = s.h / 2;
    box.add(body);
    const lid = mesh(new THREE.CylinderGeometry(r + 0.008, r + 0.008, 0.035, 32), s.paper);
    lid.position.y = s.h - 0.012;
    box.add(lid);
    const band = mesh(new THREE.CylinderGeometry(r + 0.004, r + 0.004, rw * 0.8, 32, 1, true), s.ribbon, { cast: false });
    band.position.y = s.h * 0.45;
    box.add(band);
  } else {
    const body = mesh(new RoundedBoxGeometry(s.w, s.h, s.d, 2, 0.008), s.paper);
    body.position.y = s.h / 2;
    box.add(body);
    const r1 = mesh(new THREE.BoxGeometry(s.w + 0.006, s.h + 0.006, rw), s.ribbon, { cast: false });
    r1.position.y = s.h / 2;
    const r2 = mesh(new THREE.BoxGeometry(rw, s.h + 0.006, s.d + 0.006), s.ribbon, { cast: false });
    r2.position.y = s.h / 2;
    box.add(r1, r2);
  }
  const b = bow(s.ribbon, rw);
  b.position.y = s.h;
  box.add(b);
  return box;
}

export class Presents {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];

  /** 由 App 注入：打开第 i 个礼盒里的纸片（0–2 兑换券，3 = 圣诞信），from 是盒口的世界坐标，纸片收回后回调 */
  openCard: (index: number, from: THREE.Vector3, onClosed: () => void) => void = (_i, _f, done) => done();
  /** 圣诞金色礼盒（平安夜 18:00 到圣诞节当天才出现） */
  private christmasBox: THREE.Group | null = null;
  private christmas = false;

  constructor() {
    this.group.name = 'presents';
    const M = materials();
    const { tartan, tartanGreen, dots, stripes, stars, goldFoil, ivoryRibbon, redRibbon } = giftMaterials();

    const decor: PresentSpec[] = [
      { dx: -0.62, dz: 0.78, w: 0.36, h: 0.26, d: 0.3, rot: 0.25, paper: tartan, ribbon: M.gold },
      { dx: -0.18, dz: 1.0, w: 0.3, h: 0.2, d: 0.3, rot: -0.15, paper: stars, ribbon: M.gold },
      { dx: 0.3, dz: 0.9, w: 0.42, h: 0.3, d: 0.32, rot: 0.08, paper: dots, ribbon: redRibbon },
      { dx: 0.3, dz: 0.9, y: 0.3, w: 0.2, h: 0.12, d: 0.18, rot: 0.55, paper: goldFoil, ribbon: redRibbon },
      { dx: 0.74, dz: 0.5, w: 0.28, h: 0.36, d: 0.28, rot: -0.35, paper: stripes, ribbon: redRibbon },
      { dx: -0.98, dz: 0.3, w: 0.32, h: 0.22, d: 0.3, rot: 0.5, paper: goldFoil, ribbon: redRibbon },
      { dx: 0.26, dz: 1.24, w: 0.22, h: 0.14, d: 0.2, rot: 0.6, paper: goldFoil, ribbon: ivoryRibbon },
      { dx: -0.46, dz: 1.16, w: 0.2, h: 0.16, d: 0.2, rot: -0.4, paper: tartan, ribbon: ivoryRibbon },
      { dx: 0.98, dz: 0.92, w: 0.24, h: 0.18, d: 0.22, rot: 0.3, paper: stars, ribbon: M.gold },
      { dx: -1.2, dz: 0.75, w: 0.28, h: 0.16, d: 0.28, rot: 0, paper: tartan, ribbon: M.gold, round: true },
      { dx: 1.02, dz: 0.24, w: 0.16, h: 0.44, d: 0.16, rot: 0.2, paper: stars, ribbon: M.gold },
      { dx: -0.32, dz: 0.52, w: 0.36, h: 0.1, d: 0.3, rot: -0.25, paper: goldFoil, ribbon: redRibbon },
      { dx: -1.3, dz: 1.08, w: 0.18, h: 0.14, d: 0.18, rot: 0.7, paper: dots, ribbon: ivoryRibbon },
      { dx: -1.2, dz: 0.75, y: 0.16, w: 0.16, h: 0.1, d: 0.16, rot: 0.3, paper: stripes, ribbon: redRibbon },
      // 往睡猫方向延伸的几个小礼盒：把树下礼物堆和炉前连起来，不再留一块空地毯
      { dx: 1.3, dz: 1.18, w: 0.24, h: 0.16, d: 0.2, rot: 0.4, paper: tartanGreen, ribbon: M.gold },
      { dx: 1.56, dz: 1.42, w: 0.17, h: 0.12, d: 0.17, rot: -0.3, paper: stars, ribbon: ivoryRibbon },
      { dx: 1.1, dz: 1.42, w: 0.15, h: 0.21, d: 0.15, rot: 0.2, paper: dots, ribbon: redRibbon },
    ];
    for (const s of decor) this.group.add(this.decorBox(s));

    // —— 三个盲盒（前排，彼此不遮挡） ——
    const specials: PresentSpec[] = [
      { dx: -0.8, dz: 1.36, w: 0.3, h: 0.22, d: 0.28, rot: 0.18, paper: stars, ribbon: M.gold },
      { dx: -0.06, dz: 1.52, w: 0.28, h: 0.2, d: 0.26, rot: -0.2, paper: stripes, ribbon: redRibbon },
      { dx: 0.62, dz: 1.3, w: 0.26, h: 0.27, d: 0.24, rot: 0.32, paper: dots, ribbon: M.gold },
    ];
    specials.forEach((s, i) => this.specialBox(s, i));

    // —— 圣诞金色大礼盒：平时隐藏，节日当天出现在礼物堆最前面，里面是一封信 ——
    // 亮金箔纸（比普通金色礼盒更亮、带一点自发光，节日当天一眼就能看到）；放在矮凳左前方，不被遮挡
    const brightGold = new THREE.MeshPhysicalMaterial({ color: '#e8b955', metalness: 0.55, roughness: 0.28, clearcoat: 0.6, emissive: '#7a4f12', emissiveIntensity: 0.45 });
    this.christmasBox = this.specialBox({ dx: -1.18 - TREE.x, dz: -0.78 - TREE.z, w: 0.36, h: 0.3, d: 0.32, rot: 0.32, paper: brightGold, ribbon: redRibbon }, 3, 'Xmas', () => this.christmas);
    this.christmasBox.visible = false;
  }

  /** 节日模式：圣诞当天显示金色礼盒 */
  setChristmas(on: boolean): void {
    this.christmas = on;
    if (this.christmasBox) this.christmasBox.visible = on;
  }

  private decorBox(s: PresentSpec): THREE.Group {
    const box = giftBox(s);
    box.position.set(TREE.x + s.dx, s.y ?? 0, TREE.z + s.dz);
    box.rotation.y = s.rot;
    return box;
  }

  private specialBox(s: PresentSpec, index: number, tagText = `No.${index + 1}`, enabled?: () => boolean): THREE.Group {
    const box = new THREE.Group();
    const rw = Math.min(s.w, s.d) * 0.15;
    const lidH = 0.045;
    const bodyH = s.h - lidH + 0.006;
    // —— 空心盒身：一圈有壁厚的围壁 + 底板，里面是浅色纸板内衬，盒底一层暖光（掀盖时看得到） ——
    const wall = 0.006;
    box.add(mesh(hollowRing(s.w, s.d, wall, bodyH, 0.006), s.paper));
    const bottom = mesh(new THREE.BoxGeometry(s.w, 0.006, s.d), s.paper, { cast: false });
    bottom.position.y = 0.003;
    box.add(bottom);
    const lining = mesh(new THREE.BoxGeometry(s.w - wall * 2 - 0.002, bodyH - 0.008, s.d - wall * 2 - 0.002), LINING, { cast: false });
    lining.position.y = bodyH / 2 + 0.004;
    box.add(lining);
    const glow = mesh(new THREE.PlaneGeometry(s.w - wall * 2 - 0.01, s.d - wall * 2 - 0.01), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc070').multiplyScalar(1.4) }), { cast: false, receive: false });
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.012;
    box.add(glow);
    // 缎带只贴在外壁上（盒子是空的，不能一条实心带子横穿盒内）
    for (const sx of [-1, 1]) {
      const r = mesh(new THREE.BoxGeometry(0.003, bodyH, rw), s.ribbon, { cast: false });
      r.position.set(sx * (s.w / 2 + 0.0015), bodyH / 2, 0);
      box.add(r);
    }
    for (const sz of [-1, 1]) {
      const r = mesh(new THREE.BoxGeometry(rw, bodyH, 0.003), s.ribbon, { cast: false });
      r.position.set(0, bodyH / 2, sz * (s.d / 2 + 0.0015));
      box.add(r);
    }

    // —— 空心盒盖：顶板 + 一圈裙边；缎带压在盖面和裙边外侧 ——
    const lid = new THREE.Group();
    const LW = s.w + 0.014;
    const LD = s.d + 0.014;
    const skirt = mesh(hollowRing(LW, LD, 0.004, lidH - 0.004, 0.008), s.paper);
    skirt.position.y = -lidH / 2;
    lid.add(skirt);
    const plate = mesh(new RoundedBoxGeometry(LW, 0.006, LD, 2, 0.003), s.paper);
    plate.position.y = lidH / 2 - 0.003;
    lid.add(plate);
    const t1 = mesh(new THREE.BoxGeometry(LW + 0.004, 0.003, rw), s.ribbon, { cast: false });
    const t2 = mesh(new THREE.BoxGeometry(rw, 0.003, LD + 0.004), s.ribbon, { cast: false });
    t1.position.y = t2.position.y = lidH / 2 + 0.0015;
    lid.add(t1, t2);
    for (const sx of [-1, 1]) {
      const r = mesh(new THREE.BoxGeometry(0.003, lidH, rw), s.ribbon, { cast: false });
      r.position.set(sx * (LW / 2 + 0.0015), 0, 0);
      lid.add(r);
    }
    for (const sz of [-1, 1]) {
      const r = mesh(new THREE.BoxGeometry(rw, lidH, 0.003), s.ribbon, { cast: false });
      r.position.set(0, 0, sz * (LD / 2 + 0.0015));
      lid.add(r);
    }
    const b = bow(s.ribbon, rw * 1.15);
    b.position.y = lidH / 2;
    lid.add(b);
    const tag = giftTag(tagText);
    tag.position.set(s.w * 0.32, lidH / 2 + 0.001, s.d * 0.5 + 0.012);
    tag.rotation.set(-0.35, 0.12, -0.15);
    lid.add(tag);
    const lidY = s.h - lidH / 2;
    lid.position.y = lidY;
    box.add(lid);

    box.position.set(TREE.x + s.dx, 0, TREE.z + s.dz);
    box.rotation.y = s.rot;
    // 盒子会轻跳、盒盖会弹起：各自独立合批
    markDynamic(box);
    markDynamic(lid);
    this.group.add(box);

    const hb = hitbox(new THREE.BoxGeometry(s.w + 0.06, s.h + 0.1, s.d + 0.06), 0, (s.h + 0.1) / 2, 0);
    box.add(hb);

    let state: 'closed' | 'busy' = 'closed';
    const top = new THREE.Vector3();
    this.interactives.push({
      id: `gift-${index}`,
      hitboxes: [hb],
      shots: ['overview'],
      enabled,
      hint: () => (index === 3 ? '金色的礼物 · 圣诞节才出现' : `礼物 No.${index + 1} · 拆开它`),
      onClick: () => {
        if (state !== 'closed') return;
        state = 'busy';
        audio.play('lid');
        box.localToWorld(top.set(0, s.h, 0));
        particles().burst(top, { count: 46, mix: [0.35, 0.65, 0], dir: new THREE.Vector3(0, 1, 0.15), spread: 0.75, speed: [0.6, 1.4], jitter: 0.06 });
        animator.tween({
          duration: 0.8,
          ease: ease.outBack,
          onUpdate: (k, t) => {
            lid.position.set(k * 0.05, lidY + k * 0.2, -k * 0.04);
            lid.rotation.set(-k * 0.55, k * 0.3, k * 0.35);
            box.position.y = Math.sin(Math.min(1, t * 2.5) * Math.PI) * 0.03;
          },
          onComplete: () => {
            box.position.y = 0;
            this.openCard(index, top.clone(), () => {
              animator.tween({
                duration: 0.6,
                ease: ease.inOutCubic,
                onUpdate: (k) => {
                  const r = 1 - k;
                  lid.position.set(r * 0.05, lidY + r * 0.2, -r * 0.04);
                  lid.rotation.set(-r * 0.55, r * 0.3, r * 0.35);
                },
                onComplete: () => {
                  audio.play('tick');
                  state = 'closed';
                },
              });
            });
          },
        });
      },
    });
    return box;
  }
}
