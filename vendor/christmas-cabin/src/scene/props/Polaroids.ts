/**
 * 圣诞树上的拍立得照片墙（1–8 张）：来自属性栏「照片文件夹」，没选文件夹时来自 personal.js。
 *   - 8 个挂点启动时一次建好，照片数变化只是显示 / 隐藏挂点、重画纸面，不新建任何对象
 *   - 挂在树冠朝向镜头的一侧，朝外并略微转向镜头，木夹子夹着
 *   - 点击：镜头推近圣诞树，照片从树上“飞”到眼前；再点：翻面看背面的留言与日期；
 *     点空白处 / 返回：照片飞回树上
 *   - 照片按原生相对路径加载（不 base64 内联）；文件不存在或浏览器禁止读取（file:// 跨域）时保留占位画
 */
import * as THREE from 'three';
import { animator, ease, type Tween } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { SHOTS, TREE } from '../../config/layout';
import { settings } from '../../app/settings';
import { MAX_PHOTOS, currentPhotos, type PhotoEntry } from '../../config/personal';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { loadLocalImage } from '../../textures/localImage';
import { softRectTexture } from '../../textures/procedural';
import { polaroidFaces, type PolaroidFaces } from '../../textures/romance';
import { ChristmasTree } from '../ChristmasTree';
import { mesh } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

const W = 0.15;
const H = (W * 620) / 512;
/** 挂点：[高度, 相对“正对镜头方向”的方位角偏移] */
const SLOTS: [number, number][] = [
  [2.08, -0.16],
  [1.8, 0.46],
  [1.55, -0.52],
  [1.3, 0.16],
  [1.02, -0.8],
  [0.92, 0.72],
  [1.68, -0.05],
  [0.72, 0.05],
];
const READ_DISTANCE = 0.5;
/** 挂在树上时的自发光：只留一点点，让相纸被树灯照亮而不是自己发白；拿到眼前阅读时再提亮 */
const HANG_GLOW = 0.025;
const READ_GLOW = 0.75;
/** 挂在树上时相纸压暗一档（拿到眼前时恢复纯白），让照片“嵌”进树影里 */
const HANG_PAPER = new THREE.Color('#cfc6b6');
const SHADOW_OPACITY = 0.55;

interface Photo {
  group: THREE.Group;
  shadow: THREE.Mesh;
  faces: PolaroidFaces;
  entry: PhotoEntry | null;
  /** 换照片时作废还在加载中的旧图 */
  loadToken: number;
  frontMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  hangPos: THREE.Vector3;
  hangQuat: THREE.Quaternion;
}

export class Polaroids {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];
  private photos: Photo[] = [];
  /** 当前实际挂出来的张数 */
  private count = 0;
  private openIndex = -1;
  private flipped = false;
  private anim: Tween | null = null;
  private readPos = new THREE.Vector3();
  private readQuat = new THREE.Quaternion();
  private onOpen: ((exit: () => void) => void) | null = null;

  constructor() {
    this.group.name = 'polaroids';
    const M = materials();
    const edge = new THREE.MeshStandardMaterial({ color: '#d8cfbf', roughness: 0.85 });
    const shadowGeo = new THREE.PlaneGeometry(W * 1.5, H * 1.4);
    const bodyGeo = new THREE.BoxGeometry(W, H, 0.0024);
    const faceGeo = new THREE.PlaneGeometry(W, H);
    const clipGeo = new THREE.BoxGeometry(0.012, 0.032, 0.008);
    const thetaFront = Math.atan2(SHOTS.overview.position.z - TREE.z, SHOTS.overview.position.x - TREE.x);

    // 阅读位置：拍立得机位前方 0.5 m，正对镜头
    const cam = SHOTS.photo.position;
    const dir = SHOTS.photo.target.clone().sub(cam).normalize();
    this.readPos.copy(cam).addScaledVector(dir, READ_DISTANCE).add(new THREE.Vector3(0, -0.01, 0));
    const dummy = new THREE.Object3D();
    dummy.position.copy(this.readPos);
    dummy.lookAt(cam);
    this.readQuat.copy(dummy.quaternion);

    SLOTS.slice(0, MAX_PHOTOS).forEach(([y, dTheta], i) => {
      const theta = thetaFront + dTheta;
      const r = ChristmasTree.radiusAt(y) + 0.03;
      const pos = new THREE.Vector3(TREE.x + Math.cos(theta) * r, y, TREE.z + Math.sin(theta) * r);
      // 朝外，并转向镜头一些，保证全景里看得清
      const out = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
      const toCam = SHOTS.overview.position.clone().sub(pos).setY(0).normalize();
      const n = out.multiplyScalar(0.4).add(toCam.multiplyScalar(0.6)).normalize();
      const look = new THREE.Object3D();
      look.position.copy(pos);
      look.lookAt(pos.clone().add(n));
      look.rotateX(-0.12);
      look.rotateZ((((i * 37) % 7) / 7 - 0.5) * 0.3); // 每张略微歪一点，像随手夹上去的

      const g = markDynamic(new THREE.Group());
      g.add(mesh(bodyGeo, edge));
      const faces = polaroidFaces(i);
      const frontMat = new THREE.MeshStandardMaterial({ map: faces.front, color: HANG_PAPER, roughness: 0.75, emissive: '#fff0dc', emissiveMap: faces.front, emissiveIntensity: HANG_GLOW });
      const fm = mesh(faceGeo, frontMat, { cast: false });
      fm.position.z = 0.0013;
      g.add(fm);
      const backMat = new THREE.MeshStandardMaterial({ map: faces.back, color: HANG_PAPER, roughness: 0.8, emissive: '#fff0dc', emissiveMap: faces.back, emissiveIntensity: HANG_GLOW });
      const bm = mesh(faceGeo, backMat, { cast: false });
      bm.rotation.y = Math.PI;
      bm.position.z = -0.0013;
      g.add(bm);
      const clip = mesh(clipGeo, M.walnut, { cast: false });
      clip.position.set(0, H / 2 + 0.004, 0.003);
      g.add(clip);
      const hb = hitbox(new THREE.BoxGeometry(W + 0.03, H + 0.03, 0.05));
      g.add(hb);

      g.position.copy(look.position);
      g.quaternion.copy(look.quaternion);
      this.group.add(g);

      // 微弱投影：贴在照片后方树枝上的一块柔边暗影（偏下、偏后），零光照开销；照片被取走时淡出
      const shadowMat = new THREE.MeshBasicMaterial({ map: softRectTexture(), color: '#000000', transparent: true, opacity: SHADOW_OPACITY, depthWrite: false });
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.set(0.008, -0.014, -0.022);
      shadow.position.applyQuaternion(look.quaternion).add(look.position);
      shadow.quaternion.copy(look.quaternion);
      shadow.renderOrder = 1;
      this.group.add(markDynamic(shadow));

      const photo: Photo = { group: g, shadow, faces, entry: null, loadToken: 0, frontMat, backMat, shadowMat, hangPos: g.position.clone(), hangQuat: g.quaternion.clone() };
      this.photos.push(photo);

      this.interactives.push({
        id: `polaroid-${i}`,
        hitboxes: [hb],
        shots: ['overview', 'photo'],
        enabled: () => i < this.count && (this.openIndex === -1 || this.openIndex === i),
        hint: () => (this.openIndex === i ? (this.flipped ? '翻回正面' : '翻过来看看背面') : `拍立得${photo.entry?.caption ? ` · ${photo.entry.caption}` : ''}`),
        onClick: () => (this.openIndex === i ? this.flip() : this.open(i)),
      });
    });
    // 照片来源：属性栏照片文件夹（WE 稍后才把文件列表送来）或 personal.js；订阅时立即应用一次
    settings.watch('photoFiles', () => this.apply(currentPhotos()));
  }

  /** 照片文件夹 / personal.js 变化：挂出前 n 个挂点，内容有变的重画并重新加载照片 */
  private apply(entries: PhotoEntry[]): void {
    this.count = Math.min(entries.length, this.photos.length);
    this.photos.forEach((p, i) => {
      const e = entries[i];
      const show = !!e;
      p.group.visible = show;
      p.shadow.visible = show;
      if (!e || (p.entry && p.entry.src === e.src && p.entry.caption === e.caption && p.entry.date === e.date && p.entry.message === e.message)) return;
      p.entry = e;
      p.faces.setEntry(e);
      const token = ++p.loadToken;
      void loadLocalImage(e.src, '照片').then((img) => img && token === p.loadToken && p.faces.setPhoto(img));
    });
  }

  /** 由 App 接入导航：打开照片时进入“拍立得特写”层，exit 在返回时调用 */
  connect(onOpen: (exit: () => void) => void): void {
    this.onOpen = onOpen;
  }

  private open(i: number): void {
    if (this.openIndex !== -1 || this.anim) return;
    this.openIndex = i;
    this.flipped = false;
    audio.play('flip');
    const p = this.photos[i];
    this.fly(p, p.group.position.clone(), p.group.quaternion.clone(), this.readPos, this.readQuat, 1.5, true);
    this.onOpen?.(() => this.close());
  }

  private close(): void {
    const i = this.openIndex;
    if (i === -1) return;
    const p = this.photos[i];
    audio.play('flip');
    this.fly(p, p.group.position.clone(), p.group.quaternion.clone(), p.hangPos, p.hangQuat, 1.3, false, () => {
      this.openIndex = -1;
      this.flipped = false;
    });
  }

  private flip(): void {
    if (this.anim) return;
    const p = this.photos[this.openIndex];
    this.flipped = !this.flipped;
    audio.play('flip');
    const from = p.group.quaternion.clone();
    const to = this.readQuat.clone();
    if (this.flipped) to.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    const base = this.readPos.clone();
    const toward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.readQuat);
    this.anim = animator.tween({
      duration: 0.85,
      ease: ease.inOutCubic,
      onUpdate: (k, t) => {
        p.group.quaternion.slerpQuaternions(from, to, k);
        // 翻面时稍微往镜头方向抬一下，避免边缘穿进背景
        p.group.position.copy(base).addScaledVector(toward, Math.sin(t * Math.PI) * 0.06);
      },
      onComplete: () => (this.anim = null),
    });
  }

  private fly(p: Photo, fromPos: THREE.Vector3, fromQuat: THREE.Quaternion, toPos: THREE.Vector3, toQuat: THREE.Quaternion, duration: number, toReader: boolean, done?: () => void): void {
    this.anim?.cancel();
    const glowFrom = p.frontMat.emissiveIntensity;
    const glowTo = toReader ? READ_GLOW : HANG_GLOW;
    const paperFrom = p.frontMat.color.clone();
    const paperTo = toReader ? WHITE : HANG_PAPER;
    const shadowFrom = p.shadowMat.opacity;
    const shadowTo = toReader ? 0 : SHADOW_OPACITY;
    this.anim = animator.tween({
      duration,
      ease: ease.inOutCubic,
      onUpdate: (k) => {
        p.group.position.lerpVectors(fromPos, toPos, k);
        p.group.position.y += Math.sin(k * Math.PI) * 0.12;
        p.group.quaternion.slerpQuaternions(fromQuat, toQuat, k);
        const glow = glowFrom + (glowTo - glowFrom) * k;
        p.frontMat.emissiveIntensity = glow;
        p.backMat.emissiveIntensity = glow;
        p.frontMat.color.lerpColors(paperFrom, paperTo, k);
        p.backMat.color.copy(p.frontMat.color);
        // 影子在照片离开树枝的前 40% 就淡掉；飞回时最后 40% 才出现
        p.shadowMat.opacity = shadowFrom + (shadowTo - shadowFrom) * (toReader ? Math.min(1, k / 0.4) : Math.max(0, (k - 0.6) / 0.4));
      },
      onComplete: () => {
        this.anim = null;
        done?.();
      },
    });
  }
}

const WHITE = new THREE.Color(1, 1, 1);
