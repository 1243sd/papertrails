/**
 * 扶手椅旁边几上的复古喇叭留声机。
 *   - 它就是壁纸的背景音乐：属性栏「背景音乐：自动」时一启动就在放（歌单循环），唱片转、喇叭口飘出金色小音符
 *   - 全景里点它：镜头推近到留声机特写（和点茶几一样，点空白处退回）。特写里：
 *       点留声机（唱臂 / 唱片 / 喇叭）= 暂停 ⇄ 接着放（唱臂抬起 / 落下，从停下的地方继续）
 *       左边一摞「放过的」唱片册 = 上一首；右边一摞「待放的」= 下一首（唱臂抬起、换唱片、落针）
 *       边几立柱前靠着的唱片封套上印着正在放的曲名（换歌时重画）；点它也是暂停 / 接着放
 *   - 歌单：内置 6 首安静的圣诞纯音乐（+ personal.js 里自己的歌，见 AudioEngine）
 *   - 旋转木马的八音盒响起时留声机暂停（唱臂不动、唱片停转），八音盒停了接着放
 *   - 声音的播放、暂停、闲置淡出都在 AudioEngine；这里只按音乐状态做动画
 */
import * as THREE from 'three';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { particles } from '../../effects/Particles';
import { GRAMOPHONE } from '../../config/layout';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { makeCanvas, toTexture } from '../../textures/procedural';
import { mesh, taperedTube } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';


const TABLE_H = 0.56;
const BASE = { w: 0.27, h: 0.1, d: 0.27 };
/** 唱臂：停放角度 / 放唱片时的角度（绕支点的 y 轴） */
const ARM_REST = 0.95;
const ARM_PLAY = 0.18;
const SPIN = 3.46; // 33⅓ 转 / 分
/** 两摞唱片册（本地坐标，边几前面的地板上，一左一右）：左 = 放过的（上一首），右 = 待放的（下一首） */
const PILE_PREV = new THREE.Vector3(-0.38, 0, 0.36);
const PILE_NEXT = new THREE.Vector3(0.27, 0, 0.34);
/** 正在放的这张唱片的封套：立在两摞中间，靠着边几的立柱 */
const SLEEVE = { size: 0.2, z: 0.14, lean: 0.6 };
const ALBUM = { w: 0.27, h: 0.026, d: 0.3 };

export class Gramophone {
  readonly group = new THREE.Group();
  /** 全景：推近；特写：暂停 / 接着放、上一首、下一首 */
  readonly interactives: Interactive[] = [];
  private record = new THREE.Group();
  private onZoom: (() => void) | null = null;
  private sleeve!: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture };
  private shownIndex = -2;
  private lastIndex = -1;
  private arm = new THREE.Group();
  private hornMouth = new THREE.Object3D();
  private playing = false;
  private busy = false;
  private spin = 0;
  private noteTimer = 0;
  /** 唱臂支点高度（摆动时先抬起再落下） */
  private armY = 0;

  constructor() {
    this.group.name = 'gramophone';
    const M = materials();
    this.group.add(this.buildTable());

    const top = TABLE_H + 0.004;
    // —— 底座：深色木盒 + 金色包边 ——
    const box = mesh(new THREE.BoxGeometry(BASE.w, BASE.h, BASE.d), M.walnutGloss);
    box.position.y = top + BASE.h / 2;
    this.group.add(box);
    for (const y of [top + 0.006, top + BASE.h - 0.006]) {
      const trim = mesh(new THREE.BoxGeometry(BASE.w + 0.006, 0.008, BASE.d + 0.006), M.brass, { cast: false });
      trim.position.y = y;
      this.group.add(trim);
    }
    // 摇柄（侧面）
    const crank = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 8), M.brass, { cast: false });
    crank.rotation.z = Math.PI / 2;
    crank.position.set(BASE.w / 2 + 0.025, top + BASE.h * 0.55, 0.03);
    this.group.add(crank);
    const knob = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.022, 10), M.walnut, { cast: false });
    knob.position.set(BASE.w / 2 + 0.05, top + BASE.h * 0.55 + 0.012, 0.03);
    this.group.add(knob);

    // —— 唱盘 + 唱片（唱片单独转） ——
    const deck = top + BASE.h;
    const platter = mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.012, 40), new THREE.MeshStandardMaterial({ color: '#4a0f14', roughness: 0.95 }), { cast: false });
    platter.position.y = deck + 0.006;
    this.group.add(platter);
    this.record.add(mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.003, 48), new THREE.MeshPhysicalMaterial({ map: grooveTexture(), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.25, color: '#ffffff' }), { cast: false }));
    const spindle = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.014, 8), M.brass, { cast: false });
    spindle.position.y = 0.006;
    this.record.add(spindle);
    this.record.position.set(0, deck + 0.0135, 0.0);
    this.group.add(markDynamic(this.record));

    // —— 唱臂（支点在右后角，绕 y 轴摆动） ——
    const pivot = new THREE.Vector3(0.1, deck, -0.1);
    const post = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.03, 16), M.brass, { cast: false });
    post.position.set(pivot.x, deck + 0.015, pivot.z);
    this.group.add(post);
    const tube = mesh(new THREE.CylinderGeometry(0.0045, 0.0055, 0.15, 10), M.brass, { cast: false });
    tube.rotation.z = Math.PI / 2;
    tube.position.set(-0.075, 0, 0);
    this.arm.add(tube);
    // 唱头（竖着的小圆盒 + 唱针）
    const head = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 20), M.brass, { cast: false });
    head.rotation.x = Math.PI / 2;
    head.position.set(-0.15, -0.006, 0);
    this.arm.add(head);
    const needle = mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.016, 4), M.gold, { cast: false });
    needle.position.set(-0.15, -0.019, 0);
    this.arm.add(needle);
    this.armY = deck + 0.033;
    this.arm.position.set(pivot.x, this.armY, pivot.z);
    this.arm.rotation.y = ARM_REST;
    this.group.add(markDynamic(this.arm));

    // —— 大喇叭：从支点后方升起的弯颈 + 向前上方张开的花瓣口 ——
    const neck = new THREE.CatmullRomCurve3([
      new THREE.Vector3(pivot.x, deck + 0.03, pivot.z),
      new THREE.Vector3(pivot.x - 0.01, deck + 0.1, pivot.z - 0.05),
      new THREE.Vector3(pivot.x - 0.05, deck + 0.19, pivot.z - 0.03),
      new THREE.Vector3(pivot.x - 0.08, deck + 0.24, pivot.z + 0.02),
    ]);
    this.group.add(mesh(taperedTube(neck, 24, 14, (t) => 0.011 + t * 0.004), M.brass));
    const hornLen = 0.33;
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      profile.push(new THREE.Vector2(0.015 + 0.145 * Math.pow(t, 2.4), t * hornLen));
    }
    const hornGeo = new THREE.LatheGeometry(profile, 48);
    const brassHorn = (M.brass as THREE.MeshStandardMaterial).clone();
    brassHorn.side = THREE.DoubleSide;
    // 旧黄铜：比别处的金属件更哑一点（喇叭口正对右侧暖光，太亮会像里面点了一盏灯）
    brassHorn.roughness = 0.55;
    brassHorn.color.multiplyScalar(0.8);
    const horn = mesh(hornGeo, brassHorn);
    const rim = mesh(new THREE.TorusGeometry(0.16, 0.005, 8, 56), M.brass, { cast: false });
    rim.rotation.x = Math.PI / 2;
    rim.position.y = hornLen;
    // 喇叭内壁深一点：一张盖住喉部的暗色圆盘
    const throat = mesh(new THREE.CircleGeometry(0.17, 40), new THREE.MeshStandardMaterial({ color: '#2a1a08', roughness: 0.6, side: THREE.DoubleSide }), { cast: false });
    throat.rotation.x = -Math.PI / 2;
    throat.position.y = hornLen * 0.55;
    throat.scale.setScalar(0.32);
    const hornGroup = new THREE.Group();
    hornGroup.add(horn, rim, throat);
    this.hornMouth.position.y = hornLen + 0.03;
    hornGroup.add(this.hornMouth);
    hornGroup.position.copy(neck.getPoint(1));
    // 喇叭轴：朝前（+z，镜头方向）并向上抬 ~40°
    hornGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.12, 0.62, 0.78).normalize());
    this.group.add(hornGroup);

    this.group.position.set(GRAMOPHONE.x, 0, GRAMOPHONE.z);
    this.group.rotation.y = GRAMOPHONE.rotY;

    // —— 两摞唱片册 + 前面立着的封套 ——
    this.group.add(this.buildPile(PILE_PREV, 3, 11, true));
    this.group.add(this.buildPile(PILE_NEXT, 4, 23, false));
    const sleeve = this.buildSleeve();
    this.group.add(sleeve);

    // —— 交互 ——
    const hb = hitbox(new THREE.BoxGeometry(0.5, 1.05, 0.5), 0, 0.6, 0.05);
    const hbPlay = hitbox(new THREE.BoxGeometry(0.44, 0.62, 0.5), 0, TABLE_H + 0.3, 0.06);
    const hbSleeve = hitbox(new THREE.BoxGeometry(SLEEVE.size + 0.03, SLEEVE.size, 0.08), 0, SLEEVE.size * 0.42, SLEEVE.z - 0.05);
    const hbPrev = hitbox(new THREE.BoxGeometry(ALBUM.w + 0.06, 0.2, ALBUM.d + 0.06), PILE_PREV.x, 0.09, PILE_PREV.z);
    const hbNext = hitbox(new THREE.BoxGeometry(ALBUM.w + 0.06, 0.2, ALBUM.d + 0.06), PILE_NEXT.x, 0.09, PILE_NEXT.z);
    this.group.add(hb, hbPlay, hbSleeve, hbPrev, hbNext);
    this.interactives.push(
      { id: 'gramophone', hitboxes: [hb], shots: ['overview'], hint: () => '留声机', onClick: () => this.onZoom?.() },
      {
        id: 'gramophone-play',
        hitboxes: [hbPlay, hbSleeve],
        shots: ['gramophone'],
        enabled: () => !this.busy,
        hint: () => (audio.status.record !== 'stopped' ? '暂停' : '接着放'),
        onClick: () => (audio.status.record !== 'stopped' ? audio.stopRecord() : this.dropNeedle(() => audio.togglePlay())),
      },
      { id: 'records-prev', hitboxes: [hbPrev], shots: ['gramophone'], enabled: () => !this.busy, hint: () => '上一首', onClick: () => this.change(() => audio.prevRecord()) },
      { id: 'records-next', hitboxes: [hbNext], shots: ['gramophone'], enabled: () => !this.busy, hint: () => '下一首', onClick: () => this.change(() => audio.nextRecord()) },
    );
    // 唱臂和唱片跟着音乐状态走（启动自动播放、放完换下一首、被八音盒打断、被点停）；封套上的曲名跟着当前这首
    audio.onMusic((s) => {
      // 让路 / 闲置时唱片停转（唱臂留在唱片上，声音回来接着转）
      this.playing = s.record === 'playing' && !s.hushed;
      const down = s.record !== 'stopped';
      if (s.recordIndex !== this.shownIndex) this.drawSleeve(s.recordIndex);
      // 一首放完自动换下一首：唱臂也抬一下再落下（像换了一张唱片）
      const switched = s.recordIndex !== this.lastIndex && this.lastIndex >= 0 && down;
      this.lastIndex = s.recordIndex;
      if (switched && !this.busy) {
        this.busy = true;
        this.liftAndDrop(() => (this.busy = false));
        return;
      }
      if (this.busy) return;
      const at = this.arm.rotation.y;
      if (down && Math.abs(at - ARM_PLAY) > 1e-3) {
        this.busy = true;
        this.swingArm(ARM_PLAY, () => (this.busy = false));
      } else if (!down && Math.abs(at - ARM_REST) > 1e-3) {
        this.busy = true;
        this.swingArm(ARM_REST, () => (this.busy = false));
      }
    });
  }

  /** 边几：胡桃木圆面 + 车削柱 + 三只脚 + 蕾丝垫 */
  private buildTable(): THREE.Group {
    const M = materials();
    const g = new THREE.Group();
    const topMesh = mesh(new THREE.CylinderGeometry(0.22, 0.21, 0.025, 40), M.walnutGloss);
    topMesh.position.y = TABLE_H - 0.0125;
    g.add(topMesh);
    const col = mesh(
      new THREE.LatheGeometry(
        [
          [0.0, 0.0],
          [0.04, 0.0],
          [0.03, 0.06],
          [0.022, 0.12],
          [0.034, 0.2],
          [0.02, 0.3],
          [0.026, 0.42],
          [0.04, 0.5],
          [0.05, TABLE_H - 0.025],
          [0.0, TABLE_H - 0.025],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        20,
      ),
      M.walnut,
    );
    g.add(col);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      const leg = mesh(
        taperedTube(
          new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(Math.cos(a) * 0.1, 0.05, Math.sin(a) * 0.1), new THREE.Vector3(Math.cos(a) * 0.19, 0.012, Math.sin(a) * 0.19)]),
          12,
          8,
          (t) => 0.016 - t * 0.008,
        ),
        M.walnut,
      );
      g.add(leg);
    }
    // 蕾丝垫（白色镂空圆片）
    const { c, ctx } = makeCanvas(256, 256);
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#f1ebdf';
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const r = 118 + Math.sin(a * 16) * 8;
      ctx.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    for (let ring = 0; ring < 3; ring++) {
      const R = 40 + ring * 28;
      const n = 10 + ring * 6;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.2;
        ctx.beginPath();
        ctx.arc(128 + Math.cos(a) * R, 128 + Math.sin(a) * R, 5 + ring, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    const doily = mesh(new THREE.CircleGeometry(0.2, 40), new THREE.MeshStandardMaterial({ map: toTexture(c, { repeat: false }), alphaTest: 0.5, roughness: 0.95 }), { cast: false });
    doily.rotation.x = -Math.PI / 2;
    doily.position.y = TABLE_H + 0.002;
    g.add(doily);
    return g;
  }

  /** 由 App 接入导航：全景里点留声机 → 推近到留声机特写 */
  connect(onZoom: () => void): void {
    this.onZoom = onZoom;
  }

  /** 停着时点留声机：唱臂先落到唱片上（唱针轻轻一声），再开始放 */
  private dropNeedle(then: () => void): void {
    this.busy = true;
    audio.play('needle');
    this.swingArm(ARM_PLAY, () => {
      this.busy = false;
      this.noteTimer = 0.6;
      then();
    });
  }

  /** 上一首 / 下一首：翻唱片册的纸声，随即换歌（唱臂的抬起落下由 onMusic 里的换曲动画负责） */
  private change(fn: () => void): void {
    audio.play('flip');
    fn();
  }

  /** 换唱片：唱臂抬起移开一点，再落回唱片上（落针一声） */
  private liftAndDrop(done: () => void): void {
    // 从当前角度（停着时是停放位，放着时在唱片上）出发，中途往外让开一点，最后落在唱片上
    const from = this.arm.rotation.y;
    animator.tween({
      duration: 0.9,
      ease: ease.inOutSine,
      onUpdate: (k) => {
        const u = Math.sin(k * Math.PI);
        this.arm.rotation.y = from + (ARM_PLAY - from) * k + 0.32 * u;
        this.arm.position.y = this.armY + u * 0.016;
      },
      onComplete: () => {
        this.arm.rotation.y = ARM_PLAY;
        this.arm.position.y = this.armY;
        audio.play('needle');
        done();
      },
    });
  }

  /**
   * 一摞 78 转唱片册（老式唱片是一本本布面精装的册子）：布面颜色各不相同、金色压线、书脊朝外。
   * messy = 放过的那摞，随手叠得歪一点。静态网格，启动时并入合批
   */
  private buildPile(at: THREE.Vector3, n: number, seed: number, messy: boolean): THREE.Group {
    const g = new THREE.Group();
    const colors = ['#5c1a1c', '#24402f', '#4a3220', '#6b4a24', '#2f2a3c'];
    let r = seed;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const col = colors[(seed + i * 2) % colors.length];
      const cloth = new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 });
      const cover = new THREE.MeshStandardMaterial({ map: albumCover(col, (seed + i) % 3), roughness: 0.85 });
      // 侧面：书脊 / 书口都用布面颜色；只有朝上的一面画封面
      const m = mesh(new THREE.BoxGeometry(ALBUM.w, ALBUM.h, ALBUM.d), [cloth, cloth, cover, cloth, cloth, cloth], { cast: false });
      m.position.set(at.x + (rnd() - 0.5) * (messy ? 0.04 : 0.008), ALBUM.h * (i + 0.5) + 0.001, at.z + (rnd() - 0.5) * (messy ? 0.04 : 0.008));
      m.rotation.y = (rnd() - 0.5) * (messy ? 0.5 : 0.06);
      g.add(m);
    }
    return g;
  }

  /** 边几立柱前靠着的唱片封套（牛皮纸，中间圆孔露出红色标签），印着正在放的曲名 */
  private buildSleeve(): THREE.Object3D {
    const { c, ctx } = makeCanvas(384, 384);
    const tex = toTexture(c, { repeat: false, aniso: true });
    this.sleeve = { ctx, tex };
    const S = SLEEVE.size;
    const m = mesh(new THREE.PlaneGeometry(S, S).translate(0, S / 2, 0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }), { cast: false });
    // 底边落在地板上，上沿往后靠在立柱上
    m.position.set(0, 0.002, SLEEVE.z);
    m.rotation.x = -SLEEVE.lean;
    m.rotation.y = 0.05;
    return markDynamic(m);
  }

  private drawSleeve(index: number): void {
    this.shownIndex = index;
    const { ctx, tex } = this.sleeve;
    const W = 384;
    // 牛皮纸底色 + 一点纸纹
    ctx.fillStyle = '#a9824f';
    ctx.fillRect(0, 0, W, W);
    let r = 7;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '60,38,18' : '230,205,160'},${0.04 + rnd() * 0.06})`;
      ctx.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    // 边缘磨旧
    const edge = ctx.createRadialGradient(W / 2, W / 2, W * 0.35, W / 2, W / 2, W * 0.75);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(50,28,10,0.45)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, W);
    // 中间的圆孔：露出唱片的红色标签
    ctx.fillStyle = '#2a1c10';
    ctx.beginPath();
    ctx.arc(W / 2, W * 0.6, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8c141b';
    ctx.beginPath();
    ctx.arc(W / 2, W * 0.6, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d9b25a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, W * 0.6, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#1a1009';
    ctx.beginPath();
    ctx.arc(W / 2, W * 0.6, 6, 0, Math.PI * 2);
    ctx.fill();
    // 曲名（太长就缩小字号，再不行折成两行）
    const title = index >= 0 ? audio.recordTitle(index) : 'Christmas Records';
    ctx.fillStyle = '#3a220f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 40;
    ctx.font = `italic bold ${size}px Georgia, 'Times New Roman', serif`;
    while (ctx.measureText(title).width > W * 0.86 && size > 28) {
      size -= 2;
      ctx.font = `italic bold ${size}px Georgia, 'Times New Roman', serif`;
    }
    if (ctx.measureText(title).width > W * 0.86) {
      const words = title.split(' ');
      const half = Math.ceil(words.length / 2);
      ctx.fillText(words.slice(0, half).join(' '), W / 2, 50);
      ctx.fillText(words.slice(half).join(' '), W / 2, 50 + size * 1.05);
    } else ctx.fillText(title, W / 2, 66);
    ctx.font = `15px Georgia, 'Times New Roman', serif`;
    ctx.fillStyle = 'rgba(58,34,15,0.8)';
    ctx.fillText('— ★  CHRISTMAS RECORDS  ★ —', W / 2, W - 26);
    tex.needsUpdate = true;
  }

  private swingArm(to: number, done: () => void): void {
    const from = this.arm.rotation.y;
    animator.tween({
      duration: 0.8,
      ease: ease.inOutSine,
      onUpdate: (k) => {
        this.arm.rotation.y = from + (to - from) * k;
        // 抬起 → 平移 → 落下
        this.arm.position.y = this.armY + Math.sin(k * Math.PI) * 0.012;
      },
      onComplete: () => {
        this.arm.position.y = this.armY;
        done();
      },
    });
  }

  private tmp = new THREE.Vector3();
  private noteDir = new THREE.Vector3();

  update(dt: number): void {
    // 唱片转速：放歌时 33 转，停下后慢慢减速
    const target = this.playing ? SPIN : 0;
    this.spin += (target - this.spin) * (1 - Math.exp(-dt * (this.playing ? 3 : 1.2)));
    if (this.spin > 0.01) this.record.rotation.y -= this.spin * dt;
    if (!this.playing) return;
    this.noteTimer -= dt;
    if (this.noteTimer > 0) return;
    this.noteTimer = 1.1 + Math.random() * 0.6;
    this.hornMouth.getWorldPosition(this.tmp);
    this.noteDir.set(-0.35, 0.8, 0.5);
    particles().burst(this.tmp, { count: 1, mix: [0, 0, 0, 1], dir: this.noteDir, spread: 0.5, speed: [0.06, 0.12], jitter: 0.08, boost: false });
  }
}

/** 唱片册封面：布面底色 + 一点织纹 + 金色双线框 + 中间一块小标签（三种样式轮换）。按颜色和样式缓存，几本册子共用 */
const coverCache = new Map<string, THREE.Texture>();
function albumCover(color: string, style: number): THREE.Texture {
  const key = color + style;
  const hit = coverCache.get(key);
  if (hit) return hit;
  const { c, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${y % 4 ? 0.06 : 0.12})`;
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = 'rgba(217,178,90,0.75)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, 224, 224);
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, 208, 208);
  ctx.fillStyle = 'rgba(217,178,90,0.8)';
  if (style === 0) {
    ctx.fillRect(78, 104, 100, 48);
    ctx.fillStyle = color;
    ctx.fillRect(84, 110, 88, 36);
  } else if (style === 1) {
    ctx.beginPath();
    ctx.arc(128, 128, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(128, 128, 24, 0, Math.PI * 2);
    ctx.fill();
  } else {
    for (let k = 0; k < 5; k++) ctx.fillRect(70, 96 + k * 14, 116, 3);
  }
  const t = toTexture(c, { repeat: false });
  coverCache.set(key, t);
  return t;
}

/** 黑胶唱片：细密的同心沟纹 + 红色中心标签 */
function grooveTexture(): THREE.Texture {
  const { c, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#0c0b0b';
  ctx.fillRect(0, 0, 512, 512);
  for (let r = 70; r < 252; r += 1.6) {
    ctx.strokeStyle = `rgba(255,255,255,${0.025 + 0.03 * Math.abs(Math.sin(r * 0.37))})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 反光的一道亮带（唱片旋转时就会“转”起来）
  // 较老的浏览器内核没有锥形渐变：没有就不画这道反光
  if (typeof ctx.createConicGradient === 'function') {
    const g = ctx.createConicGradient(0, 256, 256);
    g.addColorStop(0, 'rgba(255,240,220,0.0)');
    g.addColorStop(0.08, 'rgba(255,240,220,0.12)');
    g.addColorStop(0.16, 'rgba(255,240,220,0.0)');
    g.addColorStop(0.58, 'rgba(255,240,220,0.0)');
    g.addColorStop(0.66, 'rgba(255,240,220,0.1)');
    g.addColorStop(0.74, 'rgba(255,240,220,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(256, 256, 250, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#8c141b';
  ctx.beginPath();
  ctx.arc(256, 256, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d9b25a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e6c37a';
  ctx.font = 'italic bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Christmas', 256, 250);
  ctx.font = '13px Georgia, serif';
  ctx.fillText('★ 33⅓ ★', 256, 276);
  return toTexture(c, { repeat: false, aniso: true });
}
