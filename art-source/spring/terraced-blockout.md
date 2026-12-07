# 春季蒸汽城堡灰模验收

拱形铁壳立在独立座基上，外侧的石墙与壳面之间留出约 0.7 米环廊。两只短圆眼贴着弧面向外凸，大树从石墙一侧盖住一部分壳身。两侧石屋和木托梁沿承台错层叠放，下面露出船腹、炉舱、弯管和帆翼。当前工程使用中性灰模检查体块和安装关系。

## GLB 模块

| 节点 | 内容 |
| --- | --- |
| `CENTRAL_BOILER_HALL` | 主厅、后部压力舱、压力门与铜管 |
| `CROWN_WATCH_BOILER` | 上层铁壳、凸出圆眼、石砌围墙、环廊和叠焊补片 |
| `WEST_AUXILIARY_BOILERS`、`EAST_CONDENSER_HOUSE` | 两侧错层屋群、悬挑前排住宅 |
| `TERRACE_TREES`、`TERRACE_PLANTING` | 四株樱花、树池、垂藤、花槽和吊篮 |
| `TERRACE_OVERGROWTH` | 屋外散置花盆、接缝野草、贴墙根茎与成片垂藤 |
| `ATTACHED_TIMBER_HOUSES` | 贴着旧石屋和金属壳加建的板房、共用木廊和承托 |
| `TREE_ACCESS_STAIRS` | 木屋门廊和石墙门口接向各处树台的外景楼梯和转台 |
| `PATCHED_HULL_SHEETING` | 两侧壳肩、左侧机舱及前后炉舱的变形叠接钢板 |
| `STACKS_AND_PRESSURE_VENTS` | 炉顶排汽结构 |
| `EXPOSED_STEAM_GANTRIES` | 屋群之间的检修桥和桁架 |
| `UNDERCARRIAGE_STUDY` | 承重肋、吊舱、动力核心、左右推进器 |
| `RECESSED_TRANSMISSION_BAY` | 船腹拱形传动舱和支承拱圈。拱圈、侧壁及下槛挡住内嵌齿轮的一部分 |
| `EXPOSED_DRIVE_TRAIN` | 拱后内嵌齿轮对、左下外露齿轮对、固定轴承和支架 |
| `OUTBOARD_WINGS` | 两侧翼根轴承、弧形发散翼梁、双层弧边帆和窄副翼 |
| `HIGH_MILL_MEZZANINE` | 左侧高台风车 |

## 动画和尺度

- `GEAR_BOW_MAIN` 与 `GEAR_BOW_PINION` 按 24∶14 反向转动，中心距 3.462 米。
- `GEAR_PORT_MAIN` 与 `GEAR_PORT_PINION` 按 20∶12 反向转动，中心距 2.922 米。
- `WING_PORT`、`WING_STARBOARD` 绕翼根局部 Z 轴摆动。`ROTOR_PORT`、`ROTOR_STARBOARD` 绕局部 X 轴旋转。
- `HIGH_WINDMILL` 绕局部 Z 轴转动。`CORE_GIMBAL` 绕局部 Y 轴转动。`STEAM_VENT_0` 至 `STEAM_VENT_2` 标记排汽点。

GLB 使用米制和 Y 向上。船身连同两侧建筑宽约 21.8 米、长约 47.1 米，静态翼展约 38.7 米。院子宽约 6.2 米、长约 8.4 米。源工程里的 `EditPivot_` 空对象对应 GLB 的动画转轴。齿轮组随船腹平移，保持齿形和中心距。生成器按每对 90 个相位抽样检查齿廓间隙。

## 窄长船身与错层小院

窄长船腹沿纵梁连接前后。中央小院标高 0 米，登堡台和前桥在 −1 米，右舷温室平台在 +0.75 米，左舷观景平台在 +0.90 米。两侧承台与船身之间留有可见空隙。桥、坡道和平台从同一组几何边界导出导航与碰撞。五道横肋连接前桥、船舱及局部托梁，动力核心轴位于 (0, −9.84, 6.32)。

| 独立舱体 | 中心 X / Z（米） | 实测宽 × 深 × 高（米） |
| --- | --- | --- |
| 前中低主炉 | 0 / +6.38 | 4.84 × 11.05 × 7.2 |
| 后上宽炉舱 | −0.57 / −8.35 | 8.19 × 12.89 × 5.8 |
| 左侧副舱 | −5.56 / +8.35 | 3.70 × 7.61 × 4.9 |

[斜俯视](../../screenshots/spring-foundation/stacked-decks/oblique.png)、[带米格俯视](../../screenshots/spring-foundation/stacked-decks/plan.svg)、[船腹支点仰视](../../screenshots/spring-foundation/stacked-decks/hull-bottom.svg)和[纵剖](../../screenshots/spring-foundation/stacked-decks/section.svg)出自同一批 Blender 工程。[第一轮俯视](../../screenshots/spring-foundation/round-1/plan.png)可用于比较平台轮廓。

## 第四轮植被灰模

樱花分别固定在墙边、右上、左中和左前的树台。墙边老树最宽，树池在台面上向炉壳靠近，树冠随枝干向炉壳倾斜。右上树干较高，花冠错层向上。左中树冠沿船舷压低并向外伸，左前小树的几根细枝间留有空隙。[四株同尺度灰模对比](../../screenshots/spring-foundation/round-4/cherry-comparison.png)。

大拱肩、温室底边和前排挑屋角各有一组垂藤，小院花槽和温室花坛与导航挡体共用尺寸。草坪连续，草缘到可走面高差为 24 毫米。用同机位遮挡对照、局部近景和落地截图检查可走空间与植被安装点。

[整体低视角](../../screenshots/spring-foundation/round-4/style-hero.png)、[上层炉壳近景](../../screenshots/spring-foundation/round-4/crown-furnace.png)、[有树](../../screenshots/spring-foundation/round-4/garden.png)与[隐藏树](../../screenshots/spring-foundation/round-4/garden-no-trees.png)、[带通路俯视](../../screenshots/spring-foundation/round-4/plan.svg)、[草面剖切](../../screenshots/spring-foundation/round-4/lawn-section.svg)及[游戏落地](../../screenshots/spring-foundation/round-4/landing.png)使用同一批资产。

木板房夹在已有石屋之间，瓦檐、错层门廊和外挑承托可从侧面辨认。两侧壳肩插进屋群后侧，船腹与炉身沿曲面加装缺角、翻边和断续焊缝的补片。右上、左中和左前三处树台的楼梯有独立踏步、梁和扶手，门槛与转台标高落在同一组坐标上。

[石墙与铁壳间距](../../screenshots/spring-foundation/round-4/crown-wall-gap.png)、[墙边大树](../../screenshots/spring-foundation/round-4/crown-tree.png)、[贴建屋群](../../screenshots/spring-foundation/round-4/crown-assembly.png)、[船腹叠接钢板](../../screenshots/spring-foundation/round-4/hull-sheeting.png)、[右上楼梯](../../screenshots/spring-foundation/round-4/stair-right.png)、[左中楼梯](../../screenshots/spring-foundation/round-4/stair-port.png)及[左前楼梯](../../screenshots/spring-foundation/round-4/stair-bow.png)用于核对装配。

窗下和木廊边摆放成组花盆，石墙灰缝、木板接缝和船肩积土处长出高低不同的草和野花。爬藤沿外墙与修补过的铁皮向下蔓延，冠部门洞和楼梯净空留给通行。[城顶下方屋群](../../screenshots/spring-foundation/round-4/overgrowth-hall.png)、[左舷木屋](../../screenshots/spring-foundation/round-4/overgrowth-port.png)及[船首两侧](../../screenshots/spring-foundation/round-4/overgrowth-bow.png)。

两舷外墙、温室外沿和船尾检修台补入野花、花箱及垂藤。船尾的藤从砌体台面向上攀爬，石墙背面和温室台下也有垂下的短藤。[右舷外侧](../../screenshots/spring-foundation/round-4/overgrowth-starboard-exterior.png)、[左舷外侧](../../screenshots/spring-foundation/round-4/overgrowth-port-exterior.png)和[船尾](../../screenshots/spring-foundation/round-4/overgrowth-stern-exterior.png)。

老瓦屋面和补搭木棚的接缝加了杂草与野花。几处爬藤越过瓦面，沿檐口接到外墙。[左舷屋顶](../../screenshots/spring-foundation/round-4/roof-overgrowth-port.png)及[船首屋顶](../../screenshots/spring-foundation/round-4/roof-overgrowth-bow.png)。

## 重新生成

在项目根目录使用 Blender 5.3.0 运行。输出 `spring-sky-castle-terraced-blockout.blend`、同名 GLB 和导航。

```powershell
rtk proxy 'D:/blender/blender.exe' --background --factory-startup --python-exit-code 7 --python art-source/spring/build_sky_castle.py
rtk proxy 'D:/blender/blender.exe' --background --factory-startup art-source/spring/spring-sky-castle-terraced-blockout.blend --python-exit-code 7 --python art-source/spring/review_castle_structure.py -- screenshots/spring-foundation/round-4 --planting
```
