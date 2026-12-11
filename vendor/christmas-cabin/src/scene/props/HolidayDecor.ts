/**
 * 节日当天才出现的装饰（平时整组隐藏，不参与绘制）：
 *   - 圣诞（平安夜 21:00 ~ 圣诞节结束）：窗帘前横挂一串 MERRY CHRISTMAS 三角字母旗
 *   - 春节（除夕 18:00 ~ 正月初一）：窗帘杆两端各挂一盏红灯笼
 * 字母旗是一个网格（所有旗子合并，字母来自一张图集），灯笼两盏共用几何和材质。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HolidayMode } from '../../app/calendar';
import { CURTAIN } from '../../config/layout';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { HAND_CN } from '../../textures/romance';
import { mesh } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

const WORDS = ['MERRY', 'CHRISTMAS'];
const COLORS = ['#8c141b', '#1d4a2e', '#e9dcc0'];
const CELL = { w: 128, h: 168 };
const COLS = 7;

export class HolidayDecor {
  readonly group = new THREE.Group();
  private banner: THREE.Group;
  private lanterns: THREE.Group;

  constructor() {
    this.group.name = 'holiday-decor';
    this.banner = this.buildBanner();
    this.lanterns = this.buildLanterns();
    this.group.add(this.banner, this.lanterns);
    this.setMode(null);
  }

  setMode(mode: HolidayMode): void {
    this.banner.visible = mode === 'christmas';
    this.lanterns.visible = mode === 'springfest';
  }

  /* —— 字母旗 —— */
  private buildBanner(): THREE.Group {
    const g = new THREE.Group();
    const letters = WORDS.join('').split('');
    const rows = Math.ceil(letters.length / COLS);
    const { c, ctx } = makeCanvas(CELL.w * COLS, CELL.h * rows);
    letters.forEach((ch, i) => {
      const x = (i % COLS) * CELL.w;
      const y = Math.floor(i / COLS) * CELL.h;
      const color = COLORS[i % COLORS.length];
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.moveTo(6, 6);
      ctx.lineTo(CELL.w - 6, 6);
      ctx.lineTo(CELL.w / 2, CELL.h - 6);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#c9a050';
      ctx.stroke();
      ctx.fillStyle = color === '#e9dcc0' ? '#8c141b' : '#f0d38a';
      ctx.font = `bold 66px Georgia, ${HAND_CN}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, CELL.w / 2, 62);
      ctx.restore();
    });
    const tex = toTexture(c, { repeat: false, aniso: true });
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.18 });

    // 绳子：窗帘杆两端之间的一道下垂弧线（在窗帘前面）
    const z = CURTAIN.rodZ + 0.09;
    const x0 = CURTAIN.leftOuter + 0.08;
    const x1 = CURTAIN.rightOuter - 0.08;
    const yTop = CURTAIN.rodY - 0.3;
    const sag = 0.26;
    const at = (t: number) => new THREE.Vector3(x0 + (x1 - x0) * t, yTop - sag * 4 * t * (1 - t), z);
    const pts = Array.from({ length: 24 }, (_, i) => at(i / 23));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0025, 5), new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: 0.9 }), { cast: false }));

    // 旗子：两个单词之间空一格
    const slots = letters.length + 1;
    const pw = ((x1 - x0) / (slots + 1)) * 0.92;
    const ph = pw * (CELL.h / CELL.w);
    const parts: THREE.BufferGeometry[] = [];
    letters.forEach((_, i) => {
      const slot = i < WORDS[0].length ? i : i + 1;
      const t = (slot + 1) / (slots + 1);
      const p = at(t);
      const tan = at(Math.min(1, t + 0.01)).sub(at(Math.max(0, t - 0.01)));
      const q = new THREE.PlaneGeometry(pw, ph);
      // 图集 UV
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const uv = q.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, (col + uv.getX(k)) / COLS, 1 - (row + 1 - uv.getY(k)) / rows);
      }
      q.translate(0, -ph / 2, 0);
      q.rotateZ(Math.atan2(tan.y, tan.x) * 0.6);
      q.rotateY((i % 2 ? 1 : -1) * 0.12);
      q.translate(p.x, p.y, p.z);
      parts.push(q);
    });
    g.add(mesh(mergeGeometries(parts)!, mat, { cast: false }));
    return markDynamic(g);
  }

  /* —— 红灯笼 —— */
  private buildLanterns(): THREE.Group {
    const g = new THREE.Group();
    const { c, ctx } = makeCanvas(512, 256);
    ctx.fillStyle = '#b3121b';
    ctx.fillRect(0, 0, 512, 256);
    // 竖向骨架线
    ctx.strokeStyle = 'rgba(90,0,0,0.55)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.moveTo((i / 16) * 512, 0);
      ctx.lineTo((i / 16) * 512, 256);
      ctx.stroke();
    }
    ctx.fillStyle = '#f2c95c';
    ctx.font = `bold 120px ${HAND_CN}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const x of [128, 384]) ctx.fillText('福', x, 132);
    const tex = toTexture(c, { repeat: false });
    const red = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ff3a1a', emissiveMap: tex, emissiveIntensity: 0.9 });
    const gold = materials().gold;
    const body = new THREE.LatheGeometry(
      Array.from({ length: 17 }, (_, i) => {
        const t = i / 16;
        return new THREE.Vector2(0.02 + Math.sin(t * Math.PI) * 0.12, t * 0.24);
      }),
      32,
    );
    const capGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.025, 20);
    const tasselGeo = new THREE.CylinderGeometry(0.004, 0.022, 0.13, 12, 1, true);
    const tasselMat = new THREE.MeshStandardMaterial({ color: '#c8141e', roughness: 0.9, side: THREE.DoubleSide });
    const stringMat = new THREE.MeshStandardMaterial({ color: '#7a1010', roughness: 0.9 });
    for (const x of [CURTAIN.leftOuter + 0.28, CURTAIN.rightOuter - 0.28]) {
      const l = new THREE.Group();
      const y = CURTAIN.rodY - 0.62;
      l.add(mesh(body, red, { cast: false }));
      const top = mesh(capGeo, gold, { cast: false });
      top.position.y = 0.245;
      const bottom = mesh(capGeo, gold, { cast: false });
      bottom.position.y = -0.005;
      const tassel = mesh(tasselGeo, tasselMat, { cast: false });
      tassel.position.y = -0.08;
      l.add(top, bottom, tassel);
      const str = mesh(new THREE.CylinderGeometry(0.003, 0.003, CURTAIN.rodY - y - 0.25, 6), stringMat, { cast: false });
      str.position.y = 0.25 + (CURTAIN.rodY - y - 0.25) / 2;
      l.add(str);
      l.position.set(x, y, CURTAIN.rodZ + 0.1);
      g.add(l);
    }
    return markDynamic(g);
  }
}
