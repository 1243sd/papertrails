/**
 * 镜头：机位之间平滑运镜（运镜期间 60 FPS），全景下叠加极轻的鼠标视差。
 * 机位只在 config/layout.ts 的 SHOTS 定义；不同屏幕比例的视场角换算也只在这里做（frameHalfTan，唯一来源）。
 */
import * as THREE from 'three';
import { CAMERA, SHOTS, type ShotName } from '../config/layout';
import { animator, ease, type Tween } from '../app/Animator';
import { audio } from '../audio/AudioEngine';

const tmp = new THREE.Vector3();

/**
 * 画面比例适配（唯一来源）：机位的视场角都是按 16:9 设计的，这里换算成任意屏幕上实际的半视角正切。
 *   - 比 16:9 窄（16:10、3:2、4:3、竖屏）：以「铺满」为主——画面上下基本保持 16:9 的取景
 *     （垂直视角只按 (16:9 ÷ 屏幕比例)^NARROW_SPLIT 微微加大：16:10 上下各多 1.6%），宽度不够就裁两侧。
 *     加大垂直视角去保住两侧（旧做法）会在画面顶上多露出一整条空天花板、底下多露一片空地板——
 *     多出来的不是内容而是空白；裁两侧丢的只是书架和扶手椅的边。
 *     裁的位置偏右（NARROW_ANCHOR）：左侧书架是桌面图标区，要尽量留住；右边裁掉的是扶手椅和窗帘外沿。
 *     全景下指针移向右边，镜头会平移过去，裁掉的部分看得到（见 update 里的「窄屏环视」）。
 *     最多加大到 NARROW_MAX 倍，再窄（竖屏 / 手机）就只裁两侧，保住中间的树 · 壁炉 · 茶几
 *   - 比 16:9 宽：到 21:9 为止垂直视角不变（多看一点房间两侧）；更宽的带鱼屏（32:9）上下最多裁掉 WIDE_CROP，
 *     少露一些两侧的空墙，又不会把树顶的星星和茶几裁掉
 * 返回 v = tan(垂直半视角)，h = tan(水平半视角)。
 */
const NARROW_SPLIT = 0.3;
const NARROW_MAX = 1.6;
/**
 * 窄屏裁切的落点：-1 = 只裁右边，0 = 两边平均裁，1 = 只裁左边。
 * -0.5：16:10 左边只裁约 1.8%，右边约 5.3%（指针在屏幕正中时；指针往右移，镜头往右平移）
 */
const NARROW_ANCHOR = -0.5;
const WIDE_ASPECT = 21 / 9;
const WIDE_CROP = 0.85;
export function frameHalfTan(designFov: number, aspect: number): { v: number; h: number } {
  const t0 = Math.tan(THREE.MathUtils.degToRad(designFov / 2));
  const k =
    aspect < CAMERA.designAspect
      ? Math.min(Math.pow(CAMERA.designAspect / aspect, NARROW_SPLIT), NARROW_MAX)
      : Math.min(1, Math.max(WIDE_ASPECT / aspect, WIDE_CROP));
  const v = t0 * k;
  return { v, h: v * aspect };
}

/** 当前屏幕宽高比（resize 时由 CameraRig.setAspect 写入）：镜头前的阅读纸片 / 照片按它缩放，保证完整显示 */
export const viewport = { aspect: 16 / 9 };

/**
 * 放在镜头正前方 distance 处、半宽 halfW / 半高 halfH 的东西，要缩小多少才能完整显示在当前屏幕里（留 margin 的边）。
 * 不需要缩小时返回 1（宽屏上不会放大）。
 */
export function fitScale(designFov: number, distance: number, halfW: number, halfH: number, margin = 0.88): number {
  const { v, h } = frameHalfTan(designFov, viewport.aspect);
  return Math.min(1, (margin * distance * h) / halfW, (margin * distance * v) / halfH);
}

export class CameraRig {
  shot: ShotName = 'overview';
  private readonly pos = SHOTS.overview.position.clone();
  private readonly target = SHOTS.overview.target.clone();
  private baseFov: number = SHOTS.overview.fov;
  private aspect = 16 / 9;
  private parallax = new THREE.Vector2();
  private parallaxWeight = 1;
  /** 窄屏环视的权重（只在全景、不运镜时为 1；拿起纸片阅读时回到正中，纸片才在画面中央） */
  private panWeight = 1;
  private moving: Tween | null = null;
  private lastFov = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  get isMoving(): boolean {
    return !!this.moving && !this.moving.done;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect;
    viewport.aspect = aspect;
    this.lastFov = 0;
  }

  /** 当前（按屏幕比例换算后）的垂直视场角，度 */
  get fov(): number {
    return THREE.MathUtils.radToDeg(2 * Math.atan(frameHalfTan(this.baseFov, this.aspect).v));
  }

  /** 某个机位最终的相机姿态（拍立得飞到镜头前时要用） */
  static poseOf(name: ShotName): { position: THREE.Vector3; target: THREE.Vector3 } {
    return { position: SHOTS[name].position, target: SHOTS[name].target };
  }

  goTo(name: ShotName, duration = 1.6, onDone?: () => void): void {
    this.moving?.cancel();
    const fromPos = this.pos.clone();
    const fromTarget = this.target.clone();
    const fromFov = this.baseFov;
    const to = SHOTS[name];
    this.shot = name;
    // 目标姿态和当前完全一样（全景 ⇄ 阅读纸片层）：不运镜，直接切换——否则这段“假运镜”会白白屏蔽点击
    if (fromPos.distanceToSquared(to.position) < 1e-8 && fromTarget.distanceToSquared(to.target) < 1e-8 && Math.abs(fromFov - to.fov) < 1e-4) {
      this.moving = null;
      onDone?.();
      return;
    }
    // 运镜时一声很轻的空气掠过声（所有机位切换都走这里）
    audio.play('move');
    // 两个机位离得越远，路径中段抬得越高，像摇臂而不是平移
    const lift = Math.min(0.25, fromPos.distanceTo(to.position) * 0.06);
    this.moving = animator.tween({
      duration,
      ease: ease.inOutCubic,
      onUpdate: (k) => {
        this.pos.lerpVectors(fromPos, to.position, k);
        this.pos.y += Math.sin(Math.PI * k) * lift;
        this.target.lerpVectors(fromTarget, to.target, k);
        this.baseFov = fromFov + (to.fov - fromFov) * k;
      },
      onComplete: () => {
        this.moving = null;
        onDone?.();
      },
    });
  }

  /** mouse：-1..1 的归一化指针坐标 */
  update(dt: number, mouse: THREE.Vector2, parallaxEnabled: boolean): void {
    const wantParallax = parallaxEnabled && this.shot === 'overview' && !this.isMoving ? 1 : 0;
    const kw = 1 - Math.exp(-dt * 2.5);
    this.parallaxWeight += (wantParallax - this.parallaxWeight) * kw;
    const k = 1 - Math.exp(-dt * 1.8);
    this.parallax.x += (mouse.x - this.parallax.x) * k;
    this.parallax.y += (mouse.y - this.parallax.y) * k;
    const w = this.parallaxWeight;
    const px = this.parallax.x * CAMERA.parallax.x * w;
    const py = this.parallax.y * CAMERA.parallax.y * w;
    // 窄屏环视：16:10 / 3:2 / 竖屏上两侧有一部分出了画。指针在屏幕正中时停在 NARROW_ANCHOR（偏左，保住图标区的书架），
    // 指针移向哪边镜头就平移到哪边，最远刚好看到 16:9 构图的边缘；16:9 及更宽的屏幕上 spare = 0，没有任何变化。
    // 不受「鼠标视差」开关影响（关了就够不着两侧的东西）
    const wantPan = this.shot === 'overview' && !this.isMoving ? 1 : 0;
    this.panWeight += (wantPan - this.panWeight) * kw;
    const t0 = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
    const spare = Math.max(0, t0 * CAMERA.designAspect - frameHalfTan(this.baseFov, this.aspect).h);
    const dist = this.pos.distanceTo(this.target);
    const mx = this.parallax.x;
    const u = mx < 0 ? NARROW_ANCHOR + (NARROW_ANCHOR + 1) * mx : NARROW_ANCHOR + (1 - NARROW_ANCHOR) * mx;
    const pan = u * spare * dist * this.panWeight;
    this.camera.position.set(this.pos.x + px + pan, this.pos.y - py, this.pos.z);
    tmp.set(this.target.x + px * 0.35 + pan, this.target.y, this.target.z);
    this.camera.lookAt(tmp);

    const fov = this.fov;
    if (Math.abs(fov - this.lastFov) > 1e-4 || this.camera.aspect !== this.aspect) {
      this.lastFov = fov;
      this.camera.fov = fov;
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
    }
  }
}
