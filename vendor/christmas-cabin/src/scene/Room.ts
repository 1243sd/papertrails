/**
 * 房间壳体：地板、带拱窗洞的后墙、护墙板、腰线、踢脚线、顶角线、天花与横梁。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CEILING, FIREPLACE, ROOM, SHELF, WINDOW } from '../config/layout';
import { floorTexture } from '../textures/procedural';
import { addGlow, mesh, worldUV } from './helpers';
import { materials } from './materials';
import { ceilingGlow } from './ceilingGlow';

export function archPath(path: THREE.Path | THREE.Shape, cx: number, halfW: number, bottom: number, spring: number, clockwise = false): void {
  // 从左下开始，逆时针（作为洞时用顺时针）
  if (!clockwise) {
    path.moveTo(cx - halfW, bottom);
    path.lineTo(cx + halfW, bottom);
    path.lineTo(cx + halfW, spring);
    path.absarc(cx, spring, halfW, 0, Math.PI, false);
    path.lineTo(cx - halfW, bottom);
  } else {
    path.moveTo(cx - halfW, bottom);
    path.lineTo(cx - halfW, spring);
    path.absarc(cx, spring, halfW, Math.PI, 0, true);
    path.lineTo(cx + halfW, bottom);
    path.lineTo(cx - halfW, bottom);
  }
}

export function buildRoom(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'room';
  const M = materials();

  // —— 地板 ——
  const width = ROOM.maxX - ROOM.minX;
  const depth = ROOM.frontZ - ROOM.backZ;
  const ft = floorTexture();
  for (const t of [ft.map, ft.roughness, ft.bump]) t.repeat.set(width / 1.6, depth / 1.6);
  const floorMat = new THREE.MeshStandardMaterial({
    map: ft.map,
    roughnessMap: ft.roughness,
    bumpMap: ft.bump,
    bumpScale: 1.2,
    roughness: 1,
  });
  const floor = mesh(new THREE.PlaneGeometry(width, depth), floorMat, { cast: false });
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((ROOM.minX + ROOM.maxX) / 2, 0, (ROOM.backZ + ROOM.frontZ) / 2);
  g.add(floor);

  // —— 后墙（含拱窗洞，挤出厚度形成窗洞侧壁） ——
  const wallShape = new THREE.Shape();
  wallShape.moveTo(ROOM.minX, 0);
  wallShape.lineTo(ROOM.maxX, 0);
  wallShape.lineTo(ROOM.maxX, ROOM.height);
  wallShape.lineTo(ROOM.minX, ROOM.height);
  wallShape.lineTo(ROOM.minX, 0);
  const hole = new THREE.Path();
  archPath(hole, WINDOW.x, WINDOW.halfWidth, WINDOW.sillY, WINDOW.springY, true);
  wallShape.holes.push(hole);
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: ROOM.wallThickness, bevelEnabled: false, curveSegments: 32 });
  // 后墙、侧墙、天花板都投影：白天的太阳（Sunlight）只能从窗洞照进来
  const wall = mesh(wallGeo, [M.wallpaper, M.paintedTrim]);
  wall.position.z = ROOM.backZ - ROOM.wallThickness;
  g.add(wall);

  // —— 侧墙（主要用于遮挡与视差安全） ——
  for (const side of [-1, 1]) {
    const geo = worldUV(new THREE.PlaneGeometry(depth, ROOM.height), 'x');
    const w = mesh(geo, M.wallpaper);
    w.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    w.position.set(side < 0 ? ROOM.minX : ROOM.maxX, ROOM.height / 2, (ROOM.backZ + ROOM.frontZ) / 2);
    g.add(w);
  }

  // —— 护墙板（腰线以下），书架与壁炉背后的部分省略 ——
  const z0 = ROOM.backZ;
  const panelGeos: THREE.BufferGeometry[] = [];
  const baseGeos: THREE.BufferGeometry[] = [];
  const spans: [number, number][] = [
    [SHELF.maxX, FIREPLACE.x - FIREPLACE.breastHalfWidth],
    [FIREPLACE.x + FIREPLACE.breastHalfWidth, ROOM.maxX],
  ];
  const addBox = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number, grain: 'x' | 'y') => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    list.push(worldUV(b, grain));
  };
  for (const [a, b] of spans) {
    const len = b - a;
    addBox(baseGeos, len, ROOM.chairRail, 0.025, (a + b) / 2, ROOM.chairRail / 2, z0 + 0.0125, 'x');
    const bays = Math.max(1, Math.round(len / 0.72));
    const bayW = len / bays;
    for (let i = 0; i < bays; i++) {
      const cx = a + bayW * (i + 0.5);
      const pw = bayW - 0.16;
      const ph = ROOM.chairRail - 0.34;
      const py = 0.17 + ph / 2 + 0.02;
      const t = 0.03;
      addBox(panelGeos, pw, t, 0.02, cx, py + ph / 2, z0 + 0.035, 'x');
      addBox(panelGeos, pw, t, 0.02, cx, py - ph / 2, z0 + 0.035, 'x');
      addBox(panelGeos, t, ph, 0.02, cx - pw / 2, py, z0 + 0.035, 'y');
      addBox(panelGeos, t, ph, 0.02, cx + pw / 2, py, z0 + 0.035, 'y');
      addBox(panelGeos, pw - 0.06, ph - 0.06, 0.012, cx, py, z0 + 0.03, 'y');
    }
    // 腰线 + 踢脚线
    addBox(panelGeos, len, 0.05, 0.05, (a + b) / 2, ROOM.chairRail - 0.005, z0 + 0.04, 'x');
    addBox(panelGeos, len, 0.02, 0.06, (a + b) / 2, ROOM.chairRail + 0.025, z0 + 0.045, 'x');
    addBox(panelGeos, len, 0.15, 0.03, (a + b) / 2, 0.075, z0 + 0.04, 'x');
  }
  g.add(mesh(mergeGeometries(baseGeos), M.wainscot, { cast: false }));
  g.add(mesh(mergeGeometries(panelGeos), M.wainscot, { cast: false }));

  // —— 顶角线 + 天花 + 横梁 ——
  const crown: THREE.BufferGeometry[] = [];
  const cw = ROOM.maxX - ROOM.minX;
  const cx = (ROOM.maxX + ROOM.minX) / 2;
  addBox(crown, cw, 0.12, 0.08, cx, ROOM.height - 0.06, z0 + 0.04, 'x');
  addBox(crown, cw, 0.05, 0.14, cx, ROOM.height - 0.145, z0 + 0.07, 'x');
  addBox(crown, cw, 0.03, 0.05, cx, ROOM.height - 0.185, z0 + 0.025, 'x');
  // 顶角线、天花、木梁、墙纸都接住炉火 / 树灯往上漫的暖光（见 ceilingGlow.ts）
  const crownMat = M.wainscot.clone();
  for (const m of [crownMat, M.wallpaper]) {
    addGlow(m, ceilingGlow.fire);
    addGlow(m, ceilingGlow.tree);
  }
  g.add(mesh(mergeGeometries(crown), crownMat, { cast: false }));
  g.add(buildCeiling(width, depth, cx));

  return g;
}

/**
 * 天花：深色木板吊顶 + 沿纵深方向的木搁栅 + 两道横向主梁。
 * 搁栅朝镜头方向延伸，在比 16:9 更高的屏幕上露出来时是一组向远处汇聚的透视线（一眼就读成「木屋的天花」），
 * 而不是一条平平的黑带；被炉火 / 树灯往上漫的暖光照亮（ceilingGlow），越靠近壁炉和树越暖。
 */
function buildCeiling(width: number, depth: number, cx: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'ceiling';
  const M = materials();
  const ft = floorTexture();
  const boards = new THREE.MeshStandardMaterial({ color: '#8a6a52', roughness: 1, bumpScale: 0.8 });
  // 和地板同一张木板贴图（克隆纹理对象，共用图像），木板更窄，颜色压暗
  for (const [key, t] of [['map', ft.map], ['roughnessMap', ft.roughness], ['bumpMap', ft.bump]] as const) {
    const c = t.clone();
    c.repeat.set(width / 1.6, depth / 1.15);
    boards[key] = c;
  }
  const beamMat = M.walnut.clone();
  beamMat.color.set('#9a8270');
  // 粗木梁是哑光的：搁栅侧面在画面顶上是掠射角，带粗糙度贴图和环境反射时，白天会反出一道发白的斜条
  beamMat.roughnessMap = null;
  beamMat.roughness = 1;
  beamMat.envMapIntensity = 0.25;
  for (const m of [boards, beamMat]) {
    addGlow(m, ceilingGlow.fire);
    addGlow(m, ceilingGlow.tree);
  }

  const ceil = mesh(new THREE.PlaneGeometry(width, depth), boards, { cast: false });
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(cx, ROOM.height, (ROOM.backZ + ROOM.frontZ) / 2);
  g.add(ceil);

  const beams: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, z: number, grain: 'x' | 'z') => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, ROOM.height - h / 2, z);
    beams.push(worldUV(b, grain));
  };
  // 搁栅：等间距，从后墙一直到镜头身后
  const sp = CEILING.joistSpacing;
  const joists = Math.floor((ROOM.maxX - ROOM.minX) / sp);
  const x0 = cx - ((joists - 1) * sp) / 2;
  for (let i = 0; i < joists; i++) add(0.13, 0.17, depth, x0 + i * sp, (ROOM.backZ + ROOM.frontZ) / 2, 'z');
  // 主梁：横跨整个房间，比搁栅更粗
  for (const z of CEILING.beamZ) add(width, CEILING.beamHeight, CEILING.beamDepth, cx, z, 'x');
  g.add(mesh(mergeGeometries(beams), beamMat, { cast: false }));
  return g;
}
