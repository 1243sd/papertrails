/**
 * 私人内容的唯一读取入口。
 *
 * 内容本身只写在一个地方：public/personal.js（打包后就是壁纸文件夹里的 personal.js，记事本直接改，
 * 不需要重新编译）。它是一个普通脚本，在 index.html 里先于主程序执行，把内容挂在 window.CABIN_PERSONAL 上。
 * 这里负责：
 *   1. 逐项校验（类型不对、缺项、文件改坏导致整个对象不存在）→ 用通用的默认文字补齐，壁纸永远不崩
 *   2. 合并 Wallpaper Engine 属性栏里的覆盖项（落款 / 照片文件夹）：属性栏有值就用属性栏
 *   （倒计时日子由 app/calendar.ts 汇总：内置节日 + 这里的 events + 属性栏的一个自定义日子）
 *
 * 路径都是相对 index.html 的相对路径（例如 'photos/01.jpg'）；属性栏选的文件夹给的是完整路径，这里统一转成 file:/// 地址。
 */
import { settings } from '../app/settings';
import { LANG, T } from '../app/i18n';

/** 一个每年循环的日子（黑板倒计时用） */
export interface CalendarDay {
  /** 黑板上的标题，如「距她的生日」 */
  label: string;
  /** 月份 1–12 */
  month: number;
  day: number;
  /** 当天显示的祝福 */
  todayText: string;
}

export interface PhotoEntry {
  /** 照片地址；留空 = 使用占位画 */
  src: string;
  /** 拍立得正面下方的手写小字 */
  caption: string;
  /** 背面右下角的日期 */
  date: string;
  /** 背面留言 */
  message: string;
}

export type StoryScene = 'cabin' | 'together' | 'moon';

export interface StoryPage {
  title: string;
  /** 正文，\n 换行 */
  body: string;
  /** 右页弹出的立体场景：雪夜小屋 / 圣诞树下的两个人 / 月亮与星星 */
  scene: StoryScene;
}

export interface GiftCard {
  /** 卡片左侧票根编号 */
  tag: string;
  title: string;
  body: string;
  /** 卡片底部小字（有效期 / 使用说明） */
  note: string;
}

export interface RecordTrack {
  title: string;
  /** 音频相对路径，如 'audio/last-christmas.mp3' */
  src: string;
}

export interface PersonalContent {
  /** 自定义的日子（生日、纪念日……），和内置节日一起参与倒计时 */
  events: CalendarDay[];
  /** 圣诞当天树下金色礼盒里的信 */
  christmasLetter: { title: string; body: string };
  /** 留声机歌单；空 = 用内置合成的圣诞颂歌 */
  records: RecordTrack[];
  signature: string;
  photos: PhotoEntry[];
  storybook: { coverTitle: string; coverSubtitle: string; pages: StoryPage[] };
  gifts: GiftCard[];
  musicBox: { src: string; gain: number };
  /** 书架展示格里小相框的照片；空 = 放一张旧圣诞贺卡 */
  shelfPhoto: string;
  /** 她的生日（公历，每年循环）：黑板倒计时 + 当天茶几上出现一个点着蜡烛的小蛋糕；null = 不过生日彩蛋 */
  birthday: CalendarDay | null;
}

/** 场景里固定的数量：树上最多 8 个挂点；绘本 3 页（3 个立体场景）；树下 3 个礼盒 */
export const MAX_PHOTOS = 8;
export const STORY_PAGES = 3;
export const GIFT_COUNT = 3;
const SCENES: StoryScene[] = ['cabin', 'together', 'moon'];

/** personal.js 缺失或改坏时的通用内容（不含任何私人信息） */
const FALLBACK: PersonalContent = {
  events: [],
  christmasLetter: { title: '圣诞快乐', body: '愿这个冬天，\n你被温暖包围。' },
  records: [],
  signature: '',
  photos: Array.from({ length: 6 }, (_, i) => ({ src: `photos/0${i + 1}.jpg`, caption: '', date: '', message: '' })),
  storybook: {
    coverTitle: '冬日童话',
    coverSubtitle: 'A Winter Tale',
    pages: [
      { title: '雪夜的小屋', body: '下雪的夜晚，\n小屋里亮着一盏灯。', scene: 'cabin' },
      { title: '树下', body: '一起挂彩灯，\n一起拆礼物。', scene: 'together' },
      { title: '还有很多个冬天', body: '圣诞快乐。', scene: 'moon' },
    ],
  },
  gifts: [
    { tag: 'No.1', title: '圣诞快乐', body: '愿你被温柔以待。', note: '' },
    { tag: 'No.2', title: '平安喜乐', body: '愿新的一年万事顺遂。', note: '' },
    { tag: 'No.3', title: '心想事成', body: '愿每个愿望都被听见。', note: '' },
  ],
  musicBox: { src: '', gain: 0.8 },
  shelfPhoto: '',
  birthday: null,
};

/** 英文界面下 personal.js 缺失时的通用内容 */
const FALLBACK_EN: PersonalContent = {
  ...FALLBACK,
  christmasLetter: { title: 'Merry Christmas', body: 'May this winter\nkeep you warm.' },
  storybook: {
    coverTitle: 'A Winter Tale',
    coverSubtitle: 'Once upon a snowy night',
    pages: [
      { title: 'A Cabin in the Snow', body: 'On a snowy night,\na little cabin\nkept its light on.', scene: 'cabin' },
      { title: 'Under the Tree', body: 'Lights on the tree,\npresents to unwrap,\nsomeone beside you.', scene: 'together' },
      { title: 'Many More Winters', body: 'Merry Christmas.', scene: 'moon' },
    ],
  },
  gifts: [
    { tag: 'No.1', title: 'Merry Christmas', body: 'May you be loved, gently.', note: '' },
    { tag: 'No.2', title: 'Peace & Joy', body: 'May the new year treat you kindly.', note: '' },
    { tag: 'No.3', title: 'Wishes Come True', body: 'May every wish be heard.', note: '' },
  ],
};

/* ------------------------------------------------------------------ */
/* 校验                                                                 */
/* ------------------------------------------------------------------ */

type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : null);
const text = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback);
const int = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;
};

/** 反引号多行文字：去掉首尾空行和每行首尾空白，统一换行符 */
export function tidyText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

function parse(raw: unknown): PersonalContent {
  const base = obj(raw);
  if (!base) {
    console.warn('[personal] 没有读到 personal.js 的内容（文件缺失或有语法错误），使用通用默认文字');
    return LANG === 'en' ? FALLBACK_EN : FALLBACK;
  }
  // 英文界面：personal.js 里如果写了 en: { ... }（公开版模板里有），用它覆盖同名的项；没写就照常显示原文
  const enPart = LANG === 'en' ? obj(base.en) : null;
  const r: Loose = enPart ? { ...base, ...enPart } : base;
  // 照片：英文版只换文字（说明 / 日期 / 留言），照片文件始终用主内容里的（只需要放一次照片）
  if (enPart && Array.isArray(enPart.photos) && Array.isArray(base.photos)) {
    const main = base.photos as unknown[];
    r.photos = (enPart.photos as unknown[]).map((p, i) => ({ ...(obj(main[i]) ?? {}), ...(obj(p) ?? {}), src: obj(main[i])?.src ?? '' }));
  }
  const FALLBACK_L = LANG === 'en' ? FALLBACK_EN : FALLBACK;
  const events = (Array.isArray(r.events) ? r.events : [])
    .map((e): CalendarDay | null => {
      const o = obj(e);
      const month = int(o?.month, 1, 12, 0);
      const day = int(o?.day, 1, 31, 0);
      if (!o || !month || !day || day > new Date(2024, month, 0).getDate()) return null;
      return { label: tidyText(text(o.label, T.customDefault.label)), month, day, todayText: tidyText(text(o.todayText, T.customDefault.today)) };
    })
    .filter((e): e is CalendarDay => !!e);
  const letter = obj(r.christmasLetter);
  const records = (Array.isArray(r.records) ? r.records : [])
    .map((x): RecordTrack | null => {
      const o = obj(x);
      const src = text(o?.src, '').trim();
      return src ? { title: tidyText(text(o?.title, '')), src } : null;
    })
    .filter((x): x is RecordTrack => !!x);

  const photos = Array.isArray(r.photos)
    ? r.photos.slice(0, MAX_PHOTOS).map((p): PhotoEntry => {
        const o = obj(p);
        return { src: text(o?.src, '').trim(), caption: tidyText(text(o?.caption, '')), date: tidyText(text(o?.date, '')), message: tidyText(text(o?.message, '')) };
      })
    : FALLBACK_L.photos;

  const sb = obj(r.storybook);
  const rawPages = Array.isArray(sb?.pages) ? sb.pages : [];
  const pages = Array.from({ length: STORY_PAGES }, (_, i): StoryPage => {
    const o = obj(rawPages[i]);
    const fb = FALLBACK_L.storybook.pages[i];
    const scene = SCENES.includes(o?.scene as StoryScene) ? (o!.scene as StoryScene) : fb.scene;
    return { title: tidyText(text(o?.title, fb.title)), body: tidyText(text(o?.body, fb.body)), scene };
  });

  const rawGifts = Array.isArray(r.gifts) ? r.gifts : [];
  const gifts = Array.from({ length: GIFT_COUNT }, (_, i): GiftCard => {
    const o = obj(rawGifts[i]);
    const fb = FALLBACK_L.gifts[i];
    return { tag: tidyText(text(o?.tag, fb.tag)), title: tidyText(text(o?.title, fb.title)), body: tidyText(text(o?.body, fb.body)), note: tidyText(text(o?.note, fb.note)) };
  });

  const mb = obj(r.musicBox);
  const gain = typeof mb?.gain === 'number' && Number.isFinite(mb.gain) ? Math.min(1, Math.max(0, mb.gain)) : FALLBACK_L.musicBox.gain;

  return {
    events,
    christmasLetter: { title: tidyText(text(letter?.title, FALLBACK_L.christmasLetter.title)), body: tidyText(text(letter?.body, FALLBACK_L.christmasLetter.body)) },
    records,
    signature: tidyText(text(r.signature, FALLBACK_L.signature)),
    photos,
    storybook: { coverTitle: tidyText(text(sb?.coverTitle, FALLBACK_L.storybook.coverTitle)), coverSubtitle: tidyText(text(sb?.coverSubtitle, FALLBACK_L.storybook.coverSubtitle)), pages },
    gifts,
    musicBox: { src: text(mb?.src, '').trim(), gain },
    shelfPhoto: text(r.shelfPhoto, '').trim(),
    birthday: parseBirthday(r.birthday),
  };
}

/** birthday: { month: 2, day: 18, label: '距她的生日', todayText: '生日快乐' }（label / todayText 可省略） */
function parseBirthday(v: unknown): CalendarDay | null {
  const o = obj(v);
  const month = int(o?.month, 1, 12, 0);
  const day = int(o?.day, 1, 31, 0);
  if (!o || !month || !day || day > new Date(2024, month, 0).getDate()) return null;
  return { label: tidyText(text(o.label, T.birthdayDefault.label)), month, day, todayText: tidyText(text(o.todayText, T.birthdayDefault.today)) };
}

declare global {
  interface Window {
    CABIN_PERSONAL?: unknown;
  }
}

/** personal.js 里的内容（校验后，启动时读一次） */
export let PERSONAL: PersonalContent = parse(window.CABIN_PERSONAL);

export function setEmbeddedPersonal(value: unknown): void {
  if (obj(value)) PERSONAL = parse({ ...obj(window.CABIN_PERSONAL), ...obj(value) });
}

/* ------------------------------------------------------------------ */
/* 合并属性栏覆盖项（属性栏有值就用属性栏）                                */
/* ------------------------------------------------------------------ */

/** 「12-25」「12.25」「12/25」「12月25日」「2026-12-25」（年份忽略：倒计时每年循环） */
export function parseMonthDay(s: string): { month: number; day: number } | null {
  const m = s.trim().match(/^(?:\d{4}\s*[-./年]\s*)?(\d{1,2})\s*[-./月]\s*(\d{1,2})\s*日?$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(2024, month, 0).getDate()) return null;
  return { month, day };
}

export function currentSignature(): string {
  return settings.get('signature').trim() || PERSONAL.signature;
}

/** 落款行文字（没有落款就不画） */
export function signatureLine(): string {
  const s = currentSignature();
  return s ? `—— ${s}` : '';
}

/** 树上实际挂的照片：属性栏选了照片文件夹就用文件夹，否则用 personal.js */
export function currentPhotos(): PhotoEntry[] {
  const files = settings.get('photoFiles');
  return files.length ? files.slice(0, MAX_PHOTOS).map(photoEntryFromFile) : PERSONAL.photos;
}

/** 本地完整路径 → file:/// 地址（每一段单独编码：文件名里的 # 空格 中文都安全） */
export function toFileUrl(path: string): string {
  if (/^file:/i.test(path)) return path;
  const parts = path.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  return 'file:///' + parts.map((seg, i) => (i === 0 && /^[a-z]:$/i.test(seg) ? seg : encodeURIComponent(seg))).join('/');
}

/** 相机 / 聊天软件自动生成的文件名不当作文字（IMG_1234、DSC0001、微信图片_2024…、纯数字、长串哈希） */
const MACHINE_NAME = /^(?:img|dsc[nf]?|pxl|vid|mvimg|mmexport|wx_camera|wechat\w*|photo|pic|image|screenshot|微信图片|截图|屏幕截图)(?:[\s_\-.()（）\d]*)$|^[\d\s_\-.()（）]+$|^[0-9a-f\-]{16,}$/i;

/**
 * 照片文件夹模式：文案直接写在文件名里（不用改任何文件）。
 *   「01 2023.03.14 第一次见面 # 那天你笑起来的样子.jpg」
 *     → 排序号 01（可省略）、日期 2023.03.14（可省略）、正面小字「第一次见面」、# 后面是背面留言（可省略）
 *   相机原始文件名（IMG_1234.jpg）只显示照片，不写字。
 */
export function photoEntryFromFile(file: string | { name: string; src: string }): PhotoEntry {
  const path = typeof file === 'string' ? file : file.name;
  let rest = (path.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '').trim();
  let message = '';
  const hash = rest.search(/[#＃]/);
  if (hash >= 0) {
    message = rest.slice(hash + 1).trim();
    rest = rest.slice(0, hash).trim();
  }
  rest = rest.replace(/^\d{1,3}[\s_\-、]+(?=\S)/, '');
  let date = '';
  const dm = rest.match(/^(\d{4})\s*[-._年]\s*(\d{1,2})\s*[-._月]\s*(\d{1,2})\s*日?/);
  if (dm) {
    date = `${dm[1]}.${dm[2].padStart(2, '0')}.${dm[3].padStart(2, '0')}`;
    rest = rest.slice(dm[0].length).replace(/^[\s_\-]+/, '');
  }
  const caption = MACHINE_NAME.test(rest) ? '' : rest.replace(/_/g, ' ').trim();
  return { src: typeof file === 'string' ? toFileUrl(path) : file.src, caption, date, message };
}
