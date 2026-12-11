/*
 * ═══════════════════════════════════════════════════════════════════
 *   圣诞暖光小屋 · 自定义内容（用记事本直接改，改完保存，壁纸重新载入即可）
 * ═══════════════════════════════════════════════════════════════════
 *
 * 这是公开版（创意工坊 / GitHub）自带的通用内容。想把它做成送给某个人的礼物：
 * 把下面的文字换成你们自己的话、把合照放进 photos 文件夹，就是一份独一无二的圣诞礼物。
 *
 * 不需要重新编译：这个文件和壁纸放在同一个文件夹里，壁纸启动时直接读取。
 * （在 Wallpaper Engine 里右键壁纸 →「在资源管理器中打开」就能找到它。）
 *
 * 写法小贴士：
 *   - 文字写在 '单引号' 或 `反引号` 里；反引号里可以直接回车换行（立体书、礼盒卡片用的就是它）
 *   - 每一项末尾的英文逗号 , 别删；中文标点随便用
 *   - 万一改坏了（比如少了一个引号），壁纸不会崩，只会改用一套通用的默认文字，
 *     这时把文件恢复成备份再改一次就行
 *
 * Wallpaper Engine 右侧属性栏里填写的「落款 / 照片文件夹」优先于这里；
 * 属性栏留空时才用这里的内容。
 */
window.CABIN_PERSONAL = {
  /*
   * —— 场景文字的语言（黑板、兑换券抬头等内置文字）——
   * 'zh' = 中文，'en' = English，'' = 自动。壁纸引擎里「自动」不一定认得出中文电脑，送人时可以直接写死。
   * 属性栏的「场景文字语言」选了中文 / English 时，以属性栏为准。
   */
  language: '',

  /*
   * —— 壁炉台小黑板上的倒计时 ——
   * 圣诞节、元旦、春节（农历）、情人节已经内置，黑板自动显示最近的下一个；当天写上祝福。
   * 想加她的生日、你们的纪念日，照下面的样子加一行（每年循环），例如：
   *   { label: '距她的生日', month: 5, day: 20, todayText: '生日快乐' },
   *   { label: '距在一起两周年', month: 3, day: 14, todayText: '纪念日快乐' },
   */
  events: [],

  /*
   * —— 生日（公历，每年循环）——
   * 黑板上会倒计时；生日当天整天：黑板写祝福，茶几上的饼干盘换成一个点着蜡烛的小蛋糕（点它吹蜡烛，30 秒后蜡烛自己重新点着）。
   * label：倒计时标题；todayText：当天黑板上的祝福。不想要就写 birthday: null,
   */
  birthday: null,

  /* —— 落款：拍立得背面、立体书最后一页、兑换券上都会出现 —— */
  signature: '',

  /*
   * —— 圣诞树上的拍立得（1–8 张）——
   * src：照片放进 photos 文件夹（比如 photos/01.jpg），然后把下面的 src: '' 改成 src: 'photos/01.jpg'；
   *      src 留空或找不到照片时显示一幅程序画的暖色小画，不会报错。
   *      （不想改文件：在属性栏勾选「自定义内容」，直接选一个照片文件夹，更简单）
   * 照片会被裁成正方形（取中间），人脸放在画面中间最稳。
   * caption：正面下方的手写小字，12 字以内
   * date：背面右下角的日期
   * message：背面留言，70 字以内（会自动换行）
   */
  photos: [
    // 公开版没有照片：src 留空 = 树上挂程序画的暖色小画。放了照片就把 src 改成 'photos/01.jpg' 这样
    { src: '', caption: '第一场雪', date: '', message: '窗外下雪了，屋里的炉火刚刚好。' },
    { src: '', caption: '炉火边', date: '', message: '一杯热可可，一条毯子，一个安静的晚上。' },
    { src: '', caption: '挂彩灯', date: '', message: '每年最期待的，就是给圣诞树点灯的那一刻。' },
    { src: '', caption: '圣诞前夜', date: '', message: '把愿望写在卡片上，挂在最高的那根树枝上。' },
    { src: '', caption: '拆礼物', date: '', message: '礼物不重要，重要的是一起拆的人。' },
    { src: '', caption: '新年快乐', date: '', message: '愿新的一年，平安、温暖、被好好爱着。' },
  ],

  /*
   * —— 茶几上的立体情书绘本：封面 + 3 页 ——
   * 每页：标题 10 字以内；正文 4–6 行、每行 8–11 个字最好看（最多 8 行）。
   * scene 是右页弹出的立体剪纸，可选：'cabin' 雪夜小屋 / 'together' 树下的两个人 / 'moon' 月亮与星星
   */
  storybook: {
    coverTitle: '冬日童话',
    coverSubtitle: 'A Winter Tale',
    pages: [
      {
        title: '雪夜的小屋',
        scene: 'cabin',
        body: `
下雪的夜晚，
森林边有一间小屋，
炉火一直烧着，
灯一直亮着，
等着晚归的人。`,
      },
      {
        title: '树下',
        scene: 'together',
        body: `
一起挂上彩灯，
一起包好礼物，
一起数着日子，
等圣诞的钟声
敲响十二下。`,
      },
      {
        title: '还有很多个冬天',
        scene: 'moon',
        body: `
故事写到这里，
窗外的雪还在下。
愿每一个冬天，
都有人陪你看雪。
圣诞快乐。`,
      },
    ],
  },

  /*
   * —— 树下 3 个礼物盒，各弹出一张兑换券 ——
   * tag：左侧票根上的编号；title：12 字以内；body：2–4 行、共 60 字以内；note：底部小字
   */
  gifts: [
    {
      tag: 'No.1',
      title: '热可可兑换券',
      body: `
凭此券可兑换一杯热可可，
加棉花糖，
加一个安静的下午。`,
      note: '有效期：整个冬天',
    },
    {
      tag: 'No.2',
      title: '早睡一次券',
      body: `
凭此券可以心安理得地
早早钻进被窝，
什么都不想。`,
      note: '有效期：任何一个累了的晚上',
    },
    {
      tag: 'No.3',
      title: '心想事成券',
      body: `
凭此券许一个新年愿望，
写下来，
然后努力让它成真。`,
      note: '有效期：新的一年',
    },
  ],

  /*
   * —— 八音盒音乐（点茶几上的旋转木马时播放）——
   * 把歌放进 audio 文件夹，在下面写上文件名，例如 src: 'audio/music.mp3'（也支持 .ogg / .m4a）。
   * 不写（或找不到文件）= 用内置的一只真实八音盒录音（上弦八音盒奏《摇篮曲》）。
   * 八音盒响起时留声机会暂停，八音盒停了留声机接着放。
   * gain：音量 0–1，再乘以属性栏的总音量。
   */
  musicBox: {
    src: '',
    gain: 0.8,
  },

  /*
   * —— 书架展示格里的小相框 ——
   * 想放第 7 张照片：放进 photos 文件夹，比如 photos/07.jpg，然后写成 shelfPhoto: 'photos/07.jpg'。
   * 留空 = 相框里放一张旧圣诞贺卡。
   */
  shelfPhoto: '',

  /*
   * —— 留声机歌单（点扶手椅旁的留声机：放一首；再点一下停；下次点放下一首）——
   * 1. 把歌（mp3 / m4a / ogg）放进壁纸文件夹里的 audio 文件夹
   * 2. 在下面一首写一行（文件名要和 audio 文件夹里的一字不差，建议用英文 / 数字文件名）：
   *      { title: 'Last Christmas', src: 'audio/last-christmas.mp3' },
   *      { title: 'All I Want for Christmas Is You', src: 'audio/all-i-want.mp3' },
   * 3. 保存，壁纸重新载入
   * 你的歌排在前面，后面接着内置的 12 首圣诞唱片（美国空军乐队 2020 年圣诞专辑 6 首 + 6 首安静的圣诞纯音乐）。
   * 属性栏「留声机歌单」可以选：我的歌 + 内置唱片 / 只放我的歌 / 只放内置唱片。
   * 留声机就是壁纸的背景音乐：属性栏「背景音乐：壁纸启动就放」时一打开壁纸就在放，歌单循环。
   * 写错文件名不会报错：那一首会被跳过。
   */
  records: [],

  /*
   * —— 圣诞信：平安夜 18:00 到圣诞节当天，树下会多出一个金色大礼盒，点开就是这封信 ——
   * 正文 8–12 行最好看，每行 10–14 个字。
   */
  christmasLetter: {
    title: '圣诞快乐',
    body: `
今天是圣诞节。
如果你正在看这封信，
说明你发现了这个金色的盒子——
它只在今天出现。

愿你的冬天有炉火，
有热可可，有好梦，
有想念的人在身边。

圣诞快乐。`,
  },

  /*
   * —— English text（属性栏「场景文字语言」选 English，或系统是英文时用这一份覆盖上面同名的项）——
   * 只写文字：照片文件仍然用上面 photos 里的 src。不需要英文版可以整块删掉。
   */
  en: {
    photos: [
      { caption: 'First snow', message: 'Snow outside, a warm fire inside. Just right.' },
      { caption: 'By the fire', message: 'A mug of cocoa, a blanket, and a quiet night.' },
      { caption: 'Tree lights', message: 'The best moment of the year: switching on the tree lights.' },
      { caption: "Christmas Eve", message: 'Write a wish on a card and hang it on the highest branch.' },
      { caption: 'Presents', message: "It's not the gift, it's who you open it with." },
      { caption: 'Happy New Year', message: 'May the new year be peaceful, warm, and full of love.' },
    ],
    storybook: {
      coverTitle: 'A Winter Tale',
      coverSubtitle: 'Once upon a snowy night',
      pages: [
        { title: 'A Cabin in the Snow', scene: 'cabin', body: `
On a snowy night,
beside the woods,
a little cabin
kept its fire burning
for someone coming home.` },
        { title: 'Under the Tree', scene: 'together', body: `
Lights on the tree,
presents wrapped,
counting the days
until the bells
ring twelve.` },
        { title: 'Many More Winters', scene: 'moon', body: `
The story pauses here,
snow still falling.
May every winter
find you by a warm fire.
Merry Christmas.` },
      ],
    },
    gifts: [
      { tag: 'No.1', title: 'Hot Cocoa Coupon', body: `
Good for one hot cocoa,
with marshmallows,
and a quiet afternoon.`, note: 'Valid: all winter long' },
      { tag: 'No.2', title: 'Early Night Coupon', body: `
Good for one guilt-free
early night,
thinking about nothing.`, note: 'Valid: any tired evening' },
      { tag: 'No.3', title: 'Wish Coupon', body: `
Good for one New Year wish.
Write it down,
then make it come true.`, note: 'Valid: the whole new year' },
    ],
    christmasLetter: {
      title: 'Merry Christmas',
      body: `
It's Christmas today.
If you're reading this,
you found the golden box —
it only appears today.

May your winter have a fire,
hot cocoa, sweet dreams,
and the people you love nearby.

Merry Christmas.`,
    },
  },
};
