/**
 * 茶几精修用的 Canvas 贴图：米金色织物桌旗、四种糖霜饼干（贴图集）、瓷盘边缘的暗金冬青叶花纹。
 * 配色沿用全场暗调复古：米金 #c4ab7c / 暗金 #a8843e / 酒红 #6e1a1c / 墨绿 #1f4a2e / 象牙白 #efe6d6。
 */
import * as THREE from 'three';
import { Rng, createNoise2D } from '../utils/random';
import { makeCanvas, memo, toTexture } from './procedural';

/* ------------------------------------------------------------------ */
/* 米金色复古织物桌旗                                                   */
/* ------------------------------------------------------------------ */

/**
 * u 沿桌旗长度（含两端垂下的部分），v 横跨宽度。
 * 米金底 + 同色系提花大花（明暗两档金线）+ 两侧金线 / 酒红细边 + 两端流苏（alpha 镂空）。
 * 返回颜色贴图（alpha = 流苏镂空）和织纹凹凸贴图。
 */
export function tableRunnerTextures(): { map: THREE.Texture; bump: THREE.Texture } {
  return memo('table-runner', () => {
    const W = 1024;
    const H = 256;
    const { c, ctx } = makeCanvas(W, H);
    const { c: bc, ctx: bctx } = makeCanvas(W, H);
    const fringe = 26;
    ctx.fillStyle = '#c4ab7c';
    ctx.fillRect(fringe, 0, W - fringe * 2, H);
    bctx.fillStyle = 'rgb(128,128,128)';
    bctx.fillRect(0, 0, W, H);

    const medallion = (cx: number, cy: number, s: number, g: CanvasRenderingContext2D, fill: string, line: string) => {
      g.save();
      g.translate(cx, cy);
      g.fillStyle = fill;
      g.strokeStyle = line;
      g.lineWidth = 2.2;
      g.beginPath();
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * Math.PI * 2;
        const r = s * (0.62 + 0.26 * Math.cos(4 * t) + 0.12 * Math.cos(8 * t));
        g.lineTo(Math.cos(t) * r * 1.25, Math.sin(t) * r);
      }
      g.fill();
      g.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.beginPath();
        g.ellipse(Math.cos(a) * s * 0.34 * 1.25, Math.sin(a) * s * 0.34, s * 0.12, s * 0.05, a, 0, Math.PI * 2);
        g.stroke();
      }
      g.beginPath();
      g.arc(0, 0, s * 0.14, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(fringe, 0, W - fringe * 2, H);
    ctx.clip();
    const step = 190;
    for (let x = fringe + 95; x < W - fringe; x += step) {
      medallion(x, H / 2, 62, ctx, '#d6c193', '#9c7c42');
      medallion(x, H / 2, 62, bctx, 'rgb(170,170,170)', 'rgb(210,210,210)');
      for (const y of [0, H]) {
        medallion(x + step / 2, y, 34, ctx, '#cfb98a', '#a2834a');
        medallion(x + step / 2, y, 34, bctx, 'rgb(160,160,160)', 'rgb(200,200,200)');
      }
    }
    ctx.restore();
    // 两侧边：金线 + 酒红细线
    const edges: [number, number, string, number][] = [
      [10, 8, '#a8843e', 220],
      [22, 3, '#6e1a1c', 150],
      [H - 18, 8, '#a8843e', 220],
      [H - 25, 3, '#6e1a1c', 150],
    ];
    for (const [y, h, col, b] of edges) {
      ctx.fillStyle = col;
      ctx.fillRect(fringe, y, W - fringe * 2, h);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(fringe, y, W - fringe * 2, h);
    }
    // 两端金色收边带
    for (const x of [fringe, W - fringe - 14]) {
      ctx.fillStyle = '#a8843e';
      ctx.fillRect(x, 0, 14, H);
      bctx.fillStyle = 'rgb(220,220,220)';
      bctx.fillRect(x, 0, 14, H);
    }
    // 织纹：细密的经纬线
    ctx.globalAlpha = 0.08;
    for (let y = 0; y < H; y += 2) {
      ctx.fillStyle = y % 4 ? '#3a2a10' : '#fff2d0';
      ctx.fillRect(fringe, y, W - fringe * 2, 1);
    }
    ctx.globalAlpha = 1;
    bctx.globalAlpha = 0.35;
    for (let x = 0; x < W; x += 3) {
      bctx.fillStyle = x % 6 ? 'rgb(90,90,90)' : 'rgb(170,170,170)';
      bctx.fillRect(x, 0, 1, H);
    }
    bctx.globalAlpha = 1;
    // 流苏：成束的米金细线（其余部分透明）
    const rng = new Rng(808);
    ctx.strokeStyle = '#c8ad78';
    ctx.lineWidth = 2;
    for (const side of [0, 1]) {
      for (let y = 4; y < H - 2; y += 5) {
        const len = fringe * rng.range(0.78, 1);
        const x0 = side ? W - fringe : fringe;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(side ? x0 + len : x0 - len, y + rng.range(-1.5, 1.5));
        ctx.stroke();
      }
    }
    return { map: toTexture(c, { repeat: false, aniso: true }), bump: toTexture(bc, { repeat: false, srgb: false, aniso: true }) };
  });
}

/* ------------------------------------------------------------------ */
/* 糖霜饼干（姜饼人 / 圣诞树 / 五角星 / 花环）                          */
/* ------------------------------------------------------------------ */

/** 同一套轮廓既画 Canvas 贴图又生成 THREE.Shape：arc 统一按“角度递增”方向走 */
export interface CookiePen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
}
export type CookieKind = 'gingerbread' | 'tree' | 'star' | 'wreath';
export const COOKIE_KINDS: CookieKind[] = ['gingerbread', 'tree', 'star', 'wreath'];
/** 轮廓的单位尺寸：图形都落在 [-0.55, 0.55] 内，贴图集每格对应这个范围 */
export const COOKIE_UNIT = 1.1;

const PI = Math.PI;

export function cookieOutline(kind: CookieKind, p: CookiePen): void {
  if (kind === 'gingerbread') {
    p.moveTo(0.085, 0.183);
    p.arc(0, 0.33, 0.17, -PI / 3, (4 * PI) / 3);
    p.lineTo(-0.15, 0.15);
    p.lineTo(-0.34, 0.12);
    p.arc(-0.34, 0.04, 0.08, PI / 2, (3 * PI) / 2);
    p.lineTo(-0.16, -0.02);
    p.lineTo(-0.235, -0.42);
    p.arc(-0.155, -0.44, 0.08, PI, 2 * PI);
    p.lineTo(0, -0.22);
    p.lineTo(0.075, -0.44);
    p.arc(0.155, -0.44, 0.08, PI, 2 * PI);
    p.lineTo(0.16, -0.02);
    p.lineTo(0.34, -0.04);
    p.arc(0.34, 0.04, 0.08, -PI / 2, PI / 2);
    p.lineTo(0.15, 0.15);
    p.lineTo(0.085, 0.183);
  } else if (kind === 'tree') {
    const half: [number, number][] = [
      [0, 0.52],
      [0.17, 0.25],
      [0.09, 0.25],
      [0.28, -0.04],
      [0.15, -0.04],
      [0.36, -0.33],
      [0.08, -0.33],
      [0.08, -0.5],
    ];
    const pts = [...half, ...half.slice(1).reverse().map(([x, y]): [number, number] => [-x, y])];
    p.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) p.lineTo(x, y);
    p.lineTo(pts[0][0], pts[0][1]);
  } else if (kind === 'star') {
    for (let i = 0; i <= 10; i++) {
      const a = PI / 2 + (i / 10) * PI * 2;
      const r = i % 2 ? 0.22 : 0.52;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r - 0.03;
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
  } else {
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * PI * 2;
      const r = 0.48 + 0.035 * Math.cos(a * 12);
      if (i === 0) p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
}

/** 花环中间的孔（只有花环有）；返回是否画了孔 */
export function cookieHole(kind: CookieKind, p: CookiePen): boolean {
  if (kind !== 'wreath') return false;
  p.moveTo(0.18, 0);
  p.arc(0, 0, 0.18, 0, PI * 2);
  return true;
}

/**
 * 饼干顶面贴图集（2×2 格，顺序同 COOKIE_KINDS，第 i 个在第 i%2 列、第 floor(i/2) 行）：
 * 烤色底 + 糖霜（平铺糖霜 / 裱花线 / 糖珠）。凹凸贴图里糖霜高于饼干面，裱花线最高。
 */
export function cookieAtlasTextures(): { map: THREE.Texture; bump: THREE.Texture } {
  return memo('cookie-atlas', () => {
    const S = 1024;
    const cell = S / 2;
    const { c, ctx } = makeCanvas(S, S);
    const { c: bc, ctx: bctx } = makeCanvas(S, S);
    const rng = new Rng(1224);
    const noise = createNoise2D(31);

    const penOf = (g: CanvasRenderingContext2D): CookiePen => ({
      moveTo: (x, y) => g.moveTo(x, y),
      lineTo: (x, y) => g.lineTo(x, y),
      arc: (x, y, r, a0, a1) => g.arc(x, y, r, a0, a1, false),
    });
    const both = (fn: (g: CanvasRenderingContext2D, isBump: boolean) => void) => {
      fn(ctx, false);
      fn(bctx, true);
    };
    const ICING = '#f4eee2';
    const RED = '#a3161f';
    const GOLD = '#d6ae5a';
    const GREEN = '#2f6038';

    COOKIE_KINDS.forEach((kind, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = cell / COOKIE_UNIT;
      both((g) => {
        g.save();
        g.translate(col * cell + cell / 2, row * cell + cell / 2);
        g.scale(px, -px);
        g.lineCap = 'round';
        g.lineJoin = 'round';
      });
      const outlinePath = (g: CanvasRenderingContext2D, scale = 1) => {
        g.save();
        g.scale(scale, scale);
        g.beginPath();
        cookieOutline(kind, penOf(g));
        cookieHole(kind, penOf(g));
        g.restore();
      };
      // 饼干面：姜饼深棕，糖饼干金黄；边缘烤得更深
      const dough = kind === 'gingerbread' ? ['#8a4e22', '#5e3014'] : ['#d49a55', '#9a6028'];
      both((g, isBump) => {
        outlinePath(g);
        const grd = g.createRadialGradient(0, 0, 0.1, 0, 0, 0.6);
        grd.addColorStop(0, isBump ? 'rgb(130,130,130)' : dough[0]);
        grd.addColorStop(1, isBump ? 'rgb(100,100,100)' : dough[1]);
        g.fillStyle = grd;
        g.fill('evenodd');
      });
      // 烤面小气孔
      for (let k = 0; k < 60; k++) {
        const x = rng.range(-0.45, 0.45);
        const y = rng.range(-0.45, 0.45);
        const r = rng.range(0.004, 0.012);
        both((g, isBump) => {
          g.fillStyle = isBump ? 'rgba(60,60,60,0.6)' : 'rgba(60,25,8,0.35)';
          g.beginPath();
          g.arc(x, y, r, 0, PI * 2);
          g.fill();
        });
      }
      const flood = (color: string, scale: number) =>
        both((g, isBump) => {
          outlinePath(g, scale);
          g.fillStyle = isBump ? 'rgb(200,200,200)' : color;
          g.fill('evenodd');
        });
      const pipe = (draw: (g: CanvasRenderingContext2D) => void, color: string, width: number) =>
        both((g, isBump) => {
          g.strokeStyle = isBump ? 'rgb(255,255,255)' : color;
          g.lineWidth = width;
          g.beginPath();
          draw(g);
          g.stroke();
        });
      const dot = (x: number, y: number, r: number, color: string) =>
        both((g, isBump) => {
          g.fillStyle = isBump ? 'rgb(255,255,255)' : color;
          g.beginPath();
          g.arc(x, y, r, 0, PI * 2);
          g.fill();
        });

      if (kind === 'gingerbread') {
        // 白色裱花描边 + 手腕脚踝的波浪线 + 眼睛、笑脸、三颗糖扣
        pipe((g) => {
          g.save();
          g.scale(0.9, 0.92);
          cookieOutline(kind, penOf(g));
          g.restore();
        }, ICING, 0.016);
        const zigzags: [number, number, boolean][] = [
          [-0.33, 0.04, true],
          [0.33, 0.04, true],
          [-0.16, -0.36, false],
          [0.16, -0.36, false],
        ];
        for (const [x, y, vertical] of zigzags) {
          pipe((g) => {
            for (let k = 0; k <= 6; k++) {
              const t = k / 6 - 0.5;
              const z = (k % 2 ? 1 : -1) * 0.025;
              if (vertical) g.lineTo(x + z, y + t * 0.12);
              else g.lineTo(x + t * 0.13, y + z);
            }
          }, ICING, 0.014);
        }
        dot(-0.055, 0.36, 0.022, '#2a160c');
        dot(0.055, 0.36, 0.022, '#2a160c');
        pipe((g) => g.arc(0, 0.33, 0.08, (-PI * 5) / 6, -PI / 6), ICING, 0.016);
        dot(0, 0.06, 0.03, RED);
        dot(0, -0.05, 0.03, GREEN);
        dot(0, -0.16, 0.03, RED);
      } else if (kind === 'tree') {
        flood(GREEN, 0.9);
        const garlands: [number, number][] = [
          [0.18, 0.12],
          [-0.08, 0.2],
          [-0.3, 0.27],
        ];
        for (const [y, w] of garlands) {
          pipe((g) => {
            g.moveTo(-w, y + 0.04);
            g.quadraticCurveTo(0, y - 0.06, w, y + 0.06);
          }, ICING, 0.016);
        }
        for (let k = 0; k < 14; k++) {
          const y = rng.range(-0.3, 0.32);
          const w = 0.06 + (0.32 - y) * 0.42;
          dot(rng.range(-w, w) * 0.8, y, 0.018, rng.chance(0.5) ? RED : GOLD);
        }
        dot(0, 0.44, 0.04, GOLD);
        both((g, isBump) => {
          g.fillStyle = isBump ? 'rgb(110,110,110)' : '#6a3a1a';
          g.fillRect(-0.07, -0.49, 0.14, 0.15);
        });
      } else if (kind === 'star') {
        flood(ICING, 0.86);
        pipe((g) => {
          g.save();
          g.scale(0.7, 0.7);
          cookieOutline(kind, penOf(g));
          g.restore();
        }, '#e8d6b0', 0.014);
        for (let k = 0; k < 5; k++) {
          const a = PI / 2 + (k / 5) * PI * 2;
          dot(Math.cos(a) * 0.3, Math.sin(a) * 0.3 - 0.03, 0.025, GOLD);
        }
        dot(0, -0.03, 0.05, GOLD);
      } else {
        both((g, isBump) => {
          g.beginPath();
          g.arc(0, 0, 0.44, 0, PI * 2);
          g.arc(0, 0, 0.22, 0, PI * 2, true);
          g.fillStyle = isBump ? 'rgb(200,200,200)' : '#2c5a35';
          g.fill();
        });
        // 叶片纹理：一圈短斜裱花
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * PI * 2;
          const r = 0.33 + (k % 2 ? 0.05 : -0.05);
          pipe((g) => {
            g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            g.lineTo(Math.cos(a + 0.12) * (r + 0.04), Math.sin(a + 0.12) * (r + 0.04));
          }, '#4f8a58', 0.02);
        }
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * PI * 2 + 0.4;
          for (let j = 0; j < 3; j++) {
            const rr = 0.33 + (j - 1) * 0.04;
            dot(Math.cos(a + j * 0.07) * rr, Math.sin(a + j * 0.07) * rr, 0.022, RED);
          }
        }
        // 底部红蝴蝶结
        for (const s of [-1, 1]) {
          both((g, isBump) => {
            g.fillStyle = isBump ? 'rgb(235,235,235)' : RED;
            g.beginPath();
            g.ellipse(s * 0.07, -0.34, 0.07, 0.04, s * 0.4, 0, PI * 2);
            g.fill();
          });
        }
        dot(0, -0.34, 0.03, '#7a0e15');
      }
      // 砂糖颗粒的细碎高光（只在颜色贴图）
      for (let k = 0; k < 80; k++) {
        const x = rng.range(-0.45, 0.45);
        const y = rng.range(-0.45, 0.45);
        ctx.fillStyle = `rgba(255,248,230,${0.12 + 0.2 * Math.abs(noise(x * 9, y * 9))})`;
        ctx.fillRect(x, y, 0.006, 0.006);
      }
      both((g) => g.restore());
    });
    return { map: toTexture(c, { repeat: false, aniso: true }), bump: toTexture(bc, { repeat: false, srgb: false, aniso: true }) };
  });
}

/* ------------------------------------------------------------------ */
/* 瓷盘边缘的暗金冬青叶古典花纹                                         */
/* ------------------------------------------------------------------ */

/**
 * u 绕盘一圈（12 个重复单元），v = 盘沿径向位置（0 = 盘心平底以内，1 = 最外沿）。
 * 返回颜色贴图与金属度贴图（金线 / 金藤蔓处金属度 1，瓷面 0）。
 */
export function plateRimTextures(): { map: THREE.Texture; metal: THREE.Texture } {
  return memo('plate-rim', () => {
    const W = 2048;
    const H = 128;
    const { c, ctx } = makeCanvas(W, H);
    const { c: mc, ctx: mctx } = makeCanvas(W, H);
    ctx.fillStyle = '#efe6d6';
    ctx.fillRect(0, 0, W, H);
    mctx.fillStyle = '#000';
    mctx.fillRect(0, 0, W, H);
    const yOf = (v: number) => (1 - v) * H;
    const GOLD = '#b48a3c';
    const band = (v0: number, v1: number) => {
      ctx.fillStyle = GOLD;
      ctx.fillRect(0, yOf(v1), W, yOf(v0) - yOf(v1));
      mctx.fillStyle = '#fff';
      mctx.fillRect(0, yOf(v1), W, yOf(v0) - yOf(v1));
    };
    band(0.2, 0.24);
    band(0.8, 0.83);
    band(0.93, 1.0);
    const reps = 12;
    const unit = W / reps;
    const yMid = yOf(0.52);
    for (let r = 0; r < reps; r++) {
      const x0 = r * unit;
      // 金色藤蔓
      for (const g of [ctx, mctx]) {
        g.strokeStyle = g === ctx ? GOLD : '#fff';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(x0, yMid);
        g.bezierCurveTo(x0 + unit * 0.25, yMid - 16, x0 + unit * 0.5, yMid + 16, x0 + unit, yMid);
        g.stroke();
      }
      // 一对冬青叶（墨绿填色 + 金描边）+ 三颗红果
      const leaves: [number, number][] = [
        [0.3, -1],
        [0.62, 1],
      ];
      for (const [dx, dir] of leaves) {
        ctx.save();
        ctx.translate(x0 + unit * dx, yMid);
        ctx.rotate(dir * 0.5);
        ctx.beginPath();
        const L = unit * 0.2;
        const Wd = H * 0.13;
        const half = (t: number) => Wd * Math.sin(PI * t) * (0.75 + 0.25 * Math.abs(Math.cos(t * PI * 3)));
        for (let i = 0; i <= 24; i++) ctx.lineTo(-L / 2 + (i / 24) * L, -half(i / 24));
        for (let i = 24; i >= 0; i--) ctx.lineTo(-L / 2 + (i / 24) * L, half(i / 24));
        ctx.closePath();
        ctx.fillStyle = '#1f4a2e';
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-L / 2, 0);
        ctx.lineTo(L / 2, 0);
        ctx.stroke();
        ctx.restore();
      }
      for (const [dx, dy] of [
        [0.46, -6],
        [0.49, 4],
        [0.43, 5],
      ]) {
        ctx.fillStyle = '#9a1a20';
        ctx.beginPath();
        ctx.arc(x0 + unit * dx, yMid + dy, 5, 0, PI * 2);
        ctx.fill();
      }
    }
    const map = toTexture(c, { aniso: true });
    map.wrapT = THREE.ClampToEdgeWrapping;
    const metal = toTexture(mc, { srgb: false, aniso: true });
    metal.wrapT = THREE.ClampToEdgeWrapping;
    return { map, metal };
  });
}
