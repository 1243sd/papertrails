/**
 * 茶几上的 3D 立体情书绘本。
 *
 * 结构（书本局部坐标：原点在书脊底部中点，x 横向、y 向上、z 沿书脊指向读者）：
 *   封面（绕书脊翻开 180°）→ 内页 1（文字）
 *   活页 1：正面 = 场景页 1（右页），背面 = 文字页 2
 *   活页 2：正面 = 场景页 2，背面 = 文字页 3
 *   底页（固定在右侧）= 场景页 3
 * 三个跨页各有三层剪纸（后景 / 中景 / 前景），立在右页上；跨页打开度决定剪纸从平躺到立起，
 * 翻页时先倒下、翻过去后在下一跨页重新立起——和真实立体书一样。
 *
 * 交互：茶几特写里点书 → 镜头推近并翻开；点右半边下一页、左半边上一页；
 * 最后一页再点右边（或点空白处 / 返回）→ 合上书退回茶几。
 */
import * as THREE from 'three';
import { animator, ease, type Tween } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { PERSONAL } from '../../config/personal';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { POPUP_LAYER_SIZE, bookCoverTexture, bookScenePage, bookTextPage, popupLayerTexture } from '../../textures/romance';
import { mesh } from '../helpers';
import { markDynamic } from '../mergeStatic';

const PW = 0.23; // 页宽
const PH = 0.3; // 页高（沿 z）
const BOARD = { w: 0.24, d: 0.312, t: 0.006 };
const BLOCK = 0.014; // 右侧书页块厚度
const TOP = BOARD.t + BLOCK; // 书页顶面高度
const DY = 0.003; // 叠放层间距：大于剪纸层倒下后的总厚度，避免与上一页 z 冲突

/** 剪纸层铰链位置（页内 z）与高度：倒下时都落在页面范围内 */
const LAYER_HINGE_Z = [-0.02, 0.04, 0.09];

interface Leaf {
  pivot: THREE.Group;
  /** 0 = 在右边，1 = 翻到左边 */
  turn: number;
  rightLevel: number;
  leftLevel: number;
}

interface PopLayer {
  pivot: THREE.Group;
}

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

export class PopupBook {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];
  private cover: Leaf;
  private leftBlock: THREE.Mesh;
  private leaves: Leaf[] = [];
  private spreads: PopLayer[][] = [[], [], []];
  /** 当前跨页 0..2；-1 = 合着 */
  private spread = -1;
  private anim: Tween | null = null;
  private onRequestOpen: (() => void) | null = null;
  private onRequestClose: (() => void) | null = null;

  constructor() {
    this.group.name = 'popup-book';
    const pages = PERSONAL.storybook.pages;
    const paperMat = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16 });
    const cloth = new THREE.MeshStandardMaterial({ color: '#5a0f17', roughness: 0.75 });
    const pageEdge = new THREE.MeshStandardMaterial({ color: '#e6d9bc', roughness: 0.95 });

    // 页面平面：faceUp = true 朝 +y、文字正向（上边朝 -z）；false 朝 -y，翻到左边后正向（贴图旋转 180°）
    const pagePlane = (tex: THREE.Texture, faceUp: boolean) => {
      const g = new THREE.PlaneGeometry(PW, PH);
      g.rotateX(faceUp ? -Math.PI / 2 : Math.PI / 2);
      if (!faceUp) {
        tex.center.set(0.5, 0.5);
        tex.rotation = Math.PI;
      }
      const m = mesh(g, paperMat(tex), { cast: false });
      m.position.x = PW / 2 + 0.004;
      return m;
    };

    // —— 封底（右侧硬板）+ 右侧书页块 + 书脊 ——
    const back = mesh(new THREE.BoxGeometry(BOARD.w, BOARD.t, BOARD.d), cloth);
    back.position.set(BOARD.w / 2, BOARD.t / 2, 0);
    this.group.add(back);
    const block = mesh(new THREE.BoxGeometry(PW, BLOCK, PH), pageEdge);
    block.position.set(PW / 2 + 0.004, BOARD.t + BLOCK / 2, 0);
    this.group.add(block);
    const spine = mesh(new THREE.CylinderGeometry(0.012, 0.012, BOARD.d, 12, 1, false, Math.PI, Math.PI), cloth);
    spine.rotation.x = Math.PI / 2;
    spine.position.set(0, TOP / 2 + 0.002, 0);
    spine.scale.set(1, 1, (TOP + 0.01) / 0.024);
    this.group.add(spine);

    // 底页 = 场景页 3
    const basePage = pagePlane(bookScenePage(pages[2].scene, 2), true);
    basePage.position.y = TOP + 0.0004;
    this.group.add(basePage);

    // —— 封面：外侧布面 + 内侧 = 文字页 1 ——
    this.cover = this.makeLeaf(3, 0);
    // 左侧书页块：封面翻开后才“长”出来（合着时不存在）
    this.leftBlock = mesh(new THREE.BoxGeometry(PW, TOP - BOARD.t, PH), pageEdge);
    this.leftBlock.position.set(-PW / 2 - 0.004, (TOP - BOARD.t) / 2, 0);
    this.group.add(markDynamic(this.leftBlock));
    const coverBoard = mesh(new THREE.BoxGeometry(BOARD.w, BOARD.t, BOARD.d), [cloth, cloth, paperMat(bookCoverTexture()), cloth, cloth, cloth]);
    coverBoard.position.set(BOARD.w / 2, BOARD.t / 2, 0);
    this.cover.pivot.add(coverBoard);
    const inner1 = pagePlane(bookTextPage(pages[0], 0, false), false);
    inner1.position.y = -0.0004;
    this.cover.pivot.add(inner1);

    // —— 两张活页 ——
    for (let i = 0; i < 2; i++) {
      const leaf = this.makeLeaf(2 - i, 1 + i);
      const front = pagePlane(bookScenePage(pages[i].scene, i), true);
      front.position.y = 0.0004;
      const backSide = pagePlane(bookTextPage(pages[i + 1], i + 1, i === 1), false);
      backSide.position.y = -0.0004;
      leaf.pivot.add(front, backSide);
      this.leaves.push(leaf);
    }

    // —— 剪纸层：跨页 0、1 立在活页正面，跨页 2 立在底页 ——
    const holders: THREE.Object3D[] = [this.leaves[0].pivot, this.leaves[1].pivot, this.group];
    const baseY = [0.0006, 0.0006, TOP + 0.0006];
    pages.slice(0, 3).forEach((page, s) => {
      ([0, 1, 2] as const).forEach((l) => {
        const [w, h] = POPUP_LAYER_SIZE[l];
        const tex = popupLayerTexture(page.scene, l);
        const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.14 });
        const card = mesh(new THREE.PlaneGeometry(w, h), mat);
        card.position.y = h / 2;
        const pivot = markDynamic(new THREE.Group());
        pivot.position.set(PW / 2 + 0.004, baseY[s] + l * 0.0005, LAYER_HINGE_Z[l]);
        pivot.add(card);
        holders[s].add(pivot);
        this.spreads[s].push({ pivot });
      });
    });

    this.applyPose();

    // —— 碰撞盒：合着时一个整体；打开后左右两半 ——
    const closedBox = hitbox(new THREE.BoxGeometry(BOARD.w + 0.04, 0.08, BOARD.d + 0.04), BOARD.w / 2, 0.03, 0);
    // 碰撞盒贴合实际可见形状：左页是平的；右页只在剪纸立起的区域加高。
    // （高盒子从特写镜头斜看时顶面会投影得比书大很多，点书外的“空白处”会误判为翻页）
    const leftBox = hitbox(new THREE.BoxGeometry(BOARD.w + 0.01, 0.03, BOARD.d + 0.01), -BOARD.w / 2, TOP, 0);
    const rightBox = hitbox(new THREE.BoxGeometry(BOARD.w + 0.01, 0.03, BOARD.d + 0.01), BOARD.w / 2, TOP, 0);
    const popBox = hitbox(new THREE.BoxGeometry(PW, 0.13, 0.12), PW / 2 + 0.004, TOP + 0.065, 0.03);
    this.group.add(closedBox, leftBox, rightBox, popBox);
    this.interactives.push(
      {
        id: 'book-closed',
        hitboxes: [closedBox],
        shots: ['table'],
        hint: () => '立体绘本 · 翻开它',
        onClick: () => this.onRequestOpen?.(),
      },
      {
        id: 'book-left',
        hitboxes: [leftBox],
        shots: ['book'],
        enabled: () => this.spread >= 0,
        hint: () => (this.spread > 0 ? '← 上一页' : '合上绘本'),
        onClick: () => (this.spread > 0 ? this.goSpread(this.spread - 1) : this.onRequestClose?.()),
      },
      {
        id: 'book-right',
        hitboxes: [rightBox, popBox],
        shots: ['book'],
        enabled: () => this.spread >= 0,
        hint: () => (this.spread < 2 ? '下一页 →' : '合上绘本'),
        onClick: () => (this.spread < 2 ? this.goSpread(this.spread + 1) : this.onRequestClose?.()),
      },
    );
  }

  /** 由 App 接入导航：请求“推近并打开”/“合上并退回” */
  connect(requestOpen: () => void, requestClose: () => void): void {
    this.onRequestOpen = requestOpen;
    this.onRequestClose = requestClose;
  }

  private makeLeaf(rightLevel: number, leftLevel: number): Leaf {
    const pivot = markDynamic(new THREE.Group());
    this.group.add(pivot);
    return { pivot, turn: 0, rightLevel, leftLevel };
  }

  /** 根据封面 / 活页的翻转进度摆好所有页与剪纸层 */
  private applyPose(): void {
    const all = [this.cover, ...this.leaves];
    for (const leaf of all) {
      leaf.pivot.rotation.z = leaf.turn * Math.PI;
      // 翻过中线（竖直）时切换叠放顺序：右边越早翻的越在上，左边越晚翻的越在上
      const level = leaf.turn < 0.5 ? leaf.rightLevel : leaf.leftLevel;
      leaf.pivot.position.y = TOP + level * DY;
    }
    const c = this.cover.turn;
    const lb = smooth(0.5, 1, c);
    this.leftBlock.scale.y = Math.max(0.001, lb);
    this.leftBlock.position.y = ((TOP - BOARD.t) * lb) / 2;
    this.leftBlock.visible = lb > 0.001;
    const l1 = this.leaves[0].turn;
    const l2 = this.leaves[1].turn;
    const open = [
      smooth(0.6, 1, c) * (1 - smooth(0, 0.35, l1)),
      smooth(0.65, 1, l1) * (1 - smooth(0, 0.35, l2)),
      smooth(0.65, 1, l2) * smooth(0.6, 1, c),
    ];
    this.spreads.forEach((layers, s) => {
      layers.forEach(({ pivot }, l) => {
        // 后景层先立起、前景层最后立起，层次更有“弹出来”的感觉
        const o = THREE.MathUtils.clamp(open[s] * 1.25 - l * 0.12, 0, 1);
        pivot.rotation.x = -(Math.PI / 2) * (1 - ease.outBack(o) * 0.999);
        // 所在页被上一页盖住时隐藏（倒下的剪纸夹在两页之间，看不见也不该参与绘制）
        pivot.visible = s === 0 ? c > 0.5 && l1 < 0.5 : s === 1 ? l1 > 0.5 && l2 < 0.5 : l2 > 0.5;
      });
    });
  }

  private animate(targets: { cover: number; l1: number; l2: number }, duration: number, onDone?: () => void): void {
    this.anim?.cancel();
    const from = { cover: this.cover.turn, l1: this.leaves[0].turn, l2: this.leaves[1].turn };
    this.anim = animator.tween({
      duration,
      ease: ease.inOutCubic,
      onUpdate: (k) => {
        this.cover.turn = from.cover + (targets.cover - from.cover) * k;
        this.leaves[0].turn = from.l1 + (targets.l1 - from.l1) * k;
        this.leaves[1].turn = from.l2 + (targets.l2 - from.l2) * k;
        this.applyPose();
      },
      onComplete: () => {
        this.anim = null;
        onDone?.();
      },
    });
  }

  private poseFor(spread: number): { cover: number; l1: number; l2: number } {
    if (spread < 0) return { cover: 0, l1: 0, l2: 0 };
    return { cover: 1, l1: spread >= 1 ? 1 : 0, l2: spread >= 2 ? 1 : 0 };
  }

  get isOpen(): boolean {
    return this.spread >= 0;
  }

  open(): void {
    if (this.spread >= 0) return;
    this.spread = 0;
    audio.play('page');
    this.animate(this.poseFor(0), 1.4);
  }

  close(): void {
    if (this.spread < 0) return;
    this.spread = -1;
    audio.play('page');
    this.animate(this.poseFor(-1), 1.2);
  }

  private goSpread(s: number): void {
    if (this.anim) return;
    this.spread = s;
    audio.play('page');
    this.animate(this.poseFor(s), 1.1);
  }
}
