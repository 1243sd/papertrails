/**
 * 缎带蝴蝶结（全场景唯一实现：礼盒、拐杖糖、小熊领结都用它）。
 * 缎带 = 圆管沿路径扫掠后，在“缎带宽度”方向拉伸、厚度方向保持很薄 → 一条有宽度、会翻折的扁带，
 * 不再是硬邦邦的圆环。两个立起的花瓣环 + 中心结 + 两条燕尾飘带。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh, taperedTube } from './helpers';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface BowOptions {
  /** 缎带宽度（米） */
  width: number;
  /** 飘带平铺在盒盖上（礼盒用）；否则自然下垂（领结、拐杖糖用） */
  tailsFlat?: boolean;
  /** 花瓣环大小相对缎带宽度的倍数，默认 2.4 */
  loopScale?: number;
}

/** 返回原点在蝴蝶结中心的网格（一个几何、一个材质、一个绘制调用） */
export function ribbonBow(mat: THREE.Material, opts: BowOptions): THREE.Mesh {
  const w = opts.width;
  const L = w * (opts.loopScale ?? 2.4);
  const thick = Math.max(0.0012, w * 0.08);
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    // 花瓣环：在 xy 平面里绕一圈的水滴形，微微向后仰
    const loop = new THREE.CatmullRomCurve3(
      [V(0, 0, 0), V(s * 0.45 * L, 0.42 * L, 0), V(s * L, 0.34 * L, 0), V(s * 1.02 * L, 0.02 * L, 0), V(s * 0.55 * L, -0.12 * L, 0), V(s * 0.08 * L, -0.02 * L, 0)],
      true,
      'centripetal',
    );
    const g = taperedTube(loop, 48, 8, thick, false);
    g.scale(1, 1, (w * 0.5) / thick);
    g.rotateX(-0.35);
    g.rotateY(s * 0.25);
    parts.push(g);
    // 飘带
    if (opts.tailsFlat) {
      const tail = new THREE.CatmullRomCurve3([V(0, 0, 0), V(s * 0.45 * L, -0.02 * L, 0.35 * L), V(s * 0.75 * L, -0.06 * L, 0.85 * L)]);
      const tg = taperedTube(tail, 20, 8, (t) => w * 0.5 * (1 - 0.15 * t), false);
      tg.scale(1, thick / (w * 0.5), 1);
      parts.push(tg);
    } else {
      const tail = new THREE.CatmullRomCurve3([V(0, 0, 0.002), V(s * 0.3 * L, -0.55 * L, 0.03 * L), V(s * 0.5 * L, -1.15 * L, 0)]);
      const tg = taperedTube(tail, 20, 8, thick, false);
      tg.scale(1, 1, (w * 0.5) / thick);
      parts.push(tg);
    }
  }
  const knot = new THREE.SphereGeometry(1, 16, 12);
  knot.scale(w * 0.42, w * 0.46, w * 0.36);
  parts.push(knot);
  // taperedTube 与 Sphere 都是带索引、有 position / normal / uv 的几何；scale() 已经同步变换了法线
  const geo = mergeGeometries(parts)!;
  return mesh(geo, mat, { cast: false });
}
