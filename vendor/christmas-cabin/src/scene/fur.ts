/**
 * 壳层绒毛（shell fur）：给一个网格加上 N 层沿法线逐层外扩的“壳”，每层按毛簇噪声镂空，
 * 叠起来就是一根根短绒毛——毛绒玩具、猫毛、袜口白绒都用它。
 *
 * 性能：所有壳层是同一个 InstancedMesh（1 个绘制调用），层号取 gl_InstanceID，不额外上传数据；
 * 镂空用 discard（不透明渲染，不需要排序、不写透明队列）；不投影。
 * 壳层挂在原网格下面，跟着原网格一起动（猫的呼吸、小熊被捏时的形变都自动同步）。
 */
import * as THREE from 'three';
import { addGlow, type GlowUniforms } from './helpers';
import { markDynamic } from './mergeStatic';

export interface FurOptions {
  /** 毛长（网格局部单位） */
  length: number;
  /** 每个 UV 单位里的毛簇数 [u, v]：按网格实际尺寸换算成“每簇约 1–2 mm” */
  density: [number, number];
  /** 壳层数，默认 10 */
  layers?: number;
  /** 毛色（乘在贴图上）；不传则沿用原材质的 color */
  color?: THREE.ColorRepresentation;
  /** 毛尖颜色偏移（例如更浅的毛尖），默认与毛色相同 */
  tipColor?: THREE.ColorRepresentation;
  /** 末端下垂量（局部单位），默认 0 */
  gravity?: number;
  /** 根部压暗程度（自阴影），0..1，默认 0.45 */
  rootShade?: number;
  /** 毛簇稀疏度 0..1：越大越稀，默认 0.15 */
  sparse?: number;
  /** 与原网格共用的假反射光（原材质加了 addGlow 时，壳层也要一起亮） */
  glow?: GlowUniforms;
  /** 每簇毛的明暗差异 0..1（羊皮这类天然毛色不均的毛），默认 0 */
  variation?: number;
  /**
   * 压痕（最多 8 个）：[u, v, 半径]（UV 坐标）。圆内的毛被压平（只留最底下一层）、颜色变暗——
   * 东西放在长毛上时用，毛不会从物体里穿出来
   */
  press?: [number, number, number][];
}

const MAX_PRESS = 8;

export function addFur(base: THREE.Mesh, opts: FurOptions): THREE.InstancedMesh {
  const layers = opts.layers ?? 10;
  const src = (Array.isArray(base.material) ? base.material[0] : base.material) as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardMaterial({
    map: src.map ?? null,
    color: opts.color !== undefined ? new THREE.Color(opts.color) : src.color.clone(),
    roughness: 1,
    metalness: 0,
  });
  const uniforms = {
    uFurLayers: { value: layers },
    uFurLength: { value: opts.length },
    uFurGravity: { value: opts.gravity ?? 0 },
    uFurDensity: { value: new THREE.Vector2(...opts.density) },
    uFurRoot: { value: 1 - (opts.rootShade ?? 0.45) },
    uFurSparse: { value: opts.sparse ?? 0.15 },
    uFurTip: { value: new THREE.Color(opts.tipColor ?? mat.color) },
    uFurVar: { value: opts.variation ?? 0 },
    uFurPress: { value: Array.from({ length: MAX_PRESS }, (_, i) => new THREE.Vector3(...(opts.press?.[i] ?? [0, 0, 0]))) },
  };
  const pressCount = Math.min(MAX_PRESS, opts.press?.length ?? 0);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFurLayers;
        uniform float uFurLength;
        uniform float uFurGravity;
        varying float vFurK;
        varying vec2 vFurUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFurK = (float(gl_InstanceID) + 1.0) / uFurLayers;
        vFurUv = uv;
        transformed += normalize(objectNormal) * (uFurLength * vFurK);
        transformed.y -= uFurGravity * vFurK * vFurK;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec2 uFurDensity;
        uniform float uFurRoot;
        uniform float uFurSparse;
        uniform vec3 uFurTip;
        uniform float uFurVar;
        uniform vec3 uFurPress[${MAX_PRESS}];
        varying float vFurK;
        varying vec2 vFurUv;
        float furHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 g = vFurUv * uFurDensity;
          vec2 cell = floor(g);
          vec2 f = fract(g) - 0.5;
          // 每簇随机长度 + 圆形截面（越往外越细），稀疏度控制空隙
          float h = furHash(cell);
          float len = mix(uFurSparse, 1.0, h);
          float r = length(f + (vec2(furHash(cell + 7.1), furHash(cell + 3.3)) - 0.5) * 0.3);
          if (vFurK > len || r > 0.62 * (1.0 - vFurK * 0.75)) discard;
          #if ${pressCount} > 0
          for (int i = 0; i < ${pressCount}; i++) {
            vec3 pr = uFurPress[i];
            float pd = length(vFurUv - pr.xy) / pr.z;
            // 压痕内：只留最底下一层（被压扁的毛），越靠中心越暗；边缘 15% 渐变，像被压弯的毛
            if (pd < 1.0) {
              if (vFurK > mix(0.08, 1.0, smoothstep(0.85, 1.0, pd))) discard;
              diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.4, 1.0, pd));
            }
          }
          #endif
          diffuseColor.rgb *= mix(1.0 - uFurVar, 1.0, furHash(cell + 11.3));
          diffuseColor.rgb *= mix(uFurRoot, 1.0, vFurK);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uFurTip / max(diffuse, vec3(0.001)), vFurK * vFurK);
        }`,
      );
  };
  mat.customProgramCacheKey = () => `shell-fur-p${pressCount}`;
  if (opts.glow) addGlow(mat, opts.glow);

  const shells = new THREE.InstancedMesh(base.geometry, mat, layers);
  // 所有实例矩阵都是单位矩阵：层间外扩完全在着色器里做
  const I = new THREE.Matrix4();
  for (let i = 0; i < layers; i++) shells.setMatrixAt(i, I);
  shells.instanceMatrix.needsUpdate = true;
  shells.castShadow = false;
  shells.receiveShadow = true;
  // 壳层包围球按毛长放大，避免视锥剔除误判
  shells.frustumCulled = false;
  shells.name = 'fur';
  // 原网格不能被静态合批（合批会把它连同壳层一起移出场景）
  markDynamic(base);
  base.add(shells);
  return shells;
}
