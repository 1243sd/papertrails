/**
 * 炉火前的「两人角」：让画面中间那片空地毯有人住过的温度（质量对齐场景里其它精修物件）。
 *   - 奶白长毛羊皮毯：中间微微隆起、边缘垂下的底子 + 一簇一簇深浅不一的长毛；东西压住的地方毛被压平（不穿模）
 *   - 一红一白两个缝制的地板坐垫：上下两片布在四边缝合（边缘收成细边、四角翘起、四边微微内凹），
 *     中间包扣拉出凹陷和放射状折痕，缝线处一圈滚边；红丝绒带压绒纹和逆光，白的是粗针织
 *   - 胡桃木托盘（圆角底板 + 矮边 + 带把手槽的两端挡板），两只有杯壁厚度的釉面马克杯：
 *     红杯奶油旋顶，白杯棉花糖；热气在着色器里飘
 *   - 两双拖鞋：一整块连续的鞋身（圆头鞋尖、收拢的脚跟、后半敞开的鞋口、6 mm 壁厚和封边）+ 毛绒翻边 + 毛绒鞋垫 + 略宽的外底；一双格纹、一双粉色毛绒
 *   - 每件东西下面一块柔和的接触阴影，压在地毯上才有重量感
 * 全部是矮的东西（不挡炉火、不挡猫、不挡茶几）；热气在着色器里动，CPU 每帧零开销；不加任何光源。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from '../../shaders/common';
import { knitTextures } from '../../textures/plush';
import { makeCanvas, toTexture, wrappingTexture } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { addFur } from '../fur';
import { mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

/** 地毯顶面高度（地毯盒子 0.012 厚） */
const FLOOR = 0.012;
/** 羊皮毯被东西压住处的表面高度（毛压平后只剩底面） */
const PRESSED = FLOOR + 0.007;

/** 羊皮毯：中心、朝向、半轴 */
const SKIN = { x: 0.28, z: -0.64, rot: 0.22, a: 0.6, b: 0.4 } as const;

interface Placement {
  x: number;
  z: number;
  rot: number;
}

const CUSHIONS: (Placement & { size: number; kind: 'velvet' | 'knit' })[] = [
  // 两个坐垫分在托盘两侧，彼此留出几厘米空隙（不和托盘、矮凳、茶几相交；见验收脚本里的包围盒检查）
  { x: -0.24, z: -0.72, rot: 0.38, size: 0.44, kind: 'velvet' },
  { x: 0.87, z: -0.76, rot: -0.3, size: 0.44, kind: 'knit' },
];
const TRAY: Placement = { x: 0.31, z: -0.56, rot: -0.1 };
/**
 * 拖鞋：脱在羊皮毯前沿外的红地毯上（不压在羊毛上，避免绒毛穿过鞋底），鞋尖斜朝镜头——
 * 从全景看到的是圆鞋头和侧面轮廓，而不是正对鞋口的一圈白边。rot = 鞋尖方向（绕 y，0 = +x）
 */
const SLIPPERS: (Placement & { kind: 'plaid' | 'plush'; scale: number })[] = [
  { x: -0.26, z: -0.02, rot: -2.3, kind: 'plaid', scale: 1 },
  { x: 0.66, z: -0.1, rot: -0.9, kind: 'plush', scale: 0.86 },
];
/** 一双里两只的摆法（鞋的局部坐标：x 沿鞋长、z 横向）：并排、错开半个脚掌、鞋尖略微外八。
 *  横向中心距 0.17：单只最宽处含沿条和绒毛约 0.14，两只之间留 3 cm 空隙（验收脚本 slippers.mjs 检查不相交） */
const PAIR: [number, number, number][] = [
  [0.0, -0.085, 0.07],
  [-0.035, 0.085, -0.07],
];

export function buildHearthCorner(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hearth-corner';

  // 压在羊皮上的东西：换算到羊皮毯的局部坐标（= 它的 UV），毛在这些地方被压平
  const toSkin = (x: number, z: number, r: number): [number, number, number] => {
    const dx = x - SKIN.x;
    const dz = z - SKIN.z;
    const c = Math.cos(SKIN.rot);
    const s = Math.sin(SKIN.rot);
    // 网格绕 y 转了 rot：局部 = R(-rot)·世界
    return [c * dx - s * dz, s * dx + c * dz, r];
  };
  const press = [...CUSHIONS.map((c) => toSkin(c.x, c.z, c.size * 0.56)), toSkin(TRAY.x, TRAY.z, 0.24)];
  g.add(sheepskin(press));

  for (const c of CUSHIONS) g.add(sewnCushion(c));
  g.add(cocoaTray(TRAY));
  for (const s of SLIPPERS) g.add(slipperPair(s));
  return g;
}

/* ------------------------------------------------------------------ */
/* 接触阴影                                                             */
/* ------------------------------------------------------------------ */

let blobTex: THREE.Texture | null = null;
function blobTexture(): THREE.Texture {
  if (blobTex) return blobTex;
  const { c, ctx } = makeCanvas(128, 128);
  const gr = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,1)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0.75)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 128, 128);
  blobTex = toTexture(c, { repeat: false });
  return blobTex;
}

/** 贴地的一块柔和暗影（不参与光照，零开销）；y 是在所属物件里的局部高度 */
export function contactShadow(w: number, d: number, opacity: number, y = 0.0015): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: blobTexture(), color: '#000000', transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = 1;
  return m;
}

/* ------------------------------------------------------------------ */
/* 羊皮毯                                                               */
/* ------------------------------------------------------------------ */

/** 不规则轮廓：椭圆 + 四条短“腿” + 一点随机起伏（返回 0.85..1.2 的半径系数） */
function skinOutline(a: number): number {
  let r = 1 + 0.045 * Math.sin(a * 5 + 1) + 0.025 * Math.sin(a * 11 + 0.4) + 0.015 * Math.sin(a * 23);
  for (const c of [0.72, Math.PI - 0.72, Math.PI + 0.72, -0.72]) r += 0.13 * Math.exp(-((Math.atan2(Math.sin(a - c), Math.cos(a - c)) / 0.15) ** 2));
  return r;
}

function sheepskin(press: [number, number, number][]): THREE.Group {
  const g = new THREE.Group();
  // 极坐标网格（有内部顶点才能做隆起）：环 × 扇区
  const R = 22;
  const S = 120;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const rng = new Rng(33);
  const bumps = Array.from({ length: 7 }, () => [rng.range(-0.4, 0.4), rng.range(-0.25, 0.25), rng.range(0.08, 0.16)]);
  for (let i = 0; i <= R; i++) {
    const rho = i / R;
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * Math.PI * 2;
      const k = skinOutline(th) * rho;
      const lx = Math.cos(th) * SKIN.a * k;
      const lz = Math.sin(th) * SKIN.b * k;
      // 中间隆起一点（底下垫着地毯），边缘贴地下垂；几处随机的小鼓包
      let y = 0.007 * (1 - rho * rho) + 0.0015;
      for (const [bx, bz, br] of bumps) y += 0.003 * Math.exp(-((lx - bx) ** 2 + (lz - bz) ** 2) / (br * br)) * (1 - rho);
      pos.push(lx, y, lz);
      uv.push(lx, lz);
    }
  }
  for (let i = 0; i < R; i++)
    for (let j = 0; j < S; j++) {
      const a = i * (S + 1) + j;
      const b = a + S + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const base = mesh(geo, new THREE.MeshStandardMaterial({ color: '#cfc3ac', roughness: 1 }), { cast: false });
  // UV 就是局部坐标（米）：每米 200 簇 ≈ 5 mm 一簇，毛长 2.6 cm、末端微微下垂
  addFur(base, { length: 0.026, density: [200, 200], layers: 14, rootShade: 0.5, sparse: 0.24, tipColor: '#efe8da', gravity: 0.006, variation: 0.14, press });
  g.add(base);
  g.add(contactShadow(SKIN.a * 2.5, SKIN.b * 2.5, 0.35, 0.0008));
  g.position.set(SKIN.x, FLOOR, SKIN.z);
  g.rotation.y = SKIN.rot;
  return g;
}

/* ------------------------------------------------------------------ */
/* 缝制坐垫                                                             */
/* ------------------------------------------------------------------ */

/** 压绒丝绒：大块的明暗压痕 + 细绒颗粒（作凹凸 + 粗糙度） */
let velvetTex: THREE.Texture | null = null;
function velvetBump(): THREE.Texture {
  if (velvetTex) return velvetTex;
  const S = 256;
  const { c, ctx } = makeCanvas(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const rng = new Rng(808);
  for (let i = 0; i < 90; i++) {
    const x = rng.range(0, S);
    const y = rng.range(0, S);
    const r = rng.range(10, 46);
    const v = rng.float() < 0.5 ? 0 : 255;
    for (const [ox, oy] of [
      [0, 0],
      [S, 0],
      [-S, 0],
      [0, S],
      [0, -S],
    ]) {
      const gr = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.22)`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const img = ctx.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng.float() - 0.5) * 34;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  velvetTex = toTexture(c, { srgb: false });
  return velvetTex;
}

/**
 * 坐垫的一片（上片 / 下片）：参数 (s, t) ∈ [-1, 1]²。
 *   - 平面轮廓：四边向内微凹（真枕头的边是弧的）
 *   - 鼓起：超椭圆衰减，边缘收成 0（和另一片在缝线处相接），四角最薄
 *   - 上片：中间包扣拉出的凹陷 + 朝四角的放射折痕 + 一点不对称的塌陷
 */
function cushionPanel(hw: number, h: number, top: boolean, seed: number): THREE.BufferGeometry {
  const N = 48;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * 2 - 1;
    for (let j = 0; j <= N; j++) {
      const t = (j / N) * 2 - 1;
      const x = s * hw * (1 - 0.07 * (1 - t * t));
      const z = t * hw * (1 - 0.07 * (1 - s * s));
      let f = Math.pow(1 - Math.pow(Math.abs(s), 2.6), 0.55) * Math.pow(1 - Math.pow(Math.abs(t), 2.6), 0.55);
      f *= 1 + 0.05 * Math.sin(3 * s + seed) * Math.cos(2 * t + seed * 0.7);
      let y = f * h;
      if (top) {
        const rr = Math.hypot(s, t);
        const ang = Math.atan2(t, s);
        y -= h * 0.42 * Math.exp(-((rr / 0.16) ** 2));
        // 朝四个角的折痕（凹陷向外拉出的布纹）
        y -= h * 0.1 * Math.pow(0.5 + 0.5 * Math.cos(4 * ang - Math.PI), 8) * Math.exp(-(((rr - 0.42) / 0.32) ** 2));
      } else y = -y * 0.32;
      pos.push(x, y, z);
      uv.push(i / N, j / N);
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j;
      const b = a + N + 1;
      // 上片法线朝上、下片朝下
      if (top) idx.push(a, a + 1, b, a + 1, b + 1, b);
      else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function sewnCushion(c: Placement & { size: number; kind: 'velvet' | 'knit' }): THREE.Group {
  const g = new THREE.Group();
  const hw = c.size / 2;
  const h = 0.1;
  let fabric: THREE.MeshPhysicalMaterial;
  let piping: THREE.Material;
  if (c.kind === 'velvet') {
    const bump = velvetBump().clone();
    bump.repeat.set(2, 2);
    bump.needsUpdate = true;
    // 丝绒：几乎没有镜面高光（粗糙度高），质感全靠 sheen 的逆光绒光 + 压绒凹凸
    fabric = new THREE.MeshPhysicalMaterial({ color: '#6c0b13', roughness: 0.95, bumpMap: bump, bumpScale: 1.4, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ff8080') });
    piping = new THREE.MeshPhysicalMaterial({ color: '#b8893e', roughness: 0.45, metalness: 0.35, sheen: 0.4, sheenColor: new THREE.Color('#ffd890') });
  } else {
    const knit = knitTextures('#e7ddc8', '#e7ddc8', 'floor-cushion');
    const map = knit.map.clone();
    const bump = knit.bump.clone();
    for (const t of [map, bump]) {
      t.repeat.set(2.4, 2.4);
      t.needsUpdate = true;
    }
    fabric = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.96, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color('#fff4e2') });
    piping = new THREE.MeshPhysicalMaterial({ color: '#d9ccb2', roughness: 0.9, sheen: 0.4, sheenColor: new THREE.Color('#ffffff') });
  }
  const lift = h * 0.32 - 0.004;
  const top = mesh(cushionPanel(hw, h, true, c.x * 7), fabric);
  const bottom = mesh(cushionPanel(hw, h, false, c.x * 7), fabric, { cast: false });
  top.position.y = lift;
  bottom.position.y = lift;
  g.add(top, bottom);
  // 滚边：沿缝线（两片相接处）走一圈的细管
  const edge: THREE.Vector3[] = [];
  const M = 30;
  const along = (s: number, t: number) => new THREE.Vector3(s * hw * (1 - 0.07 * (1 - t * t)), lift, t * hw * (1 - 0.07 * (1 - s * s)));
  for (let k = 0; k < M; k++) edge.push(along(-1 + (2 * k) / M, -1));
  for (let k = 0; k < M; k++) edge.push(along(1, -1 + (2 * k) / M));
  for (let k = 0; k < M; k++) edge.push(along(1 - (2 * k) / M, 1));
  for (let k = 0; k < M; k++) edge.push(along(-1, 1 - (2 * k) / M));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'catmullrom', 0.2), 240, 0.0065, 8, true), piping, { cast: false }));
  // 包扣：凹陷最低处
  const button = mesh(new THREE.SphereGeometry(0.013, 16, 10), fabric, { cast: false });
  button.scale.y = 0.55;
  button.position.y = lift + h * 0.58 + 0.003;
  g.add(button);
  g.add(contactShadow(c.size * 1.25, c.size * 1.25, 0.55));
  // 压在羊皮毯（底面约高 6–8 mm，毛在这里被压平）上
  g.position.set(c.x, PRESSED, c.z);
  g.rotation.y = c.rot;
  return g;
}

/* ------------------------------------------------------------------ */
/* 托盘 + 热可可                                                        */
/* ------------------------------------------------------------------ */

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

function cocoaTray(p: Placement): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  const TW = 0.4;
  const TD = 0.26;
  const bev = { bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 3 };
  // 底板
  const board = new THREE.ExtrudeGeometry(roundedRect(TW, TD, 0.025), { depth: 0.01, ...bev });
  board.rotateX(-Math.PI / 2);
  g.add(mesh(board, M.walnutGloss));
  // 一体的圆角围边（外圆角矩形挖掉内圆角矩形），矮而圆润
  const rimShape = roundedRect(TW, TD, 0.025);
  rimShape.holes.push(new THREE.Path(roundedRect(TW - 0.022, TD - 0.022, 0.016).getPoints(24)));
  const rim = new THREE.ExtrudeGeometry(rimShape, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 3, curveSegments: 10 });
  rim.rotateX(-Math.PI / 2);
  rim.translate(0, 0.01, 0);
  g.add(mesh(rim, M.walnut, { cast: false }));
  // 两只马克杯
  g.add(mug('#8f141c', 'cream', -0.075, 0.015, 0.4));
  g.add(mug('#efe7d8', 'marshmallow', 0.08, -0.02, -0.5));
  g.add(contactShadow(TW * 1.2, TD * 1.35, 0.5, -0.0045));
  g.position.set(p.x, PRESSED + 0.004, p.z);
  g.rotation.y = p.rot;
  return g;
}

/** 马克杯轮廓：外壁 12 个采样点（装饰带的 UV 才不会被拉长）→ 圆润杯口 → 内壁 → 杯底 */
const MUG_OUTER: [number, number][] = Array.from({ length: 12 }, (_, i) => [0.038 + 0.002 * (i / 11), 0.02 + 0.068 * (i / 11)]);
const MUG_PROFILE: [number, number][] = [[0.0, 0.0], [0.031, 0.0], [0.036, 0.004], ...MUG_OUTER, [0.0405, 0.094], [0.0385, 0.097], [0.0365, 0.093], [0.035, 0.02], [0.0, 0.016]];
/** 外壁在 Lathe UV 里的 v 区间（v = 点序号 / (点数 − 1)） */
const MUG_V0 = 3 / (MUG_PROFILE.length - 1);
const MUG_V1 = (3 + MUG_OUTER.length - 1) / (MUG_PROFILE.length - 1);

/** 马克杯的装饰带：红杯白雪花、白杯红条纹（画在杯身外壁那段 UV 的中间） */
function mugTexture(red: boolean): THREE.Texture {
  const H = 256;
  const { c, ctx } = makeCanvas(256, H);
  ctx.fillStyle = red ? '#8f141c' : '#efe7d8';
  ctx.fillRect(0, 0, 256, H);
  // 画布 y = (1 − v)·H；外壁中段
  const yMid = (1 - (MUG_V0 + MUG_V1) / 2) * H;
  const span = (MUG_V1 - MUG_V0) * H;
  if (red) {
    ctx.strokeStyle = '#f4ece0';
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const x = 16 + k * 32;
      const y = yMid;
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * 9, y + Math.sin(ang) * span * 0.11);
        ctx.stroke();
      }
    }
  } else {
    ctx.fillStyle = '#a3182a';
    for (const [dy, hh] of [
      [-0.2, 0.03],
      [0, 0.09],
      [0.2, 0.03],
    ]) ctx.fillRect(0, yMid + dy * span - (hh * span) / 2, 256, hh * span);
  }
  return toTexture(c, { aniso: true });
}

function mug(color: string, topping: 'cream' | 'marshmallow', x: number, z: number, rot: number): THREE.Group {
  const g = new THREE.Group();
  // 杯壁有厚度：外壁 → 圆润杯口 → 内壁 → 杯底
  const profile = MUG_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
  const glaze = new THREE.MeshPhysicalMaterial({ map: mugTexture(color !== '#efe7d8'), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 });
  const cup = mesh(new THREE.LatheGeometry(profile, 56), glaze);
  g.add(cup);
  const handle = taperedTube(
    new THREE.CatmullRomCurve3([new THREE.Vector3(0.038, 0.078, 0), new THREE.Vector3(0.064, 0.074, 0), new THREE.Vector3(0.071, 0.05, 0), new THREE.Vector3(0.062, 0.027, 0), new THREE.Vector3(0.038, 0.025, 0)]),
    24,
    12,
    (t) => 0.0068 - 0.001 * Math.sin(t * Math.PI),
  );
  handle.scale(1, 1, 0.75);
  g.add(mesh(handle, new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 }), { cast: false }));
  // 热可可液面（带一圈奶沫边）
  const cocoa = mesh(new THREE.CircleGeometry(0.0355, 32), new THREE.MeshPhysicalMaterial({ color: '#3b1c10', roughness: 0.18, clearcoat: 0.5 }), { cast: false });
  cocoa.rotation.x = -Math.PI / 2;
  cocoa.position.y = 0.082;
  g.add(cocoa);
  const foamMat = new THREE.MeshStandardMaterial({ color: '#c9a582', roughness: 0.9 });
  const foam = mesh(new THREE.TorusGeometry(0.0335, 0.003, 6, 32), foamMat, { cast: false });
  foam.rotation.x = Math.PI / 2;
  foam.position.y = 0.083;
  g.add(foam);
  const white = new THREE.MeshStandardMaterial({ color: '#f6f1e8', roughness: 0.85 });
  if (topping === 'cream') {
    // 奶油旋顶：螺旋起伏的圆锥
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push(new THREE.Vector2(0.03 * (1 - t) ** 1.2 + 0.0015 * Math.sin(t * 30), t * 0.034));
    }
    const swirl = new THREE.LatheGeometry(pts, 40);
    const sp = swirl.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const px = sp.getX(i);
      const pz = sp.getZ(i);
      const py = sp.getY(i);
      const ang = Math.atan2(pz, px);
      const k = 1 + 0.12 * Math.sin(ang * 5 + py * 260);
      sp.setX(i, px * k);
      sp.setZ(i, pz * k);
    }
    swirl.computeVertexNormals();
    const cream = mesh(swirl, white, { cast: false });
    cream.position.y = 0.084;
    g.add(cream);
    // 一点肉桂粉
    const dust = mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshStandardMaterial({ color: '#8a4a22', roughness: 1, transparent: true, opacity: 0.7 }), { cast: false });
    dust.rotation.x = -Math.PI / 2;
    dust.position.y = 0.084 + 0.028;
    g.add(dust);
  } else {
    const parts: THREE.BufferGeometry[] = [];
    const rng = new Rng(91);
    for (let k = 0; k < 5; k++) {
      const b = new THREE.CylinderGeometry(0.0085, 0.0085, 0.013, 14);
      b.rotateX(rng.range(-0.6, 0.6));
      b.rotateZ(rng.range(-0.6, 0.6));
      const a = (k / 5) * Math.PI * 2 + rng.range(0, 0.5);
      b.translate(Math.cos(a) * 0.017, 0.088 + rng.range(0, 0.004), Math.sin(a) * 0.017);
      parts.push(b);
    }
    g.add(mesh(mergeGeometries(parts)!, white, { cast: false }));
  }
  g.add(steam(0, topping === 'cream' ? 0.13 : 0.1, 0, x * 37));
  g.add(contactShadow(0.11, 0.11, 0.45, 0.0035));
  g.position.set(x, 0.011, z);
  g.rotation.y = rot;
  return g;
}

/** 一缕热气：竖着的面片，着色器里让烟丝弯弯曲曲地往上飘、越高越淡 */
function steam(x: number, y: number, z: number, seed: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        float y = vUv.y;
        float x = vUv.x - 0.5;
        float wob = sin(y * 9.0 - uTime * 1.2 + uSeed) * 0.13 * y + sin(y * 19.0 - uTime * 2.3 + uSeed * 2.0) * 0.05 * y;
        float d = abs(x - wob);
        float w = 0.05 + 0.14 * y;
        float a = (1.0 - smoothstep(0.0, w, d)) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.4, 1.0, y)) * 0.18;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    // 预乘 alpha：热气只会提亮，不会在暗处变灰
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.24), mat);
  m.position.set(x, y + 0.12, z);
  m.renderOrder = 4;
  return markDynamic(m);
}

/* ------------------------------------------------------------------ */
/* 拖鞋                                                                 */
/* ------------------------------------------------------------------ */

const FOOT_L = 0.27;
const FOOT_W = 0.1;
/** 外底厚度（鞋身坐在外底上） */
const SOLE_T = 0.007;

/** 脚形半宽：x ∈ [-L/2（脚跟）, L/2（脚尖）] */
function footHalfWidth(x: number): number {
  const u = x / FOOT_L + 0.5; // 0 脚跟 → 1 脚尖
  const ball = 0.5 + 0.5 * Math.sin(Math.min(1, u / 0.72) * Math.PI * 0.5);
  const toe = u > 0.82 ? Math.sqrt(Math.max(0, 1 - ((u - 0.82) / 0.18) ** 2)) : 1;
  const heel = u < 0.12 ? Math.sqrt(Math.max(0, 1 - ((0.12 - u) / 0.12) ** 2)) : 1;
  return (FOOT_W / 2) * (0.72 + 0.28 * ball) * toe * heel;
}

function footShape(grow = 0): THREE.Shape {
  const s = new THREE.Shape();
  const N = 56;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= N; i++) {
    const x = -FOOT_L / 2 + (FOOT_L * i) / N;
    pts.push(new THREE.Vector2(x * (1 + grow * 4), Math.max(0.002, footHalfWidth(x) + grow)));
  }
  for (let i = N; i >= 0; i--) {
    const x = -FOOT_L / 2 + (FOOT_L * i) / N;
    pts.push(new THREE.Vector2(x * (1 + grow * 4), -Math.max(0.002, footHalfWidth(x) + grow)));
  }
  s.setFromPoints(pts);
  return s;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** u ∈ [0,1]（脚跟 → 脚尖）处鞋身的半宽、高度、鞋口张角 */
function bodyAt(u: number): { w: number; h: number; open: number } {
  // 两端平滑收拢成圆头（脚跟 / 鞋尖都是一整块连续曲面，没有拼缝）
  const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 6)), 0.32);
  const x = -FOOT_L / 2 + u * FOOT_L;
  const w = (footHalfWidth(x) * 1.08 + 0.006) * k;
  // 脚背最高（约 5.6 cm）在中后段，脚尖处低一点
  const h = (0.03 + 0.026 * Math.exp(-(((u - 0.58) / 0.26) ** 2))) * k;
  // 鞋口：后 40% 的一个椭圆开口，前面是封闭的圆鞋头；脚跟一圈鞋帮包住（后跟圆润，不会收成尖角）
  const open = 1.0 * smooth(0.05, 0.16, u) * (1 - smooth(0.38, 0.5, u));
  return { w, h, open };
}

/** 截面上 θ（0 = 正上方，π = 正下方）处的点：侧面圆润、底部平 */
function sectionPoint(u: number, th: number, shrink: number, lift: number, out: THREE.Vector3): THREE.Vector3 {
  const { w, h } = bodyAt(u);
  const W = Math.max(0, w - shrink);
  const Hh = Math.max(0, h - shrink);
  const s = Math.sin(th);
  const c = Math.cos(th);
  const z = W * Math.sign(s) * Math.pow(Math.abs(s), 0.75);
  const y = c >= 0 ? Hh * (0.42 + 0.58 * Math.pow(c, 0.85)) : Hh * 0.42 * (1 - Math.pow(-c, 0.35));
  return out.set(-FOOT_L / 2 + u * FOOT_L, SOLE_T + lift + y, z);
}

/**
 * 一只拖鞋的鞋身：外表面 + 内衬（壁厚 6 mm）+ 鞋口处把内外两层连起来的封边，三者共用同一套参数，
 * 是一个连续的整体（不是“鞋底 + 半个球”拼起来的）。返回 [外表面, 内衬+封边, 鞋口轮廓曲线]
 */
function slipperBody(): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry; rim: THREE.CatmullRomCurve3 } {
  const NU = 56;
  const NV = 44;
  const T = 0.006;
  const build = (shrink: number, lift: number, inward: boolean, uMax: number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    const rows = Math.round(NU * uMax);
    for (let i = 0; i <= rows; i++) {
      const u = (i / NU) * 1;
      const { open } = bodyAt(u);
      for (let j = 0; j <= NV; j++) {
        const th = open + (j / NV) * (Math.PI * 2 - 2 * open);
        sectionPoint(u, th, shrink, lift, v);
        pos.push(v.x, v.y, v.z);
        uv.push(u * 2.2, (th / (Math.PI * 2)) * 2.2);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < NV; j++) {
        const a = i * (NV + 1) + j;
        const b = a + NV + 1;
        // 行沿 +x（脚跟→脚尖）、列沿 θ（顶→侧→底）：外表面要 (a, a+1, b) 才朝外；内衬反过来朝向鞋腔
        if (inward) idx.push(a, b, a + 1, a + 1, b, b + 1);
        else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    return { pos, uv, idx };
  };
  const o = build(0, 0, false, 1);
  const outer = new THREE.BufferGeometry();
  outer.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  outer.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  outer.setIndex(o.idx);
  outer.computeVertexNormals();

  // 内衬只需要鞋口能看见的后 55%
  const n = build(T, 0.003, true, 0.55);
  // 封边：沿鞋口两侧，把外表面边缘和内衬边缘连成一条窄带
  const rimPts: THREE.Vector3[] = [];
  const base = n.pos.length / 3;
  const pos = [...n.pos];
  const uv = [...n.uv];
  const idx = [...n.idx];
  const rowsIn = Math.round(NU * 0.55);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const side of [0, 1]) {
    const start = pos.length / 3;
    for (let i = 0; i <= rowsIn; i++) {
      const u = i / NU;
      const { open } = bodyAt(u);
      const th = side ? Math.PI * 2 - open : open;
      sectionPoint(u, th, 0, 0, a);
      sectionPoint(u, th, T, 0.003, b);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      uv.push(u, 0, u, 0.1);
      if (side === 0 && open > 0.02) rimPts.push(a.clone());
    }
    for (let i = 0; i < rowsIn; i++) {
      const p = start + i * 2;
      if (side) idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      else idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
    }
  }
  // 鞋口轮廓：左侧从脚跟到鞋口最前端，再沿右侧回到脚跟（一圈闭合）
  for (let i = rowsIn; i >= 0; i--) {
    const u = i / NU;
    const { open } = bodyAt(u);
    if (open > 0.02) rimPts.push(sectionPoint(u, Math.PI * 2 - open, 0, 0, new THREE.Vector3()));
  }
  void base;
  const inner = new THREE.BufferGeometry();
  inner.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  inner.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  inner.setIndex(idx);
  inner.computeVertexNormals();
  return { outer, inner, rim: new THREE.CatmullRomCurve3(rimPts, true, 'centripetal') };
}

let slipperGeos: { sole: THREE.BufferGeometry; insole: THREE.BufferGeometry; outer: THREE.BufferGeometry; inner: THREE.BufferGeometry; collar: THREE.BufferGeometry } | null = null;
function slipperGeometry() {
  if (slipperGeos) return slipperGeos;
  // 外底：比鞋身底面略宽一圈（真拖鞋的沿条），圆润倒角
  const sole = new THREE.ExtrudeGeometry(footShape(0.004), { depth: SOLE_T - 0.003, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.002, bevelSegments: 3, curveSegments: 4 });
  sole.rotateX(-Math.PI / 2);
  sole.translate(0, 0.0015, 0);
  // 鞋垫（毛绒）：鞋口里能看到
  const insole = new THREE.ShapeGeometry(footShape(-0.012), 4);
  insole.rotateX(-Math.PI / 2);
  insole.translate(0, SOLE_T + 0.006, 0);
  const body = slipperBody();
  // 鞋口一圈毛绒翻边：沿鞋口轮廓的粗管，盖住内外两层的接缝
  const collar = new THREE.TubeGeometry(body.rim, 96, 0.0058, 10, true);
  slipperGeos = { sole, insole, outer: body.outer, inner: body.inner, collar };
  return slipperGeos;
}

function slipperPair(p: Placement & { kind: 'plaid' | 'plush'; scale: number }): THREE.Group {
  const G = slipperGeometry();
  const g = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: '#4a382c', roughness: 0.8 });
  const fleece = new THREE.MeshStandardMaterial({ color: p.kind === 'plaid' ? '#e6dccb' : '#f2d9de', roughness: 1, side: THREE.DoubleSide });
  let upper: THREE.Material;
  if (p.kind === 'plaid') {
    const map = wrappingTexture('tartan').clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2.4, 2.4);
    map.needsUpdate = true;
    upper = new THREE.MeshPhysicalMaterial({ map, roughness: 0.9, sheen: 0.55, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffb0a0') });
  } else upper = new THREE.MeshPhysicalMaterial({ color: '#e5a0ae', roughness: 1, sheen: 0.9, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffe4ea') });
  for (const [dx, dz, r] of PAIR) {
    const s = new THREE.Group();
    s.add(mesh(G.sole, rubber));
    s.add(mesh(G.insole, fleece, { cast: false }));
    const out = mesh(G.outer, upper);
    s.add(out);
    s.add(mesh(G.inner, fleece, { cast: false }));
    const collar = mesh(G.collar, fleece, { cast: false });
    s.add(collar);
    addFur(collar, { length: 0.0042, density: [160, 10], layers: 8, rootShade: 0.5, sparse: 0.2 });
    if (p.kind === 'plush') addFur(out, { length: 0.0065, density: [80, 70], layers: 9, rootShade: 0.45, sparse: 0.15, tipColor: '#f6c6d0' });
    s.add(contactShadow(FOOT_L * 1.15, FOOT_W * 1.6, 0.55, 0.001));
    s.position.set(dx, 0, dz);
    s.rotation.y = r;
    g.add(s);
  }
  g.scale.setScalar(p.scale);
  g.position.set(p.x, FLOOR, p.z);
  g.rotation.y = p.rot;
  return g;
}
