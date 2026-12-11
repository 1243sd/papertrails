/**
 * 红丝绒窗帘：顶点位移生成褶皱 + 中部系带收拢（经典挂帘造型），
 * MeshPhysicalMaterial 的 sheen 模拟丝绒掠射高光；黄铜窗帘杆；两股拧成的丝绳绑带 + 车削圆头流苏。
 */
import * as THREE from 'three';
import { CURTAIN } from '../config/layout';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from './helpers';
import { materials } from './materials';

function curtainGeometry(width: number, height: number, side: -1 | 1, seed: number): THREE.BufferGeometry {
  // side = -1：左帘（外边在左），1：右帘
  const segX = 72;
  const segY = 48;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.getAttribute('position');
  const tieY = 1.05;
  const folds = 6.5;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5; // 0 外边 → 1 内边（靠窗中心）
    const v = pos.getY(i) + 0.5; // 0 底 → 1 顶
    const y = v * height;
    // 收拢系数：顶部全宽 → 系带处最窄 → 往下略散开到地面
    const g =
      y >= tieY
        ? THREE.MathUtils.lerp(0.32, 1.0, Math.pow((y - tieY) / (height - tieY), 0.75))
        : THREE.MathUtils.lerp(0.32, 0.6, Math.pow((tieY - y) / tieY, 0.9));
    const xLocal = u * width * g;
    const x = side < 0 ? xLocal : -xLocal;
    const amp = (0.03 + 0.05 * (1 - g)) * (0.85 + 0.15 * Math.sin(v * 9 + seed));
    const z = amp * Math.sin(u * folds * Math.PI * 2 + seed + v * 0.6) + 0.02 * Math.sin(u * 23 + seed * 2);
    // 底部拖地微微外翻
    const puddle = y < 0.06 ? (0.06 - y) * 0.8 : 0;
    pos.setXYZ(i, x, y, z + puddle);
  }
  // 右帘是左帘沿 x 镜像出来的：镜像会把三角形绕序反过来，正面朝向墙、被背面剔除，
  // 画面里只剩几道褶子的背面（像窗帘缺了一块）。镜像时把每个三角形的绕序翻回来
  if (side > 0) {
    const idx = geo.getIndex()!;
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t + 1);
      idx.setX(t + 1, idx.getX(t + 2));
      idx.setX(t + 2, a);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildCurtains(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'curtains';
  const M = materials();
  const h = CURTAIN.rodY - 0.02;

  const left = mesh(curtainGeometry(CURTAIN.panelWidth, h, -1, 1.3), M.velvet);
  left.position.set(CURTAIN.leftOuter, 0, CURTAIN.rodZ);
  g.add(left);
  const right = mesh(curtainGeometry(CURTAIN.panelWidth, h, 1, 4.1), M.velvet);
  right.position.set(CURTAIN.rightOuter, 0, CURTAIN.rodZ);
  g.add(right);

  // 窗帘杆 + 端头 + 吊环
  const rodLen = CURTAIN.rightOuter - CURTAIN.leftOuter + 0.24;
  const rod = mesh(new THREE.CylinderGeometry(0.018, 0.018, rodLen, 16), M.brass);
  rod.rotation.z = Math.PI / 2;
  rod.position.set((CURTAIN.leftOuter + CURTAIN.rightOuter) / 2, CURTAIN.rodY, CURTAIN.rodZ + 0.02);
  g.add(rod);
  for (const s of [-1, 1]) {
    const fin = mesh(new THREE.SphereGeometry(0.035, 16, 12), M.brass);
    fin.position.set((CURTAIN.leftOuter + CURTAIN.rightOuter) / 2 + (s * rodLen) / 2, CURTAIN.rodY, CURTAIN.rodZ + 0.02);
    g.add(fin);
    const bracket = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 8), M.brass);
    bracket.rotation.x = Math.PI / 2;
    bracket.position.set((CURTAIN.leftOuter + CURTAIN.rightOuter) / 2 + s * (rodLen / 2 - 0.1), CURTAIN.rodY, CURTAIN.rodZ - 0.04);
    g.add(bracket);
  }
  const ringGeo = new THREE.TorusGeometry(0.026, 0.005, 6, 16);
  for (const [outer, dir] of [
    [CURTAIN.leftOuter, 1],
    [CURTAIN.rightOuter, -1],
  ] as const) {
    for (let i = 0; i < 7; i++) {
      const ring = mesh(ringGeo, M.brass, { cast: false });
      ring.position.set(outer + dir * (i / 6) * CURTAIN.panelWidth, CURTAIN.rodY, CURTAIN.rodZ + 0.02);
      g.add(ring);
    }
  }
  // 金色绑带 + 流苏：两股拧在一起的丝绳绕住收拢处，前侧垂下一只流苏
  const silk = new THREE.MeshPhysicalMaterial({ color: '#c49a48', roughness: 0.48, metalness: 0.35, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ffe2a0') });
  const tassel = tasselGeometry();
  for (const [outer, dir] of [
    [CURTAIN.leftOuter, 1],
    [CURTAIN.rightOuter, -1],
  ] as const) {
    const cx = outer + dir * CURTAIN.panelWidth * 0.17;
    const cz = CURTAIN.rodZ + 0.03;
    for (const phase of [0, Math.PI]) g.add(mesh(new THREE.TubeGeometry(ropeStrand(cx, 1.05, cz, 0.13, 0.085, phase), 260, 0.0052, 6, true), silk, { cast: false }));
    // 绳结垂下的一段 + 流苏
    const knotX = cx + dir * 0.05;
    const knotZ = cz + 0.08;
    const drop = new THREE.CatmullRomCurve3([new THREE.Vector3(knotX, 1.045, knotZ), new THREE.Vector3(knotX + dir * 0.012, 1.0, knotZ + 0.008), new THREE.Vector3(knotX + dir * 0.016, 0.955, knotZ + 0.01)]);
    g.add(mesh(new THREE.TubeGeometry(drop, 16, 0.004, 6, false), silk, { cast: false }));
    const t = mesh(tassel, silk);
    t.position.set(knotX + dir * 0.016, 0.955, knotZ + 0.01);
    g.add(t);
  }
  return g;
}

/** 绕住窗帘收拢处的一股丝绳：沿椭圆走一圈，同时绕椭圆路径螺旋（两股相位差 π → 拧成一根） */
function ropeStrand(cx: number, cy: number, cz: number, rx: number, rz: number, phase: number): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const N = 120;
  const twists = 26;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const tw = t * twists + phase;
    // 螺旋偏移：在“向外”方向和竖直方向上各 4 mm
    const ox = Math.cos(t) * Math.cos(tw) * 0.004;
    const oz = Math.sin(t) * Math.cos(tw) * 0.004;
    pts.push(new THREE.Vector3(cx + Math.cos(t) * rx + ox, cy + Math.sin(tw) * 0.004 + Math.sin(t) * 0.006, cz + Math.sin(t) * rz + oz));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

/** 流苏：车削的圆头 + 一圈束腰 + 几十根垂下的细穗（合并成一个几何） */
function tasselGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    new THREE.LatheGeometry(
      [
        [0.0, 0.0],
        [0.006, 0.0],
        [0.013, -0.008],
        [0.015, -0.018],
        [0.011, -0.027],
        [0.0085, -0.031],
        [0.0105, -0.034],
        [0.0, -0.036],
      ]
        .map(([r, y]) => new THREE.Vector2(r, y))
        // Lathe 需要自下而上的轮廓（否则法线朝里、整颗发黑）
        .reverse(),
      20,
    ),
  );
  const N = 36;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const r0 = 0.008;
    const len = 0.07 + 0.008 * Math.sin(k * 2.7);
    const strand = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * r0, -0.034, Math.sin(a) * r0),
      new THREE.Vector3(Math.cos(a) * r0 * 1.9, -0.034 - len * 0.5, Math.sin(a) * r0 * 1.9),
      new THREE.Vector3(Math.cos(a) * r0 * 2.3, -0.034 - len, Math.sin(a) * r0 * 2.3),
    ]);
    parts.push(new THREE.TubeGeometry(strand, 6, 0.0016, 4, false));
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}
