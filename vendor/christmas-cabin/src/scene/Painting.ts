/**
 * 壁炉上方的古典油画：写实贴图 public/textures/painting.jpg（读不到时用程序化雪原占位）。
 *
 * 画框由内到外四层：
 *   1. 亚麻衬边（深橄榄色，微微内斜，把画面和金框隔开）
 *   2. 古董金主框：沿矩形 45° 斜接扫掠的多段线脚（珠串 → 凹槽 → 卷叶雕花大圆凸 → 珠盘饰 → 外凹线），
 *      雕花细节用凹凸贴图 + 缝隙做旧色贴图
 *   3. 四角贝壳雕饰、顶部中央贝壳冠饰（多层挤出叠出浮雕层次）
 *   4. 顶上一盏黄铜画灯：灯罩下沿的灯管只发光不照明，真正的“光”用零开销的高斯反射光
 *      落在画面上沿、金框和墙纸上（不增加实时光源，不影响阴影）
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';
import { FIREPLACE, PAINTING } from '../config/layout';
import { carvedGiltTextures, type GiltBand, paintingTexture } from '../textures/procedural';
import { swapInLocalTexture } from '../textures/localImage';
import { addGlow, createGlowUniforms, mesh, taperedTube } from './helpers';
import { materials } from './materials';

/** 主框线脚截面：[离画框内沿向外的距离 d, 离墙高度 z]（米），由内向外 */
const GILT_PROFILE: [number, number][] = [
  [0.0, 0.034],
  [0.0, 0.044],
  [0.006, 0.05],
  [0.013, 0.047],
  [0.018, 0.041],
  [0.026, 0.043],
  [0.036, 0.056],
  [0.05, 0.068],
  [0.066, 0.072],
  [0.082, 0.066],
  [0.092, 0.056],
  [0.098, 0.057],
  [0.106, 0.062],
  [0.114, 0.057],
  [0.12, 0.046],
  [0.126, 0.036],
  [0.13, 0.02],
  [0.131, 0.0],
];
/** 雕花分带（按 d 范围），和截面一一对应 */
const GILT_BANDS: { d0: number; d1: number; kind: GiltBand['kind'] }[] = [
  { d0: -0.001, d1: 0.014, kind: 'pearl' },
  { d0: 0.014, d1: 0.028, kind: 'recess' },
  { d0: 0.03, d1: 0.09, kind: 'acanthus' },
  { d0: 0.094, d1: 0.118, kind: 'beadReel' },
  { d0: 0.118, d1: 0.2, kind: 'flute' },
];
const LINER_WIDTH = 0.028;
/** 雕花沿边框方向的重复周期（米） */
const CARVE_PERIOD = 0.1;

export function buildPainting(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'painting';
  const M = materials();
  const { width: w, height: h } = PAINTING;
  const wallZ = FIREPLACE.breastFront;
  const lineW = w / 2;
  const lineH = h / 2;

  // —— 画灯的反射光：画面上沿最亮，向下迅速衰减；墙纸、金框同一个光斑 ——
  const lampY = h / 2 + LINER_WIDTH + 0.131 + 0.11;
  const wash = createGlowUniforms(new THREE.Vector3(PAINTING.x, PAINTING.y + 0.25, wallZ + 0.1), '#ffc887', new THREE.Vector3(0.6, 0.3, 0.25));
  wash.uGlowStrength.value = 0.55;
  // 画灯白天关着、黄昏和蜡烛一起打开
  onDaylight((d) => (wash.uGlowStrength.value = 0.55 * d.lamps));
  addGlow(M.wallpaper, wash);

  // —— 画布 ——
  const placeholder = paintingTexture();
  const canvasMat = new THREE.MeshStandardMaterial({ map: placeholder, bumpMap: placeholder, bumpScale: 0.6, roughness: 0.58 });
  addGlow(canvasMat, wash);
  // 油画的厚涂笔触：用画面亮度当凹凸，画灯斜照下能看到颜料起伏
  swapInLocalTexture(canvasMat, 'textures/painting.jpg', '油画', (tex) => (canvasMat.bumpMap = tex));
  const canvas = mesh(new THREE.PlaneGeometry(w, h), canvasMat, { cast: false });
  canvas.position.z = 0.03;
  g.add(canvas);

  // —— 1. 亚麻衬边 ——
  const linerMat = new THREE.MeshStandardMaterial({ color: '#3a3324', roughness: 0.95 });
  const liner = mesh(
    moldingFrame(lineW, lineH, [
      [0.0, 0.029],
      [0.003, 0.033],
      [LINER_WIDTH - 0.002, 0.036],
      [LINER_WIDTH, 0.032],
    ]),
    linerMat,
    { cast: false },
  );
  g.add(liner);

  // —— 2. 古董金主框 ——
  const giltGeo = moldingFrame(lineW + LINER_WIDTH, lineH + LINER_WIDTH, GILT_PROFILE, CARVE_PERIOD, 64);
  const tex = carvedGiltTextures(bandsToV(GILT_PROFILE, 64, GILT_BANDS));
  const gilt = new THREE.MeshStandardMaterial({
    color: '#b8914a',
    map: tex.map,
    bumpMap: tex.bump,
    bumpScale: 2.2,
    metalness: 0.88,
    roughness: 0.4,
    envMapIntensity: 1.4,
  });
  addGlow(gilt, wash);
  g.add(mesh(giltGeo, gilt));

  // —— 3. 角饰与冠饰（不贴雕花贴图的纯金浮雕） ——
  const ornament = new THREE.MeshStandardMaterial({ color: '#a8823e', metalness: 0.9, roughness: 0.36, envMapIntensity: 1.4 });
  addGlow(ornament, wash);
  const outerW = lineW + LINER_WIDTH + 0.131;
  const outerH = lineH + LINER_WIDTH + 0.131;
  const midD = LINER_WIDTH + 0.066;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const shell = shellOrnament(0.062, ornament);
      // 落在大圆凸最高处的斜接线上，扇面朝外
      shell.position.set(sx * (lineW + midD - 0.012), sy * (lineH + midD - 0.012), 0.066);
      shell.rotation.z = Math.atan2(sy, sx) - Math.PI / 2;
      g.add(shell);
    }
  }
  const crest = shellOrnament(0.1, ornament, true);
  crest.position.set(0, outerH - 0.035, 0.05);
  g.add(crest);
  const apron = shellOrnament(0.06, ornament);
  apron.position.set(0, -outerH + 0.03, 0.06);
  apron.rotation.z = Math.PI;
  g.add(apron);

  // —— 4. 黄铜画灯 ——
  g.add(pictureLight(outerW, lampY));

  g.position.set(PAINTING.x, PAINTING.y, wallZ);
  return g;
}

/**
 * 沿矩形扫掠截面，四角 45° 斜接（每条边独立顶点：斜接处是硬边，截面方向是平滑法线）。
 * UV：u = 沿边方向的位置 / period（雕花在四条边上同尺度连续），v = 截面弧长 0→1（内→外）。
 */
function moldingFrame(halfW: number, halfH: number, profile: [number, number][], period = 1, samples = 0): THREE.BufferGeometry {
  const pts = samples > 0 ? new THREE.SplineCurve(profile.map(([d, z]) => new THREE.Vector2(d, z))).getSpacedPoints(samples) : profile.map(([d, z]) => new THREE.Vector2(d, z));
  const n = pts.length;
  const arc = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = arc[n - 1];

  const corner = (k: number, d: number): [number, number] => {
    const sx = k === 0 || k === 3 ? -1 : 1;
    const sy = k < 2 ? -1 : 1;
    return [sx * (halfW + d), sy * (halfH + d)];
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let side = 0; side < 4; side++) {
    const a = side;
    const b = (side + 1) % 4;
    const [ax0, ay0] = corner(a, 0);
    const [bx0, by0] = corner(b, 0);
    const len = Math.hypot(bx0 - ax0, by0 - ay0);
    const dir: [number, number] = [(bx0 - ax0) / len, (by0 - ay0) / len];
    const base = pos.length / 3;
    for (let j = 0; j < n; j++) {
      const { x: d, y: z } = pts[j];
      for (const k of [a, b]) {
        const [x, y] = corner(k, d);
        pos.push(x, y, z);
        uv.push((x * dir[0] + y * dir[1]) / period, arc[j] / total);
      }
    }
    for (let j = 0; j < n - 1; j++) {
      const A0 = base + j * 2;
      const B0 = A0 + 1;
      const A1 = A0 + 2;
      const B1 = A0 + 3;
      idx.push(A0, B1, B0, A0, A1, B1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 把按 d 划分的雕花带换算成截面弧长坐标 v（与 moldingFrame 的采样一致） */
function bandsToV(profile: [number, number][], samples: number, bands: typeof GILT_BANDS): GiltBand[] {
  const pts = new THREE.SplineCurve(profile.map(([d, z]) => new THREE.Vector2(d, z))).getSpacedPoints(samples);
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = arc[arc.length - 1];
  const vAt = (d: number, fromEnd: boolean) => {
    const order = fromEnd ? [...pts.keys()].reverse() : [...pts.keys()];
    for (const i of order) if (fromEnd ? pts[i].x <= d : pts[i].x >= d) return arc[i] / total;
    return fromEnd ? 0 : 1;
  };
  return bands.map((b) => ({ v0: vAt(b.d0, false), v1: vAt(b.d1, true), kind: b.kind }));
}

/**
 * 贝壳雕饰：扇形贝壳（扇沿起伏）叠三层逐层收小、逐层加厚，底部两个涡卷，
 * 正面看是立体浮雕。crest = 顶部冠饰，两侧多一对卷叶。
 */
function shellOrnament(R: number, mat: THREE.Material, crest = false): THREE.Group {
  const g = new THREE.Group();
  const fan = (r: number, scallop: number) => {
    const s = new THREE.Shape();
    s.moveTo(-r * 0.22, 0);
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const t = Math.PI - (i / N) * Math.PI;
      const rr = r * (1 - scallop + scallop * Math.pow(Math.abs(Math.cos(t * 4.5)), 0.5));
      s.lineTo(Math.cos(t) * rr, Math.sin(t) * rr * 0.92);
    }
    s.lineTo(r * 0.22, 0);
    s.quadraticCurveTo(0, -r * 0.18, -r * 0.22, 0);
    return s;
  };
  // 只有最外层是波浪扇沿，内两层是光滑的台阶，读起来是“贝壳浮雕”而不是一团云
  const layers = [
    { r: R, depth: 0.004, scallop: 0.12 },
    { r: R * 0.7, depth: 0.008, scallop: 0 },
    { r: R * 0.38, depth: 0.012, scallop: 0 },
  ];
  for (const { r, depth, scallop } of layers) {
    const geo = new THREE.ExtrudeGeometry(fan(r, scallop), { depth, bevelEnabled: true, bevelThickness: r * 0.06, bevelSize: r * 0.05, bevelSegments: 2, curveSegments: 6 });
    g.add(mesh(geo, mat, { cast: false }));
  }
  // 扇骨：几条细凸棱从底部放射出去
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.06 + (0.88 * i) / 8);
    const rib = new THREE.LineCurve3(new THREE.Vector3(0, R * 0.05, 0.02), new THREE.Vector3(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.84, 0.007));
    g.add(mesh(taperedTube(rib, 6, 5, (t) => R * 0.045 * (1 - t * 0.5), true), mat, { cast: false }));
  }
  // 底部涡卷
  for (const s of [-1, 1]) {
    const v = mesh(new THREE.TorusGeometry(R * 0.13, R * 0.05, 6, 16), mat, { cast: false });
    v.position.set(s * R * 0.3, R * 0.02, 0.01);
    g.add(v);
  }
  if (crest) {
    for (const s of [-1, 1]) {
      const curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(s * R * 0.35, R * 0.05, 0.012),
        new THREE.Vector3(s * R * 0.95, R * 0.05, 0.016),
        new THREE.Vector3(s * R * 1.45, R * 0.3, 0.01),
        new THREE.Vector3(s * R * 1.25, R * 0.48, 0.004),
      );
      g.add(mesh(taperedTube(curve, 20, 6, (t) => R * 0.085 * (1 - t * 0.65), true), mat, { cast: false }));
    }
  }
  return g;
}

/** 黄铜画灯：墙上底座 → 弯臂 → 半圆筒灯罩；灯罩下沿一条暖色发光灯管（交给 bloom 出柔光） */
function pictureLight(frameHalfW: number, y: number): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  const width = Math.min(0.46, frameHalfW * 0.75);
  const out = 0.16;
  const mount = mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.02, 20), M.brass, { cast: false });
  mount.rotation.x = Math.PI / 2;
  mount.position.set(0, y + 0.06, 0.01);
  g.add(mount);
  const arm = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, y + 0.06, 0.015),
    new THREE.Vector3(0, y + 0.09, out * 0.6),
    new THREE.Vector3(0, y + 0.04, out * 0.95),
    new THREE.Vector3(0, y + 0.01, out),
  );
  g.add(mesh(new THREE.TubeGeometry(arm, 16, 0.006, 8), M.brass, { cast: false }));

  // 灯罩：上半圆筒，开口朝下并向墙（画面）倾斜
  const hood = new THREE.Group();
  const shell = mesh(new THREE.CylinderGeometry(0.032, 0.032, width, 24, 1, true, 0, Math.PI), M.brass, { cast: false });
  shell.rotation.z = Math.PI / 2;
  const inner = new THREE.MeshStandardMaterial({ color: '#f2d8a8', roughness: 0.5, emissive: '#ffb860', emissiveIntensity: 0.6, side: THREE.BackSide });
  onDaylight((d) => (inner.emissiveIntensity = 0.6 * d.lamps));
  const lining = new THREE.Mesh(shell.geometry, inner);
  lining.rotation.copy(shell.rotation);
  lining.scale.setScalar(0.97);
  hood.add(shell, lining);
  for (const s of [-1, 1]) {
    const cap = mesh(new THREE.CircleGeometry(0.032, 20, 0, Math.PI), M.brass, { cast: false });
    cap.rotation.set(0, s * Math.PI / 2, 0);
    cap.position.x = (s * width) / 2;
    hood.add(cap);
  }
  // 灯管：只发光（MeshBasic，不参与光照），亮度略高于 1 让 bloom 给出一圈柔光
  const tubeOn = new THREE.Color('#ffd49a').multiplyScalar(1.6);
  const tubeOff = new THREE.Color('#8a8070');
  const tubeMat = new THREE.MeshBasicMaterial({ color: tubeOn.clone() });
  onDaylight((d) => tubeMat.color.copy(tubeOff).lerp(tubeOn, d.lamps));
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, width * 0.9, 10), tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.y = -0.012;
  hood.add(tube);
  hood.position.set(0, y, out);
  hood.rotation.x = 0.5;
  g.add(hood);
  return g;
}
