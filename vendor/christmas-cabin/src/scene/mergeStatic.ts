/**
 * 静态网格合批：把一个模块里“不会单独动”的网格按材质合并成一个绘制调用。
 *   - 只合并不透明的单材质 Mesh；InstancedMesh / Points / 透明材质 / 多材质 / 碰撞盒 / 隐藏物体保持原样
 *   - 标了 userData.dynamic = true 的节点（会单独动画的部件：盒盖、木马转盘、猫头……）不并入父级，
 *     而是在它自己的局部空间里递归合并，动画照常工作
 *   - 合并后的几何体只在启动时生成一次；原网格从场景移除（从未上传 GPU，不占显存）
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 把节点标记为“会单独动”（不并入父级的合批） */
export function markDynamic<T extends THREE.Object3D>(o: T): T {
  o.userData.dynamic = true;
  return o;
}

const ATTRS = ['position', 'normal', 'uv'] as const;

function mergeable(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return false;
  if (o.name === 'hitbox' || !o.visible || o.userData.dynamic) return false;
  const m = o.material;
  if (Array.isArray(m) || m.transparent || (m as THREE.ShaderMaterial).isShaderMaterial) return false;
  return true;
}

function normalize(g: THREE.BufferGeometry, nonIndexed: boolean, keepColor: boolean): THREE.BufferGeometry {
  let out = g;
  // 用顶点色的材质（如纸星灯）必须保留 color：删掉后着色器读到的顶点色是 0，整个物体变黑
  for (const name of Object.keys(out.attributes)) if (!(ATTRS as readonly string[]).includes(name) && !(keepColor && name === 'color')) out.deleteAttribute(name);
  if (keepColor && !out.getAttribute('color')) out.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 3).fill(1), 3));
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2));
  out.morphAttributes = {};
  out.clearGroups();
  if (nonIndexed && out.index) out = out.toNonIndexed();
  return out;
}

export function mergeStatic(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, THREE.Mesh[]>();
  const dynamicChildren: THREE.Object3D[] = [];

  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (c.userData.dynamic) {
        dynamicChildren.push(c);
        continue;
      }
      if (mergeable(c)) {
        const mat = c.material as THREE.Material;
        const key = `${mat.uuid}|${c.castShadow}|${c.receiveShadow}|${c.renderOrder}`;
        let list = buckets.get(key);
        if (!list) buckets.set(key, (list = []));
        list.push(c);
      }
      walk(c);
    }
  };
  walk(root);

  let saved = 0;
  const m = new THREE.Matrix4();
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const nonIndexed = list.some((x) => !x.geometry.index);
    const keepColor = !!(list[0].material as THREE.Material).vertexColors;
    const geos = list.map((x) => normalize(x.geometry.clone().applyMatrix4(m.multiplyMatrices(inv, x.matrixWorld)), nonIndexed, keepColor));
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const src = list[0];
    const out = new THREE.Mesh(merged, src.material);
    out.castShadow = src.castShadow;
    out.receiveShadow = src.receiveShadow;
    out.renderOrder = src.renderOrder;
    out.name = 'merged';
    root.add(out);
    for (const x of list) x.removeFromParent();
    saved += list.length - 1;
  }
  for (const d of dynamicChildren) saved += mergeStatic(d);
  return saved;
}

/**
 * 法线体检（启动时一次）：把零长度法线换成“从几何中心指向这个顶点”的方向。
 * 车削体的极点、截面收成一点的尖端、圆盘中心都会算出零法线；着色器里 normalize(0) = NaN，
 * 只要有一个像素正好落在这样的顶点上，NaN 就会被泛光模糊扩散成一整屏黑。在合批前统一处理，
 * 共享的几何体只处理一次。
 */
export function sanitizeNormals(root: THREE.Object3D): number {
  const seen = new Set<THREE.BufferGeometry>();
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  let fixed = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!(o as THREE.Mesh).isMesh || !g || seen.has(g)) return;
    seen.add(g);
    const n = g.attributes.normal as THREE.BufferAttribute | undefined;
    const p = g.attributes.position as THREE.BufferAttribute | undefined;
    if (!n || !p) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    c.copy(g.boundingSphere!.center);
    let changed = false;
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i);
      const y = n.getY(i);
      const z = n.getZ(i);
      if (Number.isFinite(x + y + z) && x * x + y * y + z * z > 1e-8) continue;
      v.fromBufferAttribute(p, i).sub(c);
      if (v.lengthSq() < 1e-12) v.set(0, 1, 0);
      v.normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      changed = true;
      fixed++;
    }
    if (changed) n.needsUpdate = true;
  });
  return fixed;
}
