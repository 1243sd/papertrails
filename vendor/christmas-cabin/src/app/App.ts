/**
 * 应用装配：创建场景与各模块、接入限帧调度 / WE 桥接 / 动画 / 交互 / 音频 / UI，驱动每帧更新。
 */
import * as THREE from 'three';
import { audio } from '../audio/AudioEngine';
import { CAMERA, TABBY_BED } from '../config/layout';
import { PERSONAL } from '../config/personal';
import { particles } from '../effects/Particles';
import { CursorTrail } from '../effects/CursorTrail';
import { CameraRig } from '../interaction/CameraRig';
import { HoverGlint } from '../interaction/HoverGlint';
import { Interaction } from '../interaction/Interaction';
import { ArchedWindow } from '../scene/ArchedWindow';
import { buildBookshelf } from '../scene/Bookshelf';
import { ChristmasTree } from '../scene/ChristmasTree';
import { CoffeeTable } from '../scene/CoffeeTable';
import { buildCurtains } from '../scene/Curtains';
import { DustMotes } from '../scene/DustMotes';
import { Fireplace } from '../scene/Fireplace';
import { FloorLamp } from '../scene/FloorLamp';
import { fairyLightMaterial } from '../scene/Foliage';
import { setupLighting } from '../scene/Lighting';
import { MantelClock } from '../scene/MantelClock';
import { buildPainting } from '../scene/Painting';
import { Presents } from '../scene/Presents';
import { CandyCanes, Plushies, buildCornerGifts, buildLantern } from '../scene/props/Decor';
import { buildMidground } from '../scene/props/Midground';
import { ShelfCorner } from '../scene/props/ShelfCorner';
import { Sunlight } from '../scene/Sunlight';
import { buildChalkboard } from '../scene/props/Chalkboard';
import { ReadingCard } from '../scene/props/ReadingCard';
import { HolidayDecor } from '../scene/props/HolidayDecor';
import { Gramophone } from '../scene/props/Gramophone';
import { buildHearthCorner } from '../scene/props/HearthCorner';
import { fireworksLevel, holidayMode, isBirthday, nextCountdown, onHoliday, onMinute, springFestivalDate } from './calendar';
import { Fireworks } from '../scene/Fireworks';
import { debugFeedAudio } from './audioReactive';
import { systemAudio } from '../audio/systemAudio';
import { day, updateDaylight } from './daylight';
import { Polaroids } from '../scene/props/Polaroids';
import { SleepingCat } from '../scene/props/SleepingCat';
import { buildRoom } from '../scene/Room';
import { WallSconces } from '../scene/WallSconces';
import { WallGarland } from '../scene/WallGarland';
import { FloorCorner } from '../scene/props/FloorCorner';
import { Snowman } from '../scene/props/Snowman';
import { buildRug } from '../scene/Rug';
import { shared } from '../shaders/common';
import { setMaxAnisotropy } from '../textures/procedural';
import { Stats } from '../ui/Stats';
import { animator, ease } from './Animator';
import { FrameScheduler } from './FrameScheduler';
import { AutoQuality } from './AutoQuality';
import { RenderPipeline } from './RenderPipeline';
import { ICON_SHADE, settings } from './settings';
import { connectWallpaperSystem } from './wallpaperBridge';
import { mergeStatic, sanitizeNormals } from '../scene/mergeStatic';
import { addMemoryAlbum } from '../scene/props/MemoryAlbum';

/** 特写 / 兑换券闲置多久自动回到全景 */
const IDLE_HOME_MS = 90_000;
const lampKey = import.meta.env.MODE === 'papertrails' ? 'papertrails.cabin.leftLamp' : 'cabin.leftLamp';

export class App {
  private readonly scheduler = new FrameScheduler();
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rig: CameraRig;
  private readonly interaction: Interaction;
  private readonly pipeline: RenderPipeline;
  private readonly autoQuality: AutoQuality;
  private readonly fireplace: Fireplace;
  private readonly sunlight: Sunlight;
  private readonly tree: ChristmasTree;
  private readonly window: ArchedWindow;
  private readonly clock: MantelClock;
  private readonly dust: DustMotes;
  private readonly cats: SleepingCat[];
  private readonly table: CoffeeTable;
  private readonly gramophone: Gramophone;
  private readonly fireworks = new Fireworks();
  private readonly glint = new HoverGlint();
  private readonly trail = new CursorTrail();
  /** 最近一次鼠标活动（特写 / 兑换券闲置太久自动回到全景） */
  private lastActivity = performance.now();
  private readonly stats: Stats | null;

  private firstFrame?: () => void;
  private closed = false;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private mouse = new THREE.Vector2();
  private parallaxEnabled = true;
  private releaseBoost: (() => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    openMemories?: () => void,
  ) {
    connectWallpaperSystem(this.scheduler);
    animator.bind(this.scheduler);
    // 左侧落地灯的开关记在本机：要在落地灯建好之前读出来（启动时直接是保存的状态，不放开灯动画）
    try {
      settings.set('leftLamp', localStorage.getItem(lampKey) === '1');
    } catch {
      /* 隐私模式等读不到：用默认的“关” */
    }
    audio.init();
    // 渲染暂停（WE setPaused / 页面隐藏）时音频一起挂起：同一个来源
    this.scheduler.onPauseChange = (p) => audio.setPaused(p);

    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.05, 40);
    this.rig = new CameraRig(this.camera);
    this.interaction = new Interaction(this.camera, this.rig);
    this.scene.background = new THREE.Color('#000000');

    this.pipeline = new RenderPipeline(canvas, this.scene, this.camera);
    setMaxAnisotropy(this.pipeline.renderer.capabilities.getMaxAnisotropy());

    // —— 场景 ——
    const add = (o: THREE.Object3D) => this.scene.add(o);
    add(buildRoom());
    const sconces = new WallSconces();
    add(sconces.group);
    const wallGarland = new WallGarland();
    add(wallGarland.group);
    const bookshelf = buildBookshelf();
    const shelfCorner = new ShelfCorner();
    bookshelf.add(shelfCorner.group);
    add(bookshelf);
    add(shelfCorner.floor);
    this.sunlight = new Sunlight();
    add(this.sunlight.group);
    this.fireplace = new Fireplace();
    add(this.fireplace.group);
    this.clock = new MantelClock();
    add(this.clock.group);
    add(buildPainting());
    this.tree = new ChristmasTree();
    add(this.tree.group);
    const polaroids = new Polaroids();
    add(polaroids.group);
    const presents = new Presents();
    add(presents.group);
    this.window = new ArchedWindow();
    add(this.window.group);
    add(buildCurtains());
    add(buildRug());
    this.table = new CoffeeTable();
    add(this.table.group);
    const floorLamp = new FloorLamp();
    add(floorLamp.group);
    const inGame = import.meta.env.MODE === 'papertrails';
    this.cats = [new SleepingCat(inGame ? 'black' : 'ginger')];
    if (inGame) this.cats.push(new SleepingCat('tabby', TABBY_BED));
    for (const cat of this.cats) add(cat.group);
    const canes = new CandyCanes();
    add(canes.group);
    const plush = new Plushies();
    add(plush.group);
    add(buildLantern());
    const floorCorner = new FloorCorner();
    add(floorCorner.group);
    const snowman = new Snowman();
    add(snowman.group);
    add(buildCornerGifts());
    add(buildMidground());
    add(buildChalkboard());
    add(buildHearthCorner());
    this.gramophone = new Gramophone();
    add(this.gramophone.group);
    const holidayDecor = new HolidayDecor();
    add(holidayDecor.group);
    this.dust = new DustMotes();
    add(this.dust.points);
    add(particles().points);
    add(this.fireworks.points);
    add(this.trail.points);
    setupLighting(this.scene, this.pipeline.renderer);
    // 静态网格按材质合批（会单独动画的部件已在各模块里 markDynamic）
    let merged = 0;
    sanitizeNormals(this.scene);
    for (const child of [...this.scene.children]) merged += mergeStatic(child);
    if (/[?&]stats/.test(location.search)) console.info(`[合批] 减少 ${merged} 个绘制调用`);

    // —— 交互登记（只注册隐形碰撞盒） ——
    const I = this.interaction;
    if (openMemories) addMemoryAlbum(bookshelf, I, openMemories);
    for (const it of [
      this.tree.interactive,
      ...polaroids.interactives,
      ...presents.interactives,
      ...this.fireplace.interactives,
      this.window.interactive,
      this.clock.interactive,
      ...this.cats.map((cat) => cat.interactive),
      ...this.gramophone.interactives,
      ...canes.interactives,
      ...plush.interactives,
      ...floorCorner.interactives,
      ...snowman.interactives,
      ...sconces.interactives,
      ...wallGarland.interactives,
      ...this.table.interactives,
      floorLamp.interactive,
    ])
      I.register(it);

    // —— 导航闭环：全景 → 茶几 → 绘本；全景 → 拍立得；点空白处 / 返回 = 退一层 ——
    const book = this.table.book;
    this.table.connect(() => I.push('table', () => {}));
    book.connect(
      () => {
        I.push('book', () => book.close());
        book.open();
      },
      () => I.back(),
    );
    polaroids.connect((exit) => I.push('photo', exit));
    this.gramophone.connect(() => I.push('gramophone', () => {}));

    // 树灯切换动画期间临时升到 60fps，结束自动回落
    fairyLightMaterial().onTransition = (active) => {
      this.releaseBoost?.();
      this.releaseBoost = active ? this.scheduler.acquireBoost() : null;
    };

    // 画质：属性栏选「自动」时从高开始、跑不动自己降档；?quality=high|medium|low|auto 可在网址里指定（验收 / 网页演示用）
    this.autoQuality = new AutoQuality(this.scheduler, (tier) => this.pipeline.setQuality(tier));
    const urlQuality = new URLSearchParams(location.search).get('quality');
    if (urlQuality === 'auto' || urlQuality === 'high' || urlQuality === 'medium' || urlQuality === 'low') settings.set('quality', urlQuality);
    settings.watch('quality', (q) => this.autoQuality.setMode(q));
    // 左侧落地灯的开关记在本机（下次打开壁纸还是这样）；读写失败（隐私模式等）就用默认的“关”
    settings.watch('leftLamp', (v) => {
      try {
        localStorage.setItem(lampKey, v ? '1' : '0');
      } catch {
        /* 忽略 */
      }
    });
    settings.watch('parallax', (v) => (this.parallaxEnabled = v));

    // —— UI ——
    // 屏幕上没有任何 UI：设置全在 Wallpaper Engine 属性栏；退出特写 = 点空白处（或闲置 90 秒自动回全景）
    // 礼盒里的纸片：兑换券 / 圣诞信，飞到镜头前阅读（3D，不是网页弹窗）
    const reader = new ReadingCard(I);
    add(reader.group);
    presents.openCard = (i, from, done) => (i === 3 ? reader.showLetter(from, done) : reader.showCoupon(PERSONAL.gifts[i % PERSONAL.gifts.length], from, done));

    // 窗外烟花（元旦 / 春节零点前后）：放着的时候点窗户多放一朵
    this.window.onWish = () => this.fireworks.active && this.fireworks.launch();
    // 生日当天（personal.js 的 birthday）：茶几上的饼干盘换成点着蜡烛的蛋糕；跨过午夜自动切换
    onMinute((at) => this.table.setBirthday(isBirthday(at)));

    // 节日模式（平安夜晚上 ~ 圣诞节当天 / 除夕晚上 ~ 正月初一）：跨过时间点时自动切换，不用重启壁纸
    onHoliday((mode) => {
      const xmas = mode === 'christmas';
      presents.setChristmas(xmas);
      for (const cat of this.cats) cat.setHat(xmas);
      this.window.setChristmas(xmas);
      holidayDecor.setMode(mode);
    });

    const params = new URLSearchParams(location.search);
    this.stats = params.has('stats') ? new Stats(uiRoot) : null;
    if (params.has('hitbox')) I.debugShowHitboxes();
    // ?stats 下暴露调试句柄，供自动化验收（暂停 / 限帧 / 升帧 / 交互 / 音频）
    if (this.stats || (import.meta.env.MODE === 'papertrails' && params.has('probe'))) {
      (window as unknown as { __cabin: unknown }).__cabin = {
        scheduler: this.scheduler,
        pipeline: this.pipeline,
        scene: this.scene,
        interaction: I,
        rig: this.rig,
        camera: this.camera,
        audio,
        animator,
        settings,
        autoQuality: this.autoQuality,
        calendar: { nextCountdown, holidayMode, isBirthday, fireworksLevel, springFestivalDate },
        fireworks: this.fireworks,
        feedAudio: debugFeedAudio,
        systemAudio,
        day,
      };
    }

    window.addEventListener('resize', this.onResize);
    for (const ev of ['pointermove', 'pointerdown'] as const) window.addEventListener(ev, () => (this.lastActivity = performance.now()));
    window.addEventListener('pointermove', (e) => {
      this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    });
    this.onResize();
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.rig.setAspect(w / h);
    this.pipeline.resize(w, h);
  };

  back(): boolean {
    if (!this.interaction.depth) return false;
    this.interaction.back();
    return true;
  }

  attachObjectMenu(root: HTMLDialogElement): () => void {
    return this.interaction.attachMenu(root);
  }

  setHostPaused(paused: boolean): void {
    this.scheduler.setPaused(paused);
  }

  close(): void {
    this.closed = true;
    this.firstFrame = undefined;
    this.scheduler.setPaused(true);
    audio.close();
    this.pipeline.composer.dispose();
    this.pipeline.renderer.dispose();
    this.pipeline.renderer.forceContextLoss();
  }

  async start(onFirstFrame?: () => void): Promise<void> {
    // 先摆好镜头再预编译所有着色器，避免第一次显示 / 第一次点击时卡顿。
    // compile 只遍历可见物体：平时隐藏的道具（雪橇、小丑、立体书剪纸层）临时设为可见一起编译，碰撞盒除外
    this.rig.update(0, this.mouse, false);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible && o.name !== 'hitbox') {
        hidden.push(o);
        o.visible = true;
      }
    });
    // 场景实际是画进后期的离屏缓冲（线性色彩、不做色调映射），不是直接画到屏幕；
    // three 按“当前渲染目标”决定着色器变体，所以预编译时也要先对准这块缓冲，
    // 否则编出来的是用不上的屏幕变体，真正要用的那一套会在第一帧同步编译，卡住主线程好几秒
    const renderer = this.pipeline.renderer;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.pipeline.composer.readBuffer);
    try {
      await renderer.compileAsync(this.scene, this.camera);
    } catch {
      /* 某些环境不支持并行编译，忽略，首帧时同步编译 */
    } finally {
      if (!this.closed) renderer.setRenderTarget(prevTarget);
    }
    if (this.closed) return;
    for (const o of hidden) o.visible = false;
    this.firstFrame = () => {
      this.canvas.classList.add('ready');
      onFirstFrame?.();
    };
    this.scheduler.start(this.frame);
    if (!this.reducedMotion.matches) this.playIntro();
  }

  /**
   * 开场（每次壁纸启动一次；从暂停恢复不会再放）：画面淡入的同时炉火从余烬烧起来，
   * 圣诞树的灯从下往上一圈圈亮起，约 3.5 秒。动画期间 60 帧（补间自动升帧），结束回 30。
   */
  private playIntro(): void {
    const lights = fairyLightMaterial();
    lights.power = 0;
    this.fireplace.fire.kindle();
    animator.tween({
      duration: 3.6,
      delay: 0.5,
      ease: ease.inOutSine,
      onUpdate: (k) => (lights.power = k),
      onComplete: () => (lights.power = 1),
    });
  }

  /**
   * 特写（茶几 / 绘本 / 拍立得）或阅读纸片（兑换券 / 圣诞信）开着、鼠标 90 秒没动：自动收起回到全景。
   * 壁纸一挂就是一整天，不能因为某次点开了忘了关，就一直停在特写画面上。
   */
  private returnHomeWhenIdle(): void {
    if (performance.now() - this.lastActivity < IDLE_HOME_MS) return;
    if (this.interaction.depth === 0) return;
    this.lastActivity = performance.now();
    this.interaction.home();
  }

  private frame = (dt: number, t: number): void => {
    const t0 = performance.now();
    shared.uTime.value = t;
    // 一天的光：先算出这一帧的光照，各模块（订阅者）随即更新灯光 / 天空 / 材质参数
    updateDaylight(dt);
    animator.update(dt);
    this.interaction.update(dt);
    // 微光只在全景里给：特写里东西就在眼前，不需要再提示
    // 留声机特写里也给（唱片册上一首 / 下一首不像别的东西那么一看就知道能点）
    const glintOn = this.interaction.depth === 0 || this.rig.shot === 'gramophone';
    this.glint.update(glintOn ? this.interaction.hoveredItem : null, this.interaction.hoverPoint, dt);
    this.returnHomeWhenIdle();

    this.fireplace.update(t, dt);
    this.tree.update(dt);
    this.window.update(dt);
    this.dust.update(dt);
    this.clock.update();
    this.cats.forEach((cat, index) => cat.update(t + index));
    this.table.update(dt);
    this.gramophone.update(dt);
    this.fireworks.update(dt);

    this.rig.update(dt, this.mouse, this.parallaxEnabled && !this.reducedMotion.matches);
    // 左侧图标区压暗：落地灯关着、且在全景时才压（特写里不压，否则镜头一转左边就是一片黑）
    const shade = this.pipeline.final.uniforms.uIconShade;
    const shadeTarget = !settings.get('leftLamp') && this.rig.shot === 'overview' && !this.rig.isMoving ? ICON_SHADE : 0;
    shade.value += (shadeTarget - shade.value) * (1 - Math.exp(-dt * 2.2));
    // 点精灵尺寸随视场角变化（运镜时视场角在变）
    shared.uPointScale.value = this.pipeline.bufferHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.trail.update(this.pipeline.bufferHeight, this.camera.aspect);

    // 太阳挪动了：重画一次阴影（几分钟一次，平时不重画）
    if (this.sunlight.takeShadowRequest(t)) this.pipeline.renderer.shadowMap.needsUpdate = true;
    this.pipeline.render(dt);
    if (this.firstFrame) {
      const firstFrame = this.firstFrame;
      this.firstFrame = undefined;
      firstFrame();
    }
    this.autoQuality.frame(performance.now());
    this.stats?.frame(this.scheduler, this.pipeline, performance.now() - t0);
  };
}
