/**
 * 毛绒和针织贴图，供猫咪、毛绒玩具和圣诞袜使用。
 * 毛的“绒感”由 scene/fur.ts 的壳层绒毛负责，这里只管颜色分布与针织凹凸。
 */
import * as THREE from 'three';
import { createNoise2D, fbm2, smoothstep as sstep } from '../utils/random';
import { makeCanvas, memo, toTexture } from './procedural';


/* ------------------------------------------------------------------ */
/* 猫咪的毛色                                                           */
/* ------------------------------------------------------------------ */

export type CatCoat = 'ginger' | 'black' | 'tabby';

/**
 * 猫身体（扫掠面）：u 沿脊柱从脖子到臀部，v 绕截面一圈（v=0 外侧、0.25 背脊、0.5 内侧、0.75 肚皮）。
 * 背上是横跨脊背的虎斑环纹（越往两侧越淡），肚皮与内侧奶油色。
 */
export function catBodyTexture(tabby = false): THREE.Texture {
  return memo(tabby ? 'cat-body-tabby' : 'cat-body', () => {
    const W = 512;
    const H = 256;
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const noise = createNoise2D(77);
    const [red, green, blue] = tabby ? [232, 229, 213] : [206, 120, 50];
    const [stripeRed, stripeGreen, stripeBlue] = tabby ? [207, 207, 194] : [60, 44, 20];
    const [bellyRed, bellyGreen, bellyBlue] = tabby ? [218, 213, 194] : [238, 216, 184];
    for (let y = 0; y < H; y++) {
      const v = 1 - y / H;
      const top = Math.sin(v * Math.PI * 2); // 1 = 背脊，-1 = 肚皮
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const n = fbm2(noise, u * 6, v * 6, 4, 6, 6);
        const fine = fbm2(noise, u * 64, v * 32, 2, 64, 32);
        const band = Math.sin(u * Math.PI * 2 * (tabby ? 7 : 9) + n * 4 + Math.abs(top) * 0.8);
        const stripe = tabby
          ? sstep(-0.77, -0.47, band) * sstep(-0.91, -0.38, top)
          : sstep(0.25, 0.85, band) * sstep(-0.15, 0.55, top);
        const belly = tabby ? sstep(-0.69, -0.96, top) : sstep(-0.25, -0.65, top);
        let r = red - 28 * n - stripe * stripeRed;
        let g = green - 24 * n - stripe * stripeGreen;
        let b = blue - 14 * n - stripe * stripeBlue;
        r += (bellyRed - r) * belly;
        g += (bellyGreen - g) * belly;
        b += (bellyBlue - b) * belly;
        const k = 0.88 + 0.24 * fine;
        const i = (y * W + x) * 4;
        img.data[i] = Math.min(255, r * k);
        img.data[i + 1] = Math.min(255, g * k);
        img.data[i + 2] = Math.min(255, b * k);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // 后腿使用右上角的条纹区域，前爪使用浅色腹部区域。
    return toTexture(c);
  });
}

/**
 * 猫头（SphereGeometry 的 UV）：u 绕一圈，脸朝 +z 在 u = 0.25；v = 1 在头顶。
 * 黑猫用深色细绒底色，虎斑花色沿用相同的闭眼和口鼻细节。
 */
export function catHeadTexture(coat: CatCoat): THREE.Texture {
  return memo(`cat-head-${coat}`, () => {
    const W = 512;
    const H = 256;
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const noise = createNoise2D(91);
    const fx = W * 0.25;
    const blackCoat = coat === 'black';
    const tabby = coat === 'tabby';
    const [red, green, blue] = tabby ? [223, 219, 202] : [208, 124, 54];
    const [stripeRed, stripeGreen, stripeBlue] = tabby ? [197, 196, 183] : [55, 40, 18];
    const [muzzleRed, muzzleGreen, muzzleBlue] = tabby ? [220, 214, 197] : [240, 222, 192];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let dx = (x - fx) / W;
        if (dx > 0.5) dx -= 1;
        if (dx < -0.5) dx += 1;
        const dy = y / H; // 0 = 头顶，1 = 下巴底
        const n = fbm2(noise, x / 40, y / 40, 3, W / 40, H / 40);
        const i = (y * W + x) * 4;
        img.data[i + 3] = 255;
        if (blackCoat) {
          const shade = 7 * n;
          img.data[i] = 51 - shade;
          img.data[i + 1] = 48 - shade;
          img.data[i + 2] = 55 - shade;
          continue;
        }
        let r = red - 26 * n;
        let g = green - 22 * n;
        let b = blue - 12 * n;
        // 奶油色口鼻 / 下巴 / 脸颊下半
        const muzzle = sstep(0.11, 0.06, Math.hypot(dx * 1.1, (dy - 0.66) * 0.9)) + sstep(0.62, 0.8, dy) * sstep(0.16, 0.08, Math.abs(dx));
        const m = Math.min(1, muzzle);
        r += (muzzleRed - r) * m;
        g += (muzzleGreen - g) * m;
        b += (muzzleBlue - b) * m;
        // 额头 M 纹与头顶条纹
        const stripes = sstep(0.55, 0.9, Math.sin(dx * 95)) * sstep(0.1, 0.22, dy) * sstep(0.46, 0.3, dy) * sstep(0.12, 0.03, Math.abs(dx));
        const crown = tabby ? sstep(-0.7, -0.4, Math.sin(dx * 95 + dy * 4)) * sstep(0.67, 0.43, dy) : 0;
        // 两颊横纹
        const cheek = sstep(tabby ? -0.6 : 0.6, tabby ? -0.22 : 0.92, Math.sin(dy * 70)) * sstep(0.45, 0.5, dy) * sstep(0.62, 0.55, dy) * sstep(0.07, 0.11, Math.abs(dx)) * sstep(0.2, 0.15, Math.abs(dx));
        const s = Math.max(stripes, crown, cheek) * (1 - m);
        r -= s * stripeRed;
        g -= s * stripeGreen;
        b -= s * stripeBlue;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
      }
    }
    ctx.putImageData(img, 0, 0);
    // 闭着的眼睛：两道向下弯的深色弧，外眼角上挑
    ctx.strokeStyle = blackCoat ? '#242026' : 'rgba(40,20,10,0.95)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(fx + s * W * 0.022, H * 0.5);
      ctx.quadraticCurveTo(fx + s * W * 0.05, H * 0.535, fx + s * W * 0.078, H * 0.49);
      ctx.stroke();
    }
    // 鼻头与人中
    ctx.fillStyle = blackCoat ? '#67515b' : '#c9837a';
    ctx.beginPath();
    ctx.moveTo(fx - W * 0.014, H * 0.575);
    ctx.lineTo(fx + W * 0.014, H * 0.575);
    ctx.lineTo(fx, H * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = blackCoat ? '#252128' : 'rgba(90,50,40,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx, H * 0.6);
    ctx.lineTo(fx, H * 0.625);
    ctx.quadraticCurveTo(fx - W * 0.01, H * 0.64, fx - W * 0.02, H * 0.632);
    ctx.moveTo(fx, H * 0.625);
    ctx.quadraticCurveTo(fx + W * 0.01, H * 0.64, fx + W * 0.02, H * 0.632);
    ctx.stroke();
    return toTexture(c);
  });
}

/** 猫尾巴：u 沿尾巴，一圈圈深色环纹，尾尖更深 */
export function catTailTexture(tabby = false): THREE.Texture {
  return memo(tabby ? 'cat-tail-tabby' : 'cat-tail', () => {
    const W = 256;
    const H = 32;
    const { c, ctx } = makeCanvas(W, H);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, tabby ? '#e4dfc8' : '#cc7c3c');
    g.addColorStop(1, tabby ? '#cdc7b4' : '#9a5424');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = tabby ? '#211c19' : 'rgba(110,52,20,0.7)';
    for (let i = 0; i < 7; i++) {
      ctx.fillRect((tabby ? 7 : 22) + i * 33, 0, tabby ? 25 : 12 + i * 1.5, H);
    }
    ctx.fillStyle = tabby ? '#211c19' : 'rgba(80,36,14,0.85)';
    ctx.fillRect(W - 20, 0, 20, H);
    return toTexture(c, { repeat: false });
  });
}

/* ------------------------------------------------------------------ */
/* 毛绒玩具：细微色差（乘在毛色上），让绒面不是一块平涂                    */
/* ------------------------------------------------------------------ */

export function plushTintTexture(): THREE.Texture {
  return memo('plush-tint', () => {
    const S = 128;
    const { c, ctx } = makeCanvas(S, S);
    const img = ctx.createImageData(S, S);
    const noise = createNoise2D(5);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = fbm2(noise, x / 16, y / 16, 3, S / 16, S / 16);
        const v = Math.round(225 + 30 * n);
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c);
  });
}

/* ------------------------------------------------------------------ */
/* 圣诞袜针织                                                           */
/* ------------------------------------------------------------------ */

/**
 * 针织袜身：u 绕袜筒一圈，v 沿袜子从袜口（v=1）到脚尖（v=0）。
 * 满铺 V 形针脚；袜口下方一条费尔岛花带（白色雪花 + 锯齿），脚跟、脚尖换成对比色。
 * 返回颜色贴图与针脚凹凸贴图。
 */
export function knitTextures(base: string, accent: string, key: string): { map: THREE.Texture; bump: THREE.Texture } {
  return memo(`knit-${key}`, () => {
    const W = 256;
    const H = 512;
    const { c, ctx } = makeCanvas(W, H);
    const { c: bc, ctx: bctx } = makeCanvas(W, H);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    bctx.fillStyle = 'rgb(90,90,90)';
    bctx.fillRect(0, 0, W, H);
    const cols = 32;
    const rows = 80;
    const cw = W / cols;
    const rh = H / rows;
    // 色块：袜口下的花带（v 0.72–0.86）、脚跟与脚尖（v < 0.16）
    const colorAt = (col: number, row: number): string => {
      const v = 1 - (row + 0.5) / rows;
      if (v < 0.14) return accent;
      if (v > 0.72 && v < 0.86) {
        const localRow = Math.round((0.86 - v) * rows);
        // 上下两条锯齿 + 中间一排小雪花
        if (localRow === 0 || localRow === 10) return accent;
        if (localRow === 1 || localRow === 9) return (col + (localRow === 1 ? 0 : 1)) % 2 ? '#efe6d6' : accent;
        const m = col % 8;
        const k = localRow - 5;
        const flake = (m === 4 && Math.abs(k) <= 3) || (Math.abs(k) === 0 && Math.abs(m - 4) <= 3) || (Math.abs(m - 4) === Math.abs(k) && Math.abs(k) <= 2);
        return flake ? '#efe6d6' : accent;
      }
      return base;
    };
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = row * rh;
        const color = colorAt(col, row);
        // 一个针脚 = 左右两片斜叶组成的 V
        for (const [g, isBump] of [
          [ctx, false],
          [bctx, true],
        ] as const) {
          for (const s of [-1, 1]) {
            const grd = g.createLinearGradient(x + cw / 2, y, x + cw / 2 + s * cw * 0.5, y + rh);
            if (isBump) {
              grd.addColorStop(0, 'rgb(230,230,230)');
              grd.addColorStop(1, 'rgb(120,120,120)');
            } else {
              grd.addColorStop(0, color);
              grd.addColorStop(1, color);
            }
            g.fillStyle = grd;
            g.beginPath();
            g.moveTo(x + cw / 2, y + rh * 0.95);
            g.quadraticCurveTo(x + cw / 2 + s * cw * 0.55, y + rh * 0.55, x + cw / 2 + s * cw * 0.42, y - rh * 0.1);
            g.quadraticCurveTo(x + cw / 2 + s * cw * 0.1, y + rh * 0.2, x + cw / 2, y + rh * 0.95);
            g.fill();
          }
        }
        // 针脚间的阴影缝
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x + cw / 2 - 0.6, y, 1.2, rh);
      }
    }
    const map = toTexture(c, { aniso: true });
    const bump = toTexture(bc, { srgb: false, aniso: true });
    return { map, bump };
  });
}

/* ------------------------------------------------------------------ */
/* 柳条编织（柴火筐）                                                    */
/* ------------------------------------------------------------------ */


