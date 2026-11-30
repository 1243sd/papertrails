# 盛夏的誓言 · 核心场景模型

`summer-core.blend` 是 Blender 5.3 的可编辑母场景。场景集合按城堡、桥、前庭、仪式台、两座拱门、湖岸、远山、金顶和水面组织。玻璃贴图已打包，雕花、栏杆、镶嵌和吊灯在母场景里可单独编辑。

网页使用 `public/models/summer` 的 10 个 GLB。桥、城堡、仪式台和拱门按各自的场景锚点安装。湖岸、山体按世界位置安装，保留灰模验收时的轮廓和景深。Three.js 在导入的水面几何上绘制实时倒影，并驱动山间雾、峰脊辉光、花瓣、纱幔、喷泉和气球。浏览器中的晨光负责建筑的动态投影，山体顶点颜色包含雪线和远山阴影。

## 从项目灰模重建

从仓库根目录运行以下命令。Blender 可执行文件路径和输出目录可以按本机环境调整。

```powershell
rtk proxy node art-source/summer/capture-blockout.mjs
rtk proxy 'E:/软件/blender/blender.exe' -b --factory-startup --python-exit-code 7 --python art-source/summer/build_models.py -- "$env:TEMP/papertrails-summer-blockout"
```

重建命令会重写母场景和运行用 GLB。若在 Blender 中直接修改母场景，可保存后重新导出。导出脚本将集合坐标转回游戏锚点，并保留用于控制阴影的自定义属性。

```powershell
rtk proxy 'E:/软件/blender/blender.exe' -b art-source/summer/summer-core.blend --python-exit-code 7 --python art-source/summer/build_models.py -- --export-current
```

湖面 GLB 使用本地 XY 平面，游戏通过现有 Reflector 的旋转和位置安装。母场景里的湖面已转成水平摆放。

## 多角度审阅

```powershell
rtk proxy 'E:/软件/blender/blender.exe' -b art-source/summer/summer-core.blend --python-exit-code 7 --python art-source/summer/review.py -- "$env:TEMP/papertrails-summer-review"
```

每组审阅图从左到右为正面、斜 45 度、左侧、背面和细节。可以附加 `--qa-scripts` 和 Blender 资产质检脚本目录，生成 `mesh-qa.json`。山脊和湖面是地表网格，分层地貌和湖面边缘允许开边。运行时效果可通过 `rtk npm run test:browser -- game` 检查，在执行前设置 `PAPERTRAILS_TEST_ARTIFACTS` 可保存出生点、左右岸、婚礼桥、仪式台、未来露台、湖面全景和雪山的实机截图。
