/**
 * 左侧书架角（设计稿 docs/设计稿-左侧书架角.png）：
 *   ① 书架顶：松枝花环 + 暖白小灯串（和壁炉台同一套松枝、灯珠），右侧立柱垂下一截
 *   ② 展示格（书架右侧书格的第 2、3 层，位置由 Bookshelf.DISPLAY 统一给出）：
 *      一品红盆栽 · 黄铜烛台（点着的蜡烛）· 小相框（Poly Haven CC0，照片 / 旧圣诞贺卡）· 黄铜小烛灯
 *      （原来这里的雪花水晶球已移到茶几上，做成主角摆件：props/SnowGlobe.ts，全屋只有一个）
 *   ③ 上面几层书脊上的暖光来自书架顶那串灯（光斑在 Bookshelf 里）。原设计是单独一盏黄铜书架灯，
 *      但全景镜头从下往上看，只看得到一根发光灯管、看不到灯罩，像现代灯条，所以改成由灯串照亮
 *   ④ 地板角：斜靠在书架前的旧木雪橇（格子毛毯 + 一双旧冰鞋）+ 一小篮松果
 * 除了烛火火苗，全部静态（启动时并入静态合批）；不加实时光源、不加阴影。
 */
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOM, SHELF } from '../../config/layout';
import { PERSONAL } from '../../config/personal';
import lanternData from '../../models/data/Lantern_01';
import frameData from '../../models/data/standing_picture_frame_02';
import basketData from '../../models/data/wicker_basket_01';
import { buildModel } from '../../models/polyhaven';
import { loadLocalImage } from '../../textures/localImage';
import { getMaxAnisotropy, makeCanvas, wrappingTexture } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { DISPLAY, SHELF_ITEM_Z, shelfSurfaceY } from '../Bookshelf';
import { candleFlame, candlestick } from '../Candle';
import { createFairyLights, createSprigs, type SprigPlacement } from '../Foliage';
import { mesh, worldUV } from '../helpers';
import { materials } from '../materials';
import { contactShadow } from './HearthCorner';
import { pineCones } from './Midground';

/** 书架前沿（顶部檐口的正面） */
const SHELF_FRONT = ROOM.backZ + SHELF.depth + 0.06;
const SHELF_TOP = SHELF.height + 0.06;

export class ShelfCorner {
  readonly group = new THREE.Group();
  readonly floor = new THREE.Group();

  constructor() {
    this.group.name = 'shelf-corner';
    this.group.add(garland());
    const pot = poinsettia(DISPLAY.upper.poinsettiaX, shelfSurfaceY(DISPLAY.upper.lv), SHELF_ITEM_Z + 0.02);
    pot.scale.setScalar(1.6);
    this.group.add(pot);
    // 一支点着的黄铜烛台（水晶球只放在茶几上，全屋一个）
    const { group: stick } = candlestick(5.3, 0.13);
    stick.position.set(DISPLAY.upper.candleX, shelfSurfaceY(DISPLAY.upper.lv), SHELF_ITEM_Z + 0.03);
    stick.scale.setScalar(0.82);
    this.group.add(stick);
    const frame = photoFrame(DISPLAY.lower.frameX, shelfSurfaceY(DISPLAY.lower.lv), SHELF_ITEM_Z + 0.02);
    frame.scale.setScalar(1.35);
    this.group.add(frame);
    this.group.add(shelfLantern(DISPLAY.lower.lanternX, shelfSurfaceY(DISPLAY.lower.lv), SHELF_ITEM_Z + 0.03));
    this.floor.add(sledCorner(), coneBasket());
  }
}

/* ------------------------------------------------------------------ */
/* ① 书架顶花环                                                          */
/* ------------------------------------------------------------------ */

function garland(): THREE.Group {
  const g = new THREE.Group();
  const rng = new Rng(4242);
  const zf = SHELF_FRONT - 0.04;
  const xR = SHELF.maxX + 0.02;
  const path: THREE.Vector3[] = [];
  // 顶上一排：从画面外（左）铺到右端，轻微起伏
  for (let i = 0; i <= 70; i++) {
    const x = SHELF.maxX - 1.15 + (i / 70) * 1.15;
    path.push(new THREE.Vector3(x, SHELF_TOP + 0.02 + 0.012 * Math.sin(i * 0.7), zf + 0.01 * Math.sin(i * 1.3)));
  }
  // 右侧立柱垂下一截（自然地摆一点）
  for (let i = 1; i <= 34; i++) {
    const t = i / 34;
    path.push(new THREE.Vector3(xR + 0.012 + Math.sin(t * 2.6) * 0.018, SHELF_TOP - t * 0.78, zf + 0.012));
  }
  const up = new THREE.Vector3(0, 1, 0);
  const sprigs: SprigPlacement[] = [];
  for (const p of path) {
    for (let k = 0; k < 2; k++) {
      sprigs.push({
        base: p.clone().add(new THREE.Vector3(rng.range(-0.02, 0.02), rng.range(-0.015, 0.02), rng.range(-0.04, 0.01))),
        dir: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.5, 0.5), rng.range(0.15, 1.0)).normalize(),
        up,
        length: rng.range(0.1, 0.17),
        width: rng.range(0.07, 0.11),
        tint: rng.range(0.55, 0.85),
        twist: rng.range(-1.2, 1.2),
      });
    }
  }
  g.add(createSprigs(sprigs, '#e4eedc'));
  // 灯珠（和树灯、壁炉台同一个材质：跟着树灯模式和一天的光变化）
  const lights: THREE.Vector3[] = [];
  for (let i = 0; i < 46; i++) {
    const p = path[rng.int(0, path.length - 1)];
    lights.push(p.clone().add(new THREE.Vector3(rng.range(-0.035, 0.035), rng.range(-0.025, 0.03), rng.range(0.02, 0.06))));
  }
  g.add(createFairyLights(lights, () => rng.float()));
  // 几颗红 / 金小球
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ metalness: 0.75, roughness: 0.25 }), 9);
  const colors = ['#7a1018', '#c09040', '#7a1018'].map((c) => new THREE.Color(c));
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 9; i++) {
    const p = path[Math.min(path.length - 1, 8 + i * 11 + rng.int(0, 3))];
    const r = rng.range(0.02, 0.028);
    m4.makeScale(r, r, r).setPosition(p.x, p.y - 0.012, p.z + 0.055);
    balls.setMatrixAt(i, m4);
    balls.setColorAt(i, colors[i % colors.length]);
  }
  balls.castShadow = true;
  g.add(balls);
  return g;
}

/* ------------------------------------------------------------------ */
/* ② 一品红                                                             */
/* ------------------------------------------------------------------ */

/** 一片叶子（苞片）：沿长度方向尖卵形、中脉略凹、向外下垂；叶基在原点，叶尖朝 +z */
function leafGeometry(): THREE.BufferGeometry {
  const NL = 10;
  const NW = 4;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NL; i++) {
    const t = i / NL;
    // 叶形：基部窄、中前部最宽、尖端收尖
    const hw = 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.9) * (1 - 0.15 * t);
    for (let j = 0; j <= NW * 2; j++) {
      const s = j / NW - 1; // -1..1
      const x = s * hw * 0.42;
      // 中脉凹下去一点（叶面成浅 V），整片向外下垂
      const y = 0.05 * Math.abs(s) * hw - 0.18 * t * t;
      pos.push(x, y, t);
    }
  }
  for (let i = 0; i < NL; i++)
    for (let j = 0; j < NW * 2; j++) {
      const a = i * (NW * 2 + 1) + j;
      const b = a + NW * 2 + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function poinsettia(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const M = materials();
  const rng = new Rng(1225);
  // 黄铜花盆：上口外翻、腰部收一点
  const potGeo = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.04, 0],
      [0.046, 0.01],
      [0.05, 0.06],
      [0.058, 0.082],
      [0.061, 0.09],
      [0.055, 0.09],
      [0.05, 0.083],
      [0, 0.083],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    32,
  );
  g.add(mesh(potGeo, new THREE.MeshStandardMaterial({ color: '#1f3a2c', roughness: 0.38, metalness: 0 })));
  const rim = mesh(new THREE.TorusGeometry(0.058, 0.0035, 8, 40), M.gold, { cast: false });
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.088;
  g.add(rim);
  const soil = mesh(new THREE.CircleGeometry(0.05, 24), new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 1 }), { cast: false });
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.08;
  g.add(soil);

  const leaf = leafGeometry();
  const place = (im: THREE.InstancedMesh, list: { len: number; yaw: number; tilt: number; h: number; col: THREE.Color }[]) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    list.forEach(({ len, yaw, tilt, h, col }, i) => {
      q.setFromEuler(new THREE.Euler(-tilt, yaw, 0, 'YXZ'));
      m.compose(new THREE.Vector3(0, h, 0), q, new THREE.Vector3(len, len, len));
      im.setMatrixAt(i, m);
      im.setColorAt(i, col);
    });
  };
  // 绿叶：最下一圈，向外伸、略下垂
  const greens = Array.from({ length: 8 }, (_, i) => ({
    len: rng.range(0.07, 0.085),
    yaw: (i / 8) * Math.PI * 2 + rng.range(-0.2, 0.2),
    tilt: rng.range(0.05, 0.2),
    h: 0.1,
    col: new THREE.Color('#1e4a22').multiplyScalar(rng.range(0.8, 1.15)),
  }));
  // 红色苞片：三圈，越往里越小、越往上翘
  const reds: typeof greens = [];
  const tiers = [
    { n: 7, len: 0.075, tilt: 0.12, h: 0.112 },
    { n: 6, len: 0.062, tilt: 0.42, h: 0.12 },
    { n: 5, len: 0.046, tilt: 0.78, h: 0.126 },
  ];
  tiers.forEach((t, k) => {
    for (let i = 0; i < t.n; i++)
      reds.push({
        len: t.len * rng.range(0.88, 1.1),
        yaw: (i / t.n) * Math.PI * 2 + k * 0.45 + rng.range(-0.15, 0.15),
        tilt: t.tilt + rng.range(-0.08, 0.08),
        h: t.h,
        col: new THREE.Color('#a80e18').multiplyScalar(rng.range(0.82, 1.12)),
      });
  });
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide });
  const gIm = new THREE.InstancedMesh(leaf, leafMat, greens.length);
  place(gIm, greens);
  const rIm = new THREE.InstancedMesh(leaf, leafMat, reds.length);
  place(rIm, reds);
  gIm.castShadow = rIm.castShadow = true;
  g.add(gIm, rIm);
  // 花心：一簇黄绿色小花苞（顶端带一点红）
  const buds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 9);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.008;
    m.makeScale(0.0045, 0.006, 0.0045).setPosition(Math.cos(a) * r, 0.134, Math.sin(a) * r);
    buds.setMatrixAt(i, m);
    buds.setColorAt(i, new THREE.Color(i % 3 === 0 ? '#c22a1a' : '#b8a830'));
  }
  g.add(buds);
  g.position.set(x, y, z);
  g.rotation.y = 0.3;
  return g;
}

/* ------------------------------------------------------------------ */
/* ② 小相框（Poly Haven「standing_picture_frame_02」，CC0）              */
/* ------------------------------------------------------------------ */

/** 画芯比例（模型里画芯约 13.3 × 18.5 cm） */
const ART_ASPECT = 0.133 / 0.185;

/** 旧圣诞贺卡：深红底、金色描边，画着雪夜小屋和松树，下面一行花体 Merry Christmas */
function vintageCard(): THREE.Texture {
  const W = 360;
  const H = Math.round(W / ART_ASPECT);
  const { c, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#efe3c8';
  ctx.fillRect(0, 0, W, H);
  // 纸面做旧：边缘泛黄 + 细颗粒
  const vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(120,80,30,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  const rng = new Rng(31);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(90,60,30,${rng.range(0.02, 0.07)})`;
    ctx.fillRect(rng.range(0, W), rng.range(0, H), 1, 1);
  }
  // 画面：深红边框里的雪夜
  const m = 26;
  ctx.fillStyle = '#7a1a1c';
  ctx.fillRect(m, m, W - m * 2, H - m * 2);
  ctx.strokeStyle = '#c9a24c';
  ctx.lineWidth = 3;
  ctx.strokeRect(m + 8, m + 8, W - m * 2 - 16, H - m * 2 - 16);
  const sx = m + 18;
  const sy = m + 18;
  const sw = W - (m + 18) * 2;
  const sh = H * 0.62;
  const sky = ctx.createLinearGradient(0, sy, 0, sy + sh);
  sky.addColorStop(0, '#16244a');
  sky.addColorStop(1, '#3c4f7e');
  ctx.fillStyle = sky;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sh);
  ctx.clip();
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(255,250,235,${rng.range(0.4, 0.95)})`;
    ctx.beginPath();
    ctx.arc(sx + rng.range(0, sw), sy + rng.range(0, sh * 0.7), rng.range(0.6, 1.8), 0, Math.PI * 2);
    ctx.fill();
  }
  // 雪地
  ctx.fillStyle = '#e8ecf2';
  ctx.beginPath();
  ctx.moveTo(sx, sy + sh * 0.72);
  ctx.quadraticCurveTo(sx + sw * 0.35, sy + sh * 0.62, sx + sw * 0.6, sy + sh * 0.7);
  ctx.quadraticCurveTo(sx + sw * 0.85, sy + sh * 0.76, sx + sw, sy + sh * 0.68);
  ctx.lineTo(sx + sw, sy + sh);
  ctx.lineTo(sx, sy + sh);
  ctx.fill();
  // 松树
  const tree = (tx: number, ty: number, s: number) => {
    ctx.fillStyle = '#1c3a2a';
    for (let k = 0; k < 3; k++) {
      const w = (22 - k * 5) * s;
      const top = ty - (18 + k * 13) * s;
      ctx.beginPath();
      ctx.moveTo(tx, top - 14 * s);
      ctx.lineTo(tx - w, top + 12 * s);
      ctx.lineTo(tx + w, top + 12 * s);
      ctx.fill();
    }
  };
  tree(sx + sw * 0.16, sy + sh * 0.74, 1.1);
  tree(sx + sw * 0.3, sy + sh * 0.7, 0.8);
  tree(sx + sw * 0.86, sy + sh * 0.74, 1.0);
  // 小屋：红墙白顶，窗里一点暖光
  const hx = sx + sw * 0.56;
  const hy = sy + sh * 0.7;
  ctx.fillStyle = '#8e3a24';
  ctx.fillRect(hx - 34, hy - 30, 68, 34);
  ctx.fillStyle = '#f4f2ee';
  ctx.beginPath();
  ctx.moveTo(hx - 44, hy - 28);
  ctx.lineTo(hx, hy - 60);
  ctx.lineTo(hx + 44, hy - 28);
  ctx.fill();
  const glow = ctx.createRadialGradient(hx - 12, hy - 14, 1, hx - 12, hy - 14, 26);
  glow.addColorStop(0, 'rgba(255,200,110,0.9)');
  glow.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(hx - 40, hy - 40, 56, 52);
  ctx.fillStyle = '#ffc870';
  ctx.fillRect(hx - 18, hy - 20, 12, 11);
  ctx.fillRect(hx + 8, hy - 20, 12, 11);
  ctx.restore();
  // 题字
  ctx.fillStyle = '#e2c27a';
  ctx.textAlign = 'center';
  ctx.font = 'italic 600 34px "Georgia", "Times New Roman", serif';
  ctx.fillText('Merry', W / 2, sy + sh + 46);
  ctx.fillText('Christmas', W / 2, sy + sh + 84);
  ctx.font = '15px "Georgia", serif';
  ctx.fillStyle = '#d8b878';
  ctx.fillText('✦  ✦  ✦', W / 2, sy + sh + 110);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = getMaxAnisotropy();
  return t;
}

function photoFrame(x: number, y: number, z: number): THREE.Group {
  // 木框染成旧金色（和油画的金框呼应）；画芯换成自己的材质
  const frame = buildModel(frameData, {
    materials: {
      standing_picture_frame_02: {
        fallback: '#a8864a',
        customize: (mat) => {
          mat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader
              .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vec3(0.86, 0.64, 0.32);')
              .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = 0.55;');
          };
          mat.customProgramCacheKey = () => 'frame-gilt';
        },
      },
      // 画芯：先占个位（不加载原画），下面换成照片 / 贺卡
      standing_picture_frame_02_artwork: 'glass',
      standing_picture_frame_02_glass: 'glass',
    },
  });
  const artIdx = frameData.meshes.findIndex((m) => m.material === 'standing_picture_frame_02_artwork');
  const art = frame.children[artIdx] as THREE.Mesh;
  const artMat = new THREE.MeshStandardMaterial({ map: vintageCard(), roughness: 0.55 });
  art.material = artMat;
  art.renderOrder = 0;
  art.castShadow = true;
  if (PERSONAL.shelfPhoto) {
    void loadLocalImage(PERSONAL.shelfPhoto, '书架相框照片').then((img) => {
      if (!img) return;
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = getMaxAnisotropy();
      // 按画芯比例居中裁切（cover）
      const a = img.width / img.height;
      if (a > ART_ASPECT) {
        t.repeat.set(ART_ASPECT / a, 1);
        t.offset.set((1 - ART_ASPECT / a) / 2, 0);
      } else {
        t.repeat.set(1, a / ART_ASPECT);
        t.offset.set(0, (1 - a / ART_ASPECT) / 2);
      }
      t.needsUpdate = true;
      const old = artMat.map;
      artMat.map = t;
      artMat.needsUpdate = true;
      old?.dispose();
    });
  }
  // 模型正面朝 +x：转到朝 +z，再朝镜头（右侧）偏一点
  frame.rotation.y = -(Math.PI / 2 - 0.3);
  frame.position.set(x, y, z);
  return frame;
}

/* ------------------------------------------------------------------ */
/* ② 黄铜小烛灯（和茶几旁那盏马灯同一个 CC0 模型，缩小）                      */
/* ------------------------------------------------------------------ */

function shelfLantern(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const s = 1.0;
  const lamp = buildModel(lanternData, { materials: { Lantern_01_brass: { fallback: '#6a5028' }, Lantern_01_glass: 'glass' } });
  lamp.scale.setScalar(s);
  g.add(lamp);
  const flame = candleFlame(0.03 * s, 0.06 * s, 4.4);
  flame.position.y = 0.085 * s;
  g.add(flame);
  g.position.set(x, y, z);
  g.rotation.y = 0.5;
  return g;
}

/* ------------------------------------------------------------------ */
/* ④ 旧木雪橇 + 格子毛毯 + 冰鞋                                             */
/* ------------------------------------------------------------------ */

/** 沿平面曲线（在 yz 平面里）扫出一根矩形截面的木条：x 方向厚 tx，曲线法向厚 tn */
function sweepBar(curve: THREE.Curve<THREE.Vector3>, tx: number, tn: number, segs: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  // 截面四个角（x, n）按逆时针
  const corners: [number, number][] = [
    [-tx / 2, -tn / 2],
    [tx / 2, -tn / 2],
    [tx / 2, tn / 2],
    [-tx / 2, tn / 2],
  ];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    N.crossVectors(X, T).normalize();
    for (const [cx, cn] of corners) pos.push(P.x + cx, P.y + N.y * cn, P.z + N.z * cn);
  }
  for (let i = 0; i < segs; i++)
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k;
      const b = i * 4 + ((k + 1) % 4);
      const c = a + 4;
      const d = b + 4;
      idx.push(a, b, c, b, d, c);
    }
  // 两端封口
  const last = segs * 4;
  idx.push(0, 2, 1, 0, 3, 2, last, last + 1, last + 2, last, last + 2, last + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return worldUV(ng, 'z', 1);
}

/** 冰鞋：靴筒 → 脚跟转弯 → 脚掌沿一条路径扫出（和圣诞袜同一个做法），下面一块鞋底和一把前端上卷的冰刀 */
/** 两只冰鞋共用的材质（同材质的静态网格会被合批成一个绘制调用） */
let skateMatCache: { leather: THREE.MeshStandardMaterial; lace: THREE.MeshStandardMaterial; eyelet: THREE.MeshStandardMaterial; sole: THREE.MeshStandardMaterial; steel: THREE.MeshStandardMaterial } | null = null;
function skateMats() {
  skateMatCache ??= {
    leather: new THREE.MeshStandardMaterial({ color: '#e8e0d0', roughness: 0.55 }),
    lace: new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.82 }),
    eyelet: new THREE.MeshStandardMaterial({ color: '#4a3a2a', metalness: 0.6, roughness: 0.4 }),
    sole: new THREE.MeshStandardMaterial({ color: '#3a2818', roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: '#c8ccd2', metalness: 1, roughness: 0.28 }),
  };
  return skateMatCache;
}

function skate(): THREE.Group {
  const g = new THREE.Group();
  const SM = skateMats();
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.17, 0),
    new THREE.Vector3(0, 0.1, 0),
    new THREE.Vector3(0.004, 0.045, 0),
    new THREE.Vector3(0.03, 0.022, 0),
    new THREE.Vector3(0.09, 0.018, 0),
    new THREE.Vector3(0.15, 0.02, 0),
  ]);
  const B = new THREE.Vector3(0, 0, 1);
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const P = new THREE.Vector3();
  const boot = new ParametricGeometry(
    (u, v, target) => {
      const s = 1 - v;
      path.getPointAt(s, P);
      path.getTangentAt(s, T);
      N.crossVectors(B, T).normalize();
      const phi = -u * Math.PI * 2;
      // a：路径法向（前后），b：左右；靴筒上口略收、脚背饱满、脚尖收圆
      let a = 0.036 + 0.008 * THREE.MathUtils.smoothstep(s, 0.45, 0.7) - 0.006 * THREE.MathUtils.smoothstep(s, 0.85, 1);
      let b = 0.025 + 0.008 * THREE.MathUtils.smoothstep(s, 0.45, 0.75);
      // 脚尖收圆，但不收成一个点：截面缩成一点时那里的法线是零向量，着色器里归一化会得到 NaN，经泛光扩散成整屏黑
      const toe = s > 0.88 ? Math.max(0.12, Math.sqrt(Math.max(0, 1 - ((s - 0.88) / 0.12) ** 2))) : 1;
      a *= toe;
      b *= toe;
      const c = Math.cos(phi);
      // 脚掌底面压平（贴着鞋底）
      const flat = s > 0.45 && c < 0 ? 0.55 + 0.45 * (1 + c) : 1;
      target.copy(P).addScaledVector(N, a * c * flat).addScaledVector(B, b * Math.sin(phi));
    },
    24,
    48,
  );
  const leather = SM.leather;
  g.add(mesh(boot, leather));
  // 靴口一圈厚皮边
  const cuff = mesh(new THREE.TorusGeometry(0.033, 0.006, 8, 28), leather);
  cuff.rotation.x = Math.PI / 2;
  cuff.scale.set(1.08, 0.92, 1);
  cuff.position.y = 0.17;
  g.add(cuff);
  // 鞋带：靴子正面一排交叉的细线
  const laceMat = SM.lace;
  const laces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const yy = 0.05 + i * 0.022;
    const front = 0.036 + (i < 2 ? 0.01 : 0);
    const c = new THREE.LineCurve3(new THREE.Vector3(front, yy, -0.016), new THREE.Vector3(front + 0.002, yy + 0.016, 0.016));
    laces.push(new THREE.TubeGeometry(c, 1, 0.0016, 4));
    const c2 = new THREE.LineCurve3(new THREE.Vector3(front, yy, 0.016), new THREE.Vector3(front + 0.002, yy + 0.016, -0.016));
    laces.push(new THREE.TubeGeometry(c2, 1, 0.0016, 4));
  }
  for (const l of laces) g.add(mesh(l, laceMat, { cast: false }));
  // 鞋舌：从鞋带上端探出来的一片皮
  const tongue = mesh(new RoundedBoxGeometry(0.008, 0.05, 0.034, 2, 0.003), leather);
  tongue.position.set(0.034, 0.17, 0);
  tongue.rotation.z = -0.25;
  g.add(tongue);
  // 鞋眼：两排深色小圆点
  const eyelets = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), SM.eyelet, 14);
  const em = new THREE.Matrix4();
  for (let i = 0; i < 7; i++)
    for (const side of [-1, 1]) {
      em.makeScale(0.0025, 0.0025, 0.0025).setPosition(0.037 + (i < 2 ? 0.01 : 0), 0.05 + i * 0.019, side * 0.017);
      eyelets.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), em);
    }
  g.add(eyelets);
  // 鞋底（深棕，比鞋面宽一圈）+ 后跟
  const soleMat = SM.sole;
  const sole = mesh(new RoundedBoxGeometry(0.175, 0.01, 0.056, 2, 0.004), soleMat);
  sole.position.set(0.07, -0.002, 0);
  g.add(sole);
  const heel = mesh(new RoundedBoxGeometry(0.05, 0.02, 0.048, 2, 0.004), soleMat);
  heel.position.set(0.005, -0.016, 0);
  g.add(heel);
  // 冰刀：钢片，前端上卷；两根支柱连到鞋底
  const steel = SM.steel;
  const blade = new THREE.Shape();
  blade.moveTo(-0.02, -0.04);
  blade.lineTo(0.17, -0.04);
  blade.quadraticCurveTo(0.21, -0.04, 0.2, -0.012);
  blade.quadraticCurveTo(0.196, 0.0, 0.186, -0.006);
  blade.lineTo(0.17, -0.03);
  blade.lineTo(-0.016, -0.03);
  blade.quadraticCurveTo(-0.026, -0.032, -0.02, -0.04);
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.003, bevelEnabled: false });
  bladeGeo.translate(0, 0, -0.0015);
  g.add(mesh(bladeGeo, steel));
  for (const px of [0.005, 0.13]) {
    const post = mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.024, 10), steel);
    post.position.set(px, -0.02, 0);
    g.add(post);
  }
  return g;
}

function sledCorner(): THREE.Group {
  const M = materials();
  const root = new THREE.Group();
  // —— 雪橇本体：先按“平放、车头朝 +z”造，再立起来 ——
  const sled = new THREE.Group();
  const L = 0.86;
  const W = 0.34;
  const red = new THREE.MeshStandardMaterial({ color: '#8a1c18', roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: '#2a2a2c', metalness: 0.8, roughness: 0.45 });
  // 滑橇：底边平直，车头一个圆润的上卷
  const runnerCurve = new THREE.CatmullRomCurve3(
    [
      [-L / 2, 0.0],
      [-0.1, 0.0],
      [0.25, 0.0],
      [0.36, 0.012],
      [0.43, 0.06],
      [0.435, 0.12],
      [0.4, 0.165],
      [0.35, 0.17],
      [0.325, 0.14],
      [0.34, 0.115],
    ].map(([zz, yy]) => new THREE.Vector3(0, yy, zz)),
    false,
    'centripetal',
  );
  const runner = sweepBar(runnerCurve, 0.02, 0.03, 90);
  // 滑橇底下的钢条（只沿平直段和上卷的开头）
  const shoeCurve = new THREE.CatmullRomCurve3(
    [
      [-L / 2 + 0.01, -0.018],
      [0.25, -0.018],
      [0.37, -0.006],
      [0.445, 0.05],
    ].map(([zz, yy]) => new THREE.Vector3(0, yy, zz)),
  );
  const shoe = sweepBar(shoeCurve, 0.014, 0.005, 40);
  for (const sx of [-1, 1]) {
    const r = mesh(runner, red);
    r.position.x = (sx * W) / 2;
    sled.add(r);
    const sh = mesh(shoe, steel);
    sh.position.x = (sx * W) / 2;
    sled.add(sh);
    // 支柱
    for (const zz of [-0.3, -0.02, 0.24]) {
      const post = mesh(new RoundedBoxGeometry(0.02, 0.1, 0.035, 2, 0.004), M.surroundWood);
      post.position.set((sx * W) / 2, 0.065, zz);
      sled.add(post);
    }
  }
  // 横梁 + 车头扶手
  for (const zz of [-0.3, 0.24]) {
    const beam = mesh(worldUV(new RoundedBoxGeometry(W + 0.03, 0.022, 0.04, 2, 0.006), 'x'), M.surroundWood);
    beam.position.set(0, 0.11, zz);
    sled.add(beam);
  }
  const bar = mesh(worldUV(new RoundedBoxGeometry(W + 0.06, 0.03, 0.045, 2, 0.01), 'x'), red);
  bar.position.set(0, 0.155, 0.31);
  sled.add(bar);
  // 坐板：四条木板，前端倒圆
  for (let i = 0; i < 4; i++) {
    const slat = mesh(worldUV(new RoundedBoxGeometry(0.068, 0.018, 0.68, 2, 0.006), 'z'), M.surroundWood);
    slat.position.set(-W / 2 + 0.05 + i * ((W - 0.1) / 3), 0.13, -0.06);
    sled.add(slat);
  }
  // 车头一截拉绳（两头系在上卷处，垂成弧）
  const rope = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-W / 2, 0.13, 0.36),
    new THREE.Vector3(-0.06, 0.05, 0.45),
    new THREE.Vector3(0.06, 0.05, 0.45),
    new THREE.Vector3(W / 2, 0.13, 0.36),
  ]);
  sled.add(mesh(new THREE.TubeGeometry(rope, 40, 0.006, 6), new THREE.MeshStandardMaterial({ color: '#b89a6a', roughness: 0.9 }), { cast: false }));

  // 立起来：车头朝上、坐板朝镜头（+z）
  sled.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ');
  sled.position.y = L / 2 + 0.02;
  const standing = new THREE.Group();
  standing.add(sled);

  // —— 格子毛毯：对折后搭在车头扶手上，前片垂下一截、后片落到坐板后面；偏左放，右边露出红色滑橇和冰鞋 ——
  const tartan = wrappingTexture('tartan').clone();
  tartan.wrapS = tartan.wrapT = THREE.RepeatWrapping;
  tartan.repeat.set(2.6, 3.4);
  tartan.needsUpdate = true;
  // 立起来后：扶手在 y≈0.76、z≈0.155；车头上卷最高点约 0.9 m
  const topY = L / 2 + 0.02 + 0.44;
  const barY = L / 2 + 0.02 + 0.31;
  const blanketPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, barY - 0.2, 0.0),
    new THREE.Vector3(0, barY - 0.03, 0.015),
    new THREE.Vector3(0, barY + 0.03, 0.09),
    new THREE.Vector3(0, barY + 0.035, 0.16),
    new THREE.Vector3(0, barY - 0.01, 0.205),
    new THREE.Vector3(0, barY - 0.12, 0.214),
    new THREE.Vector3(0, barY - 0.33, 0.214),
  ]);
  const BW = 0.27;
  const brng = new Rng(808);
  const phases = [brng.range(0, 6), brng.range(0, 6), brng.range(0, 6)];
  const blanketGeo = new ParametricGeometry(
    (u, v, target) => {
      blanketPath.getPointAt(v, P0);
      const hangF = THREE.MathUtils.smoothstep(v, 0.62, 1);
      const hangB = 1 - THREE.MathUtils.smoothstep(v, 0, 0.3);
      const hang = Math.max(hangF, hangB);
      // 垂下的部分：几道不规则的竖褶，两侧比中间多垂一点（布从扶手两端滑下来）
      const fold = (0.011 * Math.sin(u * 17 + phases[0]) + 0.007 * Math.sin(u * 31 + phases[1])) * hang;
      const side = (u - 0.5) * 2;
      const droop = 0.03 * side * side * hang + 0.012 * Math.sin(u * 9 + phases[2]) * hangF;
      target.set((u - 0.5) * BW, P0.y - droop, P0.z + fold * (v > 0.5 ? 1 : -1));
    },
    36,
    60,
  );
  const blanket = mesh(blanketGeo, new THREE.MeshPhysicalMaterial({ map: tartan, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffb0a0'), side: THREE.DoubleSide }));
  const blanketX = -0.055;
  blanket.position.x = blanketX;
  standing.add(blanket);
  // 前片下摆流苏
  const fringeMat = new THREE.MeshStandardMaterial({ color: '#7a1c1a', roughness: 1 });
  const fringe = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0022, 0.0018, 0.03, 4), fringeMat, 24);
  const fm = new THREE.Matrix4();
  const fp = new THREE.Vector3();
  for (let i = 0; i < 24; i++) {
    const u = (i + 0.5) / 24;
    // 取毯子前片最下沿那一圈顶点的位置
    const k = Math.round(u * 36);
    const idx = 60 * 37 + k;
    fp.fromBufferAttribute(blanketGeo.attributes.position as THREE.BufferAttribute, idx);
    fm.makeTranslation(fp.x + blanketX, fp.y - 0.014, fp.z);
    fringe.setMatrixAt(i, fm);
  }
  standing.add(fringe);

  // —— 一双冰鞋：鞋带系在一起，搭在扶手右端，垂在滑橇右侧 ——
  const hook = new THREE.Vector3(0.13, barY + 0.02, 0.17);
  const laceMat = skateMats().lace;
  [
    [0.1, 0.2, -0.12, 0.55, 0.255],
    [0.175, 0.23, 0.1, -0.35, 0.235],
  ].forEach(([sx, drop, rz, ry, sz]) => {
    const s = skate();
    s.position.set(sx, hook.y - drop - 0.17, sz);
    // 挂着的东西要竖直下垂：先抵消整架雪橇的后仰（+0.3）
    s.rotation.set(0.3, ry, rz, 'XYZ');
    standing.add(s);
    const top = new THREE.Vector3(0.03, 0.18, 0).applyEuler(s.rotation).add(s.position);
    const lace = new THREE.CatmullRomCurve3([top, new THREE.Vector3((top.x + hook.x) / 2, (top.y + hook.y) / 2, Math.max(top.z, hook.z) + 0.02), new THREE.Vector3(hook.x, hook.y + 0.012, hook.z)]);
    standing.add(mesh(new THREE.TubeGeometry(lace, 16, 0.0022, 5), laceMat, { cast: false }));
  });
  void topY;

  // —— 斜靠：底部着地，上端往书架方向靠 ——
  root.add(standing);
  if (import.meta.env.MODE === 'papertrails') {
    // 放平在过道左侧，给书架下两层留出视线。
    standing.rotation.x = -Math.PI / 2;
    const shadow = contactShadow(0.55, 0.9, 0.5, 0.002);
    shadow.position.z = -0.45;
    root.add(shadow);
    root.position.set(-2.75, 0, -0.68);
  } else {
    standing.rotation.x = -0.3;
    root.add(contactShadow(0.55, 0.3, 0.5, 0.002));
    root.position.set(-3.47, 0, -3.18);
  }
  root.rotation.y = 0.22;
  return root;
}
const P0 = new THREE.Vector3();

/* ------------------------------------------------------------------ */
/* ④ 一小篮松果                                                          */
/* ------------------------------------------------------------------ */

function coneBasket(): THREE.Group {
  const g = new THREE.Group();
  const s = 0.62;
  const basket = buildModel(basketData, { materials: { wicker_basket_01: { fallback: '#7a5a34' } } });
  basket.scale.setScalar(s);
  g.add(basket);
  const rng = new Rng(612);
  const cones: { p: THREE.Vector3; size: number; rot: THREE.Euler }[] = [];
  const spots = [
    [-0.06, 0.0],
    [0.0, -0.02],
    [0.065, 0.01],
    [-0.03, 0.035],
    [0.035, 0.035],
    [-0.005, 0.012],
  ];
  spots.forEach(([dx, dz], i) => {
    cones.push({
      p: new THREE.Vector3(dx, 0.07 + (i === 5 ? 0.04 : 0), dz),
      size: rng.range(0.07, 0.085),
      rot: new THREE.Euler(rng.range(1.1, 1.7), rng.range(0, Math.PI * 2), rng.range(-0.4, 0.4)),
    });
  });
  g.add(pineCones(cones));
  g.add(contactShadow(0.42, 0.32, 0.45, 0.002));
  if (import.meta.env.MODE === 'papertrails') g.position.set(-3.28, 0, -1.85);
  else g.position.set(-3.52, 0, -2.78);
  g.rotation.y = 0.35;
  return g;
}
