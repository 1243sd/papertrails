/**
 * 左侧暗调书架（桌面图标安全区）：深胡桃木框体，书本全部用一个 InstancedMesh 绘制，
 * 书脊由一张遮罩贴图在着色器里混合出“布面 + 烫金”，颜色刻意压暗、去饱和。
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { LAMP, ROOM, SHELF } from '../config/layout';
import { PALETTE } from '../config/palette';
import { bookSpineMask } from '../textures/procedural';
import { Rng } from '../utils/random';
import { addGlow, boxAt, createGlowUniforms, mesh } from './helpers';
import { materials } from './materials';

const centerX = (SHELF.minX + SHELF.maxX) / 2;
const centerZ = ROOM.backZ + SHELF.depth / 2;
const inGame = import.meta.env.MODE === 'papertrails';
const shelfTransform = new THREE.Matrix4();
if (inGame) {
  shelfTransform.makeRotationY(THREE.MathUtils.degToRad(30));
  const center = new THREE.Vector3(centerX, 0, centerZ);
  shelfTransform.setPosition(center.clone().add(new THREE.Vector3(0.4, 0, 0.51)).sub(center.applyMatrix4(shelfTransform)));
}

/**
 * 落地灯在书架右侧书脊上的暖光：落地灯点光几乎平行于书脊面，照不出层次，
 * 这里用零开销的高斯衰减反射光补一点——只在靠灯的右半边，书脊的烫金与搁板边缘被勾出来，
 * 布面依旧很暗；最左侧图标区在衰减范围之外。
 */
const lampSpill = createGlowUniforms(new THREE.Vector3(LAMP.x - 0.2, LAMP.height - 0.3, ROOM.backZ + SHELF.depth), PALETTE.lampWarm, new THREE.Vector3(0.75, 0.8, 0.7));
lampSpill.uGlowStrength.value = 1.1;

/* —— 书架上可见的右半边（左半边在画面外）：展示格的位置，ShelfCorner 按这里摆摆件 —— */
const LEVELS = 6;
const BOTTOM = 0.12;
const COMP_H = (SHELF.height - 0.05 - BOTTOM) / LEVELS;
const BAY_W = (SHELF.maxX - SHELF.minX - 0.045 * 2 - 0.04) / 2;
/** 右侧书格的左右边界（x） */
const RIGHT_BAY_X0 = SHELF.minX + 0.045 + BAY_W + 0.04;

/** 第 lv 层（0 = 最下层）的放置面高度 */
export function shelfSurfaceY(lv: number): number {
  return BOTTOM + lv * COMP_H + 0.015;
}

/** 摆件放置的进深中线（书脊前沿之内） */
export const SHELF_ITEM_Z = ROOM.backZ + SHELF.depth * 0.55;

/**
 * 展示格：右侧书格的第 2、3 层（画面左侧中段）只在两端留几本书，中间空出来放摆件。
 * keep = 仍然放书的区间（相对书格左端，米）
 */
export const DISPLAY = {
  upper: { lv: 3, keep: [[0, 0.2], [0.74, BAY_W]] as [number, number][], poinsettiaX: RIGHT_BAY_X0 + 0.34, candleX: RIGHT_BAY_X0 + 0.6 },
  lower: { lv: 2, keep: [[0.66, BAY_W]] as [number, number][], frameX: RIGHT_BAY_X0 + 0.16, lanternX: RIGHT_BAY_X0 + 0.47 },
} as const;

/** 书架顶灯串照在书脊上的暖光：上面几层亮、往下渐暗（灯串在 ShelfCorner 里） */
const lampWash = createGlowUniforms(
  (inGame
    ? new THREE.Vector3(centerX, SHELF.height * 0.58, ROOM.backZ + SHELF.depth)
    : new THREE.Vector3(RIGHT_BAY_X0 + 0.5, SHELF.height - 0.3, ROOM.backZ + SHELF.depth - 0.05)
  ).applyMatrix4(shelfTransform),
  '#ffc887',
  inGame ? new THREE.Vector3(1.2, 1.6, 0.75) : new THREE.Vector3(0.65, 0.8, 0.35),
);

/** 展示格里小烛灯的暖光（黄昏和其他蜡烛一起点亮） */
const lanternWash = createGlowUniforms(
  new THREE.Vector3(DISPLAY.lower.lanternX, shelfSurfaceY(DISPLAY.lower.lv) + 0.1, SHELF_ITEM_Z).applyMatrix4(shelfTransform),
  '#ffa860',
  new THREE.Vector3(0.28, 0.2, 0.25),
);

// 灯都跟着一天的光：落地灯白天关；灯串和树灯一样白天调暗；烛灯黄昏点亮
onDaylight((d) => {
  lampSpill.uGlowStrength.value = 1.1 * d.lamps;
  lampWash.uGlowStrength.value = 0.6 * d.lamps + 0.1 * d.tree;
  lanternWash.uGlowStrength.value = 1.6 * Math.min(1, d.candles * 1.6);
});

const BOOK_COLORS = ['#4a1714', '#1b2c20', '#1a2135', '#3f2817', '#5c4420', '#2e2218', '#3a1420', '#22302c', '#6a5a40', '#141210'];

function bookMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: bookSpineMask(), roughness: 0.85, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec4 bookMask = texture2D( map, vMapUv );
         float goldAmt = bookMask.r;`,
      )
      .replace(
        '#include <color_fragment>',
        `#if defined( USE_COLOR )
           diffuseColor.rgb = mix( vColor.rgb * bookMask.g * 1.35, vec3( 0.62, 0.45, 0.2 ), goldAmt );
         #endif`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.38, goldAmt );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix( metalness, 0.85, goldAmt );');
  };
  mat.customProgramCacheKey = () => 'book-spine';
  addGlow(mat, lampSpill);
  addGlow(mat, lampWash);
  addGlow(mat, lanternWash);
  return mat;
}

export function buildBookshelf(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bookshelf';
  g.applyMatrix4(shelfTransform);
  const M = materials();
  const W = SHELF.maxX - SHELF.minX;
  const cx = centerX;
  const D = SHELF.depth;
  const zBack = ROOM.backZ;
  const zc = centerZ;
  const H = SHELF.height;
  const wood = M.walnut.clone();
  addGlow(wood, lampSpill);
  addGlow(wood, lampWash);
  addGlow(wood, lanternWash);

  // 框体
  g.add(boxAt(W, H, 0.02, wood, cx, H / 2, zBack + 0.01, { cast: false }));
  for (const s of [-1, 1]) g.add(boxAt(0.045, H, D, wood, cx + (s * (W - 0.045)) / 2, H / 2, zc, { grain: 'y' }));
  g.add(boxAt(0.04, H - 0.2, D - 0.02, wood, cx, H / 2, zc, { grain: 'y' }));
  g.add(boxAt(W + 0.02, 0.12, D + 0.02, wood, cx, 0.06, zc + 0.01));
  g.add(boxAt(W + 0.08, 0.06, D + 0.06, wood, cx, H + 0.03, zc + 0.03));
  g.add(boxAt(W + 0.04, 0.05, D + 0.03, wood, cx, H - 0.025, zc + 0.015));
  const levels = LEVELS;
  const bottom = BOTTOM;
  const compH = COMP_H;
  for (let i = 0; i <= levels; i++) {
    const y = bottom + i * compH;
    g.add(boxAt(W - 0.06, 0.03, D - 0.02, wood, cx, y, zc + 0.005));
    // 搁板前沿线脚
    g.add(boxAt(W - 0.06, 0.04, 0.015, M.walnutGloss, cx, y - 0.005, zBack + D - 0.005, { cast: false }));
  }

  // 书
  const rng = new Rng(777);
  const maxBooks = 520;
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bookMaterial(), maxBooks);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0;
  const addBook = (x: number, y: number, z: number, w: number, h: number, d: number, rotZ: number) => {
    if (n >= maxBooks) return;
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotZ);
    s.set(w, h, d);
    p.set(x, y, z);
    m4.compose(p, q, s);
    books.setMatrixAt(n, m4);
    col.set(rng.pick(BOOK_COLORS)).multiplyScalar(rng.range(0.7, 1.15));
    books.setColorAt(n, col);
    n++;
  };
  const bayW = BAY_W;
  const reserved = (lv: number, bay: number): [number, number][] | null => {
    if (bay !== 1) return null;
    for (const d of [DISPLAY.upper, DISPLAY.lower]) if (d.lv === lv) return d.keep;
    return null;
  };
  const decor: { x: number; y: number; kind: number }[] = [];
  for (let lv = 0; lv < levels; lv++) {
    const y0 = bottom + lv * compH + 0.015;
    const innerH = compH - 0.03;
    for (let bay = 0; bay < 2; bay++) {
      const bx0 = SHELF.minX + 0.045 + bay * (bayW + 0.04);
      const spans = reserved(lv, bay) ?? [[0, bayW]];
      const display = spans.length !== 1 || spans[0][1] - spans[0][0] < bayW;
      for (const [sa, sb] of spans) {
      const x0 = bx0 + sa;
      const x1 = bx0 + sb;
      let x = x0 + 0.01;
      // 每层留一个装饰物空位（展示格不要）
      const gapAt = !display && rng.chance(0.55) ? rng.range(0.25, 0.75) : -1;
      let gapDone = false;
      while (x < x1 - 0.03) {
        const frac = (x - x0) / bayW;
        if (!gapDone && gapAt > 0 && frac > gapAt) {
          decor.push({ x: x + 0.09, y: y0, kind: rng.int(0, 3) });
          x += 0.2;
          gapDone = true;
          continue;
        }
        if (rng.chance(0.08)) {
          // 横放的一摞
          const sw = rng.range(0.16, 0.24);
          if (x + sw > x1) break;
          let yy = y0;
          const cnt = rng.int(2, 5);
          for (let k = 0; k < cnt; k++) {
            const bh = rng.range(0.025, 0.045);
            addBook(x + sw / 2 + rng.range(-0.01, 0.01), yy + bh / 2, zBack + D * 0.55, sw * rng.range(0.85, 1), bh, rng.range(0.15, 0.22), 0);
            yy += bh;
          }
          x += sw + 0.01;
          continue;
        }
        const bw = rng.range(0.022, 0.058);
        const bh = innerH * rng.range(0.55, 0.86);
        const bd = rng.range(0.15, 0.24);
        if (x + bw > x1) break;
        addBook(x + bw / 2, y0 + bh / 2, zBack + 0.03 + D - 0.06 - bd / 2, bw, bh, bd, 0);
        x += bw + rng.range(0, 0.004);
      }
      // 末尾斜靠的一本
      if (x < x1 - 0.06 && rng.chance(0.6)) {
        const bh = innerH * rng.range(0.6, 0.8);
        const a = rng.range(0.15, 0.35);
        addBook(x + Math.sin(a) * bh * 0.5 + 0.02, y0 + Math.cos(a) * bh * 0.5, zBack + D * 0.55, rng.range(0.025, 0.04), bh, rng.range(0.15, 0.2), -a);
      }
      }
    }
  }
  books.count = n;
  books.instanceMatrix.needsUpdate = true;
  if (books.instanceColor) books.instanceColor.needsUpdate = true;
  books.castShadow = true;
  books.receiveShadow = true;
  g.add(books);

  // 少量装饰：花瓶、黄铜小地球仪、相框
  const vaseGeo = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.04, 0],
      [0.055, 0.04],
      [0.05, 0.1],
      [0.025, 0.15],
      [0.03, 0.17],
      [0, 0.17],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    20,
  );
  const vaseMat = new THREE.MeshStandardMaterial({ color: '#2a3a4a', roughness: 0.3, metalness: 0.1 });
  for (const d of decor) {
    const z = zBack + D * 0.55;
    if (d.kind === 0) {
      const v = mesh(vaseGeo, vaseMat);
      v.position.set(d.x, d.y, z);
      g.add(v);
    } else if (d.kind === 1) {
      const globe = mesh(new THREE.SphereGeometry(0.06, 20, 14), new THREE.MeshStandardMaterial({ color: '#5a4a30', roughness: 0.5 }));
      globe.position.set(d.x, d.y + 0.11, z);
      g.add(globe);
      const ring = mesh(new THREE.TorusGeometry(0.07, 0.004, 6, 24), M.brass);
      ring.position.copy(globe.position);
      ring.rotation.y = 0.4;
      g.add(ring);
      const stand = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.04, 12), M.brass);
      stand.position.set(d.x, d.y + 0.02, z);
      g.add(stand);
    } else if (d.kind === 2) {
      const frame = mesh(new THREE.BoxGeometry(0.13, 0.17, 0.015), M.gold);
      frame.position.set(d.x, d.y + 0.085, z);
      frame.rotation.x = -0.12;
      g.add(frame);
      const pic = mesh(new THREE.PlaneGeometry(0.1, 0.14), new THREE.MeshStandardMaterial({ color: '#3a3028', roughness: 0.6 }), { cast: false });
      pic.position.set(d.x, d.y + 0.085, z + 0.009);
      pic.rotation.x = -0.12;
      g.add(pic);
    } else {
      const box = mesh(new THREE.BoxGeometry(0.14, 0.06, 0.1), new THREE.MeshStandardMaterial({ color: '#3a1a12', roughness: 0.6 }));
      box.position.set(d.x, d.y + 0.03, z);
      g.add(box);
    }
  }
  return g;
}
