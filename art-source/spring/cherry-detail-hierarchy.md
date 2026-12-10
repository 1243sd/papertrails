# 春季空中移动城堡树木灰模与船尾挂饰

以 `spring-sky-castle-stacked.blend` 为原始版本。`spring-sky-castle-stacked-tree-detail.blend` 是独立的编辑工程。运行场景使用资源目录中的同名 GLB。单独的 `spring-cherry-detail.glb` 收录下列五棵树，沿用城堡坐标。

| Blender 集合 | GLB 树组 | 位置与用途 |
| --- | --- | --- |
| `REAR_DECK_CHERRY` | `TREE_REAR_DECK_CHERRY` | 贯穿后甲板的主景樱树，船腹根部可从盘梯观景台看到 |
| `TERRACE_TREES` | `TREE_UPPER_STARBOARD_CHERRY` | 上层右舷装饰树 |
| `TERRACE_TREES` | `TREE_MIDSHIP_PORT_CHERRY` | 船中段左舷装饰树 |
| `TERRACE_TREES` | `TREE_LOW_PORT_COTTAGE_CHERRY` | 低处左舷小屋旁小型树 |
| `TERRACE_TREES` | `TREE_LARGE_CROWN_WALL_CHERRY` | 高层外墙的大型装饰树 |

树组各自包含树干、主根、一级与二级枝条、连接枝梢的细枝、翘起的树皮和局部苔藓。树干表面由断续的纵裂和高低错落的树皮块面构成，侧枝根部保留不对称的褶皱。后甲板主树的叶簇沿弧形树冠分层错落，外侧枝梢顺着轮廓下收。叶片稍宽，叶尖下弯，两侧形状略有偏差。主树有 15,013 个花叶实例及用于近景的独立叶脉和花蕊网格。旧树冠块保留在 Blender 工程内供对照，默认隐藏。

`spring-cherry-detail-specimens.blend` 的 `LEAVES` 中可分别选中 `LEAF_YOUNG`、`LEAF_FRESH`、`LEAF_MATURE` 和叶簇。`FLOWERS` 中可分别选中 `CHERRY_BUD`、`CHERRY_HALF_OPEN`、`CHERRY_OPEN` 和花簇。树皮灰褐基础色、粗糙度和法线 PNG 放在 `tree-detail-textures`，同一套图也打包进 Blender 工程和 GLB。

| 风动节点 | 挂点与运动 |
| --- | --- |
| `PENNANT_STERN_01_01` 至 `PENNANT_STERN_02_07` | 后花园临外缘两条旗绳，各 7 面旗。以各自的上沿为轴飘动 |
| `PENNANT_CROWN_01` 至 `PENNANT_CROWN_05` | 塔楼上方原有 5 面旗，以各自旗绳为轴飘动 |
| `WIND_IVY_STAIR_*` | 17 条从侧枝垂下的藤蔓，枝条与叶片同轴摆动 |
| `WIND_IVY_STAIR_TAIL_01` 至 `WIND_IVY_STAIR_TAIL_13` | 密叶带下缘的长垂藤，挂点固定，藤枝与叶片同轴摆动 |

楼梯外侧有 63 个常春藤簇，共 780 片叶，分布在外侧扶手、栏杆中段、立柱和斜梁。主藤从下层观景台花盆的土里长出，绕过盆沿后沿斜梁延伸，由缠绕立柱的分枝接上扶手。各叶簇接到支撑藤上。三种原始样板的正面、顶视、侧面和 45° 图在 `screenshots/spring-foundation/tree-detail/ivy-clusters`。本次缠绕和覆盖效果见同级的 `wrapped-ivy` 目录。培育室、房屋与树干上的 416 片裂瓣叶属于此前的改版。

外栏中段沿约 10 米的扶手有 58 条分枝和 735 片叶，分枝接到扶手上的原有主藤。枝叶错落下垂，从外侧连续遮挡扶手和栏杆。其中 13 条分枝从密叶带下缘再延伸约 0.7 至 1.7 米，带有 106 片逐渐缩小的叶。GLB 中为 `STERN_STAIR_IVY_CURTAIN`。叶带和踏步俯视见 `dense-ivy`，长垂藤见 `long-ivy`。

## 脚本与验收图

- `upgrade_castle_trees.py` 加载当前 Blender 场景并产出工程与资源。可调参数包括树皮起伏、裂纹密度、树冠密度、叶片大小、开花密度及苔藓覆盖量。
- `refine_cherry_geometry.py` 细化原有枝干并生成花叶几何。`stern_wind_detail.py` 配置旗帜、藤蔓和净空检查。
- `review_tree_detail.py` 生成分阶段截图与树木清单。截图目录为 `screenshots/spring-foundation/tree-detail`。树皮纠偏的树干体积、树皮块面和 PBR 材质分别见 `bark-structure`、`bark-plates`、`bark-material`。整树和运行截图分别见 `final` 与 `threejs`。主树冠的同视角对照见 `previous-canopy` 和 `rounded-canopy`。

## 导出与实机对比

| 指标 | 原版 | 改版 |
| --- | ---: | ---: |
| 城堡 GLB 大小 | 32.4 MB | 53.9 MB |
| 城堡 GLB 三角面数，含实例 | 3,123,291 | 5,540,165 |
| 城堡 GLB 渲染图元批次 | 333 | 585 |
| Three.js 同一登堡镜头 Draw Call，含阴影 | 966 | 1,471 |
| Three.js 同帧提交三角面数，含阴影 | 6,326,998 | 11,161,342 |

叶片网格逐顶点、逐面与原有五种常春藤网格核对。第 1、10、27、46 帧检查了从支撑藤到叶簇及叶柄的连接，以及叶片与踏步通行空间和栏杆的净空。导出前后导航几何一致。

新树与旗帜共检查 271 个网格，未发现开放边、零面积面或整体反向的闭合网格。Chromium 桌面、触屏交互和导航回归通过。帧计数来自测试浏览器，未采集实际设备帧率。

## 机械下颚灰模试装

`spring-sky-castle-mechanical-jaw.blend` 含可播放十次咬合的 Blender 轨道。`bow-mechanism.glb` 含可单独装配的船首。`spring-sky-castle-mechanical-jaw.glb` 含完整城堡、机械船首和现有场景锚点。去除船首登堡台的试装资源通过开发入口 `/?springJaw=1` 加载，场景中的调试面板可直接设角度、张开、闭合、咬合和复位。

| GLB 节点 | 作用 |
| --- | --- |
| `Bow_UpperFixed`、`Bow_Mouth_Interior` | 固定上颚的中央壳面向内收弧，腔内滚筒可以独立转动 |
| `Bow_JawPivot` | 沿局部 X 轴带动从唇口到前下方兜底的连续壳体、折板、两道加强箍和左右连杆 |
| `Bow_HingeSystem` | 固定轴承座与各自同轴旋转的轴芯 |
| `Bow_Actuators` | 两组固定外缸、活塞杆、固定端和活动端。杆件长度和缩放保持恒定 |
| `Bow_LowerFixed` | 收进船腹的固定托架、侧挂小屋、侧机械舱和管路 |
| `Mouth_BiteTrigger`、`Bite_Target`、`Bite_ContactPoint` | 触发区、目标定位和接触参考点 |

`createBowJaw` 使用原场景的 `dt` 更新。`tryBite(object)` 供标记为 `biteable` 的 Three.js 对象调用。闭合时触发碰撞音效，动作完成后调用目标的 `onBite`。上壳凹弧、闭合、25°、30° 和侧面验收图及连续咬合录屏见 `screenshots/spring-foundation/mechanical-jaw`。
