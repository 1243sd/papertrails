/**
 * 场景里文字的语言（唯一来源）：中文 / English。
 *
 * 语言在启动时就定下来（贴图、黑板、绘本、兑换券都在启动时画好）：
 *   - 网址 ?lang=zh|en（验收 / 网页演示用）
 *   - 否则读本机记住的属性栏选项（localStorage cabin.lang：auto / zh / en）
 *   - auto 依次看：personal.js 的 language（礼物版 = zh）→ 壁纸引擎报来的界面语言 → 浏览器语言 / 电脑时区。
 *     壁纸引擎内置浏览器的 navigator.language 固定是 en-US，不能单靠它（实测中文电脑上黑板显示了英文）
 * 属性栏「场景文字语言」改了：记下来，和当前不一样就重新载入一次壁纸（只会发生一次，不会循环）。
 *
 * 只管内置的文字（黑板日期 / 节日倒计时、兑换券抬头、默认文案）；personal.js 里写的私人内容是什么语言就显示什么。
 */
export type Lang = 'zh' | 'en';
export type LangPref = 'auto' | Lang;

const KEY = 'cabin.lang';
const embedded = import.meta.env.MODE === 'papertrails';

/** 中文地区的时区：Wallpaper Engine 内置浏览器的 navigator.language 固定是 en-US（不跟系统语言），只看它会在中文电脑上显示英文 */
const ZH_ZONES = /^Asia\/(Shanghai|Chongqing|Chungking|Harbin|Urumqi|Kashgar|Hong_Kong|Macau|Taipei)$|^PRC$|^ROC$/;

const asLang = (v: unknown): Lang | null => (v === 'zh' || v === 'en' ? v : null);

/** personal.js 里写了 language: 'zh' | 'en'（礼物版写的是 zh）：「自动」就用它。直接读原始对象——personal.ts 依赖本模块，反过来引用会循环 */
const personalLang = (): Lang | null => asLang((window as { CABIN_PERSONAL?: { language?: unknown } }).CABIN_PERSONAL?.language);

/** 壁纸引擎告诉我们的界面语言（applyGeneralProperties 里带 language 时记下，下次启动直接用） */
const WE_KEY = 'cabin.weLang';
function hostLang(): Lang | null {
  try {
    return asLang(localStorage.getItem(WE_KEY));
  } catch {
    return null;
  }
}

/** 「自动」的判断顺序：personal.js 指定 → 壁纸引擎界面语言 → 浏览器语言 / 电脑时区 */
const detect = (): Lang => personalLang() ?? (embedded ? null : hostLang()) ?? browserLang();

const browserLang = (): Lang => {
  const langs = [...(navigator.languages ?? []), navigator.language ?? ''];
  if (langs.some((l) => /^zh/i.test(l))) return 'zh';
  try {
    if (ZH_ZONES.test(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '')) return 'zh';
  } catch {
    /* 没有 Intl 时区信息就按英文 */
  }
  return 'en';
};

function storedPref(): LangPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'zh' || v === 'en' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

const urlLang = new URLSearchParams(location.search).get('lang');

/** 本次运行的语言（启动时确定，运行中不变） */
export const LANG: Lang = urlLang === 'zh' || urlLang === 'en' ? urlLang : ((p) => (p === 'auto' ? detect() : p))(embedded ? 'auto' : storedPref());

/** 属性栏改了语言：记住；和当前语言不同就重新载入（网址里指定了语言时不处理） */
export function applyLanguagePref(pref: LangPref): void {
  if (urlLang) return;
  if (pref === storedPref()) return;
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    return; // 存不下就不重载，否则每次启动都会重载
  }
  if ((pref === 'auto' ? detect() : pref) !== LANG) location.reload();
}

/** 壁纸引擎报来了它的界面语言（如 zh-chs / en-us）：记下；属性栏是「自动」且结果变了，就重新载入一次（记下后不会再触发） */
export function applyHostLanguage(code: string): void {
  const l: Lang = /^zh/i.test(code) ? 'zh' : 'en';
  if (hostLang() === l) return;
  try {
    localStorage.setItem(WE_KEY, l);
  } catch {
    return;
  }
  if (!urlLang && storedPref() === 'auto' && detect() !== LANG) location.reload();
}

const WEEK_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const WEEK_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const zh = {
  dateLine: (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日  ${WEEK_ZH[d.getDay()]}`,
  /** 倒计时数字后面的单位 */
  days: (_n: number) => '天',
  christmas: { label: '距圣诞节', today: '圣诞快乐' },
  newYear: { label: '距元旦', today: '新年快乐' },
  valentine: { label: '距情人节', today: '情人节快乐' },
  springFestival: { label: '距春节', today: '春节快乐' },
  customDefault: { label: '距那一天', today: '今天就是那一天' },
  birthdayDefault: { label: '距生日', today: '生日快乐' },
  couponHeader: 'GIFT VOUCHER · 兑换券',
};

const en: typeof zh = {
  dateLine: (d: Date) => `${WEEK_EN[d.getDay()]}, ${MONTH_EN[d.getMonth()]} ${d.getDate()}`,
  days: (n: number) => (n === 1 ? 'day' : 'days'),
  christmas: { label: 'Christmas in', today: 'Merry Christmas' },
  newYear: { label: 'New Year in', today: 'Happy New Year' },
  valentine: { label: "Valentine's Day in", today: "Happy Valentine's Day" },
  springFestival: { label: 'Lunar New Year in', today: 'Happy Lunar New Year' },
  customDefault: { label: 'The day comes in', today: 'Today is the day' },
  birthdayDefault: { label: 'Birthday in', today: 'Happy Birthday' },
  couponHeader: 'GIFT VOUCHER',
};

/** 内置文字（按 LANG 取） */
export const T = LANG === 'en' ? en : zh;

/**
 * 手写体：中文用楷体；英文用 Windows 自带的手写体（Segoe Print），里面混着的汉字自动退回楷体。
 * 所有纸面（拍立得、绘本、兑换券、圣诞信、黑板）只从这里取，保证同一语言下字体一致。
 */
export const HAND = LANG === 'en' ? '"Segoe Print", "Ink Free", "KaiTi", "STKaiti", cursive' : '"KaiTi", "STKaiti", "Kaiti SC", "楷体", serif';
