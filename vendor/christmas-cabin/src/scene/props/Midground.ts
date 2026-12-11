/**
 * 中景软装：把圣诞树、睡猫、茶几之间的空档填得有“烟火气”，又不抢主体。
 *   - 右侧：墨绿丝绒雕花扶手椅（Poly Haven「ArmChair_01」，CC0，布面重新上色）
 *   - 壁炉右侧：柳条柴火筐（Poly Haven「wicker_basket_01」，CC0）+ 几段带树皮的木柴 + 松果
 *   - 炉台：右边三支高低错落的蜡烛，左边一小堆松果和松枝
 *   - 树与茶几之间：一个粗针织矮凳
 *   （原来矮凳旁还有一罐暖光小灯串：全景里看不出玻璃罐，只剩一串悬空的光点，像画面脏了，已去掉）
 * 全部静态（启动时并入静态合批）；不加新的实时光源，暖光靠自发光 + bloom。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIREPLACE, MIDGROUND } from '../../config/layout';
import { knitTextures } from '../../textures/plush';
import { buildModel } from '../../models/polyhaven';
import armchairData from '../../models/data/ArmChair_01';
import basketData from '../../models/data/wicker_basket_01';
import { barkTextures } from '../../textures/procedural';
import { Rng } from '../../utils/random';
import { candleFlame } from '../Candle';
import { createSprigs, type SprigPlacement } from '../Foliage';
import { mesh } from '../helpers';
import { materials } from '../materials';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildMidground(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'midground';
  g.add(buildArmchair());
  g.add(buildLogBasket());
  g.add(buildHearthDecor());
  g.add(buildPouf());
  return g;
}

/* ------------------------------------------------------------------ */
/* 松果：鳞片沿斐波那契螺旋排布（一个几何，多处实例化）                    */
/* ------------------------------------------------------------------ */

let coneGeo: THREE.BufferGeometry | null = null;
function pineConeGeometry(): THREE.BufferGeometry {
  if (coneGeo) return coneGeo;
  const scales: THREE.BufferGeometry[] = [];
  const N = 70;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1); // 0 = 底部，1 = 顶尖
    const y = -0.5 + t;
    const r = 0.36 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) + 0.04;
    const a = i * golden;
    const s = new THREE.SphereGeometry(1, 5, 3);
    s.scale(0.16 * (1 - t * 0.5), 0.05, 0.13 * (1 - t * 0.5));
    // 鳞片向外向下翘
    s.rotateX(0.6);
    s.translate(0, 0, r * 0.75);
    s.rotateY(a);
    s.translate(0, y, 0);
    scales.push(s);
  }
  const core = new THREE.SphereGeometry(1, 10, 8);
  core.scale(0.26, 0.5, 0.26);
  scales.push(core);
  coneGeo = mergeGeometries(scales)!;
  return coneGeo;
}

/** 一组松果（InstancedMesh：一个绘制调用） */
export function pineCones(list: { p: THREE.Vector3; size: number; rot: THREE.Euler }[]): THREE.InstancedMesh {
  const mat = new THREE.MeshStandardMaterial({ color: '#6a4224', roughness: 0.85 });
  const im = new THREE.InstancedMesh(pineConeGeometry(), mat, list.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  list.forEach(({ p, size, rot }, i) => {
    q.setFromEuler(rot);
    m.compose(p, q, new THREE.Vector3(size * 0.75, size, size * 0.75));
    im.setMatrixAt(i, m);
  });
  im.castShadow = true;
  return im;
}

/* ------------------------------------------------------------------ */
/* 扶手椅                                                               */
/* ------------------------------------------------------------------ */

function buildArmchair(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'armchair';
  // Poly Haven「ArmChair_01」（CC0）：维多利亚雕花木框扶手椅。原贴图是灰色布面，这里按亮度把布面染成墨绿丝绒、木框调成暖胡桃色
  const chair = buildModel(armchairData, {
    materials: {
      Armchair_01: {
        fallback: '#2e3a2e',
        customize: (mat) => {
          const prev = mat.onBeforeCompile;
          mat.onBeforeCompile = (shader, r) => {
            prev.call(mat, shader, r);
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              {
                // 布面是浅灰（线性亮度约 0.3+），木框是深褐（约 0.05）：按亮度分开
                vec3 c = diffuseColor.rgb;
                float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
                float fabric = smoothstep(0.12, 0.22, l);
                vec3 velvet = vec3(0.05, 0.1, 0.064) * (l / 0.32);
                vec3 wood = c * vec3(1.12, 0.9, 0.7);
                diffuseColor.rgb = mix(wood, velvet, fabric);
              }`,
            );
          };
          const key = mat.customProgramCacheKey();
          mat.customProgramCacheKey = () => `${key}|velvet-chair`;
        },
      },
    },
  });
  g.add(chair);
  g.position.set(MIDGROUND.armchair.x, 0, MIDGROUND.armchair.z);
  g.rotation.y = MIDGROUND.armchair.rotY;
  return g;
}

/* ------------------------------------------------------------------ */
/* 柳条柴火筐                                                           */
/* ------------------------------------------------------------------ */

function buildLogBasket(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'log-basket';
  // Poly Haven「wicker_basket_01」（CC0）：真实编织的长圆柳条筐，放大 1.3 倍（约 50 × 38 × 15 cm），木柴横搭在上面
  const basket = buildModel(basketData, { materials: { wicker_basket_01: { fallback: '#7a5a34' } } });
  basket.scale.setScalar(1.3);
  g.add(basket);
  // 木柴：带树皮的侧面 + 年轮端面
  const bark = barkTextures();
  const barkMat = new THREE.MeshStandardMaterial({ map: bark.map, roughness: 0.95 });
  const endMat = new THREE.MeshStandardMaterial({ map: bark.endGrain, roughness: 0.9 });
  const rng = new Rng(2412);
  // 木柴大多横躺着堆在筐里（从镜头看是侧面的树皮，两头露出年轮），表面凹凸不平，粗细长短各不相同
  // [x, y, z, 半径, 长度, 绕竖轴转角, 倾斜]
  const logs: [number, number, number, number, number, number, number][] = [
    [0.0, 0.22, -0.06, 0.046, 0.44, 0.15, 0.06],
    [-0.02, 0.22, 0.05, 0.042, 0.42, -0.2, -0.04],
    [0.03, 0.29, 0.0, 0.044, 0.46, 0.05, 0.1],
    [-0.05, 0.3, -0.08, 0.036, 0.4, 0.5, 0.18],
    [0.06, 0.31, 0.08, 0.038, 0.38, -0.45, -0.14],
    [-0.04, 0.36, 0.03, 0.034, 0.36, 0.3, 0.26],
    [0.05, 0.37, -0.04, 0.03, 0.34, -0.1, -0.2],
  ];
  for (const [x, y, z, r, len, rotY, tilt] of logs) {
    const geo = new THREE.CylinderGeometry(r, r * 1.06, len, 18, 8);
    const lp = geo.getAttribute('position') as THREE.BufferAttribute;
    const seed = rng.range(0, 10);
    for (let i = 0; i < lp.count; i++) {
      const px = lp.getX(i);
      const pz = lp.getZ(i);
      const py = lp.getY(i);
      const ang = Math.atan2(pz, px);
      // 树皮的起伏：沿圆周的棱 + 沿长度的鼓包，两端截面也跟着变形（不再是正圆管）
      const k = 1 + 0.07 * Math.sin(ang * 5 + seed) + 0.04 * Math.sin(ang * 11 + seed * 2) + 0.05 * Math.sin((py / len) * 7 + seed);
      lp.setX(i, px * k);
      lp.setZ(i, pz * k);
    }
    geo.computeVertexNormals();
    const log = mesh(geo, [barkMat, endMat, endMat]);
    log.position.set(x, y - 0.075, z);
    log.rotation.set(0, rotY, Math.PI / 2 + tilt);
    g.add(log);
  }
  g.add(
    pineCones([
      { p: V(0.09, 0.33, 0.1), size: 0.07, rot: new THREE.Euler(1.2, 0.3, 0.2) },
      { p: V(-0.08, 0.34, 0.09), size: 0.06, rot: new THREE.Euler(1.4, -0.6, 0.1) },
    ]),
  );
  g.position.set(MIDGROUND.logBasket.x, 0, MIDGROUND.logBasket.z);
  g.rotation.y = -0.3;
  return g;
}

/* ------------------------------------------------------------------ */
/* 炉台：蜡烛组 + 松果松枝                                              */
/* ------------------------------------------------------------------ */

function buildHearthDecor(): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.name = 'hearth-decor';
  const y0 = FIREPLACE.hearthHeight;
  const { x: cx, z: cz } = MIDGROUND.hearthCandles;
  const tray = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 32), M.brass);
  tray.position.set(cx, y0 + 0.006, cz);
  g.add(tray);
  const candles: [number, number, number, number][] = [
    [-0.06, -0.02, 0.24, 0.036],
    [0.05, -0.04, 0.17, 0.034],
    [0.0, 0.06, 0.12, 0.032],
  ];
  candles.forEach(([dx, dz, h, r], i) => {
    const c = mesh(new THREE.CylinderGeometry(r, r * 1.02, h, 24), M.wax);
    c.position.set(cx + dx, y0 + 0.012 + h / 2, cz + dz);
    g.add(c);
    // 融化的蜡口：顶部微凹的一圈
    const lip = mesh(new THREE.TorusGeometry(r * 0.88, r * 0.14, 6, 24), M.wax, { cast: false });
    lip.rotation.x = Math.PI / 2;
    lip.position.set(cx + dx, y0 + 0.012 + h - 0.002, cz + dz);
    g.add(lip);
    const flame = candleFlame(0.03, 0.07, 3.1 + i * 1.7);
    flame.position.set(cx + dx, y0 + 0.012 + h + 0.03, cz + dz);
    g.add(flame);
  });
  // 左侧：松果 + 几枝松枝
  const { x: px, z: pz } = MIDGROUND.hearthCones;
  g.add(
    pineCones([
      { p: V(px, y0 + 0.03, pz), size: 0.075, rot: new THREE.Euler(Math.PI / 2, 0.4, 0) },
      { p: V(px + 0.08, y0 + 0.03, pz + 0.04), size: 0.065, rot: new THREE.Euler(Math.PI / 2, -0.8, 0) },
      { p: V(px + 0.03, y0 + 0.07, pz - 0.03), size: 0.06, rot: new THREE.Euler(1.2, 1.4, 0.3) },
      { p: V(px - 0.07, y0 + 0.028, pz + 0.05), size: 0.055, rot: new THREE.Euler(Math.PI / 2, 2.2, 0) },
    ]),
  );
  const sprigs: SprigPlacement[] = [];
  const rng = new Rng(77);
  for (let i = 0; i < 7; i++) {
    const a = rng.range(-0.6, 0.6) + (i % 2 ? Math.PI : 0);
    sprigs.push({
      base: V(px + 0.02, y0 + 0.01, pz),
      dir: V(Math.cos(a), 0.08, Math.sin(a) * 0.6 + 0.3).normalize(),
      up: V(0, 1, 0),
      length: rng.range(0.16, 0.24),
      width: rng.range(0.06, 0.08),
      tint: rng.range(0.85, 1.05),
      twist: rng.range(-0.3, 0.3),
    });
  }
  g.add(createSprigs(sprigs));
  return g;
}

/* ------------------------------------------------------------------ */
/* 粗针织矮凳                                                           */
/* ------------------------------------------------------------------ */

function buildPouf(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'pouf';
  const knit = knitTextures('#cdbfa4', '#cdbfa4', 'pouf');
  const map = knit.map.clone();
  const bump = knit.bump.clone();
  for (const t of [map, bump]) {
    // 粗针：每圈只重复 2 次（单个针脚放大 16 倍），沿高度 0.5 次
    t.repeat.set(2, 0.45);
    t.needsUpdate = true;
  }
  const poufMat = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 3, roughness: 0.95, sheen: 0.7, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff4e0') });
  const pouf = mesh(
    new THREE.LatheGeometry(
      [
        [0, 0.0],
        [0.17, 0.0],
        [0.215, 0.03],
        [0.235, 0.11],
        [0.23, 0.2],
        [0.2, 0.26],
        [0.12, 0.285],
        [0, 0.29],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      48,
    ),
    poufMat,
  );
  pouf.position.set(MIDGROUND.pouf.x, 0, MIDGROUND.pouf.z);
  g.add(pouf);

  return g;
}
