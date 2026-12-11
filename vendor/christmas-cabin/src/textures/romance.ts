/**
 * 浪漫彩蛋用的 Canvas 贴图：拍立得正/背面、占位照片、立体绘本封面/文字页/场景页/弹出剪纸层。
 * 手写字体用 Windows 自带的楷体 / Segoe Script（离线、无需下载字体）。
 */
import * as THREE from 'three';
import { settings } from '../app/settings';
import { PERSONAL, signatureLine, type PhotoEntry, type StoryPage } from '../config/personal';
import { Rng } from '../utils/random';
import { HAND } from '../app/i18n';
import { alphaBleedTexture, makeCanvas, toTexture } from './procedural';

/** 手写体（按场景文字语言：中文楷体 / 英文 Segoe Print，唯一来源在 app/i18n.ts） */
export const HAND_CN = HAND;
export const HAND_EN = '"Segoe Script", "Brush Script MT", "KaiTi", cursive';
const SERIF = 'Georgia, "Times New Roman", "KaiTi", serif';

type Ctx = CanvasRenderingContext2D;

const NO_LINE_START = '，。！？、；：”’）》,.!?;:)';

/** 一段文字切成可换行的小块：汉字（及全角标点）一个字一块，英文一个单词连同后面的空格一块 */
const TOKEN = /[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+\s*|\s+/g;

/**
 * 换行：中文逐字、英文按单词（单词不会从中间断开，除非一个词比一整行还长），遇到 \n 强制换行；
 * 标点不放在行首；行尾空格不算宽度
 */
export function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const tok of para.match(TOKEN) ?? []) {
      const test = line + tok;
      if (ctx.measureText(test.trimEnd()).width <= maxWidth || !line.trim() || NO_LINE_START.includes(tok[0])) {
        line = test;
        continue;
      }
      lines.push(line.trimEnd());
      line = tok.trimStart();
      // 单个英文单词比一整行还长：只能逐字拆开
      while (ctx.measureText(line.trimEnd()).width > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export function paper(ctx: Ctx, w: number, h: number, base: string, seed: number, speck = 0.05): void {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const rng = new Rng(seed);
  for (let i = 0; i < (w * h) / 60; i++) {
    ctx.fillStyle = rng.chance(0.5) ? `rgba(120,90,50,${speck * rng.float()})` : `rgba(255,255,240,${speck * rng.float()})`;
    ctx.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 2.5), rng.range(1, 2.5));
  }
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(90,60,30,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function heartPath(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y - s * 0.05, x - s * 0.5, y + s * 0.28);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.55, x - s * 0.12, y + s * 0.72, x, y + s * 0.9);
  ctx.bezierCurveTo(x + s * 0.12, y + s * 0.72, x + s * 0.5, y + s * 0.55, x + s * 0.5, y + s * 0.28);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.05, x, y, x, y + s * 0.3);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* 占位照片（没有放真实照片时显示，暖色胶片风格的小画）                     */
/* ------------------------------------------------------------------ */

function bokeh(ctx: Ctx, rng: Rng, s: number, n: number, colors: string[], rMin: number, rMax: number, alpha: number, yMax = 1): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const x = rng.range(0, s);
    const y = rng.range(0, s * yMax);
    const r = rng.range(rMin, rMax);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = rng.pick(colors);
    const a = alpha * rng.range(0.4, 1);
    g.addColorStop(0, `rgba(${c},${a})`);
    g.addColorStop(0.75, `rgba(${c},${a * 0.7})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function snowfall(ctx: Ctx, rng: Rng, s: number, n: number): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.35, 0.9)})`;
    ctx.beginPath();
    ctx.arc(rng.range(0, s), rng.range(0, s), rng.range(0.8, 2.6), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 两个人牵手的剪影 */
function couple(ctx: Ctx, x: number, ground: number, h: number, colorA: string, colorB: string): void {
  const person = (px: number, ph: number, color: string, skirt: boolean) => {
    const r = ph * 0.11;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, ground - ph + r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    const top = ground - ph + r * 2.1;
    const sw = ph * 0.15;
    ctx.moveTo(px - sw, top + r * 0.3);
    ctx.quadraticCurveTo(px, top - r * 0.2, px + sw, top + r * 0.3);
    ctx.lineTo(px + (skirt ? sw * 1.5 : sw * 0.9), ground - ph * 0.3);
    ctx.lineTo(px + sw * 0.55, ground);
    ctx.lineTo(px - sw * 0.55, ground);
    ctx.lineTo(px - (skirt ? sw * 1.5 : sw * 0.9), ground - ph * 0.3);
    ctx.closePath();
    ctx.fill();
  };
  person(x - h * 0.17, h, colorA, false);
  person(x + h * 0.17, h * 0.9, colorB, true);
  ctx.strokeStyle = colorA;
  ctx.lineWidth = h * 0.05;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - h * 0.08, ground - h * 0.55);
  ctx.quadraticCurveTo(x, ground - h * 0.45, x + h * 0.08, ground - h * 0.52);
  ctx.stroke();
}

function filmGrade(ctx: Ctx, s: number, rng: Rng): void {
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(255,170,90,0.35)';
  ctx.fillRect(0, 0, s, s);
  ctx.globalCompositeOperation = 'source-over';
  // 漏光
  const lx = rng.chance(0.5) ? 0 : s;
  const leak = ctx.createRadialGradient(lx, 0, 0, lx, 0, s * 0.7);
  leak.addColorStop(0, 'rgba(255,150,80,0.32)');
  leak.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = leak;
  ctx.fillRect(0, 0, s, s);
  const v = ctx.createRadialGradient(s / 2, s / 2, s * 0.32, s / 2, s / 2, s * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(20,8,0,0.5)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < s * 6; i++) {
    ctx.fillStyle = `rgba(255,240,220,${rng.range(0, 0.06)})`;
    ctx.fillRect(rng.range(0, s), rng.range(0, s), 1.4, 1.4);
  }
  ctx.restore();
}

export function drawPlaceholderPhoto(ctx: Ctx, s: number, index: number): void {
  const rng = new Rng(9000 + index * 77);
  const sky = (stops: [number, string][]) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  };
  switch (index % 6) {
    case 0: {
      // 第一次见面：街角的暖灯与雪
      sky([[0, '#0c1630'], [0.6, '#2a3966'], [1, '#4a4a6a']]);
      bokeh(ctx, rng, s, 26, ['255,190,110', '255,150,80', '255,220,160'], 10, 34, 0.45, 0.7);
      ctx.fillStyle = '#121725';
      for (let i = 0; i < 6; i++) {
        const x = i * s * 0.18 - 10;
        const h = rng.range(0.25, 0.45) * s;
        ctx.fillRect(x, s - h, s * 0.17, h);
        ctx.beginPath();
        ctx.moveTo(x - 6, s - h);
        ctx.lineTo(x + s * 0.085, s - h - s * 0.08);
        ctx.lineTo(x + s * 0.17 + 6, s - h);
        ctx.fill();
        ctx.fillStyle = '#ffc56a';
        for (let k = 0; k < 4; k++) if (rng.chance(0.6)) ctx.fillRect(x + 12 + (k % 2) * 34, s - h + 20 + Math.floor(k / 2) * 40, 16, 20);
        ctx.fillStyle = '#121725';
      }
      ctx.fillStyle = '#dfe5f0';
      ctx.fillRect(0, s * 0.9, s, s * 0.1);
      couple(ctx, s * 0.5, s * 0.92, s * 0.36, '#1a1410', '#3a1418');
      snowfall(ctx, rng, s, 160);
      break;
    }
    case 1: {
      // 第一场雪：雪夜里的暖色光斑，中间一颗心
      sky([[0, '#1a0e08'], [1, '#2a160c']]);
      bokeh(ctx, rng, s, 40, ['255,180,90', '255,140,60', '255,210,150', '200,60,50', '120,170,90'], 14, 52, 0.4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 46; i++) {
        const t = (i / 46) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const x = s / 2 + hx * s * 0.017;
        const y = s * 0.47 - hy * s * 0.017;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
        g.addColorStop(0, 'rgba(255,235,190,0.95)');
        g.addColorStop(1, 'rgba(255,170,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      snowfall(ctx, rng, s, 120);
      break;
    }
    case 2: {
      // 海边的风：黄昏的海与两个人
      sky([[0, '#4a3a70'], [0.45, '#e0607e'], [0.62, '#f6a35c'], [0.63, '#2b2f55'], [1, '#1a1d3a']]);
      ctx.fillStyle = 'rgba(255,220,160,0.95)';
      ctx.beginPath();
      ctx.arc(s * 0.62, s * 0.58, s * 0.08, Math.PI, 0);
      ctx.fill();
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(255,200,140,${rng.range(0.15, 0.5)})`;
        const y = s * 0.64 + i * s * 0.011;
        const w = rng.range(0.04, 0.16) * s * (1 - i / 40);
        ctx.fillRect(s * 0.62 - w / 2 + rng.range(-8, 8), y, w, 2);
      }
      ctx.fillStyle = '#d9b48a';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.86);
      ctx.quadraticCurveTo(s * 0.5, s * 0.8, s, s * 0.88);
      ctx.lineTo(s, s);
      ctx.lineTo(0, s);
      ctx.fill();
      couple(ctx, s * 0.32, s * 0.86, s * 0.3, '#1d1520', '#2a1620');
      break;
    }
    case 3: {
      // 你做的第一顿饭：两杯热可可
      sky([[0, '#2a170c'], [1, '#4a2a16']]);
      bokeh(ctx, rng, s, 18, ['255,190,110', '255,160,80'], 10, 26, 0.5, 0.35);
      ctx.fillStyle = '#5a341c';
      ctx.fillRect(0, s * 0.55, s, s * 0.45);
      for (const [x, c] of [
        [0.33, '#9a1c22'],
        [0.66, '#e8dcc4'],
      ] as const) {
        const cx = s * x;
        const cy = s * 0.68;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(cx, cy + s * 0.12, s * 0.12, s * 0.04, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - s * 0.12, cy, s * 0.24, s * 0.12);
        ctx.beginPath();
        ctx.ellipse(cx, cy, s * 0.12, s * 0.045, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4a2412';
        ctx.beginPath();
        ctx.ellipse(cx, cy, s * 0.1, s * 0.035, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4ead8';
        heartPath(ctx, cx, cy - s * 0.022, s * 0.05);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,220,0.35)';
        ctx.lineWidth = 4;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          const sx = cx - 12 + k * 24;
          ctx.moveTo(sx, cy - 20);
          ctx.bezierCurveTo(sx - 18, cy - 50, sx + 18, cy - 70, sx, cy - 100);
          ctx.stroke();
        }
      }
      break;
    }
    case 4: {
      // 去年的圣诞：一棵挂满灯的树
      sky([[0, '#0e1a12'], [1, '#22160c']]);
      bokeh(ctx, rng, s, 20, ['255,190,110', '255,150,80'], 12, 36, 0.35);
      ctx.fillStyle = '#1f5032';
      for (let i = 0; i < 4; i++) {
        const top = s * (0.16 + i * 0.15);
        const w = s * (0.14 + i * 0.07);
        ctx.beginPath();
        ctx.moveTo(s / 2, top);
        ctx.lineTo(s / 2 + w, top + s * 0.22);
        ctx.lineTo(s / 2 - w, top + s * 0.22);
        ctx.fill();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 70; i++) {
        const y = rng.range(0.2, 0.82);
        const half = (y - 0.14) * 0.48 * s;
        const x = s / 2 + rng.range(-half, half);
        const g = ctx.createRadialGradient(x, y * s, 0, x, y * s, 7);
        g.addColorStop(0, rng.chance(0.25) ? 'rgba(255,90,80,0.95)' : 'rgba(255,220,150,0.95)');
        g.addColorStop(1, 'rgba(255,160,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y * s, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const r = k % 2 ? 9 : 22;
        ctx.lineTo(s / 2 + Math.cos(a) * r, s * 0.15 + Math.sin(a) * r);
      }
      ctx.fill();
      for (const [x, w, c] of [
        [0.28, 0.14, '#9a1c22'],
        [0.45, 0.1, '#c8a04c'],
        [0.64, 0.15, '#1d4a2e'],
      ] as const) {
        ctx.fillStyle = c;
        ctx.fillRect(s * x, s * 0.84, s * w, s * 0.1);
        ctx.fillStyle = '#e8c87a';
        ctx.fillRect(s * x + s * w * 0.45, s * 0.84, s * w * 0.1, s * 0.1);
      }
      break;
    }
    default: {
      // 平凡的某一天：黄昏街道和一串小灯
      sky([[0, '#f6c27a'], [0.55, '#ee8a5c'], [1, '#6a3a3a']]);
      ctx.fillStyle = '#3a2228';
      for (let i = 0; i < 7; i++) {
        const x = i * s * 0.15 - 8;
        const h = rng.range(0.3, 0.55) * s;
        ctx.fillRect(x, s - h, s * 0.14, h);
      }
      ctx.strokeStyle = 'rgba(40,20,20,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.22);
      ctx.quadraticCurveTo(s / 2, s * 0.38, s, s * 0.2);
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const x = t * s;
        const y = (1 - t) * (1 - t) * s * 0.22 + 2 * (1 - t) * t * s * 0.38 + t * t * s * 0.2 + 8;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
        g.addColorStop(0, 'rgba(255,240,190,1)');
        g.addColorStop(1, 'rgba(255,180,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      couple(ctx, s * 0.55, s * 0.97, s * 0.34, '#24141a', '#3a1a20');
      break;
    }
  }
  filmGrade(ctx, s, rng);
}

/* ------------------------------------------------------------------ */
/* 拍立得                                                                */
/* ------------------------------------------------------------------ */

export const POLAROID_PX = { w: 512, h: 620, pad: 32, photo: 448 } as const;

/* —— 文字排版：内容来自 personal.js / 属性栏 / 照片文件名，长度不可控 → 先缩字号，再截断，绝不画出界 —— */

/** 单行：放不下就把字号逐级缩小（最小 60%），设置好 ctx.font 后返回实际字号 */
export function fitOneLine(ctx: Ctx, text: string, maxWidth: number, size: number, family: string, weight = ''): number {
  let s = size;
  for (; s > size * 0.6; s -= 1) {
    ctx.font = `${weight}${s}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return s;
  }
  ctx.font = `${weight}${s}px ${family}`;
  return s;
}

/**
 * 多行：首行基线到末行基线最多 maxHeight 像素（行距 = 字号 × ratio）。放不下就缩字号（最小 72%）；
 * 还放不下就截断，最后一行加省略号。返回排好的行和行距（ctx.font 已设好）。
 */
export function fitLines(ctx: Ctx, text: string, maxWidth: number, maxHeight: number, size: number, family: string, ratio: number): { lines: string[]; lh: number } {
  const minSize = Math.ceil(size * 0.72);
  for (let s = size; s >= minSize; s--) {
    ctx.font = `${s}px ${family}`;
    const lines = wrapText(ctx, text, maxWidth);
    if ((lines.length - 1) * s * ratio <= maxHeight) return { lines, lh: s * ratio };
  }
  const lh = minSize * ratio;
  const maxLines = Math.floor(maxHeight / lh) + 1;
  const lines = wrapText(ctx, text, maxWidth).slice(0, maxLines);
  let last = lines[maxLines - 1] ?? '';
  while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
  lines[maxLines - 1] = last + '…';
  return { lines, lh };
}

/* —— 落款改了（属性栏）→ 所有写着落款的纸面重画一次 —— */
const signedRedraws: (() => void)[] = [];
let signatureWatched = false;
function onSignatureChange(redraw: () => void): void {
  signedRedraws.push(redraw);
  if (signatureWatched) return;
  signatureWatched = true;
  let first = true;
  settings.watch('signature', () => {
    if (first) return void (first = false);
    for (const fn of signedRedraws) fn();
  });
}

export interface PolaroidFaces {
  front: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
  /** 换文字（照片文件夹 / personal.js）：正反面重画；照片清空回到占位画，等新照片加载 */
  setEntry(entry: PhotoEntry): void;
  /** 真实照片加载成功：按“铺满裁切”画进相片区，加一层很轻的暖色胶片调 */
  setPhoto(img: HTMLImageElement): void;
}

/** 一张拍立得的正反两面（每个挂点一份，画布常驻、内容可反复重画） */
export function polaroidFaces(index: number): PolaroidFaces {
  const { w, h, pad, photo } = POLAROID_PX;
  const f = makeCanvas(w, h);
  const b = makeCanvas(w, h);
  let entry: PhotoEntry = { src: '', caption: '', date: '', message: '' };
  let img: HTMLImageElement | null = null;

  const drawFront = () => {
    const ctx = f.ctx;
    paper(ctx, w, h, '#f4eee2', 300 + index, 0.04);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(pad - 2, pad - 2, photo + 4, photo + 4);
    ctx.save();
    ctx.translate(pad, pad);
    if (img) {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, photo, photo);
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(255,175,100,0.22)';
      ctx.fillRect(0, 0, photo, photo);
      ctx.globalCompositeOperation = 'source-over';
      const v = ctx.createRadialGradient(photo / 2, photo / 2, photo * 0.4, photo / 2, photo / 2, photo * 0.78);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(20,8,0,0.32)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, photo, photo);
    } else drawPlaceholderPhoto(ctx, photo, index);
    ctx.restore();
    if (entry.caption) {
      ctx.fillStyle = '#3b2a20';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitOneLine(ctx, entry.caption, w - 2 * pad - 16, 36, HAND_CN);
      ctx.fillText(entry.caption, w / 2, pad + photo + (h - pad - photo) / 2 + 2);
    }
    front.needsUpdate = true;
  };

  const drawBack = () => {
    const ctx = b.ctx;
    paper(ctx, w, h, '#efe6d3', 500 + index, 0.06);
    ctx.fillStyle = '#a3242a';
    heartPath(ctx, 58, 46, 30);
    ctx.fill();
    ctx.fillStyle = '#3b2a20';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    // 留言区：首行基线 150，末行基线不低于 486（下面是落款和日期）
    const { lines, lh } = fitLines(ctx, entry.message, w - 110, 336, 38, HAND_CN, 1.47);
    let y = 150;
    for (const line of lines) {
      ctx.fillText(line, 56, y);
      y += lh;
    }
    ctx.fillStyle = '#6a4a36';
    ctx.textAlign = 'right';
    const sign = signatureLine();
    if (sign) {
      fitOneLine(ctx, sign, w - 110, 30, HAND_CN);
      ctx.fillText(sign, w - 48, h - 96);
    }
    if (entry.date) {
      ctx.fillStyle = '#8a3a2a';
      fitOneLine(ctx, entry.date, w - 110, 30, HAND_EN);
      ctx.fillText(entry.date, w - 48, h - 44);
    }
    back.needsUpdate = true;
  };

  const front = toTexture(f.c, { repeat: false, aniso: true });
  const back = toTexture(b.c, { repeat: false, aniso: true });
  drawFront();
  drawBack();
  onSignatureChange(drawBack);

  return {
    front,
    back,
    setEntry(e) {
      entry = e;
      img = null;
      drawFront();
      drawBack();
    },
    setPhoto(i) {
      img = i;
      drawFront();
    },
  };
}

/* ------------------------------------------------------------------ */
/* 立体绘本                                                             */
/* ------------------------------------------------------------------ */

export const PAGE_PX = { w: 512, h: 640 } as const;

function pageBorder(ctx: Ctx, w: number, h: number): void {
  ctx.strokeStyle = 'rgba(150,40,40,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, w - 52, h - 52);
  ctx.strokeStyle = 'rgba(190,150,70,0.6)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(34, 34, w - 68, h - 68);
}

function holly(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.fillStyle = '#2a5a34';
  for (const a of [-0.5, 0.5]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(a * s * 1.2, 0, s, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#b0202a';
  for (const [dx, dy] of [
    [-5, 4],
    [5, 4],
    [0, -3],
  ])
    ctx.beginPath(), ctx.arc(x + dx * s * 0.08, y + dy * s * 0.08, s * 0.22, 0, Math.PI * 2), ctx.fill();
}

export function bookCoverTexture(): THREE.CanvasTexture {
  const { w, h } = PAGE_PX;
  const { c, ctx } = makeCanvas(w, h);
  paper(ctx, w, h, '#5a0f17', 61, 0.08);
  ctx.strokeStyle = '#c9a050';
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, w - 56, h - 56);
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 40, w - 80, h - 80);
  // 雪花纹章
  ctx.save();
  ctx.translate(w / 2, h * 0.64);
  ctx.strokeStyle = '#d6b066';
  ctx.lineWidth = 3;
  for (let k = 0; k < 6; k++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -58);
    ctx.moveTo(0, -36);
    ctx.lineTo(-14, -48);
    ctx.moveTo(0, -36);
    ctx.lineTo(14, -48);
    ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const { coverTitle, coverSubtitle } = PERSONAL.storybook;
  ctx.font = `bold 50px ${HAND_CN}`;
  const lines = wrapText(ctx, coverTitle, w - 120);
  let y = h * 0.3 - (lines.length - 1) * 30;
  for (const line of lines) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(line, w / 2 + 2, y + 3);
    ctx.fillStyle = '#e0bb6c';
    ctx.fillText(line, w / 2, y);
    y += 62;
  }
  ctx.font = `italic 28px ${SERIF}`;
  ctx.fillStyle = '#c9a050';
  ctx.fillText(coverSubtitle, w / 2, y + 10);
  return toTexture(c, { repeat: false, aniso: true });
}

/** 文字页（最后一页带落款；属性栏改落款时重画） */
export function bookTextPage(page: StoryPage, n: number, last: boolean): THREE.CanvasTexture {
  const { w, h } = PAGE_PX;
  const { c, ctx } = makeCanvas(w, h);
  const draw = () => {
    paper(ctx, w, h, '#f1e6cd', 700 + n, 0.06);
    pageBorder(ctx, w, h);
    holly(ctx, w / 2, 86, 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#8a1c22';
    fitOneLine(ctx, page.title, w - 120, 44, HAND_CN, 'bold ');
    ctx.fillText(page.title, w / 2, 170);
    ctx.fillStyle = '#4a3226';
    // 正文：首行基线 250；末行基线停在落款（最后一页）或页码上方
    const { lines, lh } = fitLines(ctx, page.body, w - 120, (last ? h - 130 : h - 90) - 250, 34, HAND_CN, 1.59);
    let y = 250;
    for (const line of lines) {
      ctx.fillText(line, w / 2, y);
      y += lh;
    }
    const sign = last ? signatureLine() : '';
    if (sign) {
      ctx.fillStyle = '#7a4a36';
      ctx.textAlign = 'right';
      fitOneLine(ctx, sign, w - 128, 28, HAND_CN);
      ctx.fillText(sign, w - 64, h - 92);
    }
    ctx.textAlign = 'center';
    ctx.font = `italic 22px ${SERIF}`;
    ctx.fillStyle = 'rgba(120,80,50,0.8)';
    ctx.fillText(`— ${n * 2 + 1} —`, w / 2, h - 50);
  };
  draw();
  const tex = toTexture(c, { repeat: false, aniso: true });
  if (last)
    onSignatureChange(() => {
      draw();
      tex.needsUpdate = true;
    });
  return tex;
}

/** 右页（弹出场景的“地面”） */
export function bookScenePage(scene: StoryPage['scene'], n: number): THREE.CanvasTexture {
  const { w, h } = PAGE_PX;
  const { c, ctx } = makeCanvas(w, h);
  paper(ctx, w, h, '#f1e6cd', 800 + n, 0.05);
  // 页面上半是弹出层倒下后覆盖的区域，画淡淡的夜色；下半是雪地
  const g = ctx.createLinearGradient(0, 0, 0, h);
  const night = scene === 'together' ? '#24314f' : scene === 'moon' ? '#1e2442' : '#1d2a4a';
  g.addColorStop(0, night);
  g.addColorStop(0.5, '#3a4a72');
  g.addColorStop(0.52, '#e6ecf4');
  g.addColorStop(1, '#cfd8e8');
  ctx.fillStyle = g;
  ctx.fillRect(30, 30, w - 60, h - 60);
  const rng = new Rng(820 + n);
  snowfall(ctx, rng, w, 70);
  ctx.fillStyle = 'rgba(150,165,195,0.5)';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.ellipse(w * 0.3 + i * 18 + (i % 2) * 10, h * 0.62 + i * 26, 7, 4, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  pageBorder(ctx, w, h);
  ctx.font = `italic 22px ${SERIF}`;
  ctx.fillStyle = 'rgba(90,70,60,0.8)';
  ctx.textAlign = 'center';
  ctx.fillText(`— ${n * 2 + 2} —`, w / 2, h - 50);
  return toTexture(c, { repeat: false, aniso: true });
}

/** 弹出剪纸层：0 = 后景（高）、1 = 中景、2 = 前景。返回贴图与实际尺寸（米） */
export const POPUP_LAYER_SIZE: [number, number][] = [
  [0.21, 0.12],
  [0.2, 0.1],
  [0.15, 0.075],
];

export function popupLayerTexture(scene: StoryPage['scene'], layer: 0 | 1 | 2): THREE.Texture {
  const [wm, hm] = POPUP_LAYER_SIZE[layer];
  const W = 512;
  const H = Math.round((W * hm) / wm / 4) * 4;
  const { ctx } = makeCanvas(W, H);
  const rng = new Rng(1000 + layer * 31 + scene.length * 7);
  const EDGE = '#f6efe0';
  const cut = (fill: string | CanvasGradient, path: () => void, edge = 7) => {
    ctx.beginPath();
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = edge;
    ctx.strokeStyle = EDGE;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  if (layer === 0) {
    // 后景：圆顶夜空拱门
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#141c38');
    g.addColorStop(1, '#2e3e6c');
    cut(g, () => {
      ctx.moveTo(10, H - 6);
      ctx.lineTo(10, H * 0.4);
      ctx.bezierCurveTo(10, 4, W - 10, 4, W - 10, H * 0.4);
      ctx.lineTo(W - 10, H - 6);
      ctx.closePath();
    });
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,240,200,${rng.range(0.5, 1)})`;
      const x = rng.range(20, W - 20);
      const y = rng.range(20, H * 0.7);
      ctx.beginPath();
      ctx.arc(x, y, rng.range(1.5, 3.5), 0, Math.PI * 2);
      ctx.fill();
    }
    if (scene !== 'moon') {
      ctx.globalCompositeOperation = 'lighter';
      const aur = ctx.createLinearGradient(0, H * 0.2, 0, H * 0.7);
      aur.addColorStop(0, scene === 'together' ? 'rgba(200,80,160,0)' : 'rgba(60,220,140,0)');
      aur.addColorStop(0.6, scene === 'together' ? 'rgba(200,80,160,0.45)' : 'rgba(60,220,140,0.45)');
      aur.addColorStop(1, 'rgba(60,220,140,0)');
      ctx.fillStyle = aur;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.55);
      ctx.bezierCurveTo(W * 0.3, H * 0.2, W * 0.6, H * 0.75, W, H * 0.35);
      ctx.lineTo(W, H * 0.6);
      ctx.bezierCurveTo(W * 0.6, H * 0.9, W * 0.3, H * 0.4, 0, H * 0.75);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    // 月亮
    const mx = scene === 'moon' ? W * 0.5 : W * 0.76;
    const mr = scene === 'moon' ? H * 0.26 : H * 0.12;
    ctx.fillStyle = '#f2d98a';
    ctx.beginPath();
    ctx.arc(mx, H * 0.34, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#18213f';
    ctx.beginPath();
    ctx.arc(mx + mr * 0.42, H * 0.34 - mr * 0.18, mr * 0.88, 0, Math.PI * 2);
    ctx.fill();
    // 远山雪坡
    ctx.fillStyle = '#d8e2f0';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.78);
    ctx.quadraticCurveTo(W * 0.25, H * 0.62, W * 0.5, H * 0.8);
    ctx.quadraticCurveTo(W * 0.75, H * 0.66, W, H * 0.76);
    ctx.lineTo(W, H);
    ctx.fill();
    ctx.restore();
  } else if (layer === 1) {
    if (scene === 'cabin') {
      // 一排雪松
      const n = 7;
      for (let i = 0; i < n; i++) {
        const x = 30 + (i / (n - 1)) * (W - 60);
        const th = H * rng.range(0.55, 0.92);
        const tw = th * 0.42;
        cut('#1c4a2e', () => {
          ctx.moveTo(x, H - th);
          for (let k = 1; k <= 3; k++) {
            ctx.lineTo(x + (tw * k) / 3, H - th + (th * 0.85 * k) / 3);
            ctx.lineTo(x + (tw * k) / 3 - tw * 0.18, H - th + (th * 0.85 * k) / 3);
          }
          ctx.lineTo(x + tw * 0.1, H - 6);
          ctx.lineTo(x - tw * 0.1, H - 6);
          for (let k = 3; k >= 1; k--) {
            ctx.lineTo(x - (tw * k) / 3 + tw * 0.18, H - th + (th * 0.85 * k) / 3);
            ctx.lineTo(x - (tw * k) / 3, H - th + (th * 0.85 * k) / 3);
          }
          ctx.closePath();
        }, 5);
        ctx.fillStyle = '#f2f5fa';
        ctx.beginPath();
        ctx.moveTo(x, H - th);
        ctx.lineTo(x + tw * 0.16, H - th + th * 0.12);
        ctx.lineTo(x - tw * 0.16, H - th + th * 0.12);
        ctx.fill();
      }
      cut('#e8eef6', () => ctx.rect(4, H - 18, W - 8, 14), 4);
    } else if (scene === 'together') {
      // 一棵挂满彩灯的大圣诞树
      cut('#1f5a34', () => {
        const cx = W / 2;
        ctx.moveTo(cx, 18);
        for (let k = 1; k <= 4; k++) {
          const y = 18 + (H - 50) * (k / 4);
          ctx.lineTo(cx + W * 0.09 * k, y);
          ctx.lineTo(cx + W * 0.09 * k - W * 0.05, y);
        }
        ctx.lineTo(cx + 18, H - 30);
        ctx.lineTo(cx + 18, H - 6);
        ctx.lineTo(cx - 18, H - 6);
        ctx.lineTo(cx - 18, H - 30);
        for (let k = 4; k >= 1; k--) {
          const y = 18 + (H - 50) * (k / 4);
          ctx.lineTo(cx - W * 0.09 * k + W * 0.05, y);
          ctx.lineTo(cx - W * 0.09 * k, y);
        }
        ctx.closePath();
      });
      for (let i = 0; i < 40; i++) {
        const y = rng.range(0.2, 0.88);
        const half = y * W * 0.33;
        ctx.fillStyle = rng.pick(['#ffd27a', '#ff6a5a', '#ffe8b0', '#7ad0ff']);
        ctx.beginPath();
        ctx.arc(W / 2 + rng.range(-half, half) * 0.85, 18 + y * (H - 50), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f2c95a';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const r = k % 2 ? 8 : 20;
        ctx.lineTo(W / 2 + Math.cos(a) * r, 22 + Math.sin(a) * r);
      }
      ctx.fill();
    } else {
      // 小镇屋顶
      cut('#2a2440', () => {
        ctx.moveTo(6, H - 6);
        let x = 6;
        while (x < W - 40) {
          const bw = rng.range(50, 80);
          const bh = H * rng.range(0.4, 0.7);
          ctx.lineTo(x, H - bh);
          ctx.lineTo(x + bw / 2, H - bh - 26);
          ctx.lineTo(x + bw, H - bh);
          x += bw;
        }
        ctx.lineTo(W - 70, H * 0.3);
        ctx.lineTo(W - 50, 8);
        ctx.lineTo(W - 30, H * 0.3);
        ctx.lineTo(W - 6, H * 0.3);
        ctx.lineTo(W - 6, H - 6);
        ctx.closePath();
      });
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = rng.chance(0.75) ? '#ffcf6a' : '#3a3458';
        ctx.fillRect(rng.range(20, W - 40), rng.range(H * 0.55, H - 26), 12, 14);
      }
    }
  } else {
    if (scene === 'cabin') {
      // 小木屋 + 雪人
      const cx = W * 0.42;
      cut('#7a3a22', () => ctx.rect(cx - 120, H * 0.42, 240, H * 0.55));
      cut('#a3242a', () => {
        ctx.moveTo(cx - 150, H * 0.46);
        ctx.lineTo(cx, H * 0.08);
        ctx.lineTo(cx + 150, H * 0.46);
        ctx.closePath();
      });
      ctx.fillStyle = '#f4f7fb';
      ctx.beginPath();
      ctx.moveTo(cx - 150, H * 0.46);
      ctx.lineTo(cx, H * 0.08);
      ctx.lineTo(cx + 150, H * 0.46);
      ctx.lineTo(cx + 120, H * 0.4);
      ctx.lineTo(cx, H * 0.16);
      ctx.lineTo(cx - 120, H * 0.4);
      ctx.fill();
      cut('#5a2a18', () => ctx.rect(cx + 60, H * 0.02, 30, H * 0.22), 4);
      ctx.fillStyle = '#ffcc66';
      ctx.fillRect(cx - 90, H * 0.56, 50, 46);
      ctx.fillRect(cx + 40, H * 0.56, 50, 46);
      ctx.fillStyle = '#3a1a10';
      ctx.fillRect(cx - 18, H * 0.62, 36, H * 0.35);
      const sx = W * 0.84;
      for (const [y, r] of [
        [H * 0.8, 44],
        [H * 0.52, 32],
        [H * 0.3, 24],
      ] as const)
        cut('#f4f7fb', () => ctx.arc(sx, y, r, 0, Math.PI * 2), 4);
      ctx.fillStyle = '#e07a2a';
      ctx.beginPath();
      ctx.moveTo(sx, H * 0.3);
      ctx.lineTo(sx + 22, H * 0.32);
      ctx.lineTo(sx, H * 0.34);
      ctx.fill();
      ctx.fillStyle = '#9a1c22';
      ctx.fillRect(sx - 30, H * 0.4, 60, 10);
    } else if (scene === 'together') {
      // 牵手的两个人 + 一颗心
      couple(ctx, W / 2, H - 8, H * 0.78, '#2a1d3a', '#8a1c28');
      ctx.fillStyle = '#d42a3a';
      heartPath(ctx, W / 2, H * 0.02, H * 0.22);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = EDGE;
      ctx.stroke();
      cut('#e8eef6', () => ctx.rect(4, H - 14, W - 8, 10), 3);
    } else {
      // “Merry Christmas” 丝带横幅 + 礼物
      cut('#a3242a', () => {
        ctx.moveTo(20, H * 0.12);
        ctx.quadraticCurveTo(W / 2, H * 0.32, W - 20, H * 0.12);
        ctx.lineTo(W - 50, H * 0.32);
        ctx.lineTo(W - 20, H * 0.52);
        ctx.quadraticCurveTo(W / 2, H * 0.72, 20, H * 0.52);
        ctx.lineTo(50, H * 0.32);
        ctx.closePath();
      });
      ctx.fillStyle = '#f2d27a';
      ctx.font = `italic bold 44px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Merry Christmas', W / 2, H * 0.4);
      for (const [x, w, c] of [
        [0.2, 90, '#1d4a2e'],
        [0.68, 110, '#c8a04c'],
      ] as const) {
        cut(c, () => ctx.rect(W * x, H * 0.66, w, H * 0.3), 4);
        ctx.fillStyle = '#9a1c22';
        ctx.fillRect(W * x + w * 0.42, H * 0.66, w * 0.16, H * 0.3);
      }
    }
  }
  return alphaBleedTexture(ctx, W, H, [240, 232, 214]);
}
