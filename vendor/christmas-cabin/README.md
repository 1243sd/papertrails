# Cozy Christmas Cabin · 圣诞暖光小屋

A dark, warm, vintage 3D Christmas cabin — a web wallpaper for [Wallpaper Engine](https://store.steampowered.com/app/431960/), built with three.js.

暗调复古暖光的 3D 圣诞小屋 —— Wallpaper Engine 网页壁纸，three.js 制作。

![Night](docs/screenshots/01-night.jpg)

| Dusk · 黄昏 | Morning · 清晨 |
| --- | --- |
| ![Dusk](docs/screenshots/02-dusk.jpg) | ![Morning](docs/screenshots/03-morning.jpg) |
| **Coffee table · 茶几** | **Gramophone · 留声机** |
| ![Table](docs/screenshots/04-table.jpg) | ![Gramophone](docs/screenshots/05-gramophone.jpg) |

## Features · 特点

- **It's a wallpaper first.** No on-screen text or buttons. Idles at 30 FPS and goes to 60 only while something animates. Pauses when covered by a full-screen app, and gently fades out its own audio whenever other apps play sound. Never redraws shadows per frame. No network access.
  **首先是一张壁纸**：屏幕上没有任何文字和按钮；静置 30 FPS，只有动画时 60；被全屏程序遮住自动暂停；电脑里有其他程序播放声音时自动淡出避让；阴影不逐帧重画；不联网。
- **Light follows your clock**: frost on the window at dawn, sunbeams through the arched window by day, candles lit one by one at dusk, aurora and moonlight at night.
  **光跟着电脑时间走**：清晨窗上结霜、白天阳光斜照进来、黄昏蜡烛一根根点亮、夜里极光和月光。
- **Click almost anything** (left click only, as Wallpaper Engine requires):
  - tree lights, the fireplace, stockings, the window (sleigh fly-by & aurora ripple), the sleeping cat, the mantel clock, the wall garland, the floor lantern, the snowman figurine, and wall sconces (visible on ultrawide)
  - the coffee table: music-box carousel, nutcracker, jack-in-the-box, snow globe, pop-up storybook
  - polaroids on the tree and presents under it
  - the gramophone: play / pause / previous / next, with the current title on the record sleeve

  **到处都能点**（只用左键）：树灯、壁炉、圣诞袜、拱窗（雪橇飞过 + 极光流光）、睡猫、座钟、墙顶松枝垂花、地板黄铜马灯、小雪人摆件、壁烛台（带鱼屏可见）；茶几上的八音盒旋转木马、胡桃夹子、惊吓盒、水晶球、立体绘本；树上的拍立得、树下的礼物；留声机（暂停 / 上一首 / 下一首，封套上印着曲名）。
- **Fits any screen**: 16:9, 16:10, 3:2, 4:3, 21:9 and 32:9 ultrawide, portrait monitors, phones (narrow screens look around by following the pointer). Auto quality steps down on weaker GPUs, and the pixel budget caps 4K and ultrawide rendering.
  **适配各种屏幕**：16:9 / 16:10 / 3:2 / 4:3 / 21:9 / 32:9 带鱼屏 / 竖屏 / 手机（窄屏跟着指针环视）；「自动」画质在弱显卡上自己降档；4K 与带鱼屏限制总像素。
- **Seasonal surprises**: a birthday cake with candles to blow out on a configured birthday; fireworks outside the window around midnight on New Year's Eve and Lunar New Year's Eve; tree lights that pulse gently with music playing on your PC; lights coming on one by one at startup.
  **节日彩蛋**：生日当天茶几上的蛋糕（可以吹蜡烛）、跨年夜 / 除夕零点窗外的烟花、树灯跟着电脑里的音乐轻轻律动、每次打开时灯一盏盏亮起。
- **中文 / English** scene text (chalkboard, storybook, coupons). 场景文字中英双语。
- **Make it a gift**: put your photos, letters, coupons and signature into `personal.js` (plain text, no rebuild needed) or use the Wallpaper Engine property panel.
  **可以做成礼物**：照片、情书、兑换券、落款写进 `personal.js`（记事本改，不用重新编译），或在属性栏里选照片文件夹。

## Build · 构建

Requires Node.js 20+. 需要 Node.js 20+。

```powershell
npm install
npm run dev        # dev server · 开发预览 http://127.0.0.1:5173 （?stats shows FPS · 显示帧率）
npm run release    # type-check + build to dist/ + offline self-check · 类型检查 + 打包到 dist/ + 离线自检
```

`dist/` is the whole wallpaper. Copy its contents into `wallpaper_engine\projects\myprojects\<any-name>\`, or use *Create Wallpaper → index.html* in Wallpaper Engine.

`dist/` 整个文件夹就是壁纸：把里面的内容复制到 `wallpaper_engine\projects\myprojects\<任意名>\`，或在壁纸引擎里「创建壁纸」选 `index.html`。

### Personal edition · 私人礼物版

Put private content in `private/` (git-ignored): `personal.js`, `photos/`, `audio/`. Then:

私人内容放在 `private/`（不会提交）：`personal.js`、`photos/`、`audio/`，然后：

```powershell
npm run gift       # dist/ + private/ → dist-gift/
```

The public self-check verifies that no file and no sentence from `private/` ends up in `dist/`.

公开版自检会逐个核对，确保 `private/` 里的任何文件、任何一句私人文字都不会出现在公开版里。

More (Chinese): [docs/操作清单.md](docs/操作清单.md) (install, properties, everything clickable), [docs/个人彩蛋备料清单.md](docs/个人彩蛋备料清单.md) (how to prepare photos and texts), [docs/开发说明.md](docs/开发说明.md) (architecture and performance notes).

## Credits · 素材与许可

- **Code**: MIT, see [LICENSE](LICENSE).
- **Music**:
  - "Jingle Bells (Calm)", "Dance of the Sugar Plum Fairy", "It Came Upon a Midnight Clear" and "Oh Holy Night" by **Kevin MacLeod** (incompetech.com), licensed under [Creative Commons: By Attribution 3.0](http://creativecommons.org/licenses/by/3.0/).
  - Public domain: six tracks from *The Spirit of the Season* (2020) by Starlifter and Roots in Blue, U.S. Air Force Band of Mid-America; "Silent Nights" by the U.S. Air Force Band of the Rockies; "Waltz of the Flowers" by The U.S. Army Band.
- **Sound effects and ambience**: CC0 / public domain recordings from Wikimedia Commons, OpenGameArt and Kenney. See [public/sounds/来源与许可.txt](public/sounds/来源与许可.txt).
- **3D models**: armchair, log basket, lantern and picture frame from [Poly Haven](https://polyhaven.com/) (CC0). Snowman figurine: ["Snowman"](https://sketchfab.com/3d-models/snowman-40866883e11240cdada7bd1ee1528df7) by [sheana](https://sketchfab.com/sheana), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (textures downscaled to 1K). See [public/models/来源与许可.txt](public/models/来源与许可.txt). Everything else is procedural.
- **Window aurora shader**: adapted from ["Auroras" by nimitz](https://www.shadertoy.com/view/XtGGRt) (2017, @stormoid), licensed under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). The adapted shader code in `src/scene/ArchedWindow.ts` stays under that license (non-commercial, share-alike), not MIT.
- **Painting and rug textures** (`public/textures/`): AI-generated by the author for this project, released with the code.
