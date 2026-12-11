/**
 * 惊吓盒：圆角漆面木盒（四面嵌彩绘面板、金色珠线框、圆顶脚）+ 带线脚的盒盖与金搭扣 + 右侧车削把手的摇柄。
 * 点击：摇柄转一圈（咔哒咔哒）→ 盒盖弹开 → 戴三角铃铛帽的小丑踩着弹簧“嘣”地跳出来、晃个不停；
 * 再点一次：小丑缩回去，盒盖合上。
 */
import * as THREE from 'three';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { jackBoxPanelTexture, jesterFaceTexture } from '../../textures/toys';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

const S = 0.1;
/** 盒壁厚度、盒壁底 / 顶沿高度、盒里底面高度（米） */
const WALL = 0.006;
const BASE_Y = 0.008;
const RIM_Y = S * 0.94 + 0.008;
const FLOOR_Y = 0.02;
/**
 * 小丑在盒里时缩成多大：整个小丑（铃铛领最外 ±5.5 cm、帽尖铃铛到领口铃铛 13 cm）缩到 0.56 倍
 * 正好装进盒里（内宽 8.8 cm、底到盖 8.2 cm），盖子合上时一点都不露；弹出来时领口过了盒沿才舒展开。
 * 布偶小丑本来就是软的，被压在盒里、弹出时“蓬”地张开
 */
const JESTER_IN = 0.56;
/** 小丑（原尺寸）中心到最下面那圈铃铛的距离（到帽尖约 8 cm） */
const JESTER_DOWN = 0.0535;
/** 收起 / 完全弹出时小丑中心的高度 */
const JESTER_Y0 = FLOOR_Y + 0.004 + JESTER_DOWN * JESTER_IN;
const JESTER_Y1 = 0.19;
/** 弹簧（几何体原长 0.12 m）底端 */
const SPRING_LEN = 0.12;
/** 弹出后无人理会多久自动缩回 */
const AUTO_CLOSE_MS = 25000;

/**
 * 空心圆角方筒：外圈圆角方形减去内圈，竖着拉伸 height（底在 y = 0）。
 * bevel = true 时顶沿 / 底沿带一点倒角（外尺寸不变：倒角量已从轮廓里扣掉）
 */
function hollowBox(size: number, wall: number, height: number, radius: number, bevel = true): THREE.BufferGeometry {
  const b = bevel ? 0.0012 : 0;
  const rect = (half: number, r: number, path: THREE.Path) => {
    path.moveTo(-half + r, -half);
    path.lineTo(half - r, -half);
    path.quadraticCurveTo(half, -half, half, -half + r);
    path.lineTo(half, half - r);
    path.quadraticCurveTo(half, half, half - r, half);
    path.lineTo(-half + r, half);
    path.quadraticCurveTo(-half, half, -half, half - r);
    path.lineTo(-half, -half + r);
    path.quadraticCurveTo(-half, -half, -half + r, -half);
    return path;
  };
  const shape = rect(size / 2 - b, radius, new THREE.Shape()) as THREE.Shape;
  shape.holes.push(rect(size / 2 - wall + b, Math.max(0.0008, radius - wall), new THREE.Path()));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height - 2 * b, bevelEnabled: bevel, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, b, 0);
  return geo;
}

class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor() {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = t * Math.PI * 2 * 9;
    return target.set(Math.cos(a) * 0.019, t * 0.12, Math.sin(a) * 0.019);
  }
}

/** 面板外圈珠线框的路径（圆角矩形，在 xy 平面、略微浮出面板） */
function framePath(w: number, h: number): THREE.CurvePath<THREE.Vector3> {
  const r = 0.004;
  const pts: THREE.Vector3[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, Math.PI / 2],
    [-w / 2 + r, -h / 2 + r, Math.PI],
    [w / 2 - r, -h / 2 + r, Math.PI * 1.5],
  ];
  for (const [cx, cy, a0] of corners) for (let k = 0; k <= 4; k++) pts.push(new THREE.Vector3(cx + Math.cos(a0 + (k / 4) * (Math.PI / 2)) * r, cy + Math.sin(a0 + (k / 4) * (Math.PI / 2)) * r, 0.0012));
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1));
  return path;
}

export class JackInBox {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private lid = new THREE.Group();
  private crank = new THREE.Group();
  private spring: THREE.Mesh;
  private jester = new THREE.Group();
  private open = false;
  /** 小丑弹出后才需要的碰撞盒；收在盒里时移出射线检测层，否则会挡住它后面的胡桃夹子 */
  private hbJester!: THREE.Mesh;
  private busy = false;
  private autoClose = 0;

  constructor() {
    this.group.name = 'jack-in-the-box';
    const M = materials();
    // —— 漆面盒身：圆角暖墨绿 + 清漆光泽；四面嵌彩绘面板（星 / 心），面板外一圈金色珠线框 ——
    const lacquer = new THREE.MeshPhysicalMaterial({ color: '#2b6a45', roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2 });
    const inside = new THREE.MeshStandardMaterial({ color: '#7a1018', roughness: 0.9 });
    const goldBead = M.gold;
    // 空心盒：四面有壁厚的圆角木壁（顶沿带倒角）+ 盒底；里面一层红绒内衬（四壁 + 底），掀盖看得到盒里
    const walls = mesh(hollowBox(S, WALL, RIM_Y - BASE_Y, 0.005), lacquer);
    walls.position.y = BASE_Y;
    this.group.add(walls);
    const floor = mesh(new RoundedBoxGeometry(S - 0.004, FLOOR_Y - BASE_Y, S - 0.004, 2, 0.002), lacquer, { cast: false });
    floor.position.y = (BASE_Y + FLOOR_Y) / 2;
    this.group.add(floor);
    const lining = mesh(hollowBox(S - 2 * WALL + 0.0004, 0.0016, RIM_Y - 0.0015 - FLOOR_Y, 0.0015, false), inside, { cast: false, receive: true });
    lining.position.y = FLOOR_Y;
    this.group.add(lining);
    const liningFloor = mesh(new THREE.PlaneGeometry(S - 2 * WALL, S - 2 * WALL), inside, { cast: false });
    liningFloor.rotation.x = -Math.PI / 2;
    liningFloor.position.y = FLOOR_Y + 0.0003;
    this.group.add(liningFloor);
    const panelGeo = new THREE.PlaneGeometry(S * 0.74, S * 0.66);
    const bead = framePath(S * 0.78, S * 0.7);
    const beadGeo = new THREE.TubeGeometry(bead, 80, 0.0018, 6, true);
    const faces: [THREE.Vector3, number, 'star' | 'heart'][] = [
      [new THREE.Vector3(0, 0, 1), 0, 'heart'],
      [new THREE.Vector3(1, 0, 0), Math.PI / 2, 'star'],
      [new THREE.Vector3(0, 0, -1), Math.PI, 'star'],
      [new THREE.Vector3(-1, 0, 0), -Math.PI / 2, 'star'],
    ];
    for (const [n, ry, motif] of faces) {
      const f = new THREE.Group();
      const panel = mesh(panelGeo, new THREE.MeshPhysicalMaterial({ map: jackBoxPanelTexture(motif), roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 }), { cast: false });
      f.add(panel);
      f.add(mesh(beadGeo, goldBead, { cast: false }));
      f.rotation.y = ry;
      f.position.copy(n).multiplyScalar(S / 2 + 0.0008);
      f.position.y = S * 0.47 + 0.008;
      this.group.add(f);
    }
    // 上下两道金色腰线（都是空心的一圈框：上面那道就是盒口的金边，不能把盒口盖住）+ 四只圆脚
    for (const y of [0.0085, RIM_Y - 0.007]) {
      const trim = mesh(hollowBox(S + 0.006, WALL + 0.003, 0.007, 0.007), M.gold, { cast: false });
      trim.position.y = y;
      this.group.add(trim);
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const foot = mesh(new THREE.SphereGeometry(0.0085, 14, 10), M.walnutGloss, { cast: false });
        foot.scale.y = 0.75;
        foot.position.set(sx * (S / 2 - 0.009), 0.006, sz * (S / 2 - 0.009));
        this.group.add(foot);
      }

    // —— 盒盖：略出檐、带一圈线脚；铰链在后上沿；正面金色搭扣 ——
    this.lid.position.set(0, S * 0.94 + 0.008, -S / 2);
    const lidMesh = mesh(new RoundedBoxGeometry(S + 0.01, 0.012, S + 0.01, 3, 0.004), lacquer);
    lidMesh.position.set(0, 0.006, S / 2);
    this.lid.add(lidMesh);
    const lidPanel = mesh(new THREE.PlaneGeometry(S * 0.7, S * 0.7), new THREE.MeshPhysicalMaterial({ map: jackBoxPanelTexture('star'), roughness: 0.45, clearcoat: 0.6 }), { cast: false });
    lidPanel.rotation.x = -Math.PI / 2;
    lidPanel.position.set(0, 0.0125, S / 2);
    this.lid.add(lidPanel);
    const lidUnder = mesh(new THREE.PlaneGeometry(S * 0.96, S * 0.96), inside, { cast: false });
    lidUnder.rotation.x = Math.PI / 2;
    lidUnder.position.set(0, -0.0002, S / 2);
    this.lid.add(lidUnder);
    const latch = mesh(new RoundedBoxGeometry(0.016, 0.014, 0.004, 2, 0.0015), M.gold, { cast: false });
    latch.position.set(0, -0.002, S + 0.006);
    this.lid.add(latch);
    for (const sx of [-1, 1]) {
      const hinge = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.014, 10), M.gold, { cast: false });
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(sx * S * 0.3, 0.002, -0.002);
      this.lid.add(hinge);
    }
    this.group.add(this.lid);

    // —— 摇柄：金色轴 + 弯曲摇臂 + 车削红木把手 ——
    this.crank.position.set(S / 2 + 0.004, S * 0.55, 0);
    const shaft = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.016, 10), M.gold);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.008;
    this.crank.add(shaft);
    const armCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.015, 0, 0), new THREE.Vector3(0.017, -0.012, 0.002), new THREE.Vector3(0.017, -0.026, 0)]);
    this.crank.add(mesh(taperedTube(armCurve, 16, 8, (t) => 0.0032 - t * 0.0008), M.gold, { cast: false }));
    const knob = mesh(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.004, 0.0],
          [0.0055, 0.006],
          [0.0045, 0.012],
          [0.0062, 0.017],
          [0.0, 0.022],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        14,
      ),
      new THREE.MeshPhysicalMaterial({ color: '#9e1b22', roughness: 0.35, clearcoat: 0.8 }),
      { cast: false },
    );
    knob.rotation.z = -Math.PI / 2;
    knob.position.set(0.017, -0.027, 0);
    this.crank.add(knob);
    this.group.add(this.crank);

    // —— 弹簧：多圈金属螺旋 ——
    this.spring = mesh(new THREE.TubeGeometry(new HelixCurve(), 220, 0.0024, 8, false), new THREE.MeshStandardMaterial({ color: '#c8c2b6', metalness: 0.9, roughness: 0.3 }), { cast: false });
    this.spring.position.y = FLOOR_Y;
    this.group.add(this.spring);

    // —— 小丑 ——
    const skin = new THREE.MeshStandardMaterial({ map: jesterFaceTexture(), roughness: 0.55 });
    const head = mesh(new THREE.SphereGeometry(0.027, 32, 24), skin, { cast: false });
    head.rotation.y = -Math.PI / 2;
    head.scale.set(1, 1.05, 0.96);
    this.jester.add(head);
    const nose = mesh(new THREE.SphereGeometry(0.0055, 16, 12), new THREE.MeshPhysicalMaterial({ color: '#c8141e', roughness: 0.25, clearcoat: 1 }), { cast: false });
    nose.position.set(0, -0.001, 0.026);
    this.jester.add(nose);
    // 帽子：头箍 + 三只软角（向外垂、尖端挂金铃）
    const red = new THREE.MeshPhysicalMaterial({ color: '#a3161f', roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color('#ff9090') });
    const green = new THREE.MeshPhysicalMaterial({ color: '#1d5a35', roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color('#9fe0b0') });
    const band = mesh(new THREE.TorusGeometry(0.025, 0.0045, 10, 32), M.gold, { cast: false });
    band.rotation.x = Math.PI / 2 + 0.15;
    band.position.y = 0.014;
    this.jester.add(band);
    [-1, 0, 1].forEach((k, i) => {
      const a = k * 0.95;
      const dir = new THREE.Vector3(Math.sin(a), 0, -0.15).normalize();
      const p0 = new THREE.Vector3(Math.sin(a) * 0.012, 0.022, -0.003);
      const pts = [p0, p0.clone().addScaledVector(dir, 0.012).add(new THREE.Vector3(0, 0.03, 0)), p0.clone().addScaledVector(dir, 0.034).add(new THREE.Vector3(0, 0.038, 0)), p0.clone().addScaledVector(dir, k === 0 ? 0.012 : 0.05).add(new THREE.Vector3(0, k === 0 ? 0.052 : 0.022, 0))];
      const curve = new THREE.CatmullRomCurve3(pts);
      this.jester.add(mesh(taperedTube(curve, 24, 12, (t) => 0.014 * (1 - t) ** 0.8 + 0.0015), i % 2 ? green : red, { cast: false }));
      const bell = mesh(new THREE.SphereGeometry(0.0055, 12, 10), M.gold, { cast: false });
      bell.position.copy(curve.getPoint(1));
      this.jester.add(bell);
    });
    // 白色褶皱领（放射状的风琴褶）
    const ruff = new THREE.CylinderGeometry(0.02, 0.04, 0.012, 96, 2, true);
    const rp = ruff.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i);
      const z = rp.getZ(i);
      const y = rp.getY(i);
      const ang = Math.atan2(z, x);
      const outer = y < 0 ? 1 : 0.4;
      rp.setY(i, y + Math.sin(ang * 24) * 0.0035 * outer);
    }
    ruff.computeVertexNormals();
    const ruffMesh = mesh(ruff, new THREE.MeshStandardMaterial({ color: '#f1ebe0', roughness: 0.75, side: THREE.DoubleSide }), { cast: false });
    ruffMesh.position.y = -0.03;
    this.jester.add(ruffMesh);
    // 红绿尖角花瓣领，尖端挂小金铃
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.2;
      const petal = new THREE.ConeGeometry(0.011, 0.034, 3, 1);
      petal.scale(1, 1, 0.25);
      petal.rotateZ(-Math.PI / 2 - 0.55);
      petal.translate(0.035, -0.006, 0);
      petal.rotateY(-ang);
      this.jester.add(mesh(petal, k % 2 ? green : red, { cast: false }).translateY(-0.034));
      const b = mesh(new THREE.SphereGeometry(0.0032, 8, 6), M.gold, { cast: false });
      b.position.set(Math.cos(ang) * 0.052, -0.05, Math.sin(ang) * 0.052);
      this.jester.add(b);
    }
    // 两只戴白手套的小手
    const glove = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.8 });
    for (const sx of [-1, 1]) {
      const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.018, -0.036, 0.004), new THREE.Vector3(sx * 0.038, -0.034, 0.012), new THREE.Vector3(sx * 0.05, -0.02, 0.016)]);
      this.jester.add(mesh(taperedTube(arm, 12, 8, 0.005), sx < 0 ? red : green, { cast: false }));
      const hand = mesh(new THREE.SphereGeometry(0.0075, 12, 10), glove, { cast: false });
      hand.position.copy(arm.getPoint(1));
      this.jester.add(hand);
    }
    // 小丑转向茶几特写的镜头（盒子在桌上斜放，正面朝左前方）
    this.jester.rotation.y = 0.15;
    for (const o of [this.lid, this.crank, this.jester, this.spring]) markDynamic(o);
    this.jester.visible = false;
    this.spring.visible = false;
    this.group.add(this.jester);
    this.setPop(0);

    const hbBox = hitbox(new THREE.BoxGeometry(0.13, 0.13, 0.13), 0, S / 2, 0);
    const hbJester = hitbox(new THREE.BoxGeometry(0.11, 0.17, 0.11), 0, S + 0.085, 0);
    this.hbJester = hbJester;
    this.setJesterPickable(false);
    this.group.add(hbBox, hbJester);
    this.interactive = {
      id: 'jack-in-the-box',
      hitboxes: [hbBox, hbJester],
      shots: ['table'],
      enabled: () => !this.busy,
      hint: () => (this.open ? '惊吓盒 · 把它按回去' : '惊吓盒 · 摇一摇'),
      onClick: () => (this.open ? this.close() : this.pop()),
    };
  }

  /** 射线只检测第 0 层（Raycaster 默认层）：放到第 1 层即不参与拾取 */
  private setJesterPickable(on: boolean): void {
    this.hbJester.layers.set(on ? 0 : 1);
  }

  /** 0 = 收在盒里，1 = 完全弹出 */
  private setPop(p: number): void {
    const ext = THREE.MathUtils.clamp(p, 0, 1.35);
    const y = THREE.MathUtils.lerp(JESTER_Y0, JESTER_Y1, ext);
    // 按原尺寸算的最下面那圈铃铛过了盒沿，才开始舒展：只要还有任何一部分在盒沿以下，小丑就保持收起时的大小（能装进盒口）
    const k = THREE.MathUtils.smoothstep(y - JESTER_DOWN, RIM_Y, RIM_Y + 0.025);
    const sc = THREE.MathUtils.lerp(JESTER_IN, 1, k);
    this.jester.scale.setScalar(sc);
    this.jester.position.set(0, y, 0);
    // 弹簧从盒底一直连到小丑领口下面
    const springTop = y - JESTER_DOWN * sc * 0.6;
    this.spring.scale.set(1, Math.max(0.02, (springTop - FLOOR_Y) / SPRING_LEN), 1);
  }

  private pop(): void {
    this.busy = true;
    audio.play('crank');
    animator.tween({
      duration: 0.45,
      ease: ease.inOutSine,
      onUpdate: (k) => (this.crank.rotation.x = -k * Math.PI * 2),
      onComplete: () => {
        this.crank.rotation.x = 0;
        // 盒盖先“啪”地弹开，小丑紧跟着从盒里蹦出来（领口过了盒沿才蓬开），顶上迸出一小撮彩纸和星光
        animator.tween({
          duration: 0.12,
          ease: ease.outCubic,
          onUpdate: (k) => (this.lid.rotation.x = -k * 1.95),
        });
        this.jester.visible = true;
        this.spring.visible = true;
        window.setTimeout(() => {
          audio.play('boing');
          audio.play('pop');
          const top = this.group.localToWorld(new THREE.Vector3(0, RIM_Y + 0.06, 0));
          particles().burst(top, { count: 26, mix: [0.8, 0.2, 0], dir: new THREE.Vector3(0, 1, 0.25), spread: 0.7, speed: [0.3, 0.7], jitter: 0.02, size: 0.3 });
        }, 70);
        animator.tween({
          duration: 1.6,
          ease: ease.linear,
          onUpdate: (_k, t) => {
            const tt = Math.max(0, t * 1.6 - 0.05);
            this.setPop(1 - Math.exp(-5 * tt) * Math.cos(13 * tt));
            this.jester.rotation.z = Math.exp(-2.6 * tt) * Math.sin(11 * tt) * 0.35;
            this.jester.rotation.x = Math.exp(-2.6 * tt) * Math.sin(8 * tt + 1) * 0.15;
          },
          onComplete: () => {
            this.setPop(1);
            this.jester.rotation.set(0, 0.15, 0);
            this.open = true;
            this.setJesterPickable(true);
            this.busy = false;
            // 没人管它就自己缩回去：壁纸要回到安静的样子，不能让小丑一直杵在茶几上
            this.autoClose = window.setTimeout(() => this.open && !this.busy && this.close(), AUTO_CLOSE_MS);
          },
        });
      },
    });
  }

  private close(): void {
    window.clearTimeout(this.autoClose);
    this.busy = true;
    audio.play('tick');
    animator.tween({
      duration: 0.4,
      ease: ease.inCubic,
      onUpdate: (k) => this.setPop(1 - k),
      onComplete: () => {
        animator.tween({
          duration: 0.3,
          ease: ease.outCubic,
          onUpdate: (k) => (this.lid.rotation.x = -(1 - k) * 1.95),
          onComplete: () => {
            // 盖子合上了才隐藏（小丑缩在盒里，合盖前从盒口还看得到它）
            this.jester.visible = false;
            this.spring.visible = false;
            this.open = false;
            this.setJesterPickable(false);
            this.busy = false;
          },
        });
      },
    });
  }
}
