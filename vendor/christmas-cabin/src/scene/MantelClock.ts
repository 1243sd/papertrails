/**
 * 壁炉架上的复古机械座钟（拿破仑帽造型），指针实时同步系统时间。
 * 秒针按机械钟习惯“一跳一跳”走，每次跳动带极短的回弹缓动。
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { audio } from '../audio/AudioEngine';
import { FIREPLACE, MANTEL_Z } from '../config/layout';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { clockDialTexture } from '../textures/procedural';
import { mesh, worldUV } from './helpers';
import { materials } from './materials';

function handShape(len: number, width: number, tail: number, spade: boolean): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-width * 0.5, -tail);
  s.lineTo(width * 0.5, -tail);
  s.lineTo(width * 0.35, len * 0.72);
  if (spade) {
    s.lineTo(width * 1.6, len * 0.8);
    s.lineTo(0, len);
    s.lineTo(-width * 1.6, len * 0.8);
  } else {
    s.lineTo(0, len);
  }
  s.lineTo(-width * 0.35, len * 0.72);
  s.lineTo(-width * 0.5, -tail);
  return s;
}

export class MantelClock {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private hour: THREE.Mesh;
  private minute: THREE.Mesh;
  private second: THREE.Mesh;

  constructor() {
    this.group.name = 'mantel-clock';
    const M = materials();

    // 机身：拿破仑帽轮廓挤出
    const body = new THREE.Shape();
    body.moveTo(-0.27, 0);
    body.lineTo(0.27, 0);
    body.lineTo(0.27, 0.1);
    body.quadraticCurveTo(0.265, 0.142, 0.2, 0.152);
    body.bezierCurveTo(0.13, 0.162, 0.15, 0.32, 0.0, 0.322);
    body.bezierCurveTo(-0.15, 0.32, -0.13, 0.162, -0.2, 0.152);
    body.quadraticCurveTo(-0.265, 0.142, -0.27, 0.1);
    body.lineTo(-0.27, 0);
    const bodyGeo = new THREE.ExtrudeGeometry(body, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 32,
    });
    worldUV(bodyGeo, 'x', 1);
    bodyGeo.translate(0, 0.035, -0.055);
    this.group.add(mesh(bodyGeo, M.walnutGloss));

    // 底座 + 铜脚 + 铜饰线
    const base = mesh(worldUV(new RoundedBoxGeometry(0.6, 0.03, 0.16, 2, 0.008), 'x'), M.walnutGloss);
    base.position.y = 0.02;
    this.group.add(base);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const foot = mesh(new THREE.SphereGeometry(0.016, 12, 8), M.brass);
        foot.position.set(sx * 0.26, 0.008, sz * 0.06);
        foot.scale.y = 0.6;
        this.group.add(foot);
      }
    }
    const trim = mesh(new THREE.BoxGeometry(0.56, 0.008, 0.005), M.brass);
    trim.position.set(0, 0.05, 0.068);
    this.group.add(trim);

    // 表盘 + 铜圈 + 玻璃
    const dialY = 0.19;
    const r = 0.092;
    const zf = 0.066;
    const dialMat = new THREE.MeshStandardMaterial({ map: clockDialTexture(), roughness: 0.6 });
    const dial = mesh(new THREE.CircleGeometry(r, 48), dialMat, { cast: false });
    dial.position.set(0, dialY, zf);
    this.group.add(dial);
    const bezel = mesh(new THREE.TorusGeometry(r + 0.004, 0.009, 12, 48), M.brass);
    bezel.position.set(0, dialY, zf + 0.002);
    this.group.add(bezel);
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(r * 3, 32, 8, 0, Math.PI * 2, 0, 0.34),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.08, depthWrite: false }),
    );
    glass.rotation.x = Math.PI / 2;
    glass.position.set(0, dialY, zf - r * 3 * Math.cos(0.34) + 0.012);
    glass.renderOrder = 5;
    this.group.add(glass);
    // 顶部铜尖饰
    const finial = mesh(new THREE.SphereGeometry(0.014, 12, 10), M.brass);
    finial.position.set(0, 0.36, 0);
    this.group.add(finial);

    // 指针（蓝钢）
    const steel = new THREE.MeshStandardMaterial({ color: '#141824', metalness: 0.85, roughness: 0.3 });
    const handGeo = (s: THREE.Shape) => new THREE.ExtrudeGeometry(s, { depth: 0.0015, bevelEnabled: false });
    this.hour = mesh(handGeo(handShape(r * 0.52, 0.0085, 0.012, true)), steel, { receive: false });
    this.minute = mesh(handGeo(handShape(r * 0.78, 0.0065, 0.014, true)), steel, { receive: false });
    this.second = mesh(handGeo(handShape(r * 0.86, 0.0022, 0.022, false)), new THREE.MeshStandardMaterial({ color: '#8a1a14', metalness: 0.4, roughness: 0.4 }), {
      receive: false,
    });
    const hands = [this.hour, this.minute, this.second];
    hands.forEach((h, i) => {
      h.position.set(0, dialY, zf + 0.002 + i * 0.002);
      this.group.add(h);
    });
    const cap = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 12), M.brass);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, dialY, zf + 0.009);
    this.group.add(cap);

    this.group.position.set(FIREPLACE.x, FIREPLACE.shelfTop, MANTEL_Z - 0.015);
    this.update();

    const hb = hitbox(new THREE.BoxGeometry(0.6, 0.42, 0.22), 0, 0.2, 0.02);
    this.group.add(hb);
    this.interactive = {
      id: 'clock',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => {
        const d = new Date();
        return `座钟 · 现在是 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
      },
      onClick: () => audio.play('clock'),
    };
  }

  /** 本地时区偏移（毫秒），每分钟刷新一次（跨夏令时也能跟上），帧循环里只做整数运算、不 new Date */
  private tzOffset = -new Date().getTimezoneOffset() * 60000;
  private tzCheckedAt = 0;

  update(): void {
    const utc = Date.now();
    if (utc - this.tzCheckedAt > 60000) {
      this.tzCheckedAt = utc;
      this.tzOffset = -new Date(utc).getTimezoneOffset() * 60000;
    }
    const local = utc + this.tzOffset;
    const ms = local % 1000;
    const s = Math.floor(local / 1000) % 60;
    const m = Math.floor(local / 60000) % 60;
    const h = Math.floor(local / 3600000) % 12;
    // 机械秒针：前 120ms 内完成跳动并带轻微回弹
    const p = Math.min(1, ms / 120);
    const tick = p < 1 ? 1 - Math.pow(1 - p, 3) + Math.sin(p * Math.PI) * 0.15 : 1;
    const sec = s - 1 + tick;
    const TAU = Math.PI * 2;
    this.second.rotation.z = -(sec / 60) * TAU;
    this.minute.rotation.z = -((m + s / 60) / 60) * TAU;
    this.hour.rotation.z = -((h + m / 60) / 12) * TAU;
  }
}
