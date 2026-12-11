/**
 * 生成 public/project.json（Wallpaper Engine 清单 + 右侧属性栏，中英双语）。
 * 属性栏文字只在这里写：改完运行 `node scripts/gen-project.mjs`。
 * 文字用 ui_ 开头的键，WE 按用户的界面语言从 localization 里取（官方文档「Property Translation」）。
 * 属性的 key 与 src/app/wallpaperBridge.ts 一一对应。
 */
import fs from 'node:fs';

const zh = {};
const en = {};
const t = (key, zhText, enText) => {
  zh[key] = zhText;
  en[key] = enText;
  return key;
};
const opts = (base, list) => list.map(([value, zhText, enText]) => ({ label: t(`${base}_${value}`, zhText, enText), value }));

const properties = {
  schemecolor: { order: 0, text: 'ui_browse_properties_scheme_color', type: 'color', value: '0.70196 0.47843 0.25098' },
  daymode: {
    order: 100, type: 'combo', value: 'follow',
    text: t('ui_daymode', '一天的变化', 'Time of day'),
    options: opts('ui_daymode', [
      ['follow', '跟随电脑时间（清晨 / 白天 / 黄昏 / 夜晚）', 'Follow PC clock (dawn / day / dusk / night)'],
      ['night', '永远夜晚', 'Always night'],
      ['day', '永远白天', 'Always day'],
      ['dusk', '永远黄昏', 'Always dusk'],
    ]),
  },
  treemode: {
    order: 101, type: 'combo', value: 'warm',
    text: t('ui_treemode', '树灯模式（也可以直接点圣诞树切换）', 'Tree lights (or click the tree)'),
    options: opts('ui_treemode', [
      ['warm', '暖金', 'Warm gold'],
      ['vintage', '复古彩灯', 'Vintage colors'],
      ['breathe', '呼吸', 'Breathing'],
    ]),
  },
  firelevel: { order: 102, type: 'slider', value: 70, min: 0, max: 100, editable: true, text: t('ui_firelevel', '壁炉火力', 'Fire intensity') },
  aurora: { order: 103, type: 'bool', value: true, text: t('ui_aurora', '窗外极光', 'Aurora outside') },
  snow: { order: 104, type: 'bool', value: true, text: t('ui_snow', '窗外飘雪', 'Snowfall outside') },
  dust: { order: 105, type: 'bool', value: true, text: t('ui_dust', '空气浮尘', 'Floating dust') },
  chalkboard: { order: 106, type: 'bool', value: true, text: t('ui_chalkboard', '壁炉台小黑板：日期 + 倒计时（关掉只画一棵小树）', 'Mantel chalkboard: date + countdown') },
  parallax: { order: 108, type: 'bool', value: true, text: t('ui_parallax', '鼠标轻微视差', 'Subtle mouse parallax') },
  cursortrail: { order: 107, type: 'bool', value: true, text: t('ui_cursortrail', '鼠标拖尾：暖金星尘', 'Cursor trail: golden sparkles') },
  audioreact: { order: 117, type: 'bool', value: true, text: t('ui_audioreact', '树灯跟着电脑里放的音乐轻轻律动', 'Tree lights pulse gently with music playing on your PC') },
  language: {
    order: 118, type: 'combo', value: 'auto',
    text: t('ui_language', '场景文字语言（黑板 / 绘本 / 兑换券）', 'Scene text language (chalkboard / storybook / coupons)'),
    options: opts('ui_language', [
      ['auto', '跟随系统', 'Follow system'],
      ['zh', '中文', '中文 (Chinese)'],
      ['en', 'English', 'English'],
    ]),
  },
  quality: {
    order: 109, type: 'combo', value: 'auto',
    text: t('ui_quality', '画质', 'Quality'),
    options: opts('ui_quality', [
      ['auto', '自动（推荐：从高开始，显卡跑不动自动降档）', 'Auto (recommended: starts high, steps down if your GPU struggles)'],
      ['high', '高', 'High'],
      ['medium', '中', 'Medium'],
      ['low', '低（核显 / 老电脑）', 'Low (integrated GPU)'],
    ]),
  },
  volume: { order: 110, type: 'slider', value: 50, min: 0, max: 100, editable: true, text: t('ui_volume', '总音量', 'Master volume') },
  musicvolume: { order: 111, type: 'slider', value: 60, min: 0, max: 100, editable: true, text: t('ui_musicvolume', '音乐音量（留声机 / 八音盒）', 'Music volume (gramophone / music box)') },
  bgm: {
    order: 112, type: 'combo', value: 'auto',
    text: t('ui_bgm', '背景音乐', 'Background music'),
    options: opts('ui_bgm', [
      ['auto', '壁纸启动就放（留声机随机放一首，歌单循环）', 'Play on start (gramophone shuffles the playlist)'],
      ['click', '点留声机才放', 'Only when the gramophone is clicked'],
    ]),
  },
  playlist: {
    order: 113, type: 'combo', value: 'all',
    text: t('ui_playlist', '留声机歌单（自己的歌放进 audio 文件夹，见说明）', 'Gramophone playlist (put your songs in the audio folder)'),
    options: opts('ui_playlist', [
      ['all', '我的歌 + 内置圣诞唱片', 'My songs + built-in carols'],
      ['mine', '只放我的歌', 'My songs only'],
      ['builtin', '只放内置圣诞唱片', 'Built-in carols only'],
    ]),
  },
  ambience: { order: 114, type: 'slider', value: 60, min: 0, max: 100, editable: true, text: t('ui_ambience', '环境声音量（炉火噼啪 + 窗外风雪，0 = 关）', 'Ambience volume (fire + wind, 0 = off)') },
  sound: { order: 115, type: 'bool', value: true, text: t('ui_sound', '交互音效', 'Interaction sounds') },
  soundidle: {
    order: 116, type: 'combo', value: '30',
    text: t('ui_soundidle', '无人操作时声音自动淡出（持续的声音会让电脑不自动睡眠）', 'Fade out sound when idle (continuous audio keeps the PC awake)'),
    options: opts('ui_soundidle', [
      ['10', '10 分钟后', 'After 10 minutes'],
      ['30', '30 分钟后', 'After 30 minutes'],
      ['0', '不自动停（电脑可能不会自动睡眠）', 'Never (PC may not sleep)'],
    ]),
  },
  custom: { order: 200, type: 'bool', value: false, text: t('ui_custom', '✎ 自定义内容（照片 / 自定义倒计时 / 落款）', '✎ Personalize (photos / countdown / signature)') },
  photodir: {
    order: 201, type: 'directory', mode: 'fetchall', fileType: 'image', value: '', condition: 'custom.value == true',
    text: t('ui_photodir', '照片文件夹（最多 8 张，按文件名排序；文件名可写文案，见说明）', 'Photo folder (up to 8, sorted by file name)'),
  },
  cdlabel: { order: 202, type: 'textinput', value: '', condition: 'custom.value == true', text: t('ui_cdlabel', '自定义倒计时标题（如「距她的生日」）', 'Countdown title (e.g. "Her birthday")') },
  cddate: { order: 203, type: 'textinput', value: '', condition: 'custom.value == true', text: t('ui_cddate', '自定义倒计时日期（月-日，如 5-20；和圣诞、春节等一起，黑板显示最近的一个）', 'Countdown date (month-day, e.g. 5-20)') },
  cdtoday: { order: 204, type: 'textinput', value: '', condition: 'custom.value == true', text: t('ui_cdtoday', '自定义日子当天的祝福', 'Message shown on that day') },
  signature: { order: 205, type: 'textinput', value: '', condition: 'custom.value == true', text: t('ui_signature', '落款（拍立得背面 / 绘本末页 / 兑换券）', 'Signature (photo backs / storybook / coupons)') },
};

const project = {
  title: 'Cozy Christmas Cabin · 圣诞暖光小屋',
  description: [
    'A dark, warm, vintage 3D Christmas cabin. Crackling fireplace, glowing tree, aurora and snow through the arched window, a real mantel clock, and the light follows your PC clock from dawn to night. Click things: the tree, fire, gramophone, music box, snow globe, sleeping cat, presents, the storybook and the polaroids. Locks to 30 FPS while idle (60 only during animations), pauses when covered, no network access.',
    '',
    'Music: "Jingle Bells (Calm)", "Dance of the Sugar Plum Fairy", "It Came Upon a Midnight Clear", "Oh Holy Night" by Kevin MacLeod (incompetech.com), licensed under CC BY 3.0. Also public domain: "The Spirit of the Season" (2020) by Starlifter and Roots in Blue, U.S. Air Force Band of Mid-America; "Silent Nights" by the U.S. Air Force Band of the Rockies; "Waltz of the Flowers" by The U.S. Army Band.',
    '',
    '暗调复古暖光的 3D 圣诞小屋：壁炉火光、暖金圣诞树、拱窗极光与飘雪、实时机械座钟，光线跟着电脑时间从清晨走到夜晚。到处都可以点：圣诞树、壁炉、留声机、八音盒、水晶球、睡猫、礼物、立体绘本、拍立得。静置 30 FPS（只有动画时 60），被遮住自动暂停，不联网。',
  ].join('\n'),
  file: 'index.html',
  type: 'web',
  contentrating: 'Everyone',
  tags: ['CGI', 'Relaxing'],
  version: 0,
  preview: 'preview.jpg',
  general: { supportsaudioprocessing: true, properties, localization: { 'en-us': en, 'zh-chs': zh } },
};

fs.writeFileSync(new URL('../public/project.json', import.meta.url), JSON.stringify(project, null, 2) + '\n');
console.log(`project.json：${Object.keys(properties).length} 个属性，${Object.keys(zh).length} 条中英文案`);
