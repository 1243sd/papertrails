# 建筑藤蔓主干评审

本版用于核对六区主藤的粗细、附着点和走向。新增对象都是可编辑的三维 Bézier 曲线。下一阶段由确认后的主藤继续长出分支、藤须和叶片。

## 工程与备份

- [原始工程](spring-sky-castle-terraced-blockout.blend)和[修改前备份](../../.history/spring-vines-refinement/spring-sky-castle-pre-vine-refinement.blend)的 SHA-256 一致。
- [主藤评审版](spring-sky-castle-vines-primary-review.blend)把 50 条主藤放在 `VEGETATION_VINES_REFINED` 下的六个子集合。房屋区域由 18 条增加到 42 条，新增横向沿瓦藤和长短不一的落檐藤。682 个旧藤干、叶片及垂花网格在原集合中隐藏，方便恢复和比对。
- 原场景为米制。船体连翼约宽 38.7 米、长 47.4 米、总高 29.3 米。主藤起点直径为 19–61 毫米，随路径长度逐渐收细。
- 本轮根据现有建筑灰模和文字计划定位。单独的精细藤蔓概念图未随本轮消息提供。

## 区域与截图

[原相机修改前](../../screenshots/spring-foundation/vines-primary-review/main-before.png) · [原相机主藤评审](../../screenshots/spring-foundation/vines-primary-review/main-primary.png) · [右舷整船侧视](../../screenshots/spring-foundation/vines-primary-review/starboard-profile.png)

| 区域 | 主藤数量 | 曲线长度 | 评审内容 |
| --- | ---: | ---: | --- |
| 01 左侧屋顶与平台 | 10 | 36.69 m | [沿檐横干和错落垂藤](../../screenshots/spring-foundation/vines-primary-review/01-port-roof.png) |
| 02 中央斜屋顶与连接建筑 | 10 | 31.71 m | [屋脊、跨瓦和交错落点](../../screenshots/spring-foundation/vines-primary-review/02-central-roofs.png) |
| 03 右侧高层建筑 | 11 | 34.18 m | [墙角、窗侧和阳台边](../../screenshots/spring-foundation/vines-primary-review/03-starboard-houses.png) |
| 04 前景低层建筑 | 11 | 50.15 m | [前景两侧屋檐和窗间墙](../../screenshots/spring-foundation/vines-primary-review/04-foreground.png) |
| 05 圆柱与环形建筑 | 5 | 16.23 m | [沿柱缠绕及石环短垂](../../screenshots/spring-foundation/vines-primary-review/05-column-and-ring.png) |
| 06 右侧连接桥梁 | 3 | 2.92 m | [通温室的小桥侧缘](../../screenshots/spring-foundation/vines-primary-review/06-starboard-bridge.png) |
| 合计 | 50 | 171.88 m | 预览分辨率下评估网格共 44,088 个面 |

## 复核

对比了原工程和评审版的 5,603 个原对象的变换、集合和网格数据，以及相机参数。主视角沿用 `01 Front three-quarter`。所有主藤根部通过附着距离检查，窗框、玻璃、门、树台楼梯及桥侧保护件通过静态交叉检查。帆翼、桨、齿轮和风车的 122 个抽样姿态通过净空检查。屋瓦和檐口允许枝条在附着点接触，垂段需能看到与折过檐口的上段相连。

## 重新生成

从项目根目录运行 [主藤建模脚本](refine_castle_vines.py)。脚本打开已有模型生成独立评审工程，局部渲染的临时相机留在截图进程中。

```powershell
rtk proxy 'D:/blender/blender.exe' --background --factory-startup art-source/spring/spring-sky-castle-terraced-blockout.blend --python-exit-code 7 --python art-source/spring/refine_castle_vines.py -- art-source/spring/spring-sky-castle-vines-primary-review.blend screenshots/spring-foundation/vines-primary-review
```
