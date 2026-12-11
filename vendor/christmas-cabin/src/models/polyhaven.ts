/**
 * Poly Haven（CC0）模型的运行时入口：几何随主程序打包（scripts/import-polyhaven.mjs 量化 + base64），
 * 贴图在 public/models/<id>/，用 <img> 加载（file:// 下唯一可靠的方式，和油画、地毯同一个入口）。
 *   - 启动时先用中性占位贴图显示（着色器分支固定，换贴图不重编译）；真实贴图到位后替换
 *   - glTF 的贴图 UV 原点在左上：flipY = false
 *   - ARM 贴图：R = 环境光遮蔽、G = 粗糙度、B = 金属度（three 的 aoMap / roughnessMap / metalnessMap 正好按这三个通道取）
 */
import * as THREE from 'three';
import { getMaxAnisotropy } from '../textures/procedural';
import { loadLocalImage } from '../textures/localImage';

export interface ModelMesh {
  material: string;
  blend: boolean;
  min: number[];
  max: number[];
  uvRange: [number, number];
  position: string;
  normal: string;
  uv: string;
  index: string;
  index32: boolean;
}

export interface ModelData {
  id: string;
  materials: Record<string, { diff: string | null; nor: string | null; arm: string | null }>;
  meshes: ModelMesh[];
}

function bytes(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** 量化数据 → 普通 float 几何 */
export function modelGeometry(m: ModelMesh): THREE.BufferGeometry {
  const qp = new Int16Array(bytes(m.position));
  const pos = new Float32Array(qp.length);
  for (let i = 0; i < qp.length; i++) {
    const k = i % 3;
    pos[i] = m.min[k] + ((qp[i] + 32767) / 65534) * (m.max[k] - m.min[k]);
  }
  const qn = new Int8Array(bytes(m.normal));
  const nor = new Float32Array(qn.length);
  for (let i = 0; i < qn.length; i += 3) {
    const x = qn[i] / 127;
    const y = qn[i + 1] / 127;
    const z = qn[i + 2] / 127;
    const l = Math.hypot(x, y, z) || 1;
    nor[i] = x / l;
    nor[i + 1] = y / l;
    nor[i + 2] = z / l;
  }
  const qu = new Uint16Array(bytes(m.uv));
  const uv = new Float32Array(qu.length);
  const [u0, u1] = m.uvRange;
  for (let i = 0; i < qu.length; i++) uv[i] = u0 + (qu[i] / 65535) * (u1 - u0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(m.index32 ? new Uint32Array(bytes(m.index)) : new Uint16Array(bytes(m.index)), 1));
  g.computeBoundingSphere();
  return g;
}

/** 1×1 占位贴图（颜色 / 平坦法线 / ARM） */
function solid(r: number, g: number, b: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface ModelMaterialOptions {
  /** 占位期间（以及贴图读不到时）的底色 */
  fallback: THREE.ColorRepresentation;
  /** 着色器改造（例如只给布面重新上色），在贴图采样之后执行 */
  customize?: (mat: THREE.MeshStandardMaterial) => void;
  roughness?: number;
}

/** 一个 PBR 材质：颜色 / 法线 / ARM 三张贴图，先占位再换真图 */
export function modelMaterial(id: string, files: { diff: string | null; nor: string | null; arm: string | null }, opts: ModelMaterialOptions): THREE.MeshStandardMaterial {
  const arm = solid(255, 200, 0, false);
  const mat = new THREE.MeshStandardMaterial({
    color: opts.fallback,
    map: solid(255, 255, 255, true),
    normalMap: solid(128, 128, 255, false),
    roughnessMap: arm,
    metalnessMap: arm,
    aoMap: arm,
    roughness: opts.roughness ?? 1,
    metalness: 1,
  });
  opts.customize?.(mat);
  const swap = (file: string | null, srgb: boolean, apply: (t: THREE.Texture) => void) => {
    if (!file) return;
    void loadLocalImage(`models/${id}/${file}`, `模型 ${id}`).then((img) => {
      if (!img) return;
      const t = new THREE.Texture(img);
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = getMaxAnisotropy();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      apply(t);
    });
  };
  swap(files.diff, true, (t) => {
    mat.map = t;
    mat.color.set('#ffffff');
  });
  swap(files.nor, false, (t) => (mat.normalMap = t));
  swap(files.arm, false, (t) => {
    mat.roughnessMap = t;
    mat.metalnessMap = t;
    mat.aoMap = t;
  });
  return mat;
}

export interface BuildOptions {
  materials: Record<string, ModelMaterialOptions | 'glass'>;
}

/** 整个模型 → Group（每个材质一个网格；玻璃用简单的透明材质） */
export function buildModel(data: ModelData, opts: BuildOptions): THREE.Group {
  const g = new THREE.Group();
  g.name = `model-${data.id}`;
  for (const m of data.meshes) {
    const o = opts.materials[m.material];
    const mat =
      o === 'glass'
        ? new THREE.MeshPhysicalMaterial({ color: '#f4ead8', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
        : modelMaterial(data.id, data.materials[m.material], o ?? { fallback: '#8a7a68' });
    const mesh = new THREE.Mesh(modelGeometry(m), mat);
    mesh.castShadow = o !== 'glass';
    mesh.receiveShadow = true;
    if (o === 'glass') mesh.renderOrder = 3;
    g.add(mesh);
  }
  return g;
}
