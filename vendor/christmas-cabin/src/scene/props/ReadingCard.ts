/**
 * 拿到眼前阅读的纸片（全工程唯一的“阅读层”，替代原来的网页弹窗）：
 *   - 兑换券：拆开礼盒后，券从盒口飞到镜头前；圣诞信：同样从金色礼盒里飞出来
 *   - 打开时进入 'card' 机位（和全景同一个镜头位置，只是让场景里其它物体暂时不可点），
 *     背后淡淡压暗一层；点任意处 / 返回 / 闲置 90 秒都会把纸片送回盒子
 *   - 两块纸片的网格、材质、画布都在启动时建好，打开时只重画画布
 */
import * as THREE from 'three';
import { animator, ease, type Tween } from '../../app/Animator';
import { now } from '../../app/calendar';
import { audio } from '../../audio/AudioEngine';
import { SHOTS } from '../../config/layout';
import { PERSONAL, currentSignature, type GiftCard } from '../../config/personal';
import { fitScale } from '../../interaction/CameraRig';
import type { Interaction } from '../../interaction/Interaction';
import { COUPON_PX, LETTER_PX, drawCoupon, drawLetter } from '../../textures/cards';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { markDynamic } from '../mergeStatic';

/** 阅读距离（米）：纸片放在全景镜头正前方这么远 */
const DIST = 1.1;
const READ_GLOW = 0.8;

interface Sheet {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  /** 纸片的半宽 / 半高（米）：窄屏上按它缩小到能完整看见 */
  halfW: number;
  halfH: number;
}

export class ReadingCard {
  readonly group = new THREE.Group();
  private coupon: Sheet;
  private letter: Sheet;
  private dim: THREE.Mesh;
  private dimMat: THREE.MeshBasicMaterial;
  private readPos = new THREE.Vector3();
  private readQuat = new THREE.Quaternion();
  private anim: Tween | null = null;
  private active: Sheet | null = null;

  constructor(private readonly interaction: Interaction) {
    this.group.name = 'reading-card';
    const cam = SHOTS.overview.position;
    const dir = SHOTS.overview.target.clone().sub(cam).normalize();
    this.readPos.copy(cam).addScaledVector(dir, DIST);
    const look = new THREE.Object3D();
    look.position.copy(this.readPos);
    look.lookAt(cam);
    this.readQuat.copy(look.quaternion);

    this.coupon = this.sheet(COUPON_PX.w, COUPON_PX.h, 0.56);
    this.letter = this.sheet(LETTER_PX.w, LETTER_PX.h, 0.4);

    // 背后的压暗层：盖满视野，让纸片成为焦点（按最极端的屏幕比例留足：竖屏手机最高、带鱼屏最宽）
    const visH = 2 * (DIST + 0.25) * Math.tan(THREE.MathUtils.degToRad(SHOTS.overview.fov / 2)) * 2;
    this.dimMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false, depthTest: false });
    this.dim = new THREE.Mesh(new THREE.PlaneGeometry(visH * 2.4, visH), this.dimMat);
    this.dim.position.copy(cam).addScaledVector(dir, DIST + 0.25);
    this.dim.quaternion.copy(this.readQuat);
    this.dim.renderOrder = 20;
    this.dim.visible = false;
    this.group.add(markDynamic(this.dim));
  }

  private sheet(pw: number, ph: number, width: number): Sheet {
    const { ctx, c } = makeCanvas(pw, ph);
    const tex = toTexture(c, { repeat: false, aniso: true });
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.02, roughness: 0.85, emissive: '#fff4e4', emissiveMap: tex, emissiveIntensity: READ_GLOW, depthTest: false, side: THREE.DoubleSide });
    const height = (width * ph) / pw;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    mesh.visible = false;
    mesh.renderOrder = 21;
    mesh.name = 'reading-sheet';
    this.group.add(markDynamic(mesh));
    return { mesh, mat, ctx, tex, halfW: width / 2, halfH: height / 2 };
  }

  /** 兑换券：从 from（礼盒口，世界坐标）飞出；收起后调用 done */
  showCoupon(card: GiftCard, from: THREE.Vector3, done: () => void): void {
    drawCoupon(this.coupon.ctx, card, currentSignature());
    this.coupon.tex.needsUpdate = true;
    this.open(this.coupon, from, done);
  }

  /** 圣诞信 */
  showLetter(from: THREE.Vector3, done: () => void): void {
    const { title, body } = PERSONAL.christmasLetter;
    drawLetter(this.letter.ctx, title, body, currentSignature(), now().getFullYear());
    this.letter.tex.needsUpdate = true;
    this.open(this.letter, from, done);
  }

  private open(s: Sheet, from: THREE.Vector3, done: () => void): void {
    if (this.active) return done();
    this.active = s;
    audio.play('flip');
    const fromQuat = this.readQuat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.2, 0.6, 0.4)));
    s.mesh.visible = true;
    this.dim.visible = true;
    this.fly(s, from, fromQuat, 0.08, true);
    // 'card' 机位 = 全景同一位置：镜头不动，只是场景里其它物体此刻不可点；退出这一层时送回纸片
    this.interaction.push('card', () => this.close(from, fromQuat, done));
  }

  private close(to: THREE.Vector3, toQuat: THREE.Quaternion, done: () => void): void {
    const s = this.active;
    if (!s) return done();
    audio.play('flip');
    this.fly(s, to, toQuat, 0.08, false, () => {
      s.mesh.visible = false;
      this.dim.visible = false;
      this.active = null;
      done();
    });
  }

  /**
   * inward = true：盒口 → 眼前；false：（当前位置）→ 盒口。
   * 收回总是从纸片此刻的位置出发：还在飞来的途中被点了一下，也会顺滑地掉头飞回去
   */
  private fly(s: Sheet, box: THREE.Vector3, boxQuat: THREE.Quaternion, boxScale: number, inward: boolean, onDone?: () => void): void {
    this.anim?.cancel();
    if (inward) {
      s.mesh.position.copy(box);
      s.mesh.quaternion.copy(boxQuat);
      s.mesh.scale.setScalar(boxScale);
    }
    const p0 = s.mesh.position.clone();
    const q0 = s.mesh.quaternion.clone();
    const s0 = s.mesh.scale.x;
    const p1 = inward ? this.readPos : box;
    const q1 = inward ? this.readQuat : boxQuat;
    // 拿到眼前：宽屏上原大；竖屏 / 手机上缩小到整张都看得见
    const s1 = inward ? fitScale(SHOTS.card.fov, DIST, s.halfW, s.halfH) : boxScale;
    const d0 = this.dimMat.opacity;
    const d1 = inward ? 0.42 : 0;
    this.anim = animator.tween({
      duration: inward ? 1.15 : 0.9,
      ease: ease.inOutCubic,
      onUpdate: (k) => {
        s.mesh.position.lerpVectors(p0, p1, k);
        // 弧线：先向上抛起再落到眼前（从半路掉头时弧线相应变低）
        s.mesh.position.y += Math.sin(k * Math.PI) * 0.18 * Math.min(1, p0.distanceTo(p1) / 3);
        s.mesh.quaternion.slerpQuaternions(q0, q1, k);
        s.mesh.scale.setScalar(s0 + (s1 - s0) * k);
        this.dimMat.opacity = d0 + (d1 - d0) * k;
      },
      onComplete: () => {
        this.anim = null;
        onDone?.();
      },
    });
  }
}
