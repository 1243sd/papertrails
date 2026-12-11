/**
 * 墙顶垂花（位置见 config/layout.ts 的 WALL_GARLAND）：沿墙顶一圈松枝垂花，从左墙到右墙，
 * 遇到壁炉烟囱就沿着它的侧面绕过去；挂在墙上（不悬空），每个挂点一个红丝绒蝴蝶结。
 * 松针、小灯、装饰球和壁炉架花环同一套，上下呼应；小灯跟着树灯的灯效 / 音乐律动。
 * 墙顶离所有灯都远：松针、蝴蝶结、装饰球都接住天花板方向那层炉火 / 树灯的暖光（ceilingGlow，和墙纸同一份）。
 * 左边书架上方是桌面图标区：那一段只有松枝，不放灯。
 *
 * 点它：整条花环像被碰了一下，轻轻晃几下停住，碰到的地方落下一撮金色星光，配一串铃铛声。
 */
import * as THREE from 'three';
import { animator, ease } from '../app/Animator';
import { audio } from '../audio/AudioEngine';
import { FIREPLACE, ROOM, SHELF, WALL_GARLAND } from '../config/layout';
import { particles } from '../effects/Particles';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { Rng } from '../utils/random';
import { ceilingGlow } from './ceilingGlow';
import { createFairyLights, createSprigs, type SprigPlacement } from './Foliage';
import { addGlow, createGlowUniforms } from './helpers';
import { materials } from './materials';
import { markDynamic } from './mergeStatic';
import { ribbonBow } from './ribbon';

/** 离墙面的距离（松枝的芯） */
const OFF = 0.045;

export class WallGarland {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];
  private swaying = false;

  constructor() {
    this.group.name = 'wall-garland';
    const { hookY, sag, spacing } = WALL_GARLAND;
    const zb = ROOM.backZ + OFF;
    const zf = FIREPLACE.breastFront + OFF;
    const bx0 = FIREPLACE.x - FIREPLACE.breastHalfWidth - OFF;
    const bx1 = FIREPLACE.x + FIREPLACE.breastHalfWidth + OFF;

    // 挂点：沿墙的折线（后墙 → 烟囱左侧面 → 烟囱正面 → 右侧面 → 后墙），长的段按 spacing 等分，转角处都有挂点
    const corners: [number, number][] = [
      [ROOM.minX + 0.05, zb],
      [bx0, zb],
      [bx0, zf],
      [bx1, zf],
      [bx1, zb],
      [ROOM.maxX - 0.05, zb],
    ];
    const hooks: THREE.Vector3[] = [];
    for (let i = 0; i < corners.length - 1; i++) {
      const [ax, az] = corners[i];
      const [bx, bz] = corners[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / spacing));
      for (let k = 0; k < n; k++) hooks.push(new THREE.Vector3(ax + ((bx - ax) * k) / n, hookY, az + ((bz - az) * k) / n));
    }
    hooks.push(new THREE.Vector3(corners[corners.length - 1][0], hookY, corners[corners.length - 1][1]));

    // 花环绕挂点连线前后晃：整体放进一个以挂点高度为轴的组里
    const swing = markDynamic(new THREE.Group());
    swing.position.set(0, hookY, zb);
    this.group.add(swing);
    const local = (p: THREE.Vector3) => p.clone().sub(swing.position);

    const path: THREE.Vector3[] = [];
    for (let i = 0; i < hooks.length - 1; i++) {
      const a = hooks[i];
      const b = hooks[i + 1];
      const len = a.distanceTo(b);
      const s = sag * Math.min(1, len / spacing);
      const steps = Math.max(4, Math.round(len * 60));
      // 垂下时朝房间里略微鼓出（沿这一段墙面的法线方向）
      const nx = Math.abs(b.z - a.z) > Math.abs(b.x - a.x) ? (a.x < FIREPLACE.x ? -1 : 1) : 0;
      const nz = nx === 0 ? 1 : 0;
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const d = Math.sin(t * Math.PI);
        path.push(local(new THREE.Vector3(a.x + (b.x - a.x) * t + nx * 0.03 * d, hookY - s * d, a.z + (b.z - a.z) * t + nz * 0.03 * d)));
      }
    }
    path.push(local(hooks[hooks.length - 1]));

    // 自己那串小灯照在松针上的暖光：一条贴着墙顶、横贯整面墙的扁光带（只作用在花环自己的材质上）
    const ownLights = createGlowUniforms(new THREE.Vector3(FIREPLACE.x + 0.6, hookY - sag * 0.5, zb + 0.15), '#ffc27a', new THREE.Vector3(5.5, 0.35, 0.6));
    ownLights.uGlowStrength.value = 1.1;
    const lit = <T extends THREE.MeshStandardMaterial>(m: T): T => {
      addGlow(m, ceilingGlow.fire);
      addGlow(m, ceilingGlow.tree);
      addGlow(m, ownLights);
      return m;
    };

    const rng = new Rng(7311);
    const up = new THREE.Vector3(0, 1, 0);
    const sprigs: SprigPlacement[] = [];
    for (const p of path) {
      for (let k = 0; k < 2; k++) {
        sprigs.push({
          base: p.clone().add(new THREE.Vector3(rng.range(-0.025, 0.025), rng.range(-0.03, 0.03), rng.range(-0.02, 0.03))),
          dir: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.8, 0.5), rng.range(0.15, 1.0)).normalize(),
          up,
          length: rng.range(0.12, 0.2),
          width: rng.range(0.09, 0.12),
          tint: rng.range(0.55, 0.82),
          twist: rng.range(-1.2, 1.2),
        });
      }
    }
    const needles = createSprigs(sprigs, '#e4eedc');
    needles.material = lit((needles.material as THREE.MeshStandardMaterial).clone());
    swing.add(needles);

    const lightsAt: THREE.Vector3[] = [];
    const span = path.filter((p) => p.x + swing.position.x > SHELF.maxX + 0.1);
    for (let i = 0; i < 70; i++) {
      const p = span[Math.floor(((i + rng.float()) / 70) * (span.length - 1))];
      lightsAt.push(p.clone().add(new THREE.Vector3(rng.range(-0.04, 0.04), rng.range(-0.05, 0.02), rng.range(0.02, 0.06))));
    }
    swing.add(createFairyLights(lightsAt, () => rng.float()));

    // 装饰球：每段垂花最低处一对
    const ballMat = lit(new THREE.MeshStandardMaterial({ metalness: 0.75, roughness: 0.28 }));
    const lows: THREE.Vector3[] = [];
    for (let i = 0; i < hooks.length - 1; i++) {
      if (hooks[i].distanceTo(hooks[i + 1]) < 0.5) continue; // 烟囱侧面那两小段不挂
      const mid = hooks[i].clone().lerp(hooks[i + 1], 0.5);
      for (const off of [-0.09, 0.09]) lows.push(local(mid.clone().add(new THREE.Vector3(off, -sag * 0.97 - 0.035, 0.065))));
    }
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), ballMat, lows.length);
    const colors = ['#7a1018', '#c09040', '#d8c49a', '#7a1018'].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4();
    lows.forEach((p, i) => {
      const r = i % 2 ? 0.026 : 0.032;
      m4.makeScale(r, r, r).setPosition(p.x, p.y, p.z);
      balls.setMatrixAt(i, m4);
      balls.setColorAt(i, colors[i % colors.length]);
    });
    swing.add(balls);

    // 每个挂点一个蝴蝶结（两端贴着侧墙的不放）；烟囱转角的挂点蝴蝶结朝向转角外侧
    const velvet = lit(materials().velvet.clone());
    hooks.slice(1, -1).forEach((h) => {
      const bow = ribbonBow(velvet, { width: 0.045, loopScale: 2.3 });
      const p = local(h);
      bow.position.set(p.x, p.y - 0.015, p.z + 0.04);
      swing.add(bow);
    });

    const hb = hitbox(new THREE.BoxGeometry(ROOM.maxX - ROOM.minX, sag + 0.25, zf - zb + 0.25), (ROOM.minX + ROOM.maxX) / 2, hookY - sag / 2, (zb + zf) / 2 + 0.05);
    this.group.add(hb);
    this.interactives.push({
      id: 'wall-garland',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => (this.swaying ? '花环 · 还在晃' : '花环 · 碰一下'),
      onClick: (hit) => {
        audio.play('bells');
        particles().burst(hit.point.clone().setY(hookY - sag * 0.8), {
          count: 14,
          mix: [0, 1, 0],
          dir: new THREE.Vector3(0, -1, 0.4),
          spread: 0.7,
          speed: [0.15, 0.45],
          jitter: 0.12,
          size: 0.7,
        });
        if (this.swaying) return;
        this.swaying = true;
        animator.tween({
          duration: 2.4,
          ease: ease.linear,
          onUpdate: (_k, t) => (swing.rotation.x = Math.sin(t * Math.PI * 6) * 0.05 * Math.pow(1 - t, 1.6)),
          onComplete: () => {
            swing.rotation.x = 0;
            this.swaying = false;
          },
        });
      },
    });
  }
}
