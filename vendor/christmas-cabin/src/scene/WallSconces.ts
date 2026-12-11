/**
 * 黄铜壁烛台（位置见 config/layout.ts 的 SCONCES）：两盏都只在比 16:9 更宽的屏幕上露出来，
 * 给画面两端没有内容的墙一个暖色的视觉落点，而不是靠暗角糊过去（21:9 看得到右边那盏，32:9 两盏都看得到）。
 * 结构：椭圆背板 → S 形弯臂 → 接蜡盘 → 白蜡烛 + 着色器烛焰（和壁炉架蜡烛同一套，黄昏起依次点亮）；
 * 墙纸上一圈暖色光晕（材质里的高斯光斑，不是灯：不加光源、不加阴影开销）。
 * 点它：像有一阵风吹过，火苗歪一下、矮下去，墙上的光跟着暗一下，再慢慢立起来，配一声轻轻的风声。
 */
import * as THREE from 'three';
import { animator, ease } from '../app/Animator';
import { onDaylight } from '../app/daylight';
import { audio } from '../audio/AudioEngine';
import { SCONCES } from '../config/layout';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { candleFlame } from './Candle';
import { addGlow, createGlowUniforms, mesh, taperedTube } from './helpers';
import { materials } from './materials';
import { markDynamic } from './mergeStatic';

export class WallSconces {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];

  constructor() {
    const M = materials();
    // 哑光黄铜：抛光黄铜的背板正对镜头，左右两盏会反出一黑一橙两块完全不同的颜色
    const brass = M.brass.clone();
    brass.roughness = 0.6;
    brass.metalness = 0.75;
    brass.envMapIntensity = 0.5;
    this.group.name = 'wall-sconces';
    SCONCES.forEach((s, i) => {
      const one = new THREE.Group();
      // 本地坐标：墙面在 z = 0，+z 朝房间里
      const plate = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.014, 28), brass, { cast: false });
      plate.rotation.x = Math.PI / 2;
      plate.scale.set(0.75, 1, 1.45);
      plate.position.set(0, 0, 0.007);
      one.add(plate);
      const boss = mesh(new THREE.SphereGeometry(0.016, 16, 12), brass, { cast: false });
      boss.position.set(0, -0.02, 0.018);
      one.add(boss);
      const arm = new THREE.CubicBezierCurve3(
        new THREE.Vector3(0, -0.02, 0.02),
        new THREE.Vector3(0, -0.11, 0.08),
        new THREE.Vector3(0, 0.0, 0.17),
        new THREE.Vector3(0, 0.07, 0.17),
      );
      one.add(mesh(taperedTube(arm, 24, 8, (t) => 0.009 - t * 0.003, true), brass, { cast: false }));
      const pan = mesh(
        new THREE.LatheGeometry(
          [
            [0.0, 0.0],
            [0.012, 0.0],
            [0.05, 0.012],
            [0.054, 0.02],
            [0.048, 0.018],
            [0.016, 0.014],
            [0.016, 0.035],
            [0.0, 0.035],
          ].map(([x, y]) => new THREE.Vector2(x, y)),
          24,
        ),
        brass,
        { cast: false },
      );
      pan.position.set(0, 0.07, 0.17);
      one.add(pan);
      const candleH = 0.15;
      const candle = mesh(new THREE.CylinderGeometry(0.014, 0.015, candleH, 16), M.wax, { cast: false });
      candle.position.set(0, 0.07 + 0.035 + candleH / 2, 0.17);
      one.add(candle);
      const flameY = 0.07 + 0.035 + candleH + 0.035;
      const flame = markDynamic(candleFlame(0.05, 0.1, 31 + i * 7));
      flame.position.set(0, flameY, 0.17);
      one.add(flame);
      const hb = hitbox(new THREE.BoxGeometry(0.2, 0.42, 0.3), 0, 0.12, 0.13);
      one.add(hb);

      one.position.set(s.x, s.y, s.z);
      one.rotation.y = s.rotY;
      one.scale.setScalar(s.scale);
      this.group.add(one);

      // 墙上的暖光晕：烛焰正后方偏上，跟着蜡烛一起在黄昏后亮起
      const wash = createGlowUniforms(new THREE.Vector3(s.x, s.y + (flameY + 0.05) * s.scale, s.z), '#ffb066', new THREE.Vector3(0.45, 0.7, 0.6).multiplyScalar(s.scale));
      let lit = 0;
      let gust = 1;
      const apply = () => (wash.uGlowStrength.value = 5 * lit * gust);
      onDaylight((d) => {
        lit = d.lamps;
        apply();
      });
      addGlow(M.wallpaper, wash);

      let blowing = false;
      this.interactives.push({
        id: `sconce-${i}`,
        hitboxes: [hb],
        shots: ['overview'],
        hint: () => (blowing ? '壁烛台 · 火苗在晃' : '壁烛台 · 吹一口气'),
        onClick: () => {
          audio.play('whoosh');
          if (blowing) return;
          blowing = true;
          animator.tween({
            duration: 2.2,
            ease: ease.linear,
            onUpdate: (_k, t) => {
              // 一阵风：火苗矮下去、往一边歪，晃几下再立起来
              const k = Math.sin(Math.min(1, t * 3) * Math.PI * 0.5) * Math.pow(1 - t, 1.5);
              flame.scale.set(1 + 0.2 * k, 1 - 0.55 * k, 1);
              flame.rotation.z = Math.sin(t * 22) * 0.35 * k;
              gust = 1 - 0.55 * k;
              apply();
            },
            onComplete: () => {
              flame.scale.set(1, 1, 1);
              flame.rotation.z = 0;
              gust = 1;
              apply();
              blowing = false;
            },
          });
        },
      });
    });
  }
}
