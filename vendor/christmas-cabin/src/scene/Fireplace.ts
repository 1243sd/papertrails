/**
 * 砖砌壁炉：烟囱凸墙、木质壁柱/檐壁/壁炉架、砖面拱形炉口、烟熏炉膛、石板炉台、
 * 壁炉架上的花环（松枝 + 彩灯 + 小球）、四只圣诞袜、两支烛台。
 */
import * as THREE from 'three';
import { day } from '../app/daylight';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { animator, ease } from '../app/Animator';
import { settings } from '../app/settings';
import { audio } from '../audio/AudioEngine';
import { FIREPLACE, MANTEL_Z, ROOM } from '../config/layout';
import { particles } from '../effects/Particles';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { knitTextures } from '../textures/plush';
import { brickTexture } from '../textures/procedural';
import { Rng } from '../utils/random';
import { candlestick } from './Candle';
import { Fire } from './Fire';
import { createFairyLights, createSprigs, type SprigPlacement } from './Foliage';
import { addFur } from './fur';
import { addGlow, boxAt, createGlowUniforms, fireboxMaterial, mesh, worldUV, type GlowUniforms } from './helpers';
import { materials } from './materials';
import { markDynamic } from './mergeStatic';

export class Fireplace {
  readonly group = new THREE.Group();
  readonly fire: Fire;
  readonly mantelLight: THREE.PointLight;
  readonly interactives: Interactive[] = [];
  private readonly faceGlow: GlowUniforms;

  constructor() {
    this.group.name = 'fireplace';
    const M = materials();
    const F = FIREPLACE;
    const fx = F.x;
    const bf = F.breastFront;
    const bz = ROOM.backZ;
    const bd = bf - bz;

    const glow = createGlowUniforms(new THREE.Vector3(fx, 0.25, F.brickFront - 0.12), '#ff7a30', new THREE.Vector3(0.6, 0.5, 0.55));
    // 砖面/壁柱的火光反射：范围更宽、强度更弱（炉火点光在炉膛内，照不到这些朝外的面）
    this.faceGlow = createGlowUniforms(new THREE.Vector3(fx, 0.4, F.brickFront + 0.05), '#ff8a40', new THREE.Vector3(1.0, 0.75, 0.45));
    addGlow(M.surroundWood, this.faceGlow);

    // —— 烟囱凸墙 ——
    const upperH = ROOM.height - 1.2;
    this.group.add(boxAt(F.breastHalfWidth * 2, upperH, bd, M.wallpaper, fx, 1.2 + upperH / 2, bz + bd / 2, { cast: false }));
    const lw = F.breastHalfWidth - 0.5;
    for (const s of [-1, 1]) {
      this.group.add(boxAt(lw, 1.2, bd, M.wainscot, fx + s * (0.5 + lw / 2), 0.6, bz + bd / 2));
    }
    this.group.add(boxAt(1.0, 1.2 - 0.88, bd, M.wainscot, fx, 0.88 + (1.2 - 0.88) / 2, bz + bd / 2));
    // 凸墙顶角线：和后墙顶角线同样的三层（高度 / 出挑一致），正面一段 + 左右两侧各一段转角回到后墙，
    // 这样后墙的顶角线在凸墙两侧是「拐过来」接上的，不会在凸墙边上突然断掉
    const crownLayers = [
      { h: 0.12, d: 0.08, y: ROOM.height - 0.06 },
      { h: 0.05, d: 0.14, y: ROOM.height - 0.145 },
      { h: 0.03, d: 0.05, y: ROOM.height - 0.185 },
    ];
    const bw = F.breastHalfWidth;
    for (const { h, d, y } of crownLayers) {
      this.group.add(boxAt(bw * 2 + d * 2, h, d, M.wainscot, fx, y, bf + d / 2, { cast: false }));
      for (const s of [-1, 1]) this.group.add(boxAt(d, h, bd, M.wainscot, fx + s * (bw + d / 2), y, bz + bd / 2, { cast: false }));
    }

    // —— 石板炉台（延伸进炉膛作为炉床） ——
    const hearthDepth = F.hearthFront - (F.fireboxBackZ + 0.01);
    const hearthMat = M.slate.clone();
    addGlow(hearthMat, glow);
    const hearth = mesh(new RoundedBoxGeometry(F.hearthHalfWidth * 2, F.hearthHeight, hearthDepth, 2, 0.01), hearthMat, { cast: false });
    hearth.position.set(fx, F.hearthHeight / 2, F.hearthFront - hearthDepth / 2);
    this.group.add(hearth);

    // —— 砖面（带弓形拱炉口，挤出厚度形成炉口侧壁） ——
    const brick = brickTexture(false);
    brick.map.repeat.set(1 / 0.9, 1 / 0.9);
    brick.bump.repeat.copy(brick.map.repeat);
    const brickMat = new THREE.MeshStandardMaterial({ map: brick.map, bumpMap: brick.bump, bumpScale: 2.5, roughness: 0.92 });
    addGlow(brickMat, this.faceGlow);
    const face = new THREE.Shape();
    const y0 = F.hearthHeight;
    face.moveTo(fx - F.pilasterInner, y0);
    face.lineTo(fx + F.pilasterInner, y0);
    face.lineTo(fx + F.pilasterInner, F.pilasterHeight);
    face.lineTo(fx - F.pilasterInner, F.pilasterHeight);
    face.lineTo(fx - F.pilasterInner, y0);
    const c = F.openingHalfWidth;
    const h = F.openingArchRise;
    const R = (c * c + h * h) / (2 * h);
    const cy = F.openingHeight + h - R;
    const aL = Math.atan2(F.openingHeight - cy, -c);
    const aR = Math.atan2(F.openingHeight - cy, c);
    const hole = new THREE.Path();
    hole.moveTo(fx - c, y0);
    hole.lineTo(fx - c, F.openingHeight);
    hole.absarc(fx, cy, R, aL, aR, true);
    hole.lineTo(fx + c, y0);
    hole.lineTo(fx - c, y0);
    face.holes.push(hole);
    const faceGeo = new THREE.ExtrudeGeometry(face, { depth: F.brickFront - bf, bevelEnabled: false, curveSegments: 24 });
    const faceMesh = mesh(faceGeo, brickMat);
    faceMesh.position.z = bf;
    this.group.add(faceMesh);
    // 拱顶楔形砖一圈（深色）
    const archRing = new THREE.Shape();
    archRing.absarc(fx, cy, R + 0.075, aR, aL, false);
    archRing.absarc(fx, cy, R, aL, aR, true);
    const ringGeo = new THREE.ExtrudeGeometry(archRing, { depth: 0.012, bevelEnabled: false, curveSegments: 24 });
    const ringMat = new THREE.MeshStandardMaterial({ map: brick.map, bumpMap: brick.bump, bumpScale: 2.5, roughness: 0.92, color: '#b08070' });
    addGlow(ringMat, this.faceGlow);
    const ring = mesh(ringGeo, ringMat, { cast: false });
    ring.position.z = F.brickFront;
    this.group.add(ring);

    // —— 炉膛（烟熏砖，喇叭口） ——
    const soot = brickTexture(true);
    soot.map.repeat.set(1 / 0.9, 1 / 0.9);
    soot.bump.repeat.copy(soot.map.repeat);
    const sootMat = fireboxMaterial(soot.map, glow);
    const topY = F.openingHeight + h + 0.03;
    const fbZ = F.fireboxBackZ;
    const fw = F.fireboxBackHalfWidth;
    const quad = (a: THREE.Vector3, b: THREE.Vector3, cc: THREE.Vector3, d: THREE.Vector3) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b, cc, a, cc, d]);
      g.computeVertexNormals();
      worldUV(g, 'x');
      return mesh(g, sootMat, { cast: false });
    };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(fx + x, y, z);
    this.group.add(quad(V(-fw, y0, fbZ), V(fw, y0, fbZ), V(fw, topY, fbZ), V(-fw, topY, fbZ)));
    this.group.add(quad(V(-c, y0, bf), V(-fw, y0, fbZ), V(-fw, topY, fbZ), V(-c, topY, bf)));
    this.group.add(quad(V(fw, y0, fbZ), V(c, y0, bf), V(c, topY, bf), V(fw, topY, fbZ)));
    this.group.add(quad(V(-c, topY, bf), V(-fw, topY, fbZ), V(fw, topY, fbZ), V(c, topY, bf)));
    const ashMat = fireboxMaterial(soot.map, glow);
    ashMat.color.set('#9a8f88');
    const ash = quad(V(-c, y0 + 0.002, bf), V(c, y0 + 0.002, bf), V(fw, y0 + 0.002, fbZ), V(-fw, y0 + 0.002, fbZ));
    ash.material = ashMat;
    this.group.add(ash);

    // —— 木质壁柱 / 檐壁 / 壁炉架 ——
    const W = M.surroundWood;
    const pd = F.pilasterFront - bf;
    const pw = F.pilasterOuter - F.pilasterInner;
    for (const s of [-1, 1]) {
      const px = fx + s * (F.pilasterInner + pw / 2);
      this.group.add(boxAt(pw, F.pilasterHeight, pd, W, px, F.pilasterHeight / 2, bf + pd / 2, { grain: 'y' }));
      this.group.add(boxAt(pw + 0.05, 0.16, pd + 0.03, W, px, 0.08, bf + (pd + 0.03) / 2, { grain: 'x' }));
      this.group.add(boxAt(pw + 0.05, 0.05, pd + 0.03, W, px, F.pilasterHeight - 0.025, bf + (pd + 0.03) / 2, { grain: 'x' }));
      // 凹槽装饰
      for (const dx of [-0.06, 0, 0.06]) {
        this.group.add(boxAt(0.014, F.pilasterHeight - 0.36, 0.006, M.walnut, px + dx, F.pilasterHeight / 2 + 0.02, F.pilasterFront + 0.001, { cast: false }));
      }
    }
    const friezeH = F.friezeTop - F.pilasterHeight;
    this.group.add(boxAt(F.pilasterOuter * 2 + 0.04, friezeH, pd - 0.02, W, fx, F.pilasterHeight + friezeH / 2, bf + (pd - 0.02) / 2, { grain: 'x' }));
    const plaque = mesh(new RoundedBoxGeometry(0.56, 0.12, 0.024, 2, 0.006), W);
    worldUV(plaque.geometry, 'x');
    plaque.position.set(fx, F.pilasterHeight + friezeH / 2, F.pilasterFront - 0.01);
    this.group.add(plaque);
    for (const s of [-1, 1]) {
      const blk = mesh(new RoundedBoxGeometry(pw + 0.04, friezeH - 0.05, 0.03, 2, 0.006), W);
      worldUV(blk.geometry, 'y');
      blk.position.set(fx + s * (F.pilasterInner + pw / 2), F.pilasterHeight + friezeH / 2, F.pilasterFront - 0.005);
      this.group.add(blk);
    }
    // 台面下线脚 + 台面
    this.group.add(boxAt(F.shelfHalfWidth * 2 - 0.08, 0.035, F.shelfFront - bf - 0.06, W, fx, F.friezeTop - 0.0175, bf + (F.shelfFront - bf - 0.06) / 2, { grain: 'x' }));
    const shelfGeo = worldUV(new RoundedBoxGeometry(F.shelfHalfWidth * 2, F.shelfTop - F.friezeTop, F.shelfFront - bf, 3, 0.012), 'x');
    const shelf = mesh(shelfGeo, M.walnutGloss);
    shelf.position.set(fx, (F.shelfTop + F.friezeTop) / 2, (F.shelfFront + bf) / 2);
    this.group.add(shelf);

    // —— 炉火 ——
    this.fire = new Fire(glow);
    this.group.add(this.fire.group);

    // —— 壁炉架装饰 ——
    this.buildGarland();
    this.buildStockings();
    for (const s of [-1, 1]) {
      const { group } = candlestick(s > 0 ? 3.1 : 7.7, 0.2);
      group.position.set(fx + s * 0.98, F.shelfTop, MANTEL_Z - 0.02);
      this.group.add(group);
    }
    this.mantelLight = new THREE.PointLight('#ffa64d', 1.8, 4.5, 2);
    this.mantelLight.position.set(fx, F.shelfTop + 0.35, F.shelfFront + 0.75);
    this.group.add(this.mantelLight);

    // —— 点炉口：添把柴（火力 0.35 → 0.7 → 1.0 循环），火星迸出 ——
    const fireBox = hitbox(new THREE.BoxGeometry(F.openingHalfWidth * 2, F.openingHeight + 0.05, 0.3), fx, F.hearthHeight + F.openingHeight / 2, F.brickFront - 0.05);
    this.group.add(fireBox);
    const LEVELS = [0.35, 0.7, 1.0];
    const sparkFrom = new THREE.Vector3(fx, 0.42, F.brickFront + 0.04);
    this.interactives.push({
      id: 'fire',
      hitboxes: [fireBox],
      shots: ['overview'],
      hint: () => (settings.get('fireLevel') >= 0.95 ? '壁炉 · 让火小一点' : '壁炉 · 添把柴'),
      onClick: () => {
        const cur = settings.get('fireLevel');
        settings.set('fireLevel', LEVELS.find((l) => l > cur + 0.05) ?? LEVELS[0]);
        audio.play('whoosh');
        particles().burst(sparkFrom, { count: 26, mix: [0, 1, 0], dir: new THREE.Vector3(0, 1, 0.55), spread: 0.55, speed: [0.5, 1.3], jitter: 0.12 });
      },
    });
  }

  private buildGarland(): void {
    const F = FIREPLACE;
    const fx = F.x;
    const rng = new Rng(9090);
    const zf = F.shelfFront - 0.02;
    // 三段垂花 + 两端垂下
    const pathPts: THREE.Vector3[] = [];
    const half = F.shelfHalfWidth - 0.04;
    const swags = 3;
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      const x = -half + u * half * 2;
      const local = (u * swags) % 1;
      const sag = Math.sin(local * Math.PI) * 0.13;
      pathPts.push(new THREE.Vector3(fx + x, F.shelfTop - 0.015 - sag, zf));
    }
    for (const s of [-1, 1]) {
      for (let i = 1; i <= 26; i++) {
        const t = i / 26;
        pathPts.push(new THREE.Vector3(fx + s * (half + 0.03 + Math.sin(t * 2.2) * 0.02), F.shelfTop - 0.015 - t * 0.5, zf - 0.01));
      }
    }
    const sprigs: SprigPlacement[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of pathPts) {
      for (let k = 0; k < 2; k++) {
        const dir = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.6, 0.5), rng.range(0.2, 1.1)).normalize();
        sprigs.push({
          base: p.clone().add(new THREE.Vector3(rng.range(-0.02, 0.02), rng.range(-0.02, 0.02), rng.range(-0.03, 0.01))),
          dir,
          up,
          length: rng.range(0.11, 0.19),
          width: rng.range(0.08, 0.12),
          tint: rng.range(0.55, 0.85),
          twist: rng.range(-1.2, 1.2),
        });
      }
    }
    // 台面上沿也铺一些，遮住花环“挂”的感觉
    for (let i = 0; i < 70; i++) {
      const x = rng.range(-half, half);
      sprigs.push({
        base: new THREE.Vector3(fx + x, F.shelfTop + 0.01, zf - rng.range(0.0, 0.08)),
        dir: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.1, 0.3), rng.range(0.1, 0.8)).normalize(),
        up,
        length: rng.range(0.12, 0.18),
        width: rng.range(0.08, 0.12),
        tint: rng.range(0.5, 0.8),
        twist: rng.range(-1, 1),
      });
    }
    this.group.add(createSprigs(sprigs, '#e4eedc'));

    const lights: THREE.Vector3[] = [];
    for (let i = 0; i < 70; i++) {
      const p = pathPts[rng.int(0, pathPts.length - 1)];
      lights.push(p.clone().add(new THREE.Vector3(rng.range(-0.04, 0.04), rng.range(-0.03, 0.03), rng.range(0.02, 0.07))));
    }
    this.group.add(createFairyLights(lights, () => rng.float()));

    // 小装饰球
    const ballGeo = new THREE.SphereGeometry(1, 16, 12);
    const ballMat = new THREE.MeshStandardMaterial({ metalness: 0.75, roughness: 0.25 });
    const balls = new THREE.InstancedMesh(ballGeo, ballMat, 22);
    const colors = ['#7a1018', '#c09040', '#7a1018', '#d8c49a'].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 22; i++) {
      const p = pathPts[Math.floor((i / 22) * 120) + rng.int(0, 4)];
      const r = rng.range(0.022, 0.032);
      m4.makeScale(r, r, r).setPosition(p.x, p.y - 0.02, p.z + 0.06);
      balls.setMatrixAt(i, m4);
      balls.setColorAt(i, colors[i % colors.length]);
    }
    balls.castShadow = true;
    this.group.add(balls);
  }

  /**
   * 圣诞袜：针织袜筒沿“袜腿 → 脚跟转弯 → 脚掌”的路径扫掠，截面饱满（里面塞了礼物，靠上部分更鼓），
   * 脚踝处有几道自然的堆褶；袜口是一圈蓬松的白色毛绒翻边（壳层绒毛），背后一个挂环。
   */
  private buildStockings(): void {
    const M = materials();
    const F = FIREPLACE;
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.004, -0.12, 0),
      new THREE.Vector3(0.0, -0.23, 0),
      new THREE.Vector3(-0.03, -0.3, 0),
      new THREE.Vector3(-0.09, -0.335, 0),
      new THREE.Vector3(-0.15, -0.336, 0),
    ]);
    const B = new THREE.Vector3(0, 0, 1);
    const T = new THREE.Vector3();
    const N = new THREE.Vector3();
    const P = new THREE.Vector3();
    const bodyGeo = new ParametricGeometry(
      (u, v, target) => {
        // u 绕截面一圈，v 从袜口（v=1）到脚尖（v=0）
        const s = 1 - v;
        path.getPointAt(s, P);
        path.getTangentAt(s, T);
        N.crossVectors(B, T).normalize();
        // 反向绕一圈：保证 ∂u × ∂v 朝外（法线朝外）
        const phi = -u * Math.PI * 2;
        // 半宽（贴墙平面内）与半厚（朝镜头）：袜筒上部被礼物撑得更鼓，脚掌略宽
        let a = 0.062 + 0.008 * Math.sin(Math.PI * Math.min(1, s * 1.6)) + 0.006 * THREE.MathUtils.smoothstep(s, 0.7, 0.85);
        let b = 0.036 + 0.016 * Math.exp(-(((s - 0.22) / 0.16) ** 2)) + 0.01 * THREE.MathUtils.smoothstep(s, 0.72, 0.88);
        // 脚踝堆褶：几道沿袜筒的横向起伏
        const fold = Math.exp(-(((s - 0.55) / 0.12) ** 2));
        a *= 1 + 0.035 * fold * Math.sin(s * 70);
        b *= 1 + 0.06 * fold * Math.sin(s * 70 + 0.6);
        // 脚尖收圆
        const toe = s > 0.9 ? Math.sqrt(Math.max(0, 1 - ((s - 0.9) / 0.1) ** 2)) : 1;
        a *= toe;
        b *= toe;
        target.copy(P).addScaledVector(N, a * Math.cos(phi)).addScaledVector(B, b * Math.sin(phi));
      },
      32,
      64,
    );
    // 袜口：椭圆截面的蓬松翻边（略大于袜筒口）
    const cuffGeo = new THREE.TorusGeometry(0.05, 0.03, 12, 40);
    cuffGeo.rotateX(Math.PI / 2);
    cuffGeo.scale(1.38, 1.25, 0.88);
    cuffGeo.translate(0.002, -0.006, 0);
    const loopGeo = new THREE.TorusGeometry(0.016, 0.0045, 8, 20);
    const variants: [string, string][] = [
      ['#8a171e', '#efe6d6'],
      ['#1d4a2e', '#8a171e'],
      ['#8a171e', '#1d4a2e'],
      ['#cbbd9f', '#8a171e'],
    ];
    const cuffMat = new THREE.MeshPhysicalMaterial({ color: '#efe9de', roughness: 1, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff') });
    const xs = [-0.72, -0.25, 0.22, 0.68];
    const mouth = new THREE.Vector3();
    xs.forEach((x, i) => {
      const g = new THREE.Group();
      const [base, accent] = variants[i];
      const knit = knitTextures(base, accent, `stocking-${i}`);
      const knitMat = new THREE.MeshPhysicalMaterial({ map: knit.map, bumpMap: knit.bump, bumpScale: 1.4, roughness: 0.95, sheen: 0.25, sheenRoughness: 0.7, sheenColor: new THREE.Color('#b07868') });
      const body = mesh(bodyGeo, knitMat);
      g.add(body);
      const cuff = mesh(cuffGeo, cuffMat);
      g.add(cuff);
      addFur(cuff, { length: 0.008, density: [260, 70], layers: 10, gravity: 0.002, rootShade: 0.35 });
      const loop = mesh(loopGeo, M.velvetGreen, { cast: false });
      loop.position.set(0.055, 0.035, -0.01);
      g.add(loop);
      g.position.set(F.x + x, F.friezeTop - 0.055, F.shelfFront - 0.07);
      const baseRot = (i % 2 ? 1 : -1) * 0.03;
      g.rotation.z = baseRot;
      g.rotation.y = (i % 2 ? -1 : 1) * 0.06;
      this.group.add(markDynamic(g));
      // —— 点袜子：袜子荡一下，袜口喷出彩带与星光 ——
      const hb = hitbox(new THREE.BoxGeometry(0.24, 0.4, 0.12), -0.03, -0.17, 0);
      g.add(hb);
      let swinging = false;
      this.interactives.push({
        id: `stocking-${i}`,
        hitboxes: [hb],
        shots: ['overview'],
        hint: () => '圣诞袜 · 里面有惊喜',
        onClick: () => {
          audio.play('pop');
          g.localToWorld(mouth.set(0.005, 0.0, 0.05));
          particles().burst(mouth, { count: 110, mix: [0.78, 0.22, 0], dir: new THREE.Vector3(0, 0.85, 0.55), spread: 0.55, speed: [1.1, 2.1], jitter: 0.05 });
          if (swinging) return;
          swinging = true;
          animator.tween({
            duration: 1.6,
            ease: ease.linear,
            onUpdate: (_k, t) => (g.rotation.z = baseRot + Math.sin(t * Math.PI * 5) * 0.22 * Math.exp(-t * 3)),
            onComplete: () => {
              g.rotation.z = baseRot;
              swinging = false;
            },
          });
        },
      });
    });
  }

  update(t: number, dt: number): void {
    this.fire.update(t, dt);
    this.faceGlow.uGlowStrength.value = this.fire.glow.uGlowStrength.value * 0.55;
    this.mantelLight.intensity = 1.8 * (0.94 + 0.06 * Math.sin(t * 9.1) * Math.sin(t * 3.3)) * (0.35 + 0.65 * day.candles);
  }
}
