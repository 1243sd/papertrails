# 春季蒸汽城堡轮廓验收

这版用锅炉大厅、东西机房、架空检修廊桥和贯通上下的蒸汽管定义建筑轮廓。中轴保留登堡门，广场与温室沿用已验证的行走布置。底部装甲、齿轮与传动机构、动力核心和机翼留在各自的精模阶段。

## 模块

| GLB 节点 | 组成 |
| --- | --- |
| `CENTRAL_BOILER_HALL` | 锅炉大厅、竖式铜锅炉、压力表、压力门、顶部穹顶、前后输汽管 |
| `WEST_AUXILIARY_BOILERS` | 筒顶机房、两座辅助罐体、旁路 |
| `EAST_CONDENSER_HOUSE` | 冷凝机房、阶梯屋顶、回收罐、支管 |
| `STACKS_AND_PRESSURE_VENTS` | 带排气口、烟囱箍带和底部法兰的五座烟囱 |
| `EXPOSED_STEAM_GANTRIES` | 检修廊桥、桁架、主管、护栏与支架 |
| `UNDERCARRIAGE_STUDY` | 船底承重肋、主输汽线、核心吊架与推进器位置 |

## 动画节点

| GLB 节点 | 轴与用途 |
| --- | --- |
| `ROTOR_PORT` | 局部 X 轴，左侧螺旋桨 |
| `ROTOR_STARBOARD` | 局部 X 轴，右侧螺旋桨 |
| `CORE_GIMBAL` | 局部 Y 轴，动力核心外环 |
| `STEAM_VENT_0` 至 `STEAM_VENT_2` | 中央、左主、右主三座烟囱的排汽锚点 |

GLB 使用米制和 Y 向上。模型原点位于广场地面，导航由 `NAV_FLOORS` 和 `NAV_WALLS` 导出。Blender 的 `EditPivot_` 空对象对应 GLB 里的动画转轴。

## 重新生成

在项目根目录使用 Blender 5.3.0 运行生成入口。输出包括 `spring-sky-castle-steam-envelope.blend`、同名 GLB 和导航数据。

```powershell
& 'E:/软件/blender/blender.exe' --background --python-exit-code 7 --python art-source/spring/build_sky_castle.py
```
