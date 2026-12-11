/**
 * 左下角地板（位置见 config/layout.ts 的 FLOOR_CORNER）：一盏黄铜马灯。
 * 和窗下角落那盏是同一个实现（Decor.brassLantern）；放在地毯左前角上，暖光铺在地毯和小熊脚下，
 * 和右下角茶几上的蜡烛左右呼应。位置在桌面图标前三列的右边，不压图标文字。
 * 点它：火苗窜高一下、地上的光晕跟着一亮，灯顶冒出几颗火星，配一声柴火噼啪。
 */
import * as THREE from 'three';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { FLOOR_CORNER, RUG } from '../../config/layout';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { brassLantern } from './Decor';
import { contactShadow } from './HearthCorner';

/** 地毯面的高度（Rug.ts：12 mm 厚的板） */
const RUG_TOP = 0.012;

export class FloorCorner {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];

  constructor() {
    this.group.name = 'floor-corner';
    const L = FLOOR_CORNER.lantern;
    const onRug = Math.abs(L.x - RUG.x) < RUG.width / 2 && Math.abs(L.z - RUG.z) < RUG.depth / 2;
    const y0 = onRug ? RUG_TOP : 0;

    // 尺寸 / 位置的约束（1080p 全景里实测）：礼物堆、小熊和任务栏之间只有约 80 px 高，放大了必然挡住树下的礼物盲盒，
    // 点礼物会点到灯。现在的位置：只叠在小熊右脚前面一点（正常的前后层次），每个礼物 / 小熊的点击中心都不被挡，底座在任务栏上方
    const S = L.scale;
    const lantern = brassLantern(21.7, 1.6);
    lantern.group.position.set(L.x, y0, L.z);
    lantern.group.rotation.y = L.rotY;
    lantern.group.scale.setScalar(S);
    lantern.group.add(contactShadow(0.3, 0.3, 0.55, 0.002));
    this.group.add(lantern.group);

    const hb = hitbox(new THREE.CylinderGeometry(0.12 * S, 0.12 * S, 0.38 * S, 10), L.x, y0 + 0.19 * S, L.z);
    this.group.add(hb);
    let flaring = false;
    this.interactives.push({
      id: 'floor-lantern',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => (flaring ? '马灯 · 火苗正旺' : '马灯 · 拨一拨灯芯'),
      onClick: () => {
        audio.play('crack');
        particles().burst(new THREE.Vector3(L.x, y0 + 0.32 * S, L.z), {
          count: 10,
          mix: [0, 1, 0],
          dir: new THREE.Vector3(0, 1, 0.1),
          spread: 0.35,
          speed: [0.25, 0.6],
          jitter: 0.03,
          size: 0.55,
        });
        if (flaring) return;
        flaring = true;
        animator.tween({
          duration: 1.8,
          ease: ease.linear,
          onUpdate: (_k, t) => {
            // 先猛地窜高，再晃两下慢慢落回去
            const k = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * Math.pow(1 - t, 1.3) * (1 + 0.25 * Math.sin(t * 30));
            lantern.flame.scale.set(1 + 0.35 * k, 1 + 1.1 * k, 1);
            lantern.setBoost(1 + 1.4 * k);
          },
          onComplete: () => {
            lantern.flame.scale.set(1, 1, 1);
            lantern.setBoost(1);
            flaring = false;
          },
        });
      },
    });
  }
}
