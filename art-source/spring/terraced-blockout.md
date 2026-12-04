# 春季蒸汽城堡灰模验收

后上方是宽穹顶和烟囱。沿船身两侧，石屋从共用砌体承台和木托梁向上错层，屋脊转折处由楼梯塔和维修廊衔接，右侧伸出圆顶玻璃舱。中央草地与登堡动线沿用已有导航。Blender 工程、GLB 和预览统一使用中性灰。

## GLB 模块

| 节点 | 内容 |
| --- | --- |
| `CENTRAL_BOILER_HALL` | 主厅、宽穹顶、压力门与铜管 |
| `WEST_AUXILIARY_BOILERS`、`EAST_CONDENSER_HOUSE` | 两侧错层屋群、悬挑前排住宅 |
| `TERRACE_PLANTING` | 樱花和观景台体块 |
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

GLB 使用米制和 Y 向上。主甲板宽约 30 米、纵深约 33 米，含前方落点的整体纵向尺寸约 42 米，静态翼展约 47 米。导航和交互锚点使用同一甲板坐标。源工程里的 `EditPivot_` 空对象对应 GLB 的动画转轴。齿轮组随船腹平移，保持齿形和中心距。生成器按每对 90 个相位抽样检查齿廓间隙。

## 重新生成

在项目根目录使用 Blender 5.3.0 运行。输出 `spring-sky-castle-terraced-blockout.blend`、同名 GLB 和导航。

```powershell
& 'E:/软件/blender/blender.exe' --background --python-exit-code 7 --python art-source/spring/build_sky_castle.py
```
