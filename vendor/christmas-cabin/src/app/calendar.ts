/**
 * 日历（全工程唯一的“今天是哪天 / 下一个节日是什么 / 今天是不是节日”来源）。
 *   - 黑板倒计时、圣诞当天的惊喜、春节的红灯笼都从这里取
 *   - 内置节日：圣诞节、元旦、春节（农历，内置日期表）、情人节；再加 personal.js 的自定义日子和属性栏里的一个自定义倒计时
 *   - 每分钟检查一次（只有一个计时器）；跨过午夜 / 进入平安夜晚上时通知订阅者
 *   - ?date=2026-12-25T20:00 可以把“现在”固定到某个时刻（验收截图用）
 */
import { PERSONAL, parseMonthDay, type CalendarDay } from '../config/personal';
import { settings } from './settings';
import { T } from './i18n';

/** 农历正月初一（公历）。表外的年份不显示春节倒计时。 */
const SPRING_FESTIVAL: Record<number, [number, number]> = {
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
  2031: [1, 23],
  2032: [2, 11],
  2033: [1, 31],
  2034: [2, 19],
  2035: [2, 8],
  2036: [1, 28],
};

/** 某年的春节（正月初一，公历）；表外的年份返回 null（测试台用来生成「除夕零点 / 春节」按钮） */
export function springFestivalDate(year: number): Date | null {
  const sf = SPRING_FESTIVAL[year];
  return sf ? new Date(year, sf[0] - 1, sf[1]) : null;
}

export type HolidayMode = 'christmas' | 'springfest' | null;

interface ResolvedEvent extends CalendarDay {
  /** 下一次发生的日期（当天 0 点） */
  date: Date;
}

export interface Countdown {
  label: string;
  days: number;
  /** 当天显示的祝福（days === 0 时用） */
  todayText: string;
}

const override = (() => {
  const m = location.search.match(/[?&]date=([^&]+)/);
  if (!m) return null;
  const s = decodeURIComponent(m[1]);
  // 只写日期（2026-12-03）时 JS 按 UTC 零点解析，西半球时区会变成前一天；补成本地时间的零点
  const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00` : s);
  return Number.isNaN(t.getTime()) ? null : t.getTime() - Date.now();
})();

/** 现在（?date= 固定时刻时按真实时间流逝往后走） */
export function now(): Date {
  return override === null ? new Date() : new Date(Date.now() + override);
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** 所有节日在 today 之后（含今天）的下一次发生日期 */
function events(today: Date): ResolvedEvent[] {
  const y = today.getFullYear();
  const list: CalendarDay[] = [
    { label: T.christmas.label, month: 12, day: 25, todayText: T.christmas.today },
    { label: T.newYear.label, month: 1, day: 1, todayText: T.newYear.today },
    { label: T.valentine.label, month: 2, day: 14, todayText: T.valentine.today },
    ...PERSONAL.events,
    ...(PERSONAL.birthday ? [PERSONAL.birthday] : []),
  ];
  const custom = parseMonthDay(settings.get('countdownDate'));
  if (custom) list.push({ label: settings.get('countdownLabel').trim() || T.customDefault.label, ...custom, todayText: settings.get('countdownToday').trim() || T.customDefault.today });

  const out: ResolvedEvent[] = list.map((e) => {
    let date = new Date(y, e.month - 1, e.day);
    if (date < today) date = new Date(y + 1, e.month - 1, e.day);
    return { ...e, date };
  });
  for (const yy of [y, y + 1]) {
    const sf = SPRING_FESTIVAL[yy];
    if (!sf) continue;
    const date = new Date(yy, sf[0] - 1, sf[1]);
    if (date >= today) {
      out.push({ label: T.springFestival.label, month: sf[0], day: sf[1], todayText: T.springFestival.today, date });
      break;
    }
  }
  return out;
}

/** 最近的下一个节日（今天就是节日时 days = 0）；同一天有两个时，自定义的日子优先 */
export function nextCountdown(at = now()): Countdown {
  const today = midnight(at);
  const list = events(today);
  let best = list[0];
  for (const e of list) if (e.date < best.date || (e.date.getTime() === best.date.getTime() && list.indexOf(e) > list.indexOf(best))) best = e;
  return { label: best.label, days: Math.round((best.date.getTime() - today.getTime()) / 86400000), todayText: best.todayText };
}

/** 节日模式：平安夜 18:00 起到圣诞节当天结束 = 圣诞；除夕 18:00 起到正月初一结束 = 春节 */
export function holidayMode(at = now()): HolidayMode {
  const m = at.getMonth() + 1;
  const d = at.getDate();
  const evening = at.getHours() >= 18;
  if ((m === 12 && d === 24 && evening) || (m === 12 && d === 25)) return 'christmas';
  const sf = SPRING_FESTIVAL[at.getFullYear()];
  if (sf) {
    const day = new Date(at.getFullYear(), sf[0] - 1, sf[1]);
    const eve = new Date(day.getTime() - 86400000);
    const t = midnight(at).getTime();
    if (t === day.getTime() || (t === eve.getTime() && evening)) return 'springfest';
  }
  return null;
}

/** 今天是不是 personal.js 里写的生日（整天） */
export function isBirthday(at = now()): boolean {
  const b = PERSONAL.birthday;
  return !!b && at.getMonth() + 1 === b.month && at.getDate() === b.day;
}

/**
 * 窗外烟花的浓度 0..1：元旦和春节的零点前后（跨年夜 21 点起零星几朵，23:55–00:15 最多，01:00 前散去）。
 * 跨年夜 = 12 月 31 日；春节 = 除夕夜到正月初一凌晨
 */
export function fireworksLevel(at = now()): number {
  const h = at.getHours() + at.getMinutes() / 60;
  const y = at.getFullYear();
  const sameDay = (m: number, d: number) => at.getMonth() + 1 === m && at.getDate() === d;
  const sf = SPRING_FESTIVAL[y];
  const sfEve = sf ? new Date(new Date(y, sf[0] - 1, sf[1]).getTime() - 86400000) : null;
  const isEve = sameDay(12, 31) || (!!sfEve && sameDay(sfEve.getMonth() + 1, sfEve.getDate()));
  const isDay = sameDay(1, 1) || (!!sf && sameDay(sf[0], sf[1]));
  if (isEve && h >= 21) return h >= 23 + 55 / 60 ? 1 : h >= 23.5 ? 0.45 : 0.15;
  if (isDay && h < 1) return h < 0.25 ? 1 : 1 - (h - 0.25) / 0.75;
  return 0;
}

/* —— 每分钟一次的时钟：订阅者拿到“现在”，自己判断要不要重画 —— */
type Tick = (at: Date) => void;
const subs = new Set<Tick>();
let timer = 0;

function schedule(): void {
  const t = now();
  timer = window.setTimeout(
    () => {
      const at = now();
      for (const fn of subs) fn(at);
      schedule();
    },
    60000 - (t.getSeconds() * 1000 + t.getMilliseconds()) + 50,
  );
}

/** 订阅（立即回调一次）；返回取消订阅 */
export function onMinute(fn: Tick): () => void {
  subs.add(fn);
  if (!timer) schedule();
  fn(now());
  return () => subs.delete(fn);
}

let mode: HolidayMode = holidayMode();
const modeSubs = new Set<(m: HolidayMode) => void>();
/** 订阅节日模式（立即回调一次；只在模式变化时再回调） */
export function onHoliday(fn: (m: HolidayMode) => void): void {
  if (!modeSubs.size)
    onMinute((at) => {
      const m = holidayMode(at);
      if (m === mode) return;
      mode = m;
      for (const f of modeSubs) f(m);
    });
  modeSubs.add(fn);
  fn(mode);
}
