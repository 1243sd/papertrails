/**
 * 茶几上的八音盒旋转木马：红漆底座、象牙白转盘、四匹雕刻跃马（分节腿、金鬃毛、马鞍与笼头）、条纹顶棚与扇形垂边、一圈小灯泡。
 * 点击：开始旋转并播放八音盒（《平安夜》或 personal.ts 里的自定义 BGM），木马上下起伏、灯泡追逐闪烁；
 * 再点一次或曲子播完：缓缓停下。
 */
import * as THREE from 'three';
import { animator } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import { GLOW_POINT_FRAG, shared } from '../../shaders/common';
import { canopyTexture, valanceTexture } from '../../textures/toys';
import { HORSE_STYLES, buildCarouselHorse } from './carouselHorse';
import { mesh } from '../helpers';
import { materials } from '../materials';
import { markDynamic } from '../mergeStatic';

const BULB_VERT = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uChase;
attribute float aIndex;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float chase = 0.5 + 0.5 * sin(aIndex * 1.5708 - uTime * 6.0);
  float k = mix(0.75, 0.35 + 0.9 * chase, uChase);
  vColor = vec3(1.0, 0.72, 0.38) * k * 2.4;
  vAlpha = 1.0;
  gl_PointSize = 0.016 * uPointScale / -mv.z;
}`;

const HORSES = 4;
const POLE_R = 0.085;

export class Carousel {
  readonly group = new THREE.Group();
  readonly interactive: Interactive;
  private rotor = new THREE.Group();
  private horses: THREE.Group[] = [];
  private speed = 0;
  private targetSpeed = 0;
  private chase = { value: 0 };
  private playing = false;

  constructor() {
    this.group.name = 'carousel';
    const M = materials();
    const lacquer = new THREE.MeshPhysicalMaterial({ color: '#6a0f16', roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 });
    const ivory = new THREE.MeshStandardMaterial({ color: '#e8dcc4', roughness: 0.55 });

    // 底座
    const base = mesh(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.13, 0],
          [0.136, 0.008],
          [0.128, 0.02],
          [0.132, 0.034],
          [0.12, 0.046],
          [0, 0.046],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        48,
      ),
      lacquer,
    );
    this.group.add(base);
    for (const y of [0.008, 0.034]) {
      const trim = mesh(new THREE.TorusGeometry(0.133, 0.003, 6, 64), M.gold, { cast: false });
      trim.rotation.x = Math.PI / 2;
      trim.position.y = y;
      this.group.add(trim);
    }

    // 转动部分
    markDynamic(this.rotor);
    this.rotor.position.y = 0.046;
    this.group.add(this.rotor);
    const platform = mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.01, 48), ivory);
    platform.position.y = 0.005;
    this.rotor.add(platform);
    const edge = mesh(new THREE.TorusGeometry(0.118, 0.003, 6, 64), M.gold, { cast: false });
    edge.rotation.x = Math.PI / 2;
    edge.position.y = 0.01;
    this.rotor.add(edge);
    const drum = mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.06, 32), lacquer);
    drum.position.y = 0.04;
    this.rotor.add(drum);
    const column = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 16), M.gold);
    column.position.y = 0.1;
    this.rotor.add(column);

    // 木马：雕刻造型（见 carouselHorse.ts），四匹四种毛色
    for (let i = 0; i < HORSES; i++) {
      const a = (i / HORSES) * Math.PI * 2;
      const pole = mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.19, 8), M.brass, { cast: false });
      pole.position.set(Math.cos(a) * POLE_R, 0.105, Math.sin(a) * POLE_R);
      this.rotor.add(pole);
      const horse = buildCarouselHorse(HORSE_STYLES[i]);
      horse.position.set(Math.cos(a) * POLE_R, 0.075, Math.sin(a) * POLE_R);
      // 马头（+x）朝向转动方向：转盘绕 +y 转时，角度 a 处的切向为 (sin a, -cos a)
      horse.rotation.y = Math.PI / 2 - a;
      this.rotor.add(markDynamic(horse));
      this.horses.push(horse);
    }

    // 顶棚
    const roofY = 0.2;
    const cone = mesh(new THREE.ConeGeometry(0.15, 0.075, 48, 1, true), new THREE.MeshStandardMaterial({ map: canopyTexture(), roughness: 0.6, side: THREE.DoubleSide }));
    cone.position.y = roofY + 0.0375;
    this.rotor.add(cone);
    const under = mesh(new THREE.CircleGeometry(0.15, 48), ivory, { cast: false });
    under.rotation.x = Math.PI / 2;
    under.position.y = roofY;
    this.rotor.add(under);
    const valance = mesh(
      new THREE.CylinderGeometry(0.152, 0.152, 0.032, 48, 1, true),
      new THREE.MeshStandardMaterial({ map: valanceTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }),
      { cast: false },
    );
    valance.position.y = roofY - 0.016;
    this.rotor.add(valance);
    const finial = mesh(new THREE.SphereGeometry(0.012, 16, 12), M.gold);
    finial.position.y = roofY + 0.08;
    this.rotor.add(finial);
    const spike = mesh(new THREE.ConeGeometry(0.005, 0.03, 8), M.gold, { cast: false });
    spike.position.y = roofY + 0.1;
    this.rotor.add(spike);

    // 灯泡
    const n = 16;
    const pos = new Float32Array(n * 3);
    const idx = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.set([Math.cos(a) * 0.153, roofY - 0.002, Math.sin(a) * 0.153], i * 3);
      idx[i] = i;
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    bg.setAttribute('aIndex', new THREE.BufferAttribute(idx, 1));
    bg.computeBoundingSphere();
    const bulbs = new THREE.Points(
      bg,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uPointScale: shared.uPointScale, uChase: this.chase },
        vertexShader: BULB_VERT,
        fragmentShader: GLOW_POINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    bulbs.renderOrder = 3;
    this.rotor.add(bulbs);

    const hb = hitbox(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10), 0, 0.16, 0);
    this.group.add(hb);
    this.interactive = {
      id: 'carousel',
      hitboxes: [hb],
      shots: ['table'],
      hint: () => (this.playing ? '旋转木马 · 让它停下' : '旋转木马 · 听听八音盒'),
      onClick: () => {
        if (!this.playing) audio.play('crank');
        audio.toggleMusicBox();
        // 音乐音量是 0（八音盒不会响）：木马照样转一小会儿再停，给点反馈
        if (!audio.status.musicBox && !this.playing) {
          this.targetSpeed = 0.85;
          animator.boostFor(1500);
          window.setTimeout(() => (this.targetSpeed = 0), 2500);
        }
      },
    };
    // 木马转不转只看八音盒响不响（放完 / 被留声机顶掉 / 再点一下，都会从这里停下）
    // 让路 / 闲置时八音盒没声音：木马慢慢停下，声音回来再转起来
    audio.onMusic((s) => {
      const spin = s.musicBox && !s.hushed;
      if (s.musicBox === this.playing && (spin ? 0.85 : 0) === this.targetSpeed) return;
      this.playing = s.musicBox;
      this.targetSpeed = spin ? 0.85 : 0;
      animator.boostFor(1500);
    });
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 1.2);
    this.speed += (this.targetSpeed - this.speed) * k;
    if (this.speed < 1e-3 && this.targetSpeed === 0) {
      this.speed = 0;
      this.chase.value += (0 - this.chase.value) * k;
      return;
    }
    this.rotor.rotation.y += this.speed * dt;
    const norm = this.speed / 0.85;
    this.chase.value = norm;
    for (let i = 0; i < this.horses.length; i++) {
      this.horses[i].position.y = 0.075 + Math.sin(this.rotor.rotation.y * 3 + i * Math.PI * 0.5) * 0.014 * norm;
    }
  }
}
