/**
 * 全部贴图在启动时用 Canvas 程序化生成：零外部图片、零网络、风格完全可控。
 * 每个生成器带缓存，同一张贴图全场景只生成一次。
 */
import * as THREE from 'three';
import { PALETTE } from '../config/palette';
import { Rng, clamp01, createNoise2D, fbm2, lerp, smoothstep } from '../utils/random';

let maxAnisotropy = 4;
export function setMaxAnisotropy(n: number): void {
  maxAnisotropy = Math.max(1, Math.min(8, n));
}
export function getMaxAnisotropy(): number {
  return maxAnisotropy;
}

export type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function makeCanvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return { c, ctx };
}

interface TexOpts {
  srgb?: boolean;
  repeat?: boolean;
  aniso?: boolean;
}
export function toTexture(c: HTMLCanvasElement, { srgb = true, repeat = true, aniso = false }: TexOpts = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso ? maxAnisotropy : 1;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, unknown>();
export function memo<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

/* ------------------------------------------------------------------ */
/* 木纹                                                                */
/* ------------------------------------------------------------------ */

export interface WoodSet {
  map: THREE.Texture;
  roughness: THREE.Texture;
}

/** 可平铺通用木纹，纹理 u 方向 = 木纹方向 */
export function woodTexture(key: 'walnut' | 'surround' | 'wainscot'): WoodSet {
  return memo(`wood-${key}`, () => {
    const conf = {
      walnut: { dark: '#1a0e07', mid: PALETTE.walnut, light: '#5a3820', seed: 11, rings: 5 },
      surround: { dark: '#2e1a0e', mid: PALETTE.surroundWood, light: '#8a5a34', seed: 23, rings: 4 },
      wainscot: { dark: '#140b06', mid: PALETTE.wainscot, light: '#45291a', seed: 37, rings: 6 },
    }[key];
    const S = 512;
    const { c, ctx } = makeCanvas(S, S);
    const { c: rc, ctx: rctx } = makeCanvas(S, S);
    const img = ctx.createImageData(S, S);
    const rimg = rctx.createImageData(S, S);
    const noise = createNoise2D(conf.seed);
    const rng = new Rng(conf.seed + 1);
    const streaks = new Float32Array(S);
    for (let i = 0; i < S; i++) streaks[i] = rng.float();
    const dark = hex(conf.dark);
    const mid = hex(conf.mid);
    const light = hex(conf.light);

    // 直纹为主：年轮线又细又密、沿木纹方向（u）只缓慢起伏；再叠一层顺纹的细纤维。
    // 原来年轮稀、扭曲幅度大，白天照亮后像一团团玛瑙水波，不像木头
    const rings = conf.rings * 3;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const warp = fbm2(noise, u * 1.5, v * 3, 3, 1.5, 3);
        const ring = 0.5 + 0.5 * Math.sin((v * rings + warp * 0.9) * Math.PI * 2);
        const sharp = Math.pow(ring, 4);
        const li = (((y + Math.floor(warp * 10)) % S) + S) % S;
        const streak = streaks[li];
        const fiber = streaks[(li * 7 + 13) % S];
        const t = clamp01(0.16 + 0.42 * sharp + 0.26 * streak + 0.14 * fiber);
        const col = t < 0.5 ? mix3(dark, mid, t * 2) : mix3(mid, light, (t - 0.5) * 2);
        const i4 = (y * S + x) * 4;
        img.data[i4] = col[0];
        img.data[i4 + 1] = col[1];
        img.data[i4 + 2] = col[2];
        img.data[i4 + 3] = 255;
        const r = 120 + 70 * (1 - sharp) + 30 * streak;
        rimg.data[i4] = rimg.data[i4 + 1] = rimg.data[i4 + 2] = r;
        rimg.data[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    return { map: toTexture(c, { aniso: true }), roughness: toTexture(rc, { srgb: false }) };
  });
}

/** 深色橡木地板：1024px = 1.6m，每块板 0.16m，带板缝 */
export function floorTexture(): WoodSet & { bump: THREE.Texture } {
  return memo('floor', () => {
    const S = 1024;
    const rows = 10;
    const rowH = S / rows;
    const { c, ctx } = makeCanvas(S, S);
    const { c: rc, ctx: rctx } = makeCanvas(S, S);
    const { c: bc, ctx: bctx } = makeCanvas(S, S);
    const img = ctx.createImageData(S, S);
    const rimg = rctx.createImageData(S, S);
    const bimg = bctx.createImageData(S, S);
    const noise = createNoise2D(101);
    const rng = new Rng(202);
    const dark = hex(PALETTE.floorDark);
    const mid = hex(PALETTE.floorMid);
    const light = hex(PALETTE.floorLight);

    const segOf: Int16Array[] = [];
    const seamDist: Float32Array[] = [];
    const tints: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const seg = new Int16Array(S);
      const dist = new Float32Array(S).fill(1e9);
      const seams: number[] = [];
      let x = rng.float() * S;
      let total = 0;
      while (total < S) {
        seams.push(x % S);
        const len = rng.range(0.42, 0.85) * S;
        x += len;
        total += len;
      }
      seams.sort((a, b) => a - b);
      for (let px = 0; px < S; px++) {
        let idx = seams.length - 1;
        for (let k = 0; k < seams.length; k++) if (px >= seams[k]) idx = k;
        seg[px] = idx;
        for (const s of seams) {
          const d = Math.min(Math.abs(px - s), S - Math.abs(px - s));
          if (d < dist[px]) dist[px] = d;
        }
      }
      segOf.push(seg);
      seamDist.push(dist);
      tints.push(seams.map(() => rng.range(0.78, 1.18)));
    }
    const streaks = new Float32Array(S * 2);
    for (let i = 0; i < streaks.length; i++) streaks[i] = rng.float();

    for (let y = 0; y < S; y++) {
      const r = Math.floor(y / rowH);
      const vy = (y - r * rowH) / rowH;
      const gapY = Math.min(y - r * rowH, (r + 1) * rowH - y);
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const seg = segOf[r][x];
        const tint = tints[r][seg];
        // 直纹为主：每块板上 6～7 条细年轮线，沿板长只缓慢起伏；叠一层顺纹纤维。
        // （原来扭曲幅度太大，近看像一团团水波玛瑙，不像木地板）
        const warp = fbm2(noise, u * 2 + seg * 4, vy * 1.3 + r * 2.7, 3, 2, 256);
        const ring = 0.5 + 0.5 * Math.sin((vy * 2.6 + r * 0.37 + seg * 0.21 + warp * 0.55) * Math.PI * 5);
        const sharp = Math.pow(ring, 4);
        const streak = streaks[(y * 2 + Math.floor(warp * 12) + seg * 97) % streaks.length];
        const fiber = streaks[(y * 7 + seg * 31 + 5) % streaks.length];
        let t = clamp01(0.14 + 0.44 * sharp + 0.28 * streak + 0.12 * fiber);
        let col = t < 0.5 ? mix3(dark, mid, t * 2) : mix3(mid, light, (t - 0.5) * 2);
        col = [col[0] * tint, col[1] * tint, col[2] * tint * 0.97];
        const gap = Math.min(gapY, seamDist[r][x]);
        const gapK = smoothstep(0.6, 2.2, gap);
        t = gapK;
        col = mix3([10, 6, 4], col, t);
        const i4 = (y * S + x) * 4;
        img.data[i4] = col[0];
        img.data[i4 + 1] = col[1];
        img.data[i4 + 2] = col[2];
        img.data[i4 + 3] = 255;
        const rough = lerp(250, 150 + 55 * (1 - sharp) + 40 * streak, gapK);
        rimg.data[i4] = rimg.data[i4 + 1] = rimg.data[i4 + 2] = rough;
        rimg.data[i4 + 3] = 255;
        const bump = lerp(0, 220 + 25 * sharp, gapK);
        bimg.data[i4] = bimg.data[i4 + 1] = bimg.data[i4 + 2] = bump;
        bimg.data[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    bctx.putImageData(bimg, 0, 0);
    return {
      map: toTexture(c, { aniso: true }),
      roughness: toTexture(rc, { srgb: false, aniso: true }),
      bump: toTexture(bc, { srgb: false, aniso: true }),
    };
  });
}

/* ------------------------------------------------------------------ */
/* 砖                                                                  */
/* ------------------------------------------------------------------ */

/** 512px = 0.9m 见方：4 块砖宽 × 12 皮，顺砌错缝，可平铺 */
export function brickTexture(soot: boolean): { map: THREE.Texture; bump: THREE.Texture } {
  return memo(`brick-${soot}`, () => {
    const S = 512;
    const across = 4;
    const courses = 12;
    const bw = S / across;
    const ch = S / courses;
    const m = 5;
    const { c, ctx } = makeCanvas(S, S);
    const { c: bc, ctx: bctx } = makeCanvas(S, S);
    const rng = new Rng(soot ? 77 : 55);
    const base = hex(PALETTE.brick);
    const darkB = hex(PALETTE.brickDark);
    ctx.fillStyle = PALETTE.mortar;
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#000';
    bctx.fillRect(0, 0, S, S);
    for (let row = 0; row < courses; row++) {
      const off = (row % 2) * bw * 0.5;
      for (let b = -1; b <= across; b++) {
        const x = b * bw + off;
        const k = rng.range(0, 1);
        let col = mix3(base, darkB, k * 0.75);
        if (rng.chance(0.12)) col = mix3(col, [40, 22, 16], 0.5);
        if (rng.chance(0.1)) col = mix3(col, [150, 82, 52], 0.35);
        ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
        const rx = x + m / 2 + rng.range(-0.8, 0.8);
        const ry = row * ch + m / 2 + rng.range(-0.6, 0.6);
        ctx.beginPath();
        ctx.roundRect(rx, ry, bw - m, ch - m, 3);
        ctx.fill();
        bctx.fillStyle = `rgb(${200 + rng.int(0, 40)},0,0)`;
        bctx.beginPath();
        bctx.roundRect(rx + 1, ry + 1, bw - m - 2, ch - m - 2, 4);
        bctx.fill();
      }
    }
    // 颗粒 + 斑驳 + （炉膛内）烟熏
    const noise = createNoise2D(soot ? 9 : 8);
    const img = ctx.getImageData(0, 0, S, S);
    const bimg = bctx.getImageData(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i4 = (y * S + x) * 4;
        const blot = fbm2(noise, (x / S) * 8, (y / S) * 8, 3, 8, 8);
        const grain = (Math.random() - 0.5) * 22;
        let k = 0.78 + 0.42 * blot;
        if (soot) k *= lerp(0.2, 0.55, blot);
        img.data[i4] = clamp01((img.data[i4] * k + grain) / 255) * 255;
        img.data[i4 + 1] = clamp01((img.data[i4 + 1] * k + grain * 0.8) / 255) * 255;
        img.data[i4 + 2] = clamp01((img.data[i4 + 2] * k + grain * 0.7) / 255) * 255;
        const bb = bimg.data[i4];
        const bv = bb > 0 ? bb - 30 * blot + grain * 0.6 : 0;
        bimg.data[i4] = bimg.data[i4 + 1] = bimg.data[i4 + 2] = Math.max(0, bv);
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bimg, 0, 0);
    return { map: toTexture(c, { aniso: true }), bump: toTexture(bc, { srgb: false }) };
  });
}

/* ------------------------------------------------------------------ */
/* 大马士革墙纸                                                         */
/* ------------------------------------------------------------------ */

function damaskMotif(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  for (const m of [1, -1]) {
    ctx.save();
    ctx.scale(m, 1);
    // 外侧大卷叶
    ctx.beginPath();
    ctx.moveTo(0, -112);
    ctx.bezierCurveTo(26, -104, 64, -80, 60, -40);
    ctx.bezierCurveTo(57, -12, 24, -2, 30, 30);
    ctx.bezierCurveTo(35, 56, 66, 62, 76, 44);
    ctx.bezierCurveTo(74, 78, 36, 98, 0, 108);
    ctx.lineTo(0, 92);
    ctx.bezierCurveTo(22, 84, 42, 72, 42, 64);
    ctx.bezierCurveTo(14, 60, 6, 32, 14, 8);
    ctx.bezierCurveTo(26, -22, 42, -52, 22, -74);
    ctx.bezierCurveTo(14, -84, 6, -86, 0, -86);
    ctx.closePath();
    ctx.fill();
    // 内侧小叶
    ctx.beginPath();
    ctx.moveTo(4, -40);
    ctx.bezierCurveTo(22, -40, 30, -22, 18, -6);
    ctx.bezierCurveTo(10, 4, 6, 14, 4, 24);
    ctx.closePath();
    ctx.fill();
    // 下方卷须
    ctx.beginPath();
    ctx.arc(64, 30, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(40, -64);
    ctx.bezierCurveTo(70, -98, 96, -70, 82, -52);
    ctx.bezierCurveTo(78, -66, 62, -74, 48, -58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // 中轴花苞
  ctx.beginPath();
  ctx.moveTo(0, -132);
  ctx.bezierCurveTo(12, -124, 12, -110, 0, -100);
  ctx.bezierCurveTo(-12, -110, -12, -124, 0, -132);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -30, 7, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 112);
  ctx.lineTo(10, 126);
  ctx.lineTo(0, 140);
  ctx.lineTo(-10, 126);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 512px = 0.55m，半错位排布的暗绿大马士革；同时输出粗糙度（花纹略有缎面光泽） */
export function damaskTexture(): { map: THREE.Texture; roughness: THREE.Texture } {
  return memo('damask', () => {
    const S = 512;
    const { c, ctx } = makeCanvas(S, S);
    const { c: rc, ctx: rctx } = makeCanvas(S, S);
    ctx.fillStyle = PALETTE.wallGreen;
    ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = 'rgb(225,225,225)';
    rctx.fillRect(0, 0, S, S);
    // 细竖纹
    for (let x = 0; x < S; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.012)';
      ctx.fillRect(x, 0, 2, S);
    }
    const draw = (g: CanvasRenderingContext2D, fill: string) => {
      g.fillStyle = fill;
      const s = 0.95;
      damaskMotif(g, S / 2, S / 2, s);
      for (const [x, y] of [
        [0, 0],
        [S, 0],
        [0, S],
        [S, S],
      ])
        damaskMotif(g, x, y, s);
      // 间隙小菱形
      for (const [x, y] of [
        [S / 2, 0],
        [S / 2, S],
        [0, S / 2],
        [S, S / 2],
      ]) {
        g.beginPath();
        g.moveTo(x, y - 16);
        g.lineTo(x + 10, y);
        g.lineTo(x, y + 16);
        g.lineTo(x - 10, y);
        g.closePath();
        g.fill();
      }
    };
    draw(ctx, PALETTE.wallGreenLight);
    draw(rctx, 'rgb(150,150,150)');
    // 纸面颗粒
    const noise = createNoise2D(5);
    const img = ctx.getImageData(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i4 = (y * S + x) * 4;
        const n = fbm2(noise, (x / S) * 16, (y / S) * 16, 2, 16, 16);
        const k = 0.9 + 0.2 * n + (Math.random() - 0.5) * 0.05;
        img.data[i4] *= k;
        img.data[i4 + 1] *= k;
        img.data[i4 + 2] *= k;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, { aniso: true }), roughness: toTexture(rc, { srgb: false }) };
  });
}

/* ------------------------------------------------------------------ */
/* 波斯地毯                                                             */
/* ------------------------------------------------------------------ */

function rosette(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, center: string, n = 8): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = petal;
  for (let i = 0; i < n; i++) {
    ctx.rotate((Math.PI * 2) / n);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.24, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = center;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function lobedShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, a: number, b: number, p: number, lobes: number, lobeAmt: number): void {
  ctx.beginPath();
  const N = 220;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    const k = 1 + lobeAmt * Math.cos(lobes * t);
    const x = cx + a * k * Math.sign(ct) * Math.pow(Math.abs(ct), p);
    const y = cy + b * k * Math.sign(st) * Math.pow(Math.abs(st), p);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function rugTexture(): THREE.Texture {
  return memo('rug', () => {
    const W = 1536;
    const H = 1088;
    const { c, ctx } = makeCanvas(W, H);
    const C = {
      binding: '#1a1212',
      guard: '#a88d5c',
      navy: '#1a2244',
      navy2: '#263266',
      field: '#5a1414',
      fieldDark: '#3e0d0d',
      red: '#8a2219',
      gold: '#b38a44',
      ivory: '#cbb68c',
      green: '#2d4030',
    };
    const band = (inset: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(inset, inset, W - inset * 2, H - inset * 2);
    };
    band(0, C.binding);
    band(8, C.guard);
    // 外护边：红色小菱形
    ctx.fillStyle = C.red;
    for (let x = 20; x < W - 10; x += 22) {
      for (const y of [17, H - 17]) {
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.fill();
      }
    }
    for (let y = 20; y < H - 10; y += 22) {
      for (const x of [17, W - 17]) {
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.fill();
      }
    }
    band(26, C.gold);
    band(29, C.navy);
    // 主边：卷草藤 + 玫瑰花饰
    const mainIn = 29;
    const mainOut = 132;
    const mid = (mainIn + mainOut) / 2;
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 3;
    const vine = (len: number, horizontal: boolean, fixed: number) => {
      ctx.beginPath();
      for (let s = 0; s <= len; s += 4) {
        const w = Math.sin(s * 0.045) * 22;
        if (horizontal) {
          if (s === 0) ctx.moveTo(s, fixed + w);
          else ctx.lineTo(s, fixed + w);
        } else {
          if (s === 0) ctx.moveTo(fixed + w, s);
          else ctx.lineTo(fixed + w, s);
        }
      }
      ctx.stroke();
    };
    vine(W, true, mid);
    vine(W, true, H - mid);
    vine(H, false, mid);
    vine(H, false, W - mid);
    let toggle = 0;
    const step = 140;
    for (let x = mainOut + 40; x < W - mainOut - 20; x += step) {
      for (const y of [mid, H - mid]) {
        if (toggle++ % 2) rosette(ctx, x, y, 34, C.red, C.ivory, 8);
        else rosette(ctx, x, y, 28, C.ivory, C.gold, 6);
      }
    }
    for (let y = mainOut + 40; y < H - mainOut - 20; y += step) {
      for (const x of [mid, W - mid]) {
        if (toggle++ % 2) rosette(ctx, x, y, 34, C.red, C.ivory, 8);
        else rosette(ctx, x, y, 28, C.ivory, C.gold, 6);
      }
    }
    for (const [x, y] of [
      [mid, mid],
      [W - mid, mid],
      [mid, H - mid],
      [W - mid, H - mid],
    ])
      rosette(ctx, x, y, 40, C.gold, C.red, 10);
    band(mainOut, C.gold);
    band(mainOut + 3, C.ivory);
    // 内护边：互嵌三角
    ctx.fillStyle = C.red;
    const ig = mainOut + 3;
    for (let x = ig; x < W - ig; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, ig);
      ctx.lineTo(x + 8, ig + 14);
      ctx.lineTo(x + 16, ig);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, H - ig);
      ctx.lineTo(x + 8, H - ig - 14);
      ctx.lineTo(x + 16, H - ig);
      ctx.fill();
    }
    for (let y = ig; y < H - ig; y += 16) {
      ctx.beginPath();
      ctx.moveTo(ig, y);
      ctx.lineTo(ig + 14, y + 8);
      ctx.lineTo(ig, y + 16);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(W - ig, y);
      ctx.lineTo(W - ig - 14, y + 8);
      ctx.lineTo(W - ig, y + 16);
      ctx.fill();
    }
    const fieldIn = mainOut + 20;
    band(fieldIn, C.gold);
    band(fieldIn + 3, C.field);
    // 地子：满地小花格
    ctx.save();
    ctx.beginPath();
    ctx.rect(fieldIn + 3, fieldIn + 3, W - (fieldIn + 3) * 2, H - (fieldIn + 3) * 2);
    ctx.clip();
    const g = 58;
    for (let y = fieldIn; y < H; y += g) {
      for (let x = fieldIn; x < W; x += g) {
        const ox = (Math.floor((y - fieldIn) / g) % 2) * (g / 2);
        const px = x + ox;
        ctx.fillStyle = C.fieldDark;
        ctx.beginPath();
        ctx.moveTo(px, y - 16);
        ctx.lineTo(px + 16, y);
        ctx.lineTo(px, y + 16);
        ctx.lineTo(px - 16, y);
        ctx.fill();
        rosette(ctx, px, y, 9, C.gold, C.navy, 4);
        ctx.fillStyle = C.navy2;
        ctx.beginPath();
        ctx.arc(px + g / 2, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 四角拱肩
    const fx0 = fieldIn + 3;
    const fy0 = fieldIn + 3;
    const fx1 = W - fx0;
    const fy1 = H - fy0;
    for (const [x, y] of [
      [fx0, fy0],
      [fx1, fy0],
      [fx0, fy1],
      [fx1, fy1],
    ]) {
      ctx.fillStyle = C.ivory;
      lobedShape(ctx, x, y, 250, 180, 1.25, 16, 0.025);
      ctx.fill();
      ctx.fillStyle = C.navy;
      lobedShape(ctx, x, y, 240, 170, 1.25, 16, 0.025);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i / 4) * (Math.PI / 2);
        const sx = x === fx0 ? 1 : -1;
        const sy = y === fy0 ? 1 : -1;
        rosette(ctx, x + sx * Math.cos(a) * 150, y + sy * Math.sin(a) * 105, 18, C.red, C.gold, 6);
      }
    }
    ctx.restore();
    // 中央徽章
    const cx = W / 2;
    const cy = H / 2;
    ctx.fillStyle = C.ivory;
    lobedShape(ctx, cx, cy, 410, 300, 1.45, 24, 0.022);
    ctx.fill();
    ctx.fillStyle = C.navy;
    lobedShape(ctx, cx, cy, 398, 288, 1.45, 24, 0.022);
    ctx.fill();
    // 上下吊坠
    for (const s of [-1, 1]) {
      ctx.fillStyle = C.ivory;
      ctx.beginPath();
      ctx.ellipse(cx, cy + s * 330, 40, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.navy;
      ctx.beginPath();
      ctx.ellipse(cx, cy + s * 330, 34, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      rosette(ctx, cx, cy + s * 330, 22, C.red, C.gold, 8);
      ctx.fillStyle = C.ivory;
      ctx.beginPath();
      ctx.ellipse(cx + s * 445, cy, 30, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      rosette(ctx, cx + s * 445, cy, 20, C.red, C.gold, 8);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      rosette(ctx, cx + Math.cos(a) * 300, cy + Math.sin(a) * 205, i % 2 ? 16 : 20, i % 2 ? C.gold : C.red, C.ivory, 6);
    }
    ctx.fillStyle = C.red;
    lobedShape(ctx, cx, cy, 200, 150, 1.8, 8, 0.12);
    ctx.fill();
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = C.navy2;
    lobedShape(ctx, cx, cy, 110, 84, 1.3, 12, 0.08);
    ctx.fill();
    rosette(ctx, cx, cy, 58, C.ivory, C.red, 12);
    rosette(ctx, cx, cy, 24, C.gold, C.navy, 8);

    // 毛绒、磨损、行纹
    const noise = createNoise2D(41);
    const img = ctx.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      const row = y % 3 === 0 ? 0.94 : 1;
      for (let x = 0; x < W; x++) {
        const i4 = (y * W + x) * 4;
        const n = fbm2(noise, x / 90, y / 90, 3);
        const wear = 0.82 + 0.3 * n;
        const grain = 1 + (Math.random() - 0.5) * 0.16;
        const k = wear * grain * row;
        const r = img.data[i4] * k;
        const gg = img.data[i4 + 1] * k;
        const b = img.data[i4 + 2] * k;
        const l = (r + gg + b) / 3;
        img.data[i4] = lerp(l, r, 0.85);
        img.data[i4 + 1] = lerp(l, gg, 0.85);
        img.data[i4 + 2] = lerp(l, b, 0.85);
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = toTexture(c, { repeat: false, aniso: true });
    return t;
  });
}

export function fringeTexture(): THREE.Texture {
  return memo('fringe', () => {
    const W = 512;
    const H = 32;
    const { c, ctx } = makeCanvas(W, H);
    const rng = new Rng(3);
    ctx.clearRect(0, 0, W, H);
    for (let x = 1; x < W; x += 3) {
      const len = H * rng.range(0.6, 1);
      ctx.strokeStyle = `rgba(${210 + rng.int(-20, 10)},${195 + rng.int(-20, 10)},${160 + rng.int(-20, 10)},1)`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + rng.range(-2, 2), len * 0.5, x + rng.range(-3, 3), len);
      ctx.stroke();
    }
    return toTexture(c, { repeat: false });
  });
}

/* ------------------------------------------------------------------ */
/* 油画（壁炉上方）                                                     */
/* ------------------------------------------------------------------ */

function bareTree(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, len: number, angle: number, width: number, depth: number): void {
  if (depth === 0 || len < 3) return;
  const x2 = x + Math.cos(angle) * len;
  const y2 = y + Math.sin(angle) * len;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + x2) / 2 + rng.range(-4, 4), (y + y2) / 2 + rng.range(-4, 4), x2, y2);
  ctx.stroke();
  const n = depth > 4 ? 2 : rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    bareTree(ctx, rng, x2, y2, len * rng.range(0.62, 0.78), angle + rng.range(-0.65, 0.65), width * 0.66, depth - 1);
  }
}

export function paintingTexture(): THREE.Texture {
  return memo('painting', () => {
    const W = 640;
    const H = 480;
    const { c, ctx } = makeCanvas(W, H);
    const rng = new Rng(1225);
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    sky.addColorStop(0, '#253043');
    sky.addColorStop(0.45, '#5d5560');
    sky.addColorStop(0.78, '#b07a52');
    sky.addColorStop(1, '#d9a062');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const sun = ctx.createRadialGradient(W * 0.68, H * 0.56, 4, W * 0.68, H * 0.56, 200);
    sun.addColorStop(0, 'rgba(255,214,150,0.9)');
    sun.addColorStop(0.25, 'rgba(240,170,100,0.35)');
    sun.addColorStop(1, 'rgba(240,170,100,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
    // 远山
    const ridge = (base: number, amp: number, freq: number, color: string, seed: number) => {
      const n = createNoise2D(seed);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) ctx.lineTo(x, base - amp * fbm2(n, x * freq, 0.5, 3));
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };
    ridge(H * 0.6, 90, 0.012, '#4c4b58', 3);
    ridge(H * 0.66, 60, 0.018, '#7d7682', 4);
    // 远处松林
    ctx.fillStyle = '#26302e';
    for (let x = 0; x < W; x += 5) {
      const h = rng.range(12, 34);
      const by = H * 0.7 + Math.sin(x * 0.02) * 6;
      ctx.beginPath();
      ctx.moveTo(x - h * 0.28, by);
      ctx.lineTo(x, by - h);
      ctx.lineTo(x + h * 0.28, by);
      ctx.fill();
    }
    // 雪原
    const snow = ctx.createLinearGradient(0, H * 0.68, 0, H);
    snow.addColorStop(0, '#d8c6ac');
    snow.addColorStop(0.5, '#b5a693');
    snow.addColorStop(1, '#6e6672');
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.74);
    ctx.bezierCurveTo(W * 0.3, H * 0.68, W * 0.6, H * 0.8, W, H * 0.72);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.fill();
    // 小屋
    ctx.fillStyle = '#2a1e18';
    ctx.fillRect(W * 0.6, H * 0.69, 46, 26);
    ctx.beginPath();
    ctx.moveTo(W * 0.6 - 6, H * 0.69);
    ctx.lineTo(W * 0.6 + 23, H * 0.69 - 20);
    ctx.lineTo(W * 0.6 + 52, H * 0.69);
    ctx.fill();
    ctx.fillStyle = '#ffcf7a';
    ctx.fillRect(W * 0.6 + 10, H * 0.69 + 8, 8, 7);
    const glow = ctx.createRadialGradient(W * 0.6 + 14, H * 0.69 + 11, 1, W * 0.6 + 14, H * 0.69 + 11, 26);
    glow.addColorStop(0, 'rgba(255,200,110,0.6)');
    glow.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(W * 0.6 - 20, H * 0.69 - 20, 70, 60);
    // 左侧老橡树
    ctx.strokeStyle = '#1b1410';
    ctx.lineCap = 'round';
    bareTree(ctx, rng, W * 0.2, H * 0.86, 95, -Math.PI / 2 + 0.05, 16, 8);
    // 小鹿剪影
    ctx.fillStyle = '#2a201a';
    const deer = (x: number, y: number, s: number) => {
      ctx.beginPath();
      ctx.ellipse(x, y, 13 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 10 * s, y, 2 * s, 14 * s);
      ctx.fillRect(x + 8 * s, y, 2 * s, 14 * s);
      ctx.beginPath();
      ctx.moveTo(x + 10 * s, y - 2 * s);
      ctx.lineTo(x + 17 * s, y - 14 * s);
      ctx.lineTo(x + 21 * s, y - 12 * s);
      ctx.lineTo(x + 14 * s, y + 2 * s);
      ctx.fill();
    };
    deer(W * 0.42, H * 0.8, 1.1);
    deer(W * 0.47, H * 0.82, 0.8);

    // 油画笔触
    const base = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < 14000; i++) {
      const x = rng.int(0, W - 1);
      const y = rng.int(0, H - 1);
      const i4 = (y * W + x) * 4;
      const j = rng.range(-10, 10);
      ctx.fillStyle = `rgba(${base.data[i4] + j},${base.data[i4 + 1] + j},${base.data[i4 + 2] + j},0.55)`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(y < H * 0.62 ? rng.range(-0.25, 0.25) : rng.range(-0.6, 0.6));
      ctx.beginPath();
      ctx.ellipse(0, 0, rng.range(2.5, 7), rng.range(1, 2.4), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 老化清漆：暖黄 + 暗角
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#e8cf9e';
    ctx.fillRect(0, 0, W, H);
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.62);
    vig.addColorStop(0, 'rgba(255,255,255,1)');
    vig.addColorStop(1, 'rgba(90,70,50,1)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    return toTexture(c, { repeat: false });
  });
}

/* ------------------------------------------------------------------ */
/* 座钟表盘                                                             */
/* ------------------------------------------------------------------ */

export function clockDialTexture(): THREE.Texture {
  return memo('dial', () => {
    const S = 512;
    const R = 250;
    const { c, ctx } = makeCanvas(S, S);
    ctx.translate(S / 2, S / 2);
    const bg = ctx.createRadialGradient(0, -40, 20, 0, 0, R);
    bg.addColorStop(0, '#f3ead6');
    bg.addColorStop(1, '#d6c39c');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    const rng = new Rng(12);
    for (let i = 0; i < 10; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const x = rng.range(-180, 180);
      const y = rng.range(-180, 180);
      const r = rng.range(30, 90);
      g.addColorStop(0, 'rgba(120,80,30,0.07)');
      g.addColorStop(1, 'rgba(120,80,30,0)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r, r);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#2b1d12';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, R - 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, R - 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, R - 38, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      ctx.lineWidth = big ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(Math.sin(a) * (R - 24), -Math.cos(a) * (R - 24));
      ctx.lineTo(Math.sin(a) * (R - 38), -Math.cos(a) * (R - 38));
      ctx.stroke();
    }
    const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#20160e';
    ctx.font = '600 50px "Times New Roman", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    numerals.forEach((n, i) => {
      ctx.save();
      ctx.rotate((i / 12) * Math.PI * 2);
      ctx.translate(0, -(R - 80));
      ctx.scale(0.82, 1);
      ctx.fillText(n, 0, 0);
      ctx.restore();
    });
    ctx.font = 'italic 26px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#4a3420';
    ctx.fillText('Joyeux Noël', 0, 84);
    ctx.font = '15px Georgia, serif';
    ctx.fillText('— MCMXXIV —', 0, 112);
    return toTexture(c, { repeat: false });
  });
}

/* ------------------------------------------------------------------ */
/* 松枝（圣诞树 / 花环 / 窗上花环共用）                                  */
/* ------------------------------------------------------------------ */

export function sprigTexture(): THREE.Texture {
  return memo('sprig', () => {
    // 256×512：原来 128×256 的粗针叶在屏幕上是锯齿状的平板，白天一照就像剪纸。
    // 现在针叶更细更密，几种绿混在一起（深绿为主，少量偏蓝 / 偏黄绿），枝梢一截嫩绿的新芽
    const W = 256;
    const H = 512;
    const S = 2;
    const { ctx } = makeCanvas(W, H);
    const rng = new Rng(808);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const greens = ['#1f3d22', '#24472a', '#2c5230', '#1a3420', '#335a33', '#28482a', '#22403a', '#2e4c2c'];
    const tips = ['#4d7238', '#5a7e3e', '#3f6a36', '#6a8a48'];
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 3.2 * S * 0.8;
    ctx.beginPath();
    ctx.moveTo(W / 2, H - 2);
    ctx.quadraticCurveTo(W / 2 + 3 * S, H / 2, W / 2, 6 * S);
    ctx.stroke();
    for (let y = H - 6 * S; y > 8 * S; y -= 1.55 * S) {
      const t = 1 - y / H;
      const taper = 1 - t * 0.62;
      for (const side of [-1, 1]) {
        const len = 40 * S * taper * rng.range(0.78, 1.1);
        const a = rng.range(0.85, 1.2) * (1 - t * 0.25);
        const dx = side * Math.sin(a) * len;
        const dy = -Math.cos(a) * len;
        // 越靠枝梢（t 大）新芽越多
        ctx.strokeStyle = rng.pick(greens);
        ctx.lineWidth = rng.range(1.5, 2.2) * S * 0.75;
        ctx.beginPath();
        ctx.moveTo(W / 2, y);
        ctx.lineTo(W / 2 + dx, y + dy);
        ctx.stroke();
        if (rng.chance(0.4 + 0.35 * t)) {
          ctx.strokeStyle = rng.pick(tips);
          ctx.lineWidth = 1.3 * S * 0.75;
          ctx.beginPath();
          ctx.moveTo(W / 2 + dx * 0.68, y + dy * 0.68);
          ctx.lineTo(W / 2 + dx, y + dy);
          ctx.stroke();
        }
      }
      if (rng.chance(0.5)) {
        ctx.strokeStyle = rng.pick(greens);
        ctx.lineWidth = 1.6 * S * 0.75;
        const l = 18 * S * taper;
        ctx.beginPath();
        ctx.moveTo(W / 2, y);
        ctx.lineTo(W / 2 + rng.range(-6, 6) * S, y - l);
        ctx.stroke();
      }
    }
    // 枝梢最上面一小段：整簇嫩绿新芽
    for (let i = 0; i < 26; i++) {
      const y = rng.range(8 * S, 46 * S);
      const side = rng.chance(0.5) ? -1 : 1;
      const len = rng.range(10, 22) * S;
      const a = rng.range(0.6, 1.1);
      ctx.strokeStyle = rng.pick(tips);
      ctx.lineWidth = 1.3 * S * 0.75;
      ctx.beginPath();
      ctx.moveTo(W / 2, y);
      ctx.lineTo(W / 2 + side * Math.sin(a) * len, y - Math.cos(a) * len);
      ctx.stroke();
    }
    return alphaBleedTexture(ctx, W, H, [34, 64, 36]);
  });
}

/**
 * 带 alpha 的“剪影”贴图（松针、立体书剪纸等）：
 * Canvas 透明像素的 RGB 恒为 0，生成 mipmap 时黑色会渗进边缘，远看边缘发灰发脏；
 * 这里把透明像素的 RGB 填成主色（alpha 仍为 0），改用 DataTexture 上传，并开启各向异性过滤，
 * 卡片接近侧视时针叶不再被糊成一条条平板。
 */
export function alphaBleedTexture(ctx: CanvasRenderingContext2D, W: number, H: number, fill: RGB): THREE.DataTexture {
  const src = ctx.getImageData(0, 0, W, H).data;
  const data = new Uint8Array(src.length);
  // DataTexture 第 0 行 = v=0（底边），Canvas 第 0 行是顶边：逐行翻转，与 CanvasTexture 的朝向一致
  for (let y = 0; y < H; y++) {
    const rowSrc = y * W * 4;
    const rowDst = (H - 1 - y) * W * 4;
    for (let x = 0; x < W * 4; x += 4) {
      const i = rowSrc + x;
      const o = rowDst + x;
      const a = src[i + 3];
      const keep = a >= 8;
      data[o] = keep ? src[i] : fill[0];
      data[o + 1] = keep ? src[i + 1] : fill[1];
      data[o + 2] = keep ? src[i + 2] : fill[2];
      data[o + 3] = keep ? a : 0;
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = maxAnisotropy;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ */
/* 书脊遮罩：R = 烫金区域，G = 布面明暗                                  */
/* ------------------------------------------------------------------ */

export function bookSpineMask(): THREE.Texture {
  return memo('bookmask', () => {
    const W = 64;
    const H = 256;
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const noise = createNoise2D(66);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i4 = (y * W + x) * 4;
        const n = fbm2(noise, x / 6, y / 24, 2);
        const edge = 1 - Math.pow(Math.abs(x / W - 0.5) * 2, 4) * 0.35;
        img.data[i4 + 1] = (150 + 90 * n) * edge;
        let gold = 0;
        const yy = y / H;
        if ((yy > 0.07 && yy < 0.09) || (yy > 0.11 && yy < 0.12) || (yy > 0.88 && yy < 0.89) || (yy > 0.91 && yy < 0.93)) gold = 1;
        if (yy > 0.24 && yy < 0.36 && x > 10 && x < W - 10) {
          img.data[i4 + 1] *= 0.55;
          if (yy > 0.27 && yy < 0.33 && x > 16 && x < W - 16 && (y % 5 < 2 || x % 7 < 3)) gold = 0.85;
        }
        img.data[i4] = gold * 255;
        img.data[i4 + 2] = 0;
        img.data[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c, { srgb: false, repeat: false });
  });
}

/* ------------------------------------------------------------------ */
/* 木柴树皮 + 余烬裂纹（自发光）                                          */
/* ------------------------------------------------------------------ */

export function barkTextures(): { map: THREE.Texture; emissive: THREE.Texture; endGrain: THREE.Texture } {
  return memo('bark', () => {
    const S = 256;
    const { c, ctx } = makeCanvas(S, S);
    const { c: ec, ctx: ectx } = makeCanvas(S, S);
    const img = ctx.createImageData(S, S);
    const eimg = ectx.createImageData(S, S);
    const noise = createNoise2D(71);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i4 = (y * S + x) * 4;
        const u = x / S;
        const v = y / S;
        const furrow = Math.abs(Math.sin((u * 14 + fbm2(noise, u * 4, v * 2, 3, 4, 2) * 1.8) * Math.PI));
        const crack = Math.pow(1 - furrow, 6);
        const base = 0.35 + 0.65 * furrow;
        const n = fbm2(noise, u * 16, v * 6, 2, 16, 6);
        const k = base * (0.7 + 0.5 * n);
        img.data[i4] = 52 * k + 8;
        img.data[i4 + 1] = 36 * k + 5;
        img.data[i4 + 2] = 24 * k + 3;
        img.data[i4 + 3] = 255;
        // 裂纹里的余烬：只有部分裂纹发光
        const glowMask = smoothstep(0.55, 0.8, fbm2(noise, u * 3 + 7, v * 3 + 3, 3, 3, 3));
        const e = crack * glowMask * 255;
        eimg.data[i4] = e;
        eimg.data[i4 + 1] = e * 0.42;
        eimg.data[i4 + 2] = e * 0.12;
        eimg.data[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    ectx.putImageData(eimg, 0, 0);
    const { c: gc, ctx: gctx } = makeCanvas(128, 128);
    for (let r = 64; r > 0; r -= 3) {
      const k = 0.5 + 0.5 * Math.sin(r * 0.9);
      gctx.fillStyle = `rgb(${90 + 40 * k},${60 + 26 * k},${36 + 14 * k})`;
      gctx.beginPath();
      gctx.arc(64, 64, r, 0, Math.PI * 2);
      gctx.fill();
    }
    gctx.strokeStyle = '#1a0e08';
    gctx.lineWidth = 10;
    gctx.beginPath();
    gctx.arc(64, 64, 60, 0, Math.PI * 2);
    gctx.stroke();
    return { map: toTexture(c), emissive: toTexture(ec), endGrain: toTexture(gc, { repeat: false }) };
  });
}

/* ------------------------------------------------------------------ */
/* 礼物包装纸                                                           */
/* ------------------------------------------------------------------ */

export function wrappingTexture(kind: 'tartan' | 'tartanGreen' | 'dots' | 'stripes' | 'stars'): THREE.Texture {
  return memo(`wrap-${kind}`, () => {
    const S = 256;
    const { c, ctx } = makeCanvas(S, S);
    if (kind === 'tartan' || kind === 'tartanGreen') {
      // 复古格纹：酒红底墨绿宽格 / 墨绿底酒红宽格，都有黑色暗格和细金线
      const green = kind === 'tartanGreen';
      ctx.fillStyle = green ? '#173322' : '#6a1217';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = green ? 'rgba(96,16,22,0.6)' : 'rgba(18,40,26,0.72)';
      for (const o of [0, 128]) {
        ctx.fillRect(o, 0, 56, S);
        ctx.fillRect(0, o, S, 56);
      }
      ctx.fillStyle = 'rgba(10,10,14,0.5)';
      for (const o of [20, 148]) {
        ctx.fillRect(o, 0, 14, S);
        ctx.fillRect(0, o, S, 14);
      }
      ctx.fillStyle = 'rgba(214,170,80,0.8)';
      for (const o of [92, 220]) {
        ctx.fillRect(o, 0, 3, S);
        ctx.fillRect(0, o, S, 3);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      for (let i = -S; i < S; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + S, S);
        ctx.stroke();
      }
    } else if (kind === 'dots') {
      ctx.fillStyle = '#183524';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#c9a050';
      for (let y = 0; y < S; y += 32) {
        for (let x = 0; x < S; x += 32) {
          const ox = (y / 32) % 2 ? 16 : 0;
          ctx.beginPath();
          ctx.arc(x + ox, y, 4, 0, Math.PI * 2);
          ctx.fill();
          if (x + ox === 0) {
            ctx.beginPath();
            ctx.arc(S, y, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    } else if (kind === 'stripes') {
      ctx.fillStyle = '#d8c9a8';
      ctx.fillRect(0, 0, S, S);
      for (let x = 0; x < S; x += 32) {
        ctx.fillStyle = '#8a1a1c';
        ctx.fillRect(x + 4, 0, 10, S);
        ctx.fillStyle = '#b38a44';
        ctx.fillRect(x + 20, 0, 2, S);
      }
    } else {
      ctx.fillStyle = '#5a0f16';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#d4af5f';
      const rng = new Rng(4);
      for (let i = 0; i < 18; i++) {
        const x = rng.range(10, S - 10);
        const y = rng.range(10, S - 10);
        const r = rng.range(5, 10);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = k % 2 ? r * 0.42 : r;
          ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.fill();
      }
    }
    return toTexture(c);
  });
}

/* ------------------------------------------------------------------ */
/* 通用：径向渐变（接触阴影 / 光晕）                                     */
/* ------------------------------------------------------------------ */

export function radialTexture(): THREE.Texture {
  return memo('radial', () => {
    const S = 128;
    const { c, ctx } = makeCanvas(S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toTexture(c, { repeat: false, srgb: false });
  });
}

/* ------------------------------------------------------------------ */
/* 古董金雕花画框                                                       */
/* ------------------------------------------------------------------ */

export interface GiltBand {
  /** 截面弧长坐标范围（0 = 画框内沿，1 = 外沿） */
  v0: number;
  v1: number;
  kind: 'pearl' | 'recess' | 'acanthus' | 'beadReel' | 'flute';
}

/**
 * 雕花线脚贴图：先画高度图（凹凸贴图），再由高度推出“做旧金箔”颜色——
 * 凸起处是磨亮的金，缝隙里露出暗红棕的底漆（bole）和积灰。u 方向一个周期无缝平铺。
 */
export function carvedGiltTextures(bands: GiltBand[]): { map: THREE.Texture; bump: THREE.Texture } {
  return memo(`gilt-${bands.map((b) => `${b.kind}${b.v0.toFixed(3)}`).join()}`, () => {
    const S = 256;
    const H = 256;
    const { c: bc, ctx } = makeCanvas(S, H);
    ctx.fillStyle = 'rgb(150,150,150)';
    ctx.fillRect(0, 0, S, H);
    const radial = (x: number, y: number, rx: number, ry: number, hi: number, lo: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(-0.25, -0.25, 0, 0, 0, 1);
      g.addColorStop(0, `rgb(${hi},${hi},${hi})`);
      g.addColorStop(1, `rgb(${lo},${lo},${lo})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    // 在 u 方向无缝：靠边的图形左右各补画一份
    const wrapX = (draw: (ox: number) => void) => {
      for (const ox of [-S, 0, S]) draw(ox);
    };

    for (const b of bands) {
      const y0 = (1 - b.v1) * H;
      const y1 = (1 - b.v0) * H;
      const bh = Math.max(2, y1 - y0);
      const ym = (y0 + y1) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, S, bh);
      ctx.clip();
      if (b.kind === 'recess') {
        ctx.fillStyle = 'rgb(70,70,70)';
        ctx.fillRect(0, y0, S, bh);
      } else if (b.kind === 'pearl') {
        ctx.fillStyle = 'rgb(60,60,60)';
        ctx.fillRect(0, y0, S, bh);
        const n = Math.max(4, Math.round(S / (bh * 0.95)));
        for (let i = 0; i < n; i++) wrapX((ox) => radial(ox + ((i + 0.5) * S) / n, ym, bh * 0.44, bh * 0.44, 255, 110));
      } else if (b.kind === 'beadReel') {
        ctx.fillStyle = 'rgb(60,60,60)';
        ctx.fillRect(0, y0, S, bh);
        const n = Math.max(2, Math.round(S / (bh * 2.2)));
        const step = S / n;
        for (let i = 0; i < n; i++) {
          const x = i * step;
          wrapX((ox) => {
            radial(ox + x + step * 0.5, ym, step * 0.3, bh * 0.42, 255, 120);
            radial(ox + x + step * 0.06, ym, step * 0.05, bh * 0.3, 230, 110);
            radial(ox + x + step * 0.94, ym, step * 0.05, bh * 0.3, 230, 110);
          });
        }
      } else if (b.kind === 'flute') {
        const n = 32;
        for (let i = 0; i < n; i++) {
          const x = (i * S) / n;
          const g = ctx.createLinearGradient(x, 0, x + S / n, 0);
          g.addColorStop(0, 'rgb(110,110,110)');
          g.addColorStop(0.5, 'rgb(190,190,190)');
          g.addColorStop(1, 'rgb(110,110,110)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y0, S / n + 1, bh);
        }
      } else {
        // 卷叶（acanthus）：每个周期一大一小两片，叶缘分裂成若干小裂片，中脉 + 侧脉凸起
        ctx.fillStyle = 'rgb(105,105,105)';
        ctx.fillRect(0, y0, S, bh);
        const leaf = (cx: number, len: number, half: number) => {
          wrapX((ox) => {
            const x0 = ox + cx - len / 2;
            ctx.beginPath();
            const N = 48;
            for (let i = 0; i <= N; i++) {
              const t = i / N;
              const w = half * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.7) * (0.72 + 0.28 * Math.abs(Math.cos(t * Math.PI * 5)));
              ctx.lineTo(x0 + t * len, ym - w);
            }
            for (let i = N; i >= 0; i--) {
              const t = i / N;
              const w = half * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.7) * (0.72 + 0.28 * Math.abs(Math.cos(t * Math.PI * 5 + 0.6)));
              ctx.lineTo(x0 + t * len, ym + w);
            }
            ctx.closePath();
            const g = ctx.createLinearGradient(0, ym - half, 0, ym + half);
            g.addColorStop(0, 'rgb(135,135,135)');
            g.addColorStop(0.4, 'rgb(225,225,225)');
            g.addColorStop(0.6, 'rgb(210,210,210)');
            g.addColorStop(1, 'rgb(120,120,120)');
            ctx.fillStyle = g;
            ctx.fill();
            // 叶脉
            ctx.strokeStyle = 'rgb(255,255,255)';
            ctx.lineWidth = Math.max(1, half * 0.12);
            ctx.beginPath();
            ctx.moveTo(x0 + len * 0.04, ym);
            ctx.quadraticCurveTo(x0 + len * 0.5, ym - half * 0.12, x0 + len * 0.95, ym);
            ctx.stroke();
            ctx.strokeStyle = 'rgb(95,95,95)';
            ctx.lineWidth = Math.max(1, half * 0.07);
            for (let k = 1; k < 5; k++) {
              const t = k / 5;
              for (const s of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(x0 + len * t, ym + s * half * 0.08);
                ctx.lineTo(x0 + len * (t + 0.09), ym + s * half * 0.62);
                ctx.stroke();
              }
            }
          });
        };
        // 三片一组、前后叠压（像连续翻卷的叶带，而不是一颗颗分开的圆点）
        for (let k = 0; k < 3; k++) leaf((k + 0.5) * (S / 3), S * 0.52, bh * (k === 1 ? 0.47 : 0.42));
      }
      ctx.restore();
    }

    // 颜色：由高度推出做旧金箔（凸起亮金，缝隙暗红棕底漆），叠一点磨损斑驳
    const { c, ctx: cctx } = makeCanvas(S, H);
    const hgt = ctx.getImageData(0, 0, S, H).data;
    const out = cctx.createImageData(S, H);
    const noise = createNoise2D(77);
    const bole: RGB = [92, 52, 34];
    const gilt: RGB = [255, 244, 222];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        const h = hgt[i] / 255;
        const wear = 0.85 + 0.15 * fbm2(noise, x / 32, y / 32, 3, S / 32, H / 32);
        const k = (0.18 + 0.82 * smoothstep(0.2, 0.75, h)) * wear;
        const col = mix3(bole, gilt, k);
        out.data[i] = col[0];
        out.data[i + 1] = col[1];
        out.data[i + 2] = col[2];
        out.data[i + 3] = 255;
      }
    }
    cctx.putImageData(out, 0, 0);
    const map = toTexture(c, { aniso: true });
    map.wrapT = THREE.ClampToEdgeWrapping;
    const bump = toTexture(bc, { srgb: false, aniso: true });
    bump.wrapT = THREE.ClampToEdgeWrapping;
    return { map, bump };
  });
}

/** 柔边矩形（贴在物体背后的假投影）：中心实、四边高斯式淡出 */
export function softRectTexture(): THREE.Texture {
  return memo('soft-rect', () => {
    const W = 64;
    const H = 64;
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = Math.abs((x + 0.5) / W - 0.5) * 2;
        const dy = Math.abs((y + 0.5) / H - 0.5) * 2;
        const a = (1 - smoothstep(0.45, 1, dx)) * (1 - smoothstep(0.4, 1, dy));
        const i = (y * W + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c, { repeat: false, srgb: false });
  });
}

/**
 * 窗玻璃霜花遮罩（静态，启动时烘焙一次，避免每帧在着色器里算 10 个八度噪声）。
 * 贴图覆盖整块玻璃的外接矩形：u 0→1 = 左→右，v 0→1 = 窗台→拱顶。
 */
export function frostTexture(widthM: number, heightM: number): THREE.Texture {
  return memo(`frost-${widthM}-${heightM}`, () => {
    const W = 192;
    const H = Math.round((W * heightM) / widthM);
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const noise = createNoise2D(1224);
    for (let y = 0; y < H; y++) {
      const fromBottom = (1 - y / H) * heightM;
      for (let x = 0; x < W; x++) {
        const xm = (x / W) * widthM;
        const fromSide = widthM / 2 - Math.abs(xm - widthM / 2);
        const n = fbm2(noise, xm * 14, fromBottom * 14, 5);
        const n2 = fbm2(noise, xm * 55 + 31, fromBottom * 55 + 17, 4);
        let f = smoothstep(0.32, 0, fromBottom + (n - 0.5) * 0.22) * 0.8;
        f += smoothstep(0.14, 0, fromSide + (n - 0.5) * 0.12) * 0.45;
        f = clamp01(f * (0.6 + 0.6 * n2));
        const i4 = (y * W + x) * 4;
        img.data[i4] = img.data[i4 + 1] = img.data[i4 + 2] = f * 255;
        img.data[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = toTexture(c, { srgb: false, repeat: false });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}
