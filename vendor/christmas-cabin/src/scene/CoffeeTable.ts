/**
 * 前景茶几：胡桃木圆角台面 + 旋木腿 + 下层隔板。
 * 台面中央铺一条米金色织物桌旗（两端垂下、带流苏），把深色木台面和摆件层次拉开。
 * 摆件：立体情书绘本、八音盒旋转木马、胡桃夹子、惊吓盒、圣诞水晶球、可可杯、玻璃罐蜡烛、饼干盘。
 * 布局（从镜头看）：后排 旋转木马 · 可可杯 · 蜡烛 · 水晶球 · 胡桃夹子；前排 绘本 · 饼干盘 · 惊吓盒。
 * 水晶球在后排中右：全景里不被前排挡住，茶几特写里正好在画面中部，离蜡烛 0.23 m（烛光在玻璃上留一点暖高光）
 * 全景里整张茶几是一个碰撞区（点一下镜头推近）；推近后各摆件分别可点。
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE } from '../config/layout';
import { hitbox, type Interactive } from '../interaction/Interaction';
import { candleFlame } from './Candle';
import { mesh, worldUV } from './helpers';
import { materials } from './materials';
import { Carousel } from './props/Carousel';
import { JackInBox } from './props/JackInBox';
import { Nutcracker } from './props/Nutcracker';
import { PopupBook } from './props/PopupBook';
import { SnowGlobe } from './props/SnowGlobe';
import { BirthdayCake } from './props/BirthdayCake';
import { markDynamic } from './mergeStatic';
import { COOKIE_KINDS, COOKIE_UNIT, type CookieKind, type CookiePen, cookieAtlasTextures, cookieHole, cookieOutline, plateRimTextures, tableRunnerTextures } from '../textures/tableware';

/** 摆件在台面上的位置（台面局部坐标，x 沿桌长，z 指向镜头） */
export const TABLE_SPOTS = {
  book: new THREE.Vector3(-0.27, 0, 0.12),
  carousel: new THREE.Vector3(-0.47, 0, -0.19),
  /** 可可杯挪到旋转木马和蜡烛之间（原来的位置让给水晶球） */
  mug: new THREE.Vector3(-0.17, 0, -0.2),
  /** 蜡烛放在台面中部：离胡桃夹子 / 惊吓盒 / 旋转木马都 ≥ 0.45 m，近处高摆件不会被照得过曝 */
  candle: new THREE.Vector3(0.06, 0, -0.06),
  plate: new THREE.Vector3(0.2, 0, 0.15),
  globe: new THREE.Vector3(0.27, 0, -0.16),
  nutcracker: new THREE.Vector3(0.52, 0, -0.19),
  jackbox: new THREE.Vector3(0.52, 0, 0.17),
} as const;

export class CoffeeTable {
  readonly group = new THREE.Group();
  readonly book = new PopupBook();
  readonly carousel = new Carousel();
  readonly nutcracker = new Nutcracker();
  readonly jackbox = new JackInBox();
  readonly globe = new SnowGlobe(TABLE_SPOTS.candle.clone().sub(TABLE_SPOTS.globe));
  /** 生日当天替换饼干盘 */
  readonly cake = new BirthdayCake();
  private cookies!: THREE.Group;
  readonly zone: Interactive;
  private onZoom: (() => void) | null = null;

  constructor() {
    const g = this.group;
    g.name = 'coffee-table';
    const M = materials();
    const { width: W, depth: D, height: H } = TABLE;
    const topT = 0.05;

    const top = mesh(worldUV(new RoundedBoxGeometry(W, topT, D, 3, 0.016), 'x'), M.walnutGloss);
    top.position.y = H - topT / 2;
    g.add(top);
    const apron = mesh(worldUV(new THREE.BoxGeometry(W - 0.14, 0.08, D - 0.14), 'x'), M.walnut);
    apron.position.y = H - topT - 0.04;
    g.add(apron);
    const shelf = mesh(worldUV(new THREE.BoxGeometry(W - 0.16, 0.024, D - 0.16), 'x'), M.walnut);
    shelf.position.y = 0.11;
    g.add(shelf);

    const legProfile = [
      [0.0, 0.0],
      [0.022, 0.0],
      [0.03, 0.03],
      [0.02, 0.06],
      [0.028, 0.11],
      [0.018, 0.15],
      [0.024, 0.26],
      [0.03, 0.32],
      [0.026, 0.36],
      [0.034, 0.385],
      [0.034, H - topT],
      [0.0, H - topT],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const legGeo = worldUV(new THREE.LatheGeometry(legProfile, 16), 'y');
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = mesh(legGeo, M.walnut);
        leg.position.set(sx * (W / 2 - 0.08), 0, sz * (D / 2 - 0.08));
        g.add(leg);
      }
    }

    const at = (o: THREE.Object3D, p: THREE.Vector3, rotY = 0) => {
      o.position.set(p.x, H, p.z);
      o.rotation.y = rotY;
      g.add(o);
    };
    at(this.book.group, TABLE_SPOTS.book);
    at(this.carousel.group, TABLE_SPOTS.carousel, 0.3);
    at(this.nutcracker.group, TABLE_SPOTS.nutcracker, -0.35);
    // 彩绘正面迎着右侧暖光和茶几特写的镜头（背光放会整盒发黑）
    at(this.jackbox.group, TABLE_SPOTS.jackbox, 0.55);
    at(this.globe.group, TABLE_SPOTS.globe);
    at(this.buildMug(), TABLE_SPOTS.mug);
    at(this.buildCandleJar(), TABLE_SPOTS.candle);
    // 饼干盘：生日那天要藏起来换成蛋糕，所以不参与静态合批
    this.cookies = markDynamic(this.buildCookiePlate());
    at(this.cookies, TABLE_SPOTS.plate);
    at(this.cake.group, TABLE_SPOTS.plate);
    g.add(this.buildRunner(W, H));

    g.position.set(TABLE.x, 0, TABLE.z);
    g.rotation.y = -0.04;

    const zoneBox = hitbox(new THREE.BoxGeometry(W + 0.06, 0.8, D + 0.08), 0, 0.4, 0);
    g.add(zoneBox);
    this.zone = {
      id: 'table',
      hitboxes: [zoneBox],
      shots: ['overview'],
      hint: () => '茶几 · 走近看看',
      onClick: () => this.onZoom?.(),
    };
  }

  /** 由 App 接入导航：全景里点茶几 → 推近 */
  connect(onZoom: () => void): void {
    this.onZoom = onZoom;
  }

  get interactives(): Interactive[] {
    return [this.zone, this.carousel.interactive, this.nutcracker.interactive, this.jackbox.interactive, this.globe.interactive, this.cake.interactive, ...this.book.interactives];
  }

  /** 生日当天：饼干盘换成点着蜡烛的蛋糕 */
  setBirthday(on: boolean): void {
    if (on === this.cake.group.visible) return;
    this.cookies.visible = !on;
    this.cake.setVisible(on);
  }

  update(dt: number): void {
    this.carousel.update(dt);
    this.cake.update(dt);
  }

  private buildMug(): THREE.Group {
    const mug = new THREE.Group();
    const mugGeo = new THREE.LatheGeometry(
      [
        [0, 0],
        [0.038, 0],
        [0.042, 0.006],
        [0.044, 0.08],
        [0.046, 0.095],
        [0.04, 0.095],
        [0.038, 0.012],
        [0, 0.012],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      28,
    );
    const ceramic = new THREE.MeshStandardMaterial({ color: '#7a141a', roughness: 0.28 });
    mug.add(mesh(mugGeo, ceramic));
    const handle = mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 16, Math.PI * 1.2), ceramic);
    handle.position.set(0.046, 0.05, 0);
    handle.rotation.z = -Math.PI * 0.6;
    mug.add(handle);
    const cocoa = mesh(new THREE.CircleGeometry(0.039, 24), new THREE.MeshStandardMaterial({ color: '#3b1e10', roughness: 0.35 }), { cast: false });
    cocoa.rotation.x = -Math.PI / 2;
    cocoa.position.y = 0.082;
    mug.add(cocoa);
    const mm = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.9 });
    for (const [x, z, r] of [
      [0.01, 0.008, 0.3],
      [-0.012, -0.006, 1.1],
      [0.004, -0.016, 2.0],
    ]) {
      const m = mesh(new RoundedBoxGeometry(0.018, 0.014, 0.018, 2, 0.004), mm, { cast: false });
      m.position.set(x, 0.087, z);
      m.rotation.y = r;
      mug.add(m);
    }
    return mug;
  }

  private buildCandleJar(): THREE.Group {
    const M = materials();
    const jar = new THREE.Group();
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.1, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: '#d8c8a8', roughness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
    );
    glass.position.y = 0.05;
    glass.renderOrder = 3;
    jar.add(glass);
    const wax = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 20), M.wax);
    wax.position.y = 0.025;
    jar.add(wax);
    const flame = candleFlame(0.045, 0.09, 5.5);
    flame.position.y = 0.075;
    jar.add(flame);
    // 烛光照亮台面与摆件（茶几离炉火远且台面朝上，炉火几乎照不到）。抬高到 0.45 m：光斑铺满整个台面而不是一个小亮点
    const candleLight = new THREE.PointLight('#ffa050', 1.05, 2.4, 2);
    candleLight.position.y = 0.45;
    jar.add(candleLight);
    // 白天蜡烛熄着：光跟着火苗一起灭 / 亮
    onDaylight((d) => (candleLight.intensity = 1.05 * Math.min(1, d.candles * 1.6)));
    return jar;
  }

  /**
   * 桌旗：一条沿桌长方向的织物，两端越过台面边缘后绕一个小圆角垂下。
   * 只抬高 1.5 mm（低于所有摆件底座的厚度），摆件看起来压在桌旗上。
   */
  private buildRunner(tableW: number, tableH: number): THREE.Mesh {
    const width = 0.34;
    const drop = 0.11;
    const bendR = 0.012;
    const bendLen = (bendR * Math.PI) / 2;
    const half = tableW / 2;
    const total = tableW + 2 * (bendLen + drop);
    const geo = new THREE.PlaneGeometry(total, width, 96, 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const e = Math.abs(x) - half;
      if (e <= 0) continue;
      const s = Math.sign(x);
      if (e < bendLen) {
        const t = e / bendR;
        pos.setX(i, s * (half + bendR * Math.sin(t)));
        pos.setY(i, -bendR * (1 - Math.cos(t)));
      } else {
        pos.setX(i, s * (half + bendR));
        pos.setY(i, -bendR - (e - bendLen));
      }
    }
    geo.computeVertexNormals();
    const tex = tableRunnerTextures();
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex.map,
      bumpMap: tex.bump,
      bumpScale: 0.8,
      // 压一档：烛光就在旁边，原色会被照得发白
      color: '#cdbf9f',
      alphaTest: 0.5,
      roughness: 0.82,
      sheen: 0.6,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color('#e8c890'),
      side: THREE.DoubleSide,
    });
    const runner = mesh(geo, mat, { cast: false });
    runner.position.y = tableH + 0.0015;
    return runner;
  }

  /** 瓷盘（边缘一圈暗金冬青叶花纹）+ 四块异形糖霜饼干 */
  private buildCookiePlate(): THREE.Group {
    const g = new THREE.Group();
    const R0 = 0.085;
    const R1 = 0.122;
    const plateGeo = new THREE.LatheGeometry(
      [
        [0, 0.0],
        [0.07, 0.0],
        [0.086, 0.004],
        [0.1, 0.01],
        [0.112, 0.0145],
        [0.119, 0.0162],
        [0.122, 0.0148],
        [0.119, 0.0118],
        [0.1, 0.0075],
        [0.086, 0.0062],
        [0, 0.0062],
      ]
        .map(([x, y]) => new THREE.Vector2(x, y)),
      64,
    );
    // UV：u 绕一圈（LatheGeometry 自带），v 改为“半径在盘沿内的位置”，花纹只落在盘沿
    const pp = plateGeo.attributes.position as THREE.BufferAttribute;
    const uv = plateGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) {
      const r = Math.hypot(pp.getX(i), pp.getZ(i));
      uv.setY(i, THREE.MathUtils.clamp((r - R0) / (R1 - R0), 0, 1));
    }
    const rim = plateRimTextures();
    const porcelain = new THREE.MeshStandardMaterial({ map: rim.map, metalnessMap: rim.metal, metalness: 1, roughness: 0.26 });
    g.add(mesh(plateGeo, porcelain));

    const atlas = cookieAtlasTextures();
    const icingTop = new THREE.MeshStandardMaterial({ map: atlas.map, bumpMap: atlas.bump, bumpScale: 1.2, roughness: 0.62 });
    const sides = {
      ginger: new THREE.MeshStandardMaterial({ color: '#6e3a18', roughness: 0.9 }),
      sugar: new THREE.MeshStandardMaterial({ color: '#b07a3c', roughness: 0.9 }),
    };
    const layout: { kind: CookieKind; x: number; z: number; y: number; rot: number; tilt: [number, number]; size: number }[] = [
      { kind: 'gingerbread', x: -0.036, z: 0.03, y: 0.0068, rot: 0.35, tilt: [0.02, -0.03], size: 0.082 },
      { kind: 'tree', x: 0.042, z: -0.034, y: 0.0068, rot: -0.5, tilt: [-0.02, 0.02], size: 0.074 },
      { kind: 'star', x: 0.044, z: 0.044, y: 0.009, rot: 0.9, tilt: [0.06, 0.05], size: 0.07 },
      { kind: 'wreath', x: -0.04, z: -0.042, y: 0.0095, rot: 0.2, tilt: [-0.07, 0.04], size: 0.068 },
    ];
    for (const c of layout) {
      const geo = cookieGeometry(c.kind);
      const m = mesh(geo, [icingTop, c.kind === 'gingerbread' ? sides.ginger : sides.sugar]);
      m.scale.setScalar(c.size);
      m.position.set(c.x, c.y, c.z);
      m.rotation.set(-Math.PI / 2 + c.tilt[0], c.tilt[1], c.rot, 'XYZ');
      g.add(m);
    }
    return g;
  }
}

/**
 * 饼干几何：轮廓挤出（带圆润倒角，像烤过的边缘）。顶 / 底面（材质组 0）的 UV 指向贴图集中对应的格子，
 * 侧面（材质组 1）只用纯色面团材质。几何在单位尺寸下生成，摆放时整体缩放到实际大小。
 */
function cookieGeometry(kind: CookieKind): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const shapePen = (p: THREE.Path): CookiePen => ({
    moveTo: (x, y) => p.moveTo(x, y),
    lineTo: (x, y) => p.lineTo(x, y),
    arc: (x, y, r, a0, a1) => p.absarc(x, y, r, a0, a1, false),
  });
  cookieOutline(kind, shapePen(shape));
  const hole = new THREE.Path();
  if (cookieHole(kind, shapePen(hole))) shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3, curveSegments: 10 });
  const i = COOKIE_KINDS.indexOf(kind);
  const col = i % 2;
  const row = Math.floor(i / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    uv.setXY(k, (col + pos.getX(k) / COOKIE_UNIT + 0.5) / 2, (1 - row + pos.getY(k) / COOKIE_UNIT + 0.5) / 2);
  }
  return geo;
}
