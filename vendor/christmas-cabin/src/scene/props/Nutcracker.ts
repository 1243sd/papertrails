/**
 * 胡桃夹子士兵（约 0.33 m 高），按车床木偶的做法：每一段都是车削轮廓（底座、靴、裤、收腰下摆的上衣、
 * 蛋形的头、上口外翻的高筒军帽），再加彩绘与小配件：
 *   金纽扣双排 + 胸前金色盘扣、白色斜挎带、黑腰带金扣、带流苏的金肩章、白手套与袖口、手持金色权杖；
 *   彩绘大眼睛、立体鼻子、白色卷翘八字胡、蓬松白发与白胡子（壳层绒毛）、帽徽金星、红色羽毛（绒毛）。
 * 下颌连同胡子可以开合。点击：下巴“咔嚓”开合两下，整个人原地小跳一下。
 */
import * as THREE from 'three';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { nutcrackerFaceTexture } from '../../textures/toys';
import { addFur } from '../fur';
import { mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

/** 车削：轮廓 [半径, 高度] 自下而上（法线朝外） */
const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export class Nutcracker {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private jaw = new THREE.Group();
  private body = new THREE.Group();
  private busy = false;

  constructor() {
    this.group.name = 'nutcracker';
    const M = materials();
    const gloss = { roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 };
    const red = new THREE.MeshPhysicalMaterial({ color: '#9a1520', ...gloss });
    const black = new THREE.MeshPhysicalMaterial({ color: '#141216', roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.1 });
    const white = new THREE.MeshPhysicalMaterial({ color: '#e9e3d6', roughness: 0.5, clearcoat: 0.25 });
    const green = new THREE.MeshPhysicalMaterial({ color: '#173a26', ...gloss });
    const skin = new THREE.MeshPhysicalMaterial({ map: nutcrackerFaceTexture(), roughness: 0.45, clearcoat: 0.35 });
    const flesh = new THREE.MeshPhysicalMaterial({ color: '#efc49c', roughness: 0.45, clearcoat: 0.35 });
    const hairMat = new THREE.MeshPhysicalMaterial({ color: '#f3efe6', roughness: 1, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff') });
    const plumeMat = new THREE.MeshPhysicalMaterial({ color: '#b3141e', roughness: 1, sheen: 0.8, sheenColor: new THREE.Color('#ff7070') });
    const gold = M.gold;

    // —— 底座（不动） ——
    this.group.add(mesh(lathe([[0, 0], [0.057, 0], [0.059, 0.005], [0.055, 0.011], [0.051, 0.015], [0.05, 0.02], [0, 0.02]], 48), green));
    const rim = mesh(new THREE.TorusGeometry(0.0565, 0.0018, 6, 48), gold, { cast: false });
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.006;
    this.group.add(rim);

    const B = markDynamic(this.body);
    this.group.add(B);
    markDynamic(this.jaw);

    for (const s of [-1, 1]) {
      // 靴：车削靴筒 + 前凸的靴尖 + 金色靴口
      const boot = mesh(lathe([[0, 0], [0.0165, 0], [0.0172, 0.006], [0.0152, 0.03], [0.0168, 0.048], [0.0158, 0.052], [0, 0.052]], 28), black);
      boot.position.set(s * 0.017, 0.02, 0);
      B.add(boot);
      const toe = mesh(new THREE.SphereGeometry(0.014, 18, 12), black);
      toe.scale.set(0.95, 0.6, 1.3);
      toe.position.set(s * 0.017, 0.026, 0.01);
      B.add(toe);
      const bootRing = mesh(new THREE.TorusGeometry(0.0162, 0.0016, 6, 28), gold, { cast: false });
      bootRing.rotation.x = Math.PI / 2;
      bootRing.position.set(s * 0.017, 0.07, 0);
      B.add(bootRing);
      // 白裤腿
      const leg = mesh(lathe([[0, 0], [0.0155, 0], [0.0168, 0.03], [0.0175, 0.056], [0, 0.056]], 28), white);
      leg.position.set(s * 0.017, 0.071, 0);
      B.add(leg);
    }

    // 上衣：收腰、下摆外翻、肩部圆润
    B.add(
      mesh(
        lathe([
          [0, 0.12],
          [0.041, 0.12],
          [0.0425, 0.125],
          [0.036, 0.137],
          [0.0325, 0.152],
          [0.033, 0.172],
          [0.0365, 0.192],
          [0.035, 0.203],
          [0.026, 0.211],
          [0, 0.213],
        ]),
        red,
      ),
    );
    const hem = mesh(new THREE.TorusGeometry(0.0418, 0.0018, 6, 40), gold, { cast: false });
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.1215;
    B.add(hem);
    // 黑腰带 + 金扣
    B.add(mesh(lathe([[0, 0.135], [0.0352, 0.135], [0.0348, 0.144], [0, 0.144]], 40), black));
    const buckle = mesh(new THREE.BoxGeometry(0.013, 0.012, 0.004), gold, { cast: false });
    buckle.position.set(0, 0.1395, 0.0352);
    B.add(buckle);
    // 白色斜挎带：贴着上衣表面从左肩斜到右腰
    const sash: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const y = 0.205 - t * 0.062;
      const a = Math.PI / 2 + 0.95 - t * 1.9;
      const r = 0.0355 - Math.sin(t * Math.PI) * 0.003 + 0.0016;
      sash.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const sashMesh = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sash), 32, 0.0032, 6), white, { cast: false });
    B.add(sashMesh);
    // 双排金扣 + 胸前三道金色盘扣
    for (let i = 0; i < 3; i++) {
      const y = 0.156 + i * 0.015;
      const r = 0.033 + (y - 0.152) * 0.18;
      for (const s of [-1, 1]) {
        const btn = mesh(new THREE.SphereGeometry(0.0028, 10, 8), gold, { cast: false });
        btn.position.set(s * 0.011, y, Math.sqrt(r * r - 0.011 * 0.011) + 0.0012);
        B.add(btn);
      }
      const frog = mesh(new THREE.CapsuleGeometry(0.0012, 0.016, 3, 6), gold, { cast: false });
      frog.rotation.z = Math.PI / 2;
      frog.position.set(0, y, r + 0.0012);
      B.add(frog);
    }

    for (const s of [-1, 1]) {
      // 肩章：金色圆盘 + 一圈流苏
      const ep = mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 20), gold, { cast: false });
      ep.position.set(s * 0.034, 0.207, 0);
      ep.rotation.z = s * 0.35;
      B.add(ep);
      for (let k = 0; k < 7; k++) {
        const a = (k / 6) * Math.PI - Math.PI / 2;
        const fr = mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.011, 4), gold, { cast: false });
        fr.position.set(s * (0.034 + Math.cos(a) * 0.0105 + 0.004), 0.2, Math.sin(a) * 0.0105);
        fr.rotation.z = s * 0.35;
        B.add(fr);
      }
      // 手臂：微弯的锥管，白袖口 + 白手套
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.035, 0.203, 0),
        new THREE.Vector3(s * 0.045, 0.175, 0.003),
        new THREE.Vector3(s * 0.046, 0.148, 0.012),
      ]);
      B.add(mesh(taperedTube(armCurve, 16, 14, (t) => 0.0108 - 0.0018 * t), red));
      const cuff = mesh(new THREE.CylinderGeometry(0.0098, 0.0098, 0.006, 16), white);
      cuff.position.set(s * 0.046, 0.147, 0.013);
      cuff.rotation.x = 0.35;
      B.add(cuff);
      const glove = mesh(new THREE.SphereGeometry(0.0095, 16, 12), white);
      glove.scale.set(1, 1.15, 1);
      glove.position.set(s * 0.046, 0.138, 0.016);
      B.add(glove);
    }
    // 右手持金色权杖（杖头一颗金球 + 小尖）
    const staff = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.17, 10), gold);
    staff.position.set(0.046, 0.115, 0.019);
    B.add(staff);
    const orb = mesh(new THREE.SphereGeometry(0.0065, 14, 10), gold);
    orb.position.set(0.046, 0.203, 0.019);
    B.add(orb);
    const tip = mesh(new THREE.ConeGeometry(0.003, 0.012, 10), gold);
    tip.position.set(0.046, 0.215, 0.019);
    B.add(tip);

    // —— 头：蛋形车削（脸贴图正中 u=0.5 → 转 180° 朝前） ——
    const headGeo = lathe(
      [
        [0, 0.207],
        [0.019, 0.208],
        [0.0255, 0.214],
        [0.0275, 0.224],
        [0.0278, 0.234],
        [0.027, 0.244],
        [0.0245, 0.252],
        [0.02, 0.256],
        [0, 0.257],
      ],
      48,
    );
    const head = mesh(headGeo, skin);
    head.rotation.y = Math.PI;
    B.add(head);
    const nose = mesh(new THREE.SphereGeometry(0.0072, 16, 12), flesh);
    nose.scale.set(0.85, 1.1, 1.05);
    nose.position.set(0, 0.229, 0.027);
    B.add(nose);
    // 白发：耳后两团蓬松发卷
    for (const s of [-1, 1]) {
      const hair = mesh(new THREE.SphereGeometry(0.013, 20, 14), hairMat);
      hair.scale.set(0.75, 1.15, 1.1);
      hair.position.set(s * 0.024, 0.238, -0.008);
      B.add(hair);
      addFur(hair, { length: 0.0035, density: [90, 60], layers: 8, gravity: 0.001, rootShade: 0.3 });
    }
    // 八字胡：两撇卷翘的锥管
    const mustache: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.002, 0.221, 0.03),
        new THREE.Vector3(s * 0.012, 0.218, 0.028),
        new THREE.Vector3(s * 0.022, 0.221, 0.022),
        new THREE.Vector3(s * 0.027, 0.228, 0.017),
      ]);
      mustache.push(taperedTube(c, 16, 10, (t) => 0.0055 - 0.004 * t));
    }
    const mustacheMesh = mesh(mustache[0], hairMat);
    const mustacheMesh2 = mesh(mustache[1], hairMat);
    B.add(mustacheMesh, mustacheMesh2);

    // —— 下颌（白牙一排）+ 大白胡子：一起开合 ——
    this.jaw.position.set(0, 0.214, 0.014);
    const teeth = mesh(new THREE.BoxGeometry(0.022, 0.005, 0.008), white, { cast: false });
    teeth.position.set(0, 0.001, 0.012);
    this.jaw.add(teeth);
    const beard = mesh(new THREE.SphereGeometry(0.02, 24, 18), hairMat);
    beard.scale.set(1.15, 1.05, 0.62);
    beard.position.set(0, -0.012, 0.008);
    this.jaw.add(beard);
    addFur(beard, { length: 0.0045, density: [120, 70], layers: 10, gravity: 0.0018, rootShade: 0.3 });
    B.add(this.jaw);

    // —— 高筒军帽：上口外翻 + 金色帽箍与上沿 + 黑色帽檐 + 金星帽徽 + 金色颔带 + 红羽 ——
    B.add(mesh(lathe([[0, 0.251], [0.0285, 0.251], [0.029, 0.258], [0.0302, 0.29], [0.0325, 0.312], [0.0328, 0.318], [0.03, 0.319], [0, 0.319]], 40), black));
    for (const [y, r] of [
      [0.2555, 0.0292],
      [0.316, 0.0332],
    ]) {
      const ring = mesh(new THREE.TorusGeometry(r, 0.0022, 6, 40), gold, { cast: false });
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      B.add(ring);
    }
    const visor = mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.0025, 32, 1, false, -Math.PI / 2, Math.PI), black, { cast: false });
    visor.scale.set(1, 1, 0.6);
    visor.position.set(0, 0.2535, 0.008);
    visor.rotation.x = -0.12;
    B.add(visor);
    const star = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 ? 0.0045 : 0.0105;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const badge = mesh(new THREE.ExtrudeGeometry(star, { depth: 0.0015, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0006, bevelSegments: 1 }), gold, { cast: false });
    badge.position.set(0, 0.287, 0.0305);
    badge.rotation.x = -0.04;
    B.add(badge);
    const strap = mesh(new THREE.TorusGeometry(0.0275, 0.0011, 4, 32, Math.PI), gold, { cast: false });
    strap.rotation.set(0, 0, Math.PI);
    strap.scale.set(1, 0.9, 1);
    strap.position.set(0, 0.252, 0.003);
    B.add(strap);
    const plume = mesh(new THREE.SphereGeometry(0.01, 20, 14), plumeMat);
    plume.scale.set(0.8, 1.9, 0.8);
    plume.position.set(-0.012, 0.336, 0.01);
    plume.rotation.z = 0.25;
    B.add(plume);
    addFur(plume, { length: 0.004, density: [70, 70], layers: 8, gravity: -0.001, rootShade: 0.35 });

    const hb = hitbox(new THREE.BoxGeometry(0.12, 0.36, 0.12), 0, 0.18, 0);
    this.group.add(hb);
    this.interactive = {
      id: 'nutcracker',
      hitboxes: [hb],
      shots: ['table'],
      hint: () => '胡桃夹子 · 咔嚓',
      onClick: () => this.crack(),
    };
  }

  private crack(): void {
    if (this.busy) return;
    this.busy = true;
    audio.play('crack');
    animator.tween({
      duration: 0.75,
      ease: ease.linear,
      onUpdate: (_k, t) => {
        // 两次开合（0–0.4、0.4–0.75），同时小跳
        const phase = t < 0.53 ? t / 0.53 : (t - 0.53) / 0.47;
        this.jaw.rotation.x = Math.sin(phase * Math.PI) * 0.55;
        this.body.position.y = Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.012;
      },
      onComplete: () => {
        this.jaw.rotation.x = 0;
        this.body.position.y = 0;
        this.busy = false;
      },
    });
  }
}
