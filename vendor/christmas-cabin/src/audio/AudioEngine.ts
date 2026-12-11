/**
 * 音频总管：全部是真实录音（public/sounds，来源与许可见 sounds/来源与许可.txt），用 <audio> 元素播放
 * （file:// 下不涉及跨域读取，Wallpaper Engine 里直接可用；不再有程序合成的声音）。
 *
 * 三层声音，音量都在属性栏：
 *   - 环境声：壁炉噼啪底噪 + 随机的爆裂声 + 窗外风雪（默认开；火力越小越安静；关掉飘雪风声变小）
 *   - 音乐：只有一条音乐通道
 *       · 留声机 = 背景音乐：属性栏「背景音乐：自动」时壁纸一启动就随机放一首，歌单循环；点留声机停 / 再点放下一首
 *       · 八音盒（旋转木马）是插曲：响起时留声机暂停，八音盒放完留声机从原处接着放
 *       · 音乐响着时环境声自动压低一些
 *   - 交互音效
 * 所有音量都是“目标值”，每 100 ms 平滑逼近（淡入淡出不会咔哒）；音量到 0 的元素会被暂停，不留空音频流。
 *
 * 给别的程序让路（规则见 audio/systemAudio.ts）：电脑上别的程序在放歌 / 放视频 / 出声时，环境声、音乐、交互音效
 * 全部在一秒多里淡出并暂停（唱片停在原处）；别人停下、连续安静 8 秒后再慢慢淡入（约 5 秒），唱片从停下的地方接着放。
 * 从完全静音开口之前（启动、闲置醒来、切回桌面）先安静地听一下，有别的声音就不开口。
 *
 * 不阻止电脑睡眠：持续播放的声音会让 Windows 不自动睡眠，所以无人操作（鼠标没在桌面上动）
 * 超过属性栏设定的分钟数后，环境声和音乐一起淡出并暂停；鼠标一动再淡入、音乐从原处接着放。
 * Wallpaper Engine setPaused / 页面隐藏时立即全部暂停，恢复时接着放。
 * 自动播放被浏览器拦下时（普通浏览器里打开），等第一次点击 / 按键再开始。
 */
import { settings, type BgmMode, type PlaylistMode } from '../app/settings';
import { PERSONAL } from '../config/personal';
import { systemAudio } from './systemAudio';

export type SfxName =
  | 'chime'
  | 'clock'
  | 'globe'
  | 'tick'
  | 'tap'
  | 'pop'
  | 'whoosh'
  | 'move'
  | 'bells'
  | 'magic'
  | 'purr'
  | 'plush'
  | 'crack'
  | 'boing'
  | 'flip'
  | 'page'
  | 'lid'
  | 'crank'
  | 'lampOn'
  | 'lampOff'
  | 'needle';

/** 每个音效：文件、相对音量、每次播放的音高随机浮动（真实感：同一个声音每次略有不同） */
const SFX: Record<SfxName, { file: string; gain: number; vary: number }> = {
  chime: { file: 'chime', gain: 0.55, vary: 0.04 },
  clock: { file: 'clock', gain: 0.55, vary: 0 },
  globe: { file: 'globe-chime', gain: 0.75, vary: 0.02 },
  tick: { file: 'tick', gain: 0.5, vary: 0.05 },
  tap: { file: 'tap', gain: 0.55, vary: 0.06 },
  pop: { file: 'pop', gain: 0.6, vary: 0.05 },
  whoosh: { file: 'whoosh', gain: 0.75, vary: 0.04 },
  move: { file: 'move', gain: 0.32, vary: 0.05 },
  bells: { file: 'bells', gain: 0.55, vary: 0 },
  magic: { file: 'magic', gain: 0.5, vary: 0.03 },
  purr: { file: 'purr', gain: 0.85, vary: 0.03 },
  plush: { file: 'plush', gain: 0.6, vary: 0.06 },
  crack: { file: 'crack', gain: 0.7, vary: 0.05 },
  boing: { file: 'boing', gain: 0.55, vary: 0.04 },
  flip: { file: 'flip', gain: 0.6, vary: 0.06 },
  page: { file: 'page', gain: 0.75, vary: 0.05 },
  lid: { file: 'lid', gain: 0.6, vary: 0.04 },
  crank: { file: 'crank', gain: 0.6, vary: 0.03 },
  lampOn: { file: 'lamp-on', gain: 0.55, vary: 0.02 },
  lampOff: { file: 'lamp-off', gain: 0.5, vary: 0.02 },
  needle: { file: 'needle', gain: 0.5, vary: 0.03 },
};

/**
 * 内置唱片（12 首，新旧交替排）：
 *   - 美国空军乐队 Starlifter and Roots in Blue 2020 圣诞专辑 6 首（公有领域）—— 原样文件，gain 做响度对齐
 *   - 6 首安静的圣诞纯音乐（Kevin MacLeod CC BY 3.0 ×4、美国空军 / 陆军乐队公有领域 ×2）—— 已烘焙到同一响度
 * 同名的曲子在封套上加了一个小标注区分。来源与许可见 public/sounds/来源与许可.txt
 */
const BUILTIN_RECORDS: readonly RecordEntry[] = [
  { title: 'Jingle Bells', src: 'sounds/records/jingle-bells.mp3', gain: 0.83 },
  { title: 'Silent Night', src: 'sounds/records/silent-night.mp3', gain: 0.68 },
  { title: 'Dance of the Sugar Plum Fairy', src: 'sounds/records/sugar-plum.mp3', gain: 0.85 },
  { title: 'We Wish You a Merry Christmas', src: 'sounds/records/we-wish-you.mp3', gain: 0.82 },
  { title: 'It Came Upon a Midnight Clear', src: 'sounds/records/midnight-clear.mp3', gain: 1 },
  { title: 'The First Noel', src: 'sounds/records/first-noel.mp3', gain: 0.91 },
  { title: 'Jingle Bells (Gentle)', src: 'sounds/records/jingle-bells-calm.mp3', gain: 0.85 },
  { title: 'Away in a Manger', src: 'sounds/records/away-in-a-manger.mp3', gain: 0.76 },
  { title: 'Waltz of the Flowers', src: 'sounds/records/waltz-of-the-flowers.mp3', gain: 0.85 },
  { title: 'O Holy Night', src: 'sounds/records/o-holy-night.mp3', gain: 1 },
  { title: 'Silent Nights (Concert Band)', src: 'sounds/records/silent-nights-band.mp3', gain: 0.85 },
  { title: 'O Holy Night (Gentle)', src: 'sounds/records/o-holy-night-calm.mp3', gain: 0.85 },
];
/** 内置八音盒：一只上弦八音盒奏的《摇篮曲》实录（公有领域） */
const BUILTIN_MUSIC_BOX = 'sounds/records/musicbox.mp3';

interface RecordEntry {
  title: string;
  src: string;
  gain: number;
}

export type RecordState = 'playing' | 'paused' | 'stopped';
export interface MusicStatus {
  /** 留声机：在放 / 被八音盒暂时打断 / 停着 */
  record: RecordState;
  /** 当前（或最近一张）唱片的序号 */
  recordIndex: number;
  /** 八音盒在响 */
  musicBox: boolean;
  /** 音乐暂时没声音：在给别的程序让路，或者没人在、闲置淡出了（唱片 / 木马停转，声音回来再接着转） */
  hushed: boolean;
}

const TICK_MS = 100;

/** 一个 <audio> 元素 + 平滑音量。mix 用于循环的交叉淡化 */
class Voice {
  readonly el: HTMLAudioElement;
  gain = 0;
  mix = 1;
  private starting = false;
  failed = false;

  constructor(
    src: string,
    private readonly engine: AudioEngineImpl,
  ) {
    this.el = new Audio(src);
    this.el.preload = 'auto';
    this.el.addEventListener('error', () => {
      this.failed = true;
      console.warn(`[audio] 无法播放 ${src}`);
    });
  }

  /** 平滑逼近目标音量；需要声音时开始播放，静下来后暂停 */
  step(target: number, dt: number, tau: number): void {
    if (this.failed) return;
    // 还没真正响起来（刚要开始 / 自动播放被拦着）：音量从 0 开始，响起来以后再淡入，不会一解锁就“砰”地全音量
    if (this.el.paused) {
      this.gain = 0;
      this.el.volume = 0;
      if (target > 0) this.start();
      return;
    }
    this.gain += (target - this.gain) * (1 - Math.exp(-dt / tau));
    if (target === 0 && this.gain < 0.003) this.gain = 0;
    this.el.volume = Math.max(0, Math.min(1, this.gain * this.mix));
    if (this.gain === 0) this.el.pause();
  }

  start(): void {
    if (this.starting || this.engine.locked || this.failed) return;
    this.starting = true;
    this.el.play().then(
      () => (this.starting = false),
      (e: unknown) => {
        this.starting = false;
        if ((e as { name?: string }).name === 'NotAllowedError') this.engine.lock();
      },
    );
  }

  hardStop(): void {
    this.gain = 0;
    this.el.volume = 0;
    if (!this.el.paused) this.el.pause();
  }
}

/** 无缝循环：两个元素交替，快到结尾时交叉淡化（MP3 首尾的编码空隙听不出来） */
class LoopVoice {
  private readonly a: Voice;
  private readonly b: Voice;
  private cur: Voice;
  private next: Voice | null = null;
  private static readonly XF = 1.8;

  constructor(src: string, engine: AudioEngineImpl) {
    this.a = new Voice(src, engine);
    this.b = new Voice(src, engine);
    this.cur = this.a;
  }

  step(target: number, dt: number, tau: number): void {
    const el = this.cur.el;
    const d = el.duration;
    if (!this.next && target > 0 && !el.paused && Number.isFinite(d) && d > LoopVoice.XF * 3 && d - el.currentTime < LoopVoice.XF) {
      this.next = this.cur === this.a ? this.b : this.a;
      this.next.el.currentTime = 0;
      this.next.gain = this.cur.gain;
      this.next.mix = 0;
    }
    if (this.next) {
      const k = Math.min(1, dt / LoopVoice.XF);
      this.next.mix = Math.min(1, this.next.mix + k);
      this.cur.mix = Math.max(0, this.cur.mix - k);
      this.next.step(target, dt, tau);
      if (this.cur.mix <= 0 || this.cur.el.ended) {
        this.cur.hardStop();
        this.cur.el.currentTime = 0;
        this.cur.mix = 1;
        this.cur = this.next;
        this.next = null;
      } else this.cur.step(target, dt, tau);
      return;
    }
    this.cur.step(target, dt, tau);
    // 元素自己播完了（极短文件 / 时长未知）：从头再来
    if (target > 0 && el.ended) {
      el.currentTime = 0;
      this.cur.start();
    }
  }

  hardStop(): void {
    this.a.hardStop();
    this.b.hardStop();
    this.next = null;
    this.a.mix = this.b.mix = 1;
  }

  get playing(): boolean {
    return !this.a.el.paused || !this.b.el.paused;
  }
}

class AudioEngineImpl {
  /** 自动播放被浏览器拦下：等第一次点击 / 按键 */
  locked = false;

  private volume = 0.5;
  private musicVolume = 0.6;
  private ambience = 0.6;
  private bgm: BgmMode = 'auto';
  private sfxOn = true;
  private idleMinutes = 30;
  private fireLevel = 0.7;
  private snowOn = true;

  private paused = false;
  private hostMuted = false;
  private videoPlaying = false;
  private ticker = 0;
  private analysisContext?: AudioContext;
  private analyzer?: AnalyserNode;
  private readonly spectrum = new Uint8Array(128);
  private readonly routed = new WeakSet<HTMLAudioElement>();
  private idle = false;
  /** 正在给别的程序让路 */
  private yielding = false;
  /** 让路结束后的慢速淡入一直持续到这个时间 */
  private gentleUntil = 0;
  private hushed = false;
  private lastActivity = performance.now();
  private lastTick = performance.now();
  private started = false;

  private fire!: LoopVoice;
  private wind!: LoopVoice;
  private crackle!: LoopVoice;
  private pops!: Voice;
  private popTarget = 0;
  private nextPopAt = 0;

  private records: RecordEntry[] = [];
  /** personal.js 里自己的歌（打不开的会被剔除） */
  private mine: RecordEntry[] = [];
  private playlistMode: PlaylistMode = 'all';
  private recordVoices = new Map<number, Voice>();
  private recordIndex = -1;
  private recordState: RecordState = 'stopped';
  private recordGapTimer = 0;
  private failedInARow = 0;

  private box!: Voice;
  private boxGain = 1;
  private boxOn = false;
  private boxFallbackTried = false;

  private pools = new Map<SfxName, HTMLAudioElement[]>();
  private listeners = new Set<(s: MusicStatus) => void>();

  init(): void {
    this.fire = new LoopVoice('sounds/ambience/fire.mp3', this);
    this.wind = new LoopVoice('sounds/ambience/wind.mp3', this);
    this.crackle = new LoopVoice('sounds/records/crackle.mp3', this);
    this.pops = new Voice('sounds/ambience/fire-pops.mp3', this);

    this.mine = PERSONAL.records.map((r) => ({ title: r.title, src: r.src, gain: 0.85 }));
    const boxSrc = PERSONAL.musicBox.src || BUILTIN_MUSIC_BOX;
    this.boxGain = PERSONAL.musicBox.src ? PERSONAL.musicBox.gain : 1;
    this.box = this.makeBox(boxSrc);
    systemAudio.bindSelf(() => this.selfSilent);

    // 第一次点击 / 按键：解除自动播放限制（Wallpaper Engine 里通常一开始就能放）
    const unlock = () => {
      this.locked = false;
      this.activity();
      if (import.meta.env.MODE === 'papertrails') this.startAnalyzer();
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    // 鼠标在桌面上动 = 有人在：声音不闲置
    window.addEventListener('pointermove', () => this.activity(), { passive: true });

    settings.watch('volume', (v) => (this.volume = v));
    settings.watch('musicVolume', (v) => (this.musicVolume = v));
    settings.watch('ambience', (v) => (this.ambience = v));
    settings.watch('sound', (v) => (this.sfxOn = v));
    settings.watch('soundIdle', (v) => (this.idleMinutes = v));
    settings.watch('fireLevel', (v) => (this.fireLevel = v));
    settings.watch('snow', (v) => (this.snowOn = v));
    settings.watch('playlist', (v) => {
      this.playlistMode = v;
      this.rebuildPlaylist();
    });
    settings.watch('bgm', (v, prev) => {
      this.bgm = v;
      // 启动时的第一次回调不算“切换”：自动开播放在下面统一做
      if (this.started && v === 'auto' && prev !== 'auto' && this.recordState === 'stopped') this.playRecord();
    });

    // 背景音乐：启动就随机放一首（真正出声要等音频解锁，最多等到第一次点击）
    if (this.bgm === 'auto') this.playRecord(Math.floor(Math.random() * this.records.length));
    this.started = true;
    this.ticker = window.setInterval(() => this.tick(), TICK_MS);
    if (import.meta.env.MODE === 'papertrails') this.startAnalyzer();
  }

  /* —————————— 交互音效 —————————— */

  play(name: SfxName): void {
    if (!this.sfxOn || this.paused || this.hostMuted || this.yielding || this.volume <= 0.001) return;
    const def = SFX[name];
    let pool = this.pools.get(name);
    if (!pool) {
      pool = [];
      this.pools.set(name, pool);
    }
    // 同一个声音最多叠 3 层：找一个空闲的，没有就新建，满了就重用最早的那个
    let el = pool.find((e) => e.paused || e.ended);
    if (!el && pool.length < 3) {
      el = new Audio(`sounds/sfx/${def.file}.mp3`);
      el.preload = 'auto';
      pool.push(el);
    }
    el ??= pool[0];
    pool.push(pool.splice(pool.indexOf(el), 1)[0]);
    el.currentTime = 0;
    el.volume = Math.min(1, this.volume * def.gain);
    el.preservesPitch = false;
    el.playbackRate = 1 + (Math.random() * 2 - 1) * def.vary;
    void el.play().catch((e: unknown) => {
      if ((e as { name?: string }).name === 'NotAllowedError') this.lock();
    });
  }

  /* —————————— 音乐：留声机（背景音乐）+ 八音盒（插曲） —————————— */

  get status(): MusicStatus {
    return { record: this.recordState, recordIndex: this.recordIndex, musicBox: this.boxOn, hushed: this.hushed };
  }

  /** 订阅音乐状态（留声机 / 旋转木马据此做动画），立即回调一次 */
  onMusic(fn: (s: MusicStatus) => void): void {
    this.listeners.add(fn);
    fn(this.status);
  }

  get recordCount(): number {
    return this.records.length;
  }

  recordTitle(index: number): string {
    return this.records[((index % this.records.length) + this.records.length) % this.records.length]?.title ?? '';
  }

  /** 放一张唱片（默认下一张）；八音盒正在响就让它停下 */
  playRecord(index = this.recordIndex + 1): void {
    window.clearTimeout(this.recordGapTimer);
    const n = this.records.length;
    const i = ((index % n) + n) % n;
    if (i !== this.recordIndex) {
      const v = this.recordVoice(i);
      v.el.currentTime = 0;
    }
    this.recordIndex = i;
    // 主动选了留声机：八音盒让位
    this.boxOn = false;
    this.recordState = 'playing';
    this.emit();
  }

  /** 留声机特写里点唱臂：暂停 ⇄ 接着放（从停下的地方继续；还没放过就从第一首开始） */
  togglePlay(): void {
    if (this.recordState === 'stopped') this.playRecord(Math.max(0, this.recordIndex));
    else this.stopRecord();
  }

  /** 下一首 / 上一首（停着的时候点也会直接放） */
  nextRecord(): void {
    this.playRecord(this.recordIndex + 1);
  }

  prevRecord(): void {
    this.playRecord(this.recordIndex < 0 ? 0 : this.recordIndex - 1);
  }

  /** 停掉留声机（唱片停在原处，再放从停下的地方接着放） */
  stopRecord(): void {
    window.clearTimeout(this.recordGapTimer);
    if (this.recordState === 'stopped') return;
    this.recordState = 'stopped';
    this.emit();
  }

  toggleMusicBox(): void {
    if (this.boxOn) this.stopMusicBox();
    else this.startMusicBox();
  }

  private startMusicBox(): void {
    if (this.musicVolume <= 0.001 || this.volume <= 0.001) return;
    this.boxOn = true;
    this.box.el.currentTime = 0;
    // 留声机暂时让位，八音盒停了再从原处接着放
    if (this.recordState === 'playing') this.recordState = 'paused';
    this.emit();
  }

  private stopMusicBox(): void {
    if (!this.boxOn) return;
    this.boxOn = false;
    if (this.recordState === 'paused') this.recordState = 'playing';
    this.emit();
  }

  private makeBox(src: string): Voice {
    const v = new Voice(src, this);
    this.route(v.el);
    v.el.addEventListener('ended', () => this.box === v && this.stopMusicBox());
    v.el.addEventListener('error', () => {
      // personal.js 里写的八音盒音乐打不开：换回内置的
      if (this.box !== v || this.boxFallbackTried || src === BUILTIN_MUSIC_BOX) return;
      this.boxFallbackTried = true;
      this.boxGain = 1;
      this.box = this.makeBox(BUILTIN_MUSIC_BOX);
    });
    return v;
  }

  private recordVoice(i: number): Voice {
    let v = this.recordVoices.get(i);
    if (!v) {
      const entry = this.records[i];
      const voice = new Voice(entry.src, this);
      v = voice;
      voice.el.addEventListener('ended', () => {
        if (this.recordVoices.get(this.recordIndex) !== voice || this.recordState === 'stopped') return;
        // 一首放完：停 3 秒（像换唱片），再放下一首
        this.failedInARow = 0;
        this.recordGapTimer = window.setTimeout(() => this.recordState === 'playing' && this.playRecord(), 3000);
      });
      voice.el.addEventListener('error', () => this.recordFailed(i));
      this.recordVoices.set(i, voice);
      this.route(voice.el);
    }
    return v;
  }

  /**
   * 按属性栏的歌单选项重排唱片：自己的歌在前、内置唱片在后。
   * 「只放我的歌」但一首都没有（或全都打不开）时退回内置唱片，留声机永远有歌可放。
   * 正在放的歌如果还在新歌单里就接着放，不在了就放新歌单里的第 fallbackIndex 首。
   */
  private rebuildPlaylist(fallbackIndex = 0): void {
    const mode = this.playlistMode;
    let list = mode === 'builtin' ? [...BUILTIN_RECORDS] : mode === 'mine' ? [...this.mine] : [...this.mine, ...BUILTIN_RECORDS];
    if (!list.length) list = [...BUILTIN_RECORDS];
    const current = this.records[this.recordIndex]?.src;
    for (const v of this.recordVoices.values()) v.hardStop();
    this.recordVoices.clear();
    window.clearTimeout(this.recordGapTimer);
    this.records = list;
    this.failedInARow = 0;
    const keep = current ? list.findIndex((r) => r.src === current) : -1;
    this.recordIndex = -1;
    if (this.recordState === 'stopped' || !this.started) return;
    // 正在放（或被八音盒暂停）：在新歌单里接着放
    const state = this.recordState;
    this.playRecord(keep >= 0 ? keep : fallbackIndex);
    if (state === 'paused') this.recordState = 'paused';
    this.emit();
  }

  /** 唱片文件打不开：从自己的歌单里剔除这首（写错文件名 / 文件被删），跳到下一首 */
  private recordFailed(i: number): void {
    if (i !== this.recordIndex || this.recordState === 'stopped') return;
    const bad = this.records[i];
    if (bad && this.mine.includes(bad)) {
      console.warn(`[留声机] 打不开 ${bad.src}，已跳过（检查 audio 文件夹里的文件名和 personal.js 里写的是否一致）`);
      this.mine = this.mine.filter((r) => r !== bad);
      // 剔除后原来的第 i 首就是下一首
      this.rebuildPlaylist(i);
      return;
    }
    this.failedInARow++;
    if (this.failedInARow >= this.records.length) {
      this.failedInARow = 0;
      return;
    }
    window.setTimeout(() => this.recordState === 'playing' && this.playRecord(), 300);
  }

  private emit(): void {
    const s = this.status;
    for (const fn of this.listeners) fn(s);
  }

  /* —————————— 暂停 / 闲置 / 解锁 —————————— */

  /** Wallpaper Engine setPaused / 页面隐藏：立即全部暂停；恢复时接着放 */
  setPaused(p: boolean): void {
    this.paused = p;
    this.silenceIfNeeded();
  }

  setHostMuted(muted: boolean): void {
    this.hostMuted = muted;
    this.silenceIfNeeded();
  }

  setVideoPlaying(playing: boolean): void {
    this.videoPlaying = playing;
    if (playing) {
      this.crackle.hardStop();
      this.box.hardStop();
      for (const voice of this.recordVoices.values()) voice.hardStop();
    }
  }

  private startAnalyzer(): void {
    try {
      const context = this.analysisContext ??= new AudioContext();
      void context.resume().then(() => {
        if (this.analyzer || this.analysisContext !== context || context.state !== 'running') return;
        const analyzer = context.createAnalyser();
        analyzer.fftSize = 256;
        analyzer.connect(context.destination);
        this.analyzer = analyzer;
        this.route(this.box.el);
        for (const voice of this.recordVoices.values()) this.route(voice.el);
      }).catch(() => {});
    } catch {
      // Media playback remains available on browsers without a usable AudioContext.
    }
  }

  private route(element: HTMLAudioElement): void {
    if (!this.analyzer || this.routed.has(element)) return;
    const context = this.analyzer.context as AudioContext;
    context.createMediaElementSource(element).connect(this.analyzer);
    this.routed.add(element);
  }

  get musicBass(): number {
    if (!this.analyzer || this.paused || this.hostMuted || this.videoPlaying || this.analyzer.context.state !== 'running') return 0;
    this.analyzer.getByteFrequencyData(this.spectrum);
    return Math.max(this.spectrum[1], this.spectrum[2], this.spectrum[3]) / 255;
  }

  close(): void {
    this.setPaused(true);
    const context = this.analysisContext;
    this.analysisContext = undefined;
    if (context) void context.close().catch(() => {});
    window.clearInterval(this.ticker);
    window.clearTimeout(this.recordGapTimer);
  }

  private silenceIfNeeded(): void {
    if (this.paused || this.hostMuted) {
      this.fire.hardStop();
      this.wind.hardStop();
      this.crackle.hardStop();
      this.pops.hardStop();
      this.box.hardStop();
      for (const v of this.recordVoices.values()) v.hardStop();
      for (const pool of this.pools.values()) for (const el of pool) el.pause();
    }
  }

  lock(): void {
    this.locked = true;
  }

  private activity(): void {
    this.lastActivity = performance.now();
    this.idle = false;
  }

  /* —————————— 每 100 ms：算出每个声音该多响，平滑过去 —————————— */

  private tick(): void {
    const now = performance.now();
    const dt = Math.min(0.5, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.paused || this.hostMuted) return;
    if (this.idleMinutes > 0 && now - this.lastActivity > this.idleMinutes * 60000) this.idle = true;

    // 给别的程序让路：先告诉检测器壁纸自己此刻有没有声音，再问它该不该让
    const silent = this.selfSilent;
    systemAudio.reportSelf(silent);
    const yieldNow = systemAudio.shouldYield();
    if (yieldNow !== this.yielding) {
      this.yielding = yieldNow;
      if (yieldNow) for (const pool of this.pools.values()) for (const el of pool) el.pause();
      else this.gentleUntil = now + 9000;
    }
    // 完全静音时要开口：先听一下有没有别人在出声（mayStart），没听够就继续安静
    const host = this.yielding || (silent && !systemAudio.mayStart()) ? 0 : 1;
    const awake = !this.idle && host > 0;
    // 让路：1 秒多淡出；让路结束后慢慢回来（约 5 秒）；闲置时 3 秒淡出；平时 0.6 秒
    const gentle = now < this.gentleUntil;
    const tau = this.yielding ? 0.35 : this.idle ? 3 : gentle ? 1.8 : 0.6;

    const music = this.volume * this.musicVolume * (awake && !this.videoPlaying ? 1 : 0);
    // 让路 / 闲置：唱片和木马跟着停转（只在真的“该响却没响”时，开口前那一秒的试听不算）
    const hushed = this.yielding || this.idle;
    if (hushed !== this.hushed) {
      this.hushed = hushed;
      this.emit();
    }
    const recordOn = this.recordState === 'playing';
    for (const [i, v] of this.recordVoices) {
      const target = recordOn && i === this.recordIndex ? music * this.records[i].gain : 0;
      v.step(target, dt, tau);
    }
    this.crackle.step(recordOn && music > 0 ? music * 0.16 : 0, dt, tau);
    this.box.step(this.boxOn ? music * this.boxGain : 0, dt, tau);

    // 环境声：音乐在响时压低一些
    const audible = (recordOn || this.boxOn) && music > 0.001;
    const amb = this.volume * this.ambience * (awake ? 1 : 0) * (audible ? 0.55 : 1);
    const fire = 0.3 + 0.7 * this.fireLevel;
    const ambTau = this.yielding ? 0.35 : !awake ? 3 : gentle ? 2.2 : 1.2;
    this.fire.step(amb * 0.95 * fire, dt, ambTau);
    this.wind.step(amb * (this.snowOn ? 0.42 : 0.18), dt, ambTau + (gentle || !awake ? 0 : 0.3));

    // 时不时一声木柴爆裂（火越旺越频繁）
    if (amb > 0.001 && now > this.nextPopAt) {
      this.nextPopAt = now + (4000 + Math.random() * 9000) / (0.4 + fire);
      if (this.pops.el.paused || this.pops.el.ended) {
        this.pops.el.currentTime = Math.random() * 1.5;
        this.popTarget = amb * fire * (0.35 + Math.random() * 0.4);
        this.pops.gain = this.popTarget;
      }
    }
    if (this.pops.el.ended || (!this.pops.el.paused && this.pops.el.currentTime > 3.2)) this.popTarget = 0;
    this.pops.step(amb > 0.001 ? this.popTarget : 0, dt, 0.15);
  }

  /** 壁纸自己此刻一点声音都没有（所有循环声、唱片、八音盒、音效都停着） */
  private get selfSilent(): boolean {
    if (this.audibleCount > 0) return false;
    for (const pool of this.pools.values()) for (const el of pool) if (!el.paused && !el.ended) return false;
    return true;
  }

  /** 调试 / 自动化验收用：现在有没有声音在放 */
  get audibleCount(): number {
    let n = 0;
    const els: HTMLAudioElement[] = [this.box.el, this.pops.el, ...[...this.recordVoices.values()].map((v) => v.el)];
    for (const el of els) if (!el.paused) n++;
    for (const l of [this.fire, this.wind, this.crackle]) if (l.playing) n++;
    return n;
  }

  /** 调试用：各层是否在放 */
  get debug(): Record<string, unknown> {
    const rec = this.recordVoices.get(this.recordIndex);
    return {
      locked: this.locked,
      idle: this.idle,
      paused: this.paused,
      yielding: this.yielding,
      host: systemAudio.debug,
      status: this.status,
      audible: this.audibleCount,
      fire: this.fire.playing,
      wind: this.wind.playing,
      crackle: this.crackle.playing,
      record: rec ? { playing: !rec.el.paused, t: +rec.el.currentTime.toFixed(1), vol: +rec.el.volume.toFixed(3) } : null,
      box: !this.box.el.paused,
    };
  }

  /** 调试 / 自动化验收用：把“上次有人操作”往前拨，模拟闲置 */
  debugIdle(): void {
    this.lastActivity = performance.now() - this.idleMinutes * 60000 - 1000;
  }
}

export const audio = new AudioEngineImpl();
