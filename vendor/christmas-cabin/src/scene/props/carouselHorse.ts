/**
 * 旋转木马上的雕刻木马（约 8 cm 长）：躯干（胸 / 腹 / 臀三段圆润体块）、拱起的脖子、向口鼻收窄的头、
 * 立耳与眼睛、腾跃姿态的四条分节腿 + 深色蹄、飘起的马尾、金箔鬃毛与额发、红马鞍 + 金边鞍毯 + 鞍桥、金色笼头与缰绳。
 * 本地坐标：+x 朝前（马头），+y 向上，立柱穿过原点（躯干中心）。
 */
import * as THREE from 'three';
import { mesh, taperedTube } from '../helpers';
import { materials } from '../materials';

interface HorseStyle {
  coat: string;
  mane: 'gold' | string;
  blanket: string;
}

/** 四匹：象牙白、斑点灰、乌黑、栗色 */
export const HORSE_STYLES: HorseStyle[] = [
  { coat: '#efe6d4', mane: 'gold', blanket: '#1d4a2e' },
  { coat: '#a7a6a2', mane: '#f2ece0', blanket: '#7a141b' },
  { coat: '#1f1a1a', mane: 'gold', blanket: '#7a141b' },
  { coat: '#7c4220', mane: '#efe0c0', blanket: '#1d3a5a' },
];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const curve = (...pts: THREE.Vector3[]) => new THREE.CatmullRomCurve3(pts);

export function buildCarouselHorse(style: HorseStyle): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: style.coat, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const maneMat = style.mane === 'gold' ? M.gold : new THREE.MeshPhysicalMaterial({ color: style.mane, roughness: 0.4, clearcoat: 0.6 });
  const saddle = new THREE.MeshPhysicalMaterial({ color: '#8c141b', roughness: 0.3, clearcoat: 0.8 });
  const blanket = new THREE.MeshPhysicalMaterial({ color: style.blanket, roughness: 0.4, clearcoat: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1a120c', roughness: 0.35 });

  const ellipsoid = (rx: number, ry: number, rz: number, x: number, y: number, z: number, mat: THREE.Material, seg = 24) => {
    const m = mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat);
    m.scale.set(rx, ry, rz);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  // —— 躯干：胸、腹、臀三段体块叠出起伏的轮廓 ——
  ellipsoid(0.026, 0.0165, 0.0145, 0, 0, 0, paint, 32);
  ellipsoid(0.0165, 0.0175, 0.0148, 0.016, 0.003, 0, paint);
  ellipsoid(0.017, 0.017, 0.0152, -0.018, 0.003, 0, paint);

  // —— 脖子（拱起）+ 头（向口鼻收窄）+ 腮 ——
  g.add(mesh(taperedTube(curve(V(0.019, 0.006, 0), V(0.029, 0.022, 0), V(0.033, 0.037, 0)), 16, 16, (t) => 0.0118 - 0.0032 * t), paint));
  g.add(mesh(taperedTube(curve(V(0.031, 0.043, 0), V(0.042, 0.039, 0), V(0.053, 0.03, 0)), 16, 16, (t) => 0.0088 - 0.0026 * t * t), paint));
  ellipsoid(0.0085, 0.0088, 0.0075, 0.036, 0.038, 0, paint);
  ellipsoid(0.0058, 0.005, 0.0056, 0.054, 0.029, 0, paint);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.0026, 0.009, 10), paint);
    ear.position.set(0.031, 0.051, s * 0.004);
    ear.rotation.set(s * 0.25, 0, 0.35);
    g.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.0016, 10, 8), dark, { cast: false });
    eye.position.set(0.041, 0.0425, s * 0.0068);
    g.add(eye);
    const nostril = mesh(new THREE.SphereGeometry(0.001, 8, 6), dark, { cast: false });
    nostril.position.set(0.0585, 0.0295, s * 0.0028);
    g.add(nostril);
  }

  // —— 四条腿：腾跃姿态（前腿一屈一伸，后腿蹬直），每条两节 + 蹄 ——
  const legs: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
    [V(0.018, -0.006, 0.0075), V(0.031, -0.016, 0.0085), V(0.027, -0.031, 0.0085)],
    [V(0.018, -0.006, -0.0075), V(0.034, -0.019, -0.0085), V(0.047, -0.025, -0.0085)],
    [V(-0.02, -0.006, 0.0075), V(-0.029, -0.022, 0.0085), V(-0.043, -0.03, 0.0085)],
    [V(-0.02, -0.006, -0.0075), V(-0.024, -0.025, -0.0085), V(-0.033, -0.037, -0.0085)],
  ];
  for (const [a, b, c] of legs) {
    const lc = curve(a, b, c);
    g.add(mesh(taperedTube(lc, 16, 12, (t) => 0.0058 - 0.0026 * t), paint));
    const end = lc.getPoint(1);
    const dir = lc.getTangent(1);
    const hoof = mesh(new THREE.CylinderGeometry(0.0034, 0.0038, 0.0045, 12), dark, { cast: false });
    hoof.position.copy(end).addScaledVector(dir, 0.0015);
    hoof.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    g.add(hoof);
  }

  // —— 马尾 / 鬃毛 / 额发 ——
  g.add(mesh(taperedTube(curve(V(-0.033, 0.008, 0), V(-0.045, 0.004, 0), V(-0.051, -0.01, 0), V(-0.047, -0.026, 0.002)), 20, 10, (t) => 0.0048 - 0.0032 * t), maneMat));
  const maneCurve = curve(V(0.017, 0.016, 0), V(0.024, 0.03, 0), V(0.028, 0.044, 0), V(0.032, 0.05, 0));
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const p = maneCurve.getPoint(t);
    const tuft = mesh(new THREE.SphereGeometry(1, 12, 8), maneMat);
    tuft.scale.set(0.0058, 0.0042, 0.0034 + 0.0006 * Math.sin(i * 2.1));
    tuft.position.set(p.x - 0.004, p.y + 0.002, (i % 2 ? 1 : -1) * 0.0012);
    tuft.rotation.z = 0.9 - t * 0.5;
    g.add(tuft);
  }
  const forelock = mesh(new THREE.SphereGeometry(1, 12, 8), maneMat);
  forelock.scale.set(0.0045, 0.0028, 0.0035);
  forelock.position.set(0.036, 0.047, 0);
  forelock.rotation.z = -0.4;
  g.add(forelock);

  // —— 鞍毯 + 马鞍 + 鞍桥（贴着背部的圆筒片） ——
  const patch = (r: number, len: number, arc: number, mat: THREE.Material, x: number, y: number) => {
    const m = mesh(new THREE.CylinderGeometry(r, r, len, 24, 1, true, Math.PI / 2 - arc / 2, arc), mat, { cast: false });
    m.rotation.z = Math.PI / 2;
    m.position.set(x, y, 0);
    g.add(m);
    return m;
  };
  patch(0.0168, 0.03, 3.2, blanket, -0.002, 0.001);
  // 鞍毯前后两道金边
  for (const dx of [-0.0165, 0.0125]) patch(0.0171, 0.0016, 3.2, M.gold, dx, 0.001);
  patch(0.0176, 0.02, 2.1, saddle, -0.002, 0.0015);
  const horn = mesh(new THREE.SphereGeometry(0.0028, 10, 8), M.gold, { cast: false });
  horn.position.set(0.008, 0.019, 0);
  g.add(horn);

  // —— 金色笼头 + 缰绳 ——
  const noseband = mesh(new THREE.TorusGeometry(0.0062, 0.0008, 4, 20), M.gold, { cast: false });
  noseband.position.set(0.049, 0.031, 0);
  noseband.rotation.set(0, Math.PI / 2, 0.5);
  g.add(noseband);
  g.add(mesh(new THREE.TubeGeometry(curve(V(0.049, 0.034, 0.006), V(0.03, 0.03, 0.012), V(0.01, 0.017, 0.012)), 12, 0.0007, 4), M.gold, { cast: false }));
  g.add(mesh(new THREE.TubeGeometry(curve(V(0.049, 0.034, -0.006), V(0.03, 0.03, -0.012), V(0.01, 0.017, -0.012)), 12, 0.0007, 4), M.gold, { cast: false }));
  return g;
}
