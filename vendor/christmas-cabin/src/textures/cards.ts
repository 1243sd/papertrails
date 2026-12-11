/**
 * 拿到眼前阅读的纸片：兑换券（复古票券：米色纸、双金边、左侧撕线票根、红色火漆印）与圣诞信。
 * 画在常驻画布上，每次打开时按内容重画；文字自动缩字号（内容来自 personal.js，长度不可控）。
 */
import type { GiftCard } from '../config/personal';
import { HAND_CN, HAND_EN, fitLines, fitOneLine, heartPath, paper } from './romance';
import { Rng } from '../utils/random';
import { T } from '../app/i18n';

type Ctx = CanvasRenderingContext2D;

export const COUPON_PX = { w: 1024, h: 512 } as const;
export const LETTER_PX = { w: 768, h: 1024 } as const;

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** 红色火漆印（中心一颗心） */
function waxSeal(c: Ctx, x: number, y: number, r: number): void {
  const rng = new Rng(Math.round(x * 7 + y));
  c.save();
  c.translate(x, y);
  c.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const rr = r * (1 + (rng.float() - 0.5) * 0.12);
    c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
  const g = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#d6404a');
  g.addColorStop(0.6, '#a3181f');
  g.addColorStop(1, '#6d0c12');
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = 'rgba(70,6,10,0.6)';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, r * 0.7, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = 'rgba(255,215,205,0.9)';
  heartPath(c, 0, -r * 0.05, r * 0.42);
  c.fill();
  c.restore();
}

export function drawCoupon(c: Ctx, card: GiftCard, signature: string): void {
  const { w, h } = COUPON_PX;
  c.clearRect(0, 0, w, h);
  // 纸张（圆角票券外形，透明背景）
  c.save();
  roundRect(c, 8, 8, w - 16, h - 16, 18);
  c.clip();
  paper(c, w, h, '#f3ead6', 909, 0.05);
  c.restore();
  // 双金边
  c.strokeStyle = 'rgba(184,140,62,0.9)';
  c.lineWidth = 4;
  roundRect(c, 26, 26, w - 52, h - 52, 12);
  c.stroke();
  c.lineWidth = 1.5;
  roundRect(c, 36, 36, w - 72, h - 72, 8);
  c.stroke();
  // 票根：撕线 + 竖排编号
  const stubX = 170;
  c.strokeStyle = 'rgba(150,40,40,0.55)';
  c.setLineDash([10, 9]);
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(stubX, 40);
  c.lineTo(stubX, h - 40);
  c.stroke();
  c.setLineDash([]);
  c.save();
  c.translate(stubX / 2 + 12, h / 2);
  c.rotate(Math.PI / 2);
  c.fillStyle = '#8a1c22';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  fitOneLine(c, card.tag, h - 140, 46, HAND_EN);
  c.fillText(card.tag, 0, 0);
  c.restore();

  // 正文区
  const x0 = stubX + 46;
  const maxW = w - x0 - 64;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = 'rgba(138,60,48,0.85)';
  c.font = `22px Georgia, ${HAND_CN}`;
  c.fillText(T.couponHeader, x0, 98);
  c.fillStyle = '#8a1c22';
  fitOneLine(c, card.title, maxW, 62, HAND_CN, 'bold ');
  c.fillText(card.title, x0, 172);
  c.fillStyle = '#3b2a20';
  const { lines, lh } = fitLines(c, card.body, maxW, 150, 34, HAND_CN, 1.45);
  let y = 228;
  for (const line of lines) {
    c.fillText(line, x0, y);
    y += lh;
  }
  // 落款（右对齐，单独一行）+ 底部小字
  c.fillStyle = 'rgba(106,74,54,0.95)';
  if (signature) {
    c.textAlign = 'right';
    fitOneLine(c, `—— ${signature}`, maxW * 0.5, 28, HAND_CN);
    c.fillText(`—— ${signature}`, w - 150, h - 104);
  }
  if (card.note) {
    c.textAlign = 'left';
    c.fillStyle = 'rgba(138,60,48,0.9)';
    fitOneLine(c, card.note, maxW - 90, 25, HAND_CN);
    c.fillText(card.note, x0, h - 58);
  }
  waxSeal(c, w - 70, h - 84, 46);
}

export function drawLetter(c: Ctx, title: string, body: string, signature: string, year: number): void {
  const { w, h } = LETTER_PX;
  c.clearRect(0, 0, w, h);
  // 毛边信纸（四边轻微不齐）
  const rng = new Rng(2512);
  c.save();
  c.beginPath();
  const steps = 60;
  const m = 14;
  const j = () => rng.range(-3.5, 3.5);
  // 四条边都从角点 (m, m) 等走到下一个角点，中间点带一点随机毛边
  for (let i = 0; i <= steps; i++) c.lineTo(m + ((w - 2 * m) * i) / steps, m + (i % steps ? j() : 0));
  for (let i = 1; i <= steps; i++) c.lineTo(w - m + (i % steps ? j() : 0), m + ((h - 2 * m) * i) / steps);
  for (let i = 1; i <= steps; i++) c.lineTo(w - m - ((w - 2 * m) * i) / steps, h - m + (i % steps ? j() : 0));
  for (let i = 1; i < steps; i++) c.lineTo(m + j(), h - m - ((h - 2 * m) * i) / steps);
  c.closePath();
  c.clip();
  paper(c, w, h, '#f4ecd8', 2525, 0.06);
  // 四角暖色旧纸晕
  const v = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(150,100,40,0.22)');
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
  c.restore();
  // 顶部：冬青 + 金线
  c.strokeStyle = 'rgba(184,140,62,0.85)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(90, 150);
  c.lineTo(w - 90, 150);
  c.stroke();
  for (const s of [-1, 1]) {
    c.save();
    c.translate(w / 2 + s * 26, 56);
    c.rotate(s * 0.5);
    c.fillStyle = '#2a5a34';
    c.beginPath();
    c.ellipse(s * 16, 0, 26, 11, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#b0202a';
  for (const [dx, dy] of [
    [-7, 6],
    [7, 6],
    [0, -4],
  ])
    c.beginPath(), c.arc(w / 2 + dx, 56 + dy, 8, 0, Math.PI * 2), c.fill();
  c.textAlign = 'center';
  c.fillStyle = '#8a1c22';
  fitOneLine(c, title, w - 160, 56, HAND_CN, 'bold ');
  c.fillText(title, w / 2, 134);
  // 正文（左对齐）
  c.textAlign = 'left';
  c.fillStyle = '#3b2a20';
  const { lines, lh } = fitLines(c, body, w - 170, 640, 34, HAND_CN, 1.55);
  let y = 214;
  for (const line of lines) {
    c.fillText(line, 86, y);
    y += lh;
  }
  // 落款 + 日期
  c.textAlign = 'right';
  c.fillStyle = '#6a4a36';
  if (signature) {
    fitOneLine(c, `—— ${signature}`, w - 200, 32, HAND_CN);
    c.fillText(`—— ${signature}`, w - 86, h - 116);
  }
  c.fillStyle = '#8a3a2a';
  c.font = `30px ${HAND_EN}`;
  c.fillText(`Merry Christmas · ${year}`, w - 86, h - 66);
  waxSeal(c, 108, h - 96, 40);
}
