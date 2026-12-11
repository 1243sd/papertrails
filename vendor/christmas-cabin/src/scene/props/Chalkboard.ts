/**
 * 壁炉台上的小黑板（替代原来右上角的日期徽章：信息长进场景里，而不是贴在屏幕上）。
 *   - 粉笔手写：今天的日期 + 最近的下一个节日倒计时（圣诞 / 元旦 / 春节 / 情人节 / 自定义日子，来自 app/calendar.ts）
 *   - 节日当天：大字写祝福，四周画上小涂鸦
 *   - 属性栏 / 控制栏关掉「倒计时」：只画一棵粉笔小树
 * 只在内容变化时重画（每分钟检查一次，实际一天重画一次）；不参与交互。
 */
import * as THREE from 'three';
import { nextCountdown, now, onMinute } from '../../app/calendar';
import { settings } from '../../app/settings';
import { FIREPLACE } from '../../config/layout';
import { HAND_CN, HAND_EN } from '../../textures/romance';
import { LANG, T } from '../../app/i18n';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { mesh } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

/** 黑板尺寸（米）与摆放：壁炉台左侧，左边蜡烛和座钟之间，背靠墙微微后仰 */
export const CHALKBOARD = { x: FIREPLACE.x - 0.56, w: 0.44, h: 0.33, frame: 0.024, lean: 0.17 } as const;

const PX = { w: 640, h: 480 };
const CHALK = 'rgba(244,240,228,0.94)';
const CHALK_GOLD = 'rgba(250,222,150,0.96)';
const CHALK_RED = 'rgba(240,150,140,0.92)';
const CHALK_GREEN = 'rgba(170,220,170,0.9)';

type Ctx = CanvasRenderingContext2D;

export function buildChalkboard(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'chalkboard';
  const M = materials();
  const { w, h, frame, lean } = CHALKBOARD;

  const board = makeCanvas(PX.w, PX.h);
  const chalk = makeCanvas(PX.w, PX.h);
  const tex = toTexture(board.c, { repeat: false, aniso: true });
  // 自发光贴图 = 同一张图：板面很暗几乎不发光，粉笔字被炉火照亮的同时自己也“白”一点，远处也读得清
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.32 });

  const leanGroup = new THREE.Group();
  leanGroup.rotation.x = -lean;
  const faceMesh = mesh(new THREE.PlaneGeometry(w, h), face, { cast: false });
  faceMesh.position.set(0, h / 2 + frame, 0.008);
  leanGroup.add(faceMesh);
  const back = mesh(new THREE.BoxGeometry(w + frame * 2, h + frame * 2, 0.014), M.walnut);
  back.position.set(0, h / 2 + frame, 0);
  leanGroup.add(back);
  // 木框四边（略凸出板面）
  const bar = (bw: number, bh: number, x: number, y: number) => {
    const m = mesh(new THREE.BoxGeometry(bw, bh, 0.02), M.walnutGloss);
    m.position.set(x, y, 0.01);
    leanGroup.add(m);
  };
  bar(w + frame * 2, frame, 0, frame / 2);
  bar(w + frame * 2, frame, 0, h + frame * 1.5);
  bar(frame, h, -w / 2 - frame / 2, h / 2 + frame);
  bar(frame, h, w / 2 + frame / 2, h / 2 + frame);
  // 粉笔槽 + 两截粉笔
  const ledge = mesh(new THREE.BoxGeometry(w * 0.8, 0.008, 0.03), M.walnutGloss);
  ledge.position.set(0, frame + 0.004, 0.026);
  leanGroup.add(ledge);
  const chalkMat = new THREE.MeshStandardMaterial({ color: '#f1ece0', roughness: 1 });
  for (const [x, len, rot, color] of [
    [-0.08, 0.045, 0.25, '#f1ece0'],
    [0.05, 0.03, -0.4, '#f4c9c0'],
  ] as const) {
    const c = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, len, 8), color === '#f1ece0' ? chalkMat : new THREE.MeshStandardMaterial({ color, roughness: 1 }), { cast: false });
    c.rotation.set(0, rot, Math.PI / 2);
    c.position.set(x, frame + 0.013, 0.028);
    leanGroup.add(c);
  }
  g.add(leanGroup);
  g.position.set(CHALKBOARD.x, FIREPLACE.shelfTop, FIREPLACE.breastFront + 0.06);
  g.rotation.y = 0.12;
  // 板面每天重画：整块单独合批（贴图对象不变，只是内容更新）
  markDynamic(g);

  let lastKey = '';
  const redraw = () => {
    const at = now();
    const cd = nextCountdown(at);
    const on = settings.get('chalkboard');
    const key = `${on}|${cd.label}|${cd.days}|${cd.todayText}|${on ? `${at.getMonth()}-${at.getDate()}` : ''}`;
    if (key === lastKey) return;
    lastKey = key;
    drawBoard(board.ctx, chalk.c, chalk.ctx, on ? cd : null, at);
    tex.needsUpdate = true;
  };
  onMinute(redraw);
  for (const k of ['chalkboard', 'countdownLabel', 'countdownDate', 'countdownToday'] as const) settings.watch(k, redraw);
  return g;
}

/* ------------------------------------------------------------------ */
/* 画板面                                                               */
/* ------------------------------------------------------------------ */

function drawBoard(ctx: Ctx, layer: HTMLCanvasElement, lc: Ctx, cd: ReturnType<typeof nextCountdown> | null, at: Date): void {
  const { w, h } = PX;
  // —— 板面：墨绿石板 + 擦过的粉笔灰 ——
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#1b2620';
  ctx.fillRect(0, 0, w, h);
  const rng = new Rng(4242);
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const r = rng.range(40, 140);
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(200,210,200,${rng.range(0.02, 0.06)})`);
    gr.addColorStop(1, 'rgba(200,210,200,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 板擦横扫过的痕迹
  ctx.strokeStyle = 'rgba(210,220,210,0.035)';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    const y = rng.range(60, h - 60);
    ctx.moveTo(rng.range(20, 120), y);
    ctx.bezierCurveTo(w * 0.35, y + rng.range(-30, 30), w * 0.65, y + rng.range(-30, 30), w - rng.range(20, 120), y + rng.range(-20, 20));
    ctx.stroke();
  }

  // —— 粉笔层：先画在单独的图层上，再随机擦掉一些像素，做出粉笔颗粒感 ——
  lc.clearRect(0, 0, w, h);
  lc.textAlign = 'center';
  lc.textBaseline = 'alphabetic';
  if (!cd) drawTreeOnly(lc);
  else if (cd.days === 0) drawToday(lc, cd.todayText, at);
  else drawCountdown(lc, cd.label, cd.days, at);
  lc.globalCompositeOperation = 'destination-out';
  const grain = new Rng(77);
  for (let i = 0; i < 9000; i++) {
    lc.fillStyle = `rgba(0,0,0,${grain.range(0.25, 0.7)})`;
    lc.fillRect(grain.range(0, w), grain.range(0, h), grain.range(1, 2.6), grain.range(1, 2.2));
  }
  lc.globalCompositeOperation = 'source-over';
  ctx.drawImage(layer, 0, 0);
}

const dateLine = (at: Date) => T.dateLine(at);

function fitFont(c: Ctx, text: string, size: number, family: string, maxW: number, weight = ''): void {
  let s = size;
  do c.font = `${weight}${s}px ${family}`;
  while (c.measureText(text).width > maxW && --s > size * 0.5);
}

function drawCountdown(c: Ctx, label: string, days: number, at: Date): void {
  const { w } = PX;
  c.fillStyle = CHALK;
  fitFont(c, dateLine(at), 44, HAND_CN, w - 80);
  c.fillText(dateLine(at), w / 2, 82);
  // 一条手绘分隔线
  c.strokeStyle = 'rgba(244,240,228,0.55)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(150, 108);
  c.bezierCurveTo(260, 100, 380, 116, 490, 106);
  c.stroke();
  fitFont(c, label, 66, HAND_CN, w - 100);
  c.fillText(label, w / 2, 188);
  // 大号天数 + 「天」
  const num = String(days);
  c.font = `bold 168px ${HAND_EN}`;
  const nw = c.measureText(num).width;
  c.font = `64px ${HAND_CN}`;
  const unit = T.days(days);
  const tw = c.measureText(unit).width;
  const x0 = w / 2 - (nw + 18 + tw) / 2;
  c.textAlign = 'left';
  c.fillStyle = CHALK_GOLD;
  c.font = `bold 168px ${HAND_EN}`;
  c.fillText(num, x0, 376);
  c.fillStyle = CHALK;
  c.font = `64px ${HAND_CN}`;
  c.fillText(unit, x0 + nw + 18, 370);
  c.textAlign = 'center';
  snowflake(c, 70, 300, 26, CHALK);
  snowflake(c, 574, 250, 20, CHALK);
  star(c, 560, 400, 16, CHALK_GOLD);
  heart(c, 86, 410, 15, CHALK_RED);
}

function drawToday(c: Ctx, text: string, at: Date): void {
  const { w } = PX;
  c.fillStyle = CHALK;
  fitFont(c, dateLine(at), 40, HAND_CN, w - 80);
  c.fillText(dateLine(at), w / 2, 74);
  c.fillStyle = CHALK_GOLD;
  fitFont(c, text, 112, HAND_CN, w - 90, 'bold ');
  c.fillText(text, w / 2, 236);
  // 中文祝福下面再写一行英文（英文界面本身就是英文，不重复）
  const en = LANG !== 'zh' ? '' : /圣诞/.test(text) ? 'Merry Christmas' : /新年|春节/.test(text) ? 'Happy New Year' : /生日/.test(text) ? 'Happy Birthday' : '';
  if (en) {
    c.fillStyle = CHALK;
    c.font = `54px ${HAND_EN}`;
    c.fillText(en, w / 2, 326);
  }
  heart(c, w / 2, 400, 26, CHALK_RED);
  heart(c, w / 2 - 64, 410, 14, CHALK_RED);
  heart(c, w / 2 + 64, 410, 14, CHALK_RED);
  chalkTree(c, 78, 420, 0.75);
  chalkTree(c, 562, 420, 0.75);
  star(c, 110, 110, 20, CHALK_GOLD);
  star(c, 536, 116, 16, CHALK_GOLD);
}

function drawTreeOnly(c: Ctx): void {
  chalkTree(c, PX.w / 2, 420, 1.6);
  snowflake(c, 120, 140, 28, CHALK);
  snowflake(c, 520, 120, 22, CHALK);
  snowflake(c, 500, 330, 16, CHALK);
}

/* —— 粉笔涂鸦 —— */
function snowflake(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    c.rotate(Math.PI / 3);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -r);
    c.moveTo(0, -r * 0.6);
    c.lineTo(-r * 0.25, -r * 0.82);
    c.moveTo(0, -r * 0.6);
    c.lineTo(r * 0.25, -r * 0.82);
    c.stroke();
  }
  c.restore();
}

function star(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.lineJoin = 'round';
  c.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
  c.stroke();
  c.restore();
}

function heart(c: Ctx, x: number, y: number, s: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(0, s * 0.9);
  c.bezierCurveTo(-s * 1.6, -s * 0.1, -s * 0.7, -s * 1.3, 0, -s * 0.45);
  c.bezierCurveTo(s * 0.7, -s * 1.3, s * 1.6, -s * 0.1, 0, s * 0.9);
  c.stroke();
  c.restore();
}

/** 粉笔小树：三层折线 + 树干 + 顶星（底部中心在 x, y） */
function chalkTree(c: Ctx, x: number, y: number, s: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.strokeStyle = CHALK_GREEN;
  c.lineWidth = 3 / s;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(0, -150);
  for (const [hw, yy, back] of [
    [40, -100, 16],
    [62, -52, 30],
    [84, -6, 0],
  ]) {
    c.lineTo(hw, yy);
    if (back) c.lineTo(hw - back, yy);
  }
  c.lineTo(-84, -6);
  for (const [hw, yy, back] of [
    [62, -52, 30],
    [40, -100, 16],
  ] as const) {
    c.lineTo(-(hw - back), yy);
    c.lineTo(-hw, yy);
  }
  c.closePath();
  c.stroke();
  c.strokeStyle = 'rgba(210,170,120,0.9)';
  c.strokeRect(-9, -6, 18, 22);
  c.restore();
  star(c, x, y - 150 * s - 10 * s, 13 * s, CHALK_GOLD);
  // 几颗小彩灯
  const rng = new Rng(Math.round(x));
  for (let i = 0; i < 7; i++) {
    const ty = rng.range(-130, -20);
    const half = 84 * ((ty + 150) / 144) * 0.75;
    c.beginPath();
    c.arc(x + rng.range(-half, half) * s, y + ty * s, 3.2 * s, 0, Math.PI * 2);
    c.fillStyle = i % 2 ? CHALK_RED : CHALK_GOLD;
    c.fill();
  }
}
