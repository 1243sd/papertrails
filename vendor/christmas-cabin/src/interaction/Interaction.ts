/**
 * 交互中枢：只用左键点击 + 悬停（Wallpaper Engine 桌面不转发滚轮与右键）。
 *   - 拾取只针对隐形低面数碰撞盒（Hitbox），不遍历场景高模；悬停检测在帧循环里节流到 10 次/秒，
 *     且只在指针真的移动过、镜头没在运镜时才做
 *   - 导航是一个“特写层栈”：全景 → 茶几 → 立体书 / 全景 → 拍立得；
 *     点空白处或底部「返回」= 退一层，闭环全靠左键
 *   - 按下与抬起相距超过 8px 视为拖拽（WE 里拖拽会拉出桌面选框），不当作点击
 */
import * as THREE from 'three';
import type { ShotName } from '../config/layout';
import type { CameraRig } from './CameraRig';

export interface Interactive {
  id: string;
  hitboxes: THREE.Object3D[];
  /** 当前状态的一句描述（从不显示在屏幕上：壁纸不出字；只给自动化验收读取状态用） */
  hint: () => string;
  /** 在哪些机位下可点 */
  shots: readonly ShotName[];
  enabled?: () => boolean;
  onClick: (hit: THREE.Intersection) => void;
  onHover?: (on: boolean) => void;
}

const HITBOX_MAT = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });

/** 隐形碰撞盒：不参与渲染（visible = false，零绘制调用），只参与射线检测 */
export function hitbox(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, HITBOX_MAT);
  m.visible = false;
  m.name = 'hitbox';
  m.position.set(x, y, z);
  return m;
}

interface Layer {
  shot: ShotName;
  exit: () => void;
}

const HOVER_INTERVAL = 0.1;
const DRAG_PX = 8;

export class Interaction {
  private items: Interactive[] = [];
  private owner = new Map<THREE.Object3D, Interactive>();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private pool: THREE.Object3D[] = [];
  private hits: THREE.Intersection[] = [];
  private pointerInside = false;
  private moved = false;
  private sinceHover = 0;
  private hovered: Interactive | null = null;
  /** 悬停命中点（世界坐标，随每次悬停检测刷新） */
  readonly hoverPoint = new THREE.Vector3();
  private stack: Layer[] = [];
  private down = { x: 0, y: 0, valid: false };

  /** 弹窗打开时屏蔽场景点击与悬停 */
  blocked = false;

  constructor(
    private readonly camera: THREE.Camera,
    private readonly rig: CameraRig,
  ) {
    window.addEventListener('pointermove', (e) => {
      this.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.pointerInside = true;
      this.moved = true;
    });
    // 指针离开窗口：pointerout 且没有新的目标元素（document 上监听 pointerleave 不会触发）
    window.addEventListener('pointerout', (e) => {
      if (e.relatedTarget) return;
      this.pointerInside = false;
      this.setHovered(null);
    });
    window.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.down = { x: e.clientX, y: e.clientY, valid: true };
    });
    window.addEventListener('click', (e) => {
      if (e.button !== 0 || !this.down.valid) return;
      this.down.valid = false;
      if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > DRAG_PX) return;
      this.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.handleClick();
    });
  }

  register(item: Interactive): void {
    this.items.push(item);
    for (const h of item.hitboxes) this.owner.set(h, item);
  }

  attachMenu(root: HTMLDialogElement): () => void {
    root.addEventListener('click', (event) => event.stopPropagation());
    return () => {
      root.replaceChildren();
      const heading = document.createElement('h2');
      heading.textContent = '场景道具';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '返回小屋';
      close.addEventListener('click', () => root.close());
      root.append(heading, close);
      const items = this.items.filter((it) => it.shots.includes(this.rig.shot) && (!it.enabled || it.enabled()));
      for (const item of items) {
        const object = item.hitboxes[0];
        if (!object) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.object = item.id;
        button.textContent = item.hint() || item.id;
        button.addEventListener('click', () => {
          root.close();
          item.onClick({ object, point: object.getWorldPosition(new THREE.Vector3()), distance: 0 });
        });
        root.append(button);
      }
    };
  }

  get shot(): ShotName {
    return this.rig.shot;
  }

  get depth(): number {
    return this.stack.length;
  }

  /** 进入一个特写层；exit 在退出这一层时调用 */
  push(shot: ShotName, exit: () => void, duration?: number): void {
    this.stack.push({ shot, exit });
    this.rig.goTo(shot, duration);
    this.shotChanged();
  }

  /** 退一层 */
  back(): void {
    const top = this.stack.pop();
    if (!top) return;
    top.exit();
    const prev = this.stack[this.stack.length - 1];
    this.rig.goTo(prev ? prev.shot : 'overview');
    this.shotChanged();
  }

  /** 一路退回全景 */
  home(): void {
    while (this.stack.length) {
      const top = this.stack.pop()!;
      top.exit();
    }
    this.rig.goTo('overview');
    this.shotChanged();
  }

  private shotChanged(): void {
    this.setHovered(null);
    this.moved = true;
  }

  private handleClick(): void {
    if (this.blocked || this.rig.isMoving) return;
    const hit = this.pick();
    if (hit) {
      const item = this.owner.get(hit.object)!;
      item.onClick(hit);
      this.moved = true; // 点击后状态可能变化（提示文字），下一次节流时刷新悬停
      this.sinceHover = HOVER_INTERVAL;
      return;
    }
    if (this.stack.length) this.back();
  }

  private pick(): THREE.Intersection | null {
    const shot = this.rig.shot;
    this.pool.length = 0;
    for (const it of this.items) {
      if (!it.shots.includes(shot)) continue;
      if (it.enabled && !it.enabled()) continue;
      for (const h of it.hitboxes) this.pool.push(h);
    }
    if (!this.pool.length) return null;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.hits.length = 0;
    this.raycaster.intersectObjects(this.pool, false, this.hits);
    return this.hits[0] ?? null;
  }

  private setHovered(item: Interactive | null): void {
    if (item === this.hovered) return;
    this.hovered?.onHover?.(false);
    this.hovered = item;
    item?.onHover?.(true);
    document.body.style.cursor = item ? 'pointer' : '';
  }

  /** 当前悬停对象（悬停提示每帧据此显示，文字随物体状态刷新） */
  get hoveredItem(): Interactive | null {
    return this.hovered;
  }

  update(dt: number): void {
    this.sinceHover += dt;
    if (this.blocked || this.rig.isMoving || !this.pointerInside) {
      if (this.hovered) this.setHovered(null);
      return;
    }
    if (!this.moved || this.sinceHover < HOVER_INTERVAL) return;
    this.sinceHover = 0;
    this.moved = false;
    const hit = this.pick();
    if (hit) this.hoverPoint.copy(hit.point);
    this.setHovered(hit ? this.owner.get(hit.object)! : null);
  }

  /** ?hitbox 调试：显示所有碰撞盒线框 */
  debugShowHitboxes(): void {
    for (const it of this.items) for (const h of it.hitboxes) h.visible = true;
  }
}
