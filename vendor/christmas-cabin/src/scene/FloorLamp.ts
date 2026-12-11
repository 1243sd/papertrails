/**
 * 褶皱灯罩落地灯（书架和圣诞树之间）：灯罩自发光 + 一盏暖光（无阴影）。
 * 点它 = 开 / 关「阅读灯」：
 *   - 关（默认）：和平时一样，傍晚自动亮成一盏小暖灯，左侧书架角保持暗调、屏幕左侧再压暗一点，白色桌面图标字清楚
 *   - 开：灯调亮、照得更远，把书架角照亮，屏幕左侧也不再压暗（桌面是空的 / 美化过的人用）
 *   状态记在本机（settings.leftLamp，App 负责保存），下次打开壁纸还是这样
 */
import * as THREE from 'three';
import { animator, ease } from '../app/Animator';
import { onDaylight } from '../app/daylight';
import { settings } from '../app/settings';
import { audio } from '../audio/AudioEngine';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { LAMP } from '../config/layout';
import { PALETTE } from '../config/palette';
import { mesh } from './helpers';
import { materials } from './materials';

export class FloorLamp {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  readonly interactive: Interactive;
  /** 0 = 平时的小暖灯，1 = 阅读灯全亮（开关时 0.9 秒渐变） */
  private on = 0;

  constructor() {
    this.group.name = 'floor-lamp';
    const M = materials();
    const base = mesh(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.16, 0],
          [0.165, 0.015],
          [0.12, 0.035],
          [0.03, 0.06],
          [0.018, 0.1],
          [0, 0.1],
        ].map(([a, b]) => new THREE.Vector2(a, b)),
        28,
      ),
      M.brass,
    );
    this.group.add(base);
    const poleH = LAMP.height - 0.22;
    const pole = mesh(new THREE.CylinderGeometry(0.011, 0.011, poleH, 10), M.brass);
    pole.position.y = poleH / 2 + 0.08;
    this.group.add(pole);
    for (const y of [0.6, 1.05]) {
      const knot = mesh(new THREE.SphereGeometry(0.022, 12, 10), M.brass);
      knot.position.y = y;
      this.group.add(knot);
    }

    // 褶皱灯罩
    const shadeGeo = new THREE.CylinderGeometry(0.13, 0.23, 0.27, 72, 1, true);
    const pos = shadeGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.035 * Math.cos(a * 28);
      pos.setXYZ(i, x * k, pos.getY(i), z * k);
    }
    shadeGeo.computeVertexNormals();
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#d9c39a',
      roughness: 0.9,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(PALETTE.lampWarm),
      emissiveIntensity: 0.55,
    });
    const shade = mesh(shadeGeo, shadeMat, { cast: false });
    shade.position.y = LAMP.height - 0.08;
    this.group.add(shade);
    for (const [r, y] of [
      [0.236, LAMP.height - 0.215],
      [0.134, LAMP.height + 0.055],
    ]) {
      const rim = mesh(new THREE.TorusGeometry(r, 0.006, 6, 48), M.brass, { cast: false });
      rim.rotation.x = Math.PI / 2;
      rim.position.y = y;
      this.group.add(rim);
    }
    // 灯罩底口透出的灯泡光
    const bulb = mesh(new THREE.SphereGeometry(0.04, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.lampWarm).multiplyScalar(3) }), { cast: false });
    bulb.position.y = LAMP.height - 0.12;
    this.group.add(bulb);

    this.light = new THREE.PointLight(PALETTE.lampWarm, 2.2, 3.5, 2);
    const bulbMat = bulb.material as THREE.MeshBasicMaterial;
    const bulbBase = new THREE.Color(PALETTE.lampWarm);
    // 平时：白天关灯、黄昏开灯（灯泡的光和灯罩透光一起变）；点亮后不分昼夜都是一盏亮着的阅读灯
    onDaylight((d) => {
      const auto = d.lamps;
      const k = this.on;
      this.light.intensity = THREE.MathUtils.lerp(2.2 * auto, 6, k);
      this.light.distance = THREE.MathUtils.lerp(3.5, 5.2, k);
      shadeMat.emissiveIntensity = THREE.MathUtils.lerp(0.55 * (0.15 + 0.85 * auto), 1.25, k);
      bulbMat.color.copy(bulbBase).multiplyScalar(THREE.MathUtils.lerp(0.6 + 2.4 * auto, 4, k));
    });

    // 点灯：碰撞盒包住灯罩和灯杆
    const hb = hitbox(new THREE.CylinderGeometry(0.26, 0.2, LAMP.height + 0.1, 10), 0, (LAMP.height + 0.1) / 2, 0);
    this.group.add(hb);
    this.interactive = {
      id: 'floor-lamp',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => (settings.get('leftLamp') ? '落地灯 · 调暗（给桌面图标留暗处）' : '落地灯 · 点亮书架角'),
      onClick: () => settings.set('leftLamp', !settings.get('leftLamp')),
    };
    let first = true;
    settings.watch('leftLamp', (v) => {
      if (first) {
        // 启动时直接是保存的状态，不放动画和声音
        first = false;
        this.on = v ? 1 : 0;
        return;
      }
      audio.play(v ? 'lampOn' : 'lampOff');
      const from = this.on;
      animator.tween({ duration: 0.9, ease: ease.inOutSine, onUpdate: (k) => (this.on = from + ((v ? 1 : 0) - from) * k) });
    });
    this.light.position.y = LAMP.height - 0.16;
    this.group.add(this.light);

    this.group.position.set(LAMP.x, 0, LAMP.z);
  }
}
