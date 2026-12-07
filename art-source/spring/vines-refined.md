# 建筑常春藤精细版

## 齿轮循环预览

[齿轮动画 Blender 工程](spring-sky-castle-vines-animated.blend)可在时间轴播放。船首与左舷的齿轮分别以 24:14 和 20:12 的齿数比反向转动。每 45 秒回到相同的齿位，时间轴从末帧回到首帧时仍以原速继续。每条 F 曲线都用线性插值和循环修改器。

[齿轮转动短片](../../screenshots/spring-foundation/gear-loop/gear-loop.mp4) · [动画生成脚本](animate_castle_gears.py)

## 右舷温室与船腹加密版

[最新 Blender 工程](spring-sky-castle-vines-exterior.blend)沿用了下面的六区精细版。`06A Conservatory exterior` 在两座温室的外沿、石台和立柱补了 10 条主藤、40 条分支、8 条卷须和 652 片叶。`07 Fixed undercarriage braces` 在船首固定托梁、前后炉壳、左舷副锅炉及右舷圆舱布置 23 条主藤、208 条分支、31 条卷须和 3,303 片叶，并加大靠近炉壳接缝和长垂段的叶簇。

四个齿轮按游戏使用的转轴保留整圈扫掠包络，径向及轴向均加 0.35 米余量。主藤、分支、卷须和叶片都参与检查。帆翼、桨、风车及活动核心使用抽样姿态检查。

[双温室外侧](../../screenshots/spring-foundation/vines-exterior/conservatories.png) · [立柱近景](../../screenshots/spring-foundation/vines-exterior/conservatory-braces.png) · [左舷船腹](../../screenshots/spring-foundation/vines-exterior/hull-port.png) · [右舷船腹](../../screenshots/spring-foundation/vines-exterior/hull-starboard.png) · [船首齿轮一侧](../../screenshots/spring-foundation/vines-exterior/hull-bow.png) · [船尾船腹](../../screenshots/spring-foundation/vines-exterior/hull-stern.png)

用 [外侧与船腹补藤脚本](extend_castle_vines.py) 以 `spring-sky-castle-vines-refined.blend` 为输入生成该版本。

## 六区精细版

[精细版 Blender 工程](spring-sky-castle-vines-refined.blend)在确认后的 50 条主藤上添加次级枝、卷须与立体叶片。六区植被都在 `VEGETATION_VINES_REFINED` 中查看。各区下分支藤、卷须、叶片实例三个子集合。主藤在区域集合中可直接编辑。

## 模型与分布

支藤从主藤曲线实际采样位置长出，起点直径约为连接处主藤的 39%–59%。卷须集中在檐口和较短的悬垂段。五类叶片分别改变浅裂轮廓、叶宽、叶尖、左右不对称度和弧度，每类都有三档大小。叶片用闭合网格塑出叶缘和厚度，叶柄接在枝干上，主叶脉和侧脉有独立几何。叶片沿枝交错，大小和旋转随生长位置变化。

| 区域 | 主藤 | 支藤 | 卷须 | 叶片实例 |
| --- | ---: | ---: | ---: | ---: |
| [01 左侧屋顶与平台](../../screenshots/spring-foundation/vines-refined/01-port-roof.png) | 10 | 78 | 17 | 1,416 |
| [02 中央斜屋顶与连接建筑](../../screenshots/spring-foundation/vines-refined/02-central-roofs.png) | 10 | 79 | 14 | 1,520 |
| [03 右侧高层建筑](../../screenshots/spring-foundation/vines-refined/03-starboard-houses.png) | 11 | 50 | 13 | 695 |
| [04 前景低层建筑](../../screenshots/spring-foundation/vines-refined/04-foreground.png) | 11 | 110 | 22 | 1,914 |
| [05 圆柱与环形建筑](../../screenshots/spring-foundation/vines-refined/05-column-and-ring.png) | 5 | 24 | 6 | 240 |
| [06 右侧连接桥梁](../../screenshots/spring-foundation/vines-refined/06-starboard-bridge.png) | 3 | 5 | 3 | 28 |
| 合计 | 50 | 346 | 75 | 5,813 |

六个 Geometry Nodes 点集引用 10 个共享叶片网格。每种叶形有近景版和简化版。屋檐、斜屋顶和前景用近景叶，圆柱、环台与桥侧用简化叶。所有植物为中性灰材质，叶片厚度和叶脉由几何形成。

## 预览与检查

[修改前](../../screenshots/spring-foundation/vines-refined/main-before.png) · [主相机精细灰模](../../screenshots/spring-foundation/vines-refined/main-refined.png) · [右舷侧视](../../screenshots/spring-foundation/vines-refined/starboard-profile.png) · [叶片近景](../../screenshots/spring-foundation/vines-refined/ivy-leaves-detail.png) · [分支近景](../../screenshots/spring-foundation/vines-refined/ivy-branch-detail.png)

重新打开交付文件核对了全部 5,813 个叶片实例。新增的 421 条分支与卷须、叶片网格通过建筑、树木和活动件抽样扫掠的相交检查，布置时按窗洞投影与步行面上方净空筛选。与主藤评审版比对了 5,653 个已有对象的变换、集合、几何和相机参数。原始工程及原始备份的 SHA-256 一致。

## 重新生成

[主藤建模脚本](refine_castle_vines.py)生成主藤评审版。[分支与卷须脚本](finish_castle_vines.py)以该版为输入。[独立叶片生成脚本](generate_ivy_leaves.py)定义叶形、闭合网格、叶脉和实例节点。

```powershell
rtk proxy 'D:/blender/blender.exe' --background --factory-startup art-source/spring/spring-sky-castle-vines-primary-review.blend --python-exit-code 7 --python art-source/spring/finish_castle_vines.py -- art-source/spring/spring-sky-castle-vines-refined.blend screenshots/spring-foundation/vines-refined
```
