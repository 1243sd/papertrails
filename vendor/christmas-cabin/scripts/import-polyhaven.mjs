#!/usr/bin/env node
/**
 * 把 assets-src/<来源>/<id>/ 里下载好的 glTF 模型（polyhaven/ = Poly Haven CC0；sketchfab/ = Sketchfab CC BY，
 * 署名信息从 glTF 的 asset.extras 读）转成壁纸能在 file:// 下用的形式：
 *   - 节点上的变换（Sketchfab 导出的模型都带缩放 / 换轴矩阵）在导入时直接烘焙进顶点，运行时 y 朝上、单位米
 *   - 几何：位置 / 法线 / UV / 索引量化后（16 位位置与 UV、8 位法线）以 base64 写进 src/models/data/<id>.ts，
 *     随主程序一起打包。three.js 的 GLTFLoader 用 fetch 读文件，而 fetch 在 file:// 下一律失败，所以不走它
 *   - 贴图：原样复制到 public/models/<id>/，运行时用 <img> 加载（和油画、地毯同一个入口）
 * 用法：node scripts/import-polyhaven.mjs ArmChair_01 wicker_basket_01 Lantern_01
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ids = process.argv.slice(2);
if (!ids.length) {
  console.error('用法：node scripts/import-polyhaven.mjs <assetId> ...');
  process.exit(1);
}

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
/** 节点自身的矩阵：matrix，或 translation × rotation × scale */
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
function bakePoints(p, m) {
  if (m.every((v, i) => v === IDENTITY[i])) return p;
  const o = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
    for (let r = 0; r < 3; r++) o[i + r] = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r];
  }
  return o;
}
/** 法线用逆转置；这里的模型只有旋转 + 等比缩放，直接用线性部分再归一化即可（非等比缩放时报错） */
function bakeNormals(n, m) {
  if (m.every((v, i) => v === IDENTITY[i])) return n; // 不带变换的模型（Poly Haven）保持原样
  const len = (c) => Math.hypot(m[c], m[c + 1], m[c + 2]);
  const [a, b, c] = [len(0), len(4), len(8)];
  if (Math.abs(a - b) > 1e-4 * a || Math.abs(a - c) > 1e-4 * a) throw new Error('节点带非等比缩放，法线烘焙需要逆转置矩阵');
  const o = new Float32Array(n.length);
  for (let i = 0; i < n.length; i += 3) {
    const [x, y, z] = [n[i], n[i + 1], n[i + 2]];
    const v = [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z);
    const l = Math.hypot(...v) || 1;
    for (let r = 0; r < 3; r++) o[i + r] = v[r] / l;
  }
  return o;
}

for (const id of ids) {
  const source = ['polyhaven', 'sketchfab'].find((d) => fs.existsSync(path.join(root, 'assets-src', d, id)));
  if (!source) throw new Error(`${id}: assets-src/polyhaven/ 和 assets-src/sketchfab/ 下都没有这个目录`);
  const dir = path.join(root, 'assets-src', source, id);
  const gltfFile = fs.readdirSync(dir).find((f) => f.endsWith('.gltf'));
  const gltf = JSON.parse(fs.readFileSync(path.join(dir, gltfFile), 'utf8'));
  const bin = fs.readFileSync(path.join(dir, gltf.buffers[0].uri));
  const read = (ai) => {
    const acc = gltf.accessors[ai];
    const bv = gltf.bufferViews[acc.bufferView];
    const T = COMP[acc.componentType];
    const n = acc.count * SIZE[acc.type];
    const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    if (bv.byteStride && bv.byteStride !== SIZE[acc.type] * T.BYTES_PER_ELEMENT) throw new Error(`${id}: 交错存储的顶点数据暂不支持`);
    return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * T.BYTES_PER_ELEMENT));
  };
  const b64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');

  // 每个节点的世界矩阵（列主序 4×4，和 glTF 一致）
  const world = new Map();
  const visit = (ni, parent) => {
    const m = mul(parent, local(gltf.nodes[ni]));
    world.set(ni, m);
    for (const c of gltf.nodes[ni].children ?? []) visit(c, m);
  };
  for (const ni of gltf.scenes[gltf.scene ?? 0].nodes) visit(ni, IDENTITY);

  const meshes = [];
  for (const [ni, node] of gltf.nodes.entries()) {
    if (node.mesh === undefined) continue;
    const M = world.get(ni);
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const pos = bakePoints(read(prim.attributes.POSITION), M);
      const nor = bakeNormals(read(prim.attributes.NORMAL), M);
      const uv = read(prim.attributes.TEXCOORD_0);
      const idx = read(prim.indices);
      // 位置：按包围盒量化到 int16
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i++) {
        min[i % 3] = Math.min(min[i % 3], pos[i]);
        max[i % 3] = Math.max(max[i % 3], pos[i]);
      }
      const qp = new Int16Array(pos.length);
      for (let i = 0; i < pos.length; i++) {
        const k = i % 3;
        const span = max[k] - min[k] || 1;
        qp[i] = Math.round(((pos[i] - min[k]) / span) * 65534 - 32767);
      }
      // 法线：int8
      const qn = new Int8Array(nor.length);
      for (let i = 0; i < nor.length; i++) qn[i] = Math.round(Math.max(-1, Math.min(1, nor[i])) * 127);
      // UV：按范围量化到 uint16
      let umin = Infinity;
      let umax = -Infinity;
      for (const v of uv) {
        umin = Math.min(umin, v);
        umax = Math.max(umax, v);
      }
      const qu = new Uint16Array(uv.length);
      for (let i = 0; i < uv.length; i++) qu[i] = Math.round(((uv[i] - umin) / (umax - umin || 1)) * 65535);
      const mat = gltf.materials[prim.material];
      meshes.push({
        material: mat.name,
        blend: mat.alphaMode === 'BLEND',
        min,
        max,
        uvRange: [umin, umax],
        position: b64(qp),
        normal: b64(qn),
        uv: b64(qu),
        index: b64(idx),
        index32: idx instanceof Uint32Array,
      });
    }
  }
  // 材质 → 贴图文件名（颜色 / 法线 / ARM = 环境光遮蔽 R、粗糙度 G、金属度 B）
  const tex = (t) => (t ? path.basename(gltf.images[gltf.textures[t.index].source].uri) : null);
  const materials = Object.fromEntries(
    gltf.materials.map((m) => [m.name, { diff: tex(m.pbrMetallicRoughness?.baseColorTexture), nor: tex(m.normalTexture), arm: tex(m.pbrMetallicRoughness?.metallicRoughnessTexture) }]),
  );
  const outDir = path.join(root, 'src/models/data');
  fs.mkdirSync(outDir, { recursive: true });
  const ex = gltf.asset?.extras;
  const credit = source === 'polyhaven' ? `Poly Haven「${id}」（CC0，polyhaven.com/a/${id}）` : `「${ex?.title}」by ${ex?.author}，${ex?.license}，${ex?.source}`;
  const body = `/* 由 scripts/import-polyhaven.mjs 自动生成：${credit}。不要手改。 */
import type { ModelData } from '../polyhaven';

const data: ModelData = ${JSON.stringify({ id, materials, meshes })};
export default data;
`;
  fs.writeFileSync(path.join(outDir, `${id}.ts`), body);
  // 贴图
  const texOut = path.join(root, 'public/models', id);
  fs.mkdirSync(texOut, { recursive: true });
  for (const img of new Set(gltf.images.map((i) => i.uri))) fs.copyFileSync(path.join(dir, img), path.join(texOut, path.basename(img)));
  const size = fs.statSync(path.join(outDir, `${id}.ts`)).size;
  console.log(`${id}: ${meshes.length} 个网格，${meshes.reduce((s, m) => s + Buffer.from(m.index, 'base64').length / (m.index32 ? 12 : 6), 0)} 个三角形；几何数据 ${(size / 1024).toFixed(0)} KB → src/models/data/${id}.ts；贴图 → public/models/${id}/`);
}
