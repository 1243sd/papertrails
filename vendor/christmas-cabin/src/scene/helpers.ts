import * as THREE from 'three';

/**
 * 按“世界尺寸”重写 UV（单位：米）：每个顶点按法线主轴做平面投影。
 * 让同一张木纹 / 墙纸贴图在不同尺寸的盒子上保持一致的纹理密度，不被拉伸。
 * grainAxis：木纹方向（让 u 沿这个轴走）。
 */
export function worldUV(geo: THREE.BufferGeometry, grainAxis: 'x' | 'y' | 'z' = 'x', scale = 1): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let a: number;
    let b: number;
    let axA: 'x' | 'y' | 'z';
    if (nx >= ny && nx >= nz) {
      a = z;
      b = y;
      axA = 'z';
    } else if (ny >= nz) {
      a = x;
      b = z;
      axA = 'x';
    } else {
      a = x;
      b = y;
      axA = 'x';
    }
    // 投影平面内两个轴：如果木纹轴在平面内而不是 a，则交换
    const planeAxes = nx >= ny && nx >= nz ? ['z', 'y'] : ny >= nz ? ['x', 'z'] : ['x', 'y'];
    if (planeAxes.includes(grainAxis) && axA !== grainAxis) {
      const t = a;
      a = b;
      b = t;
    }
    uv[i * 2] = a * scale;
    uv[i * 2 + 1] = b * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export interface MeshOpts {
  cast?: boolean;
  receive?: boolean;
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], { cast = true, receive = true }: MeshOpts = {}): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

/** 以中心为原点的盒子，返回已摆放好的 Mesh */
export function boxAt(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts?: MeshOpts & { grain?: 'x' | 'y' | 'z' },
): THREE.Mesh {
  const geo = worldUV(new THREE.BoxGeometry(w, h, d), opts?.grain ?? (h > w ? 'y' : 'x'));
  const m = mesh(geo, mat, opts);
  m.position.set(x, y, z);
  return m;
}

/**
 * 沿曲线的渐细圆管（猫尾巴、拐杖糖等）。UV：u 沿曲线 0→1，v 绕管一圈 0→1。
 * radius 可以是常数或 t(0..1) 的函数。
 */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubular: number,
  radial: number,
  radius: number | ((t: number) => number),
  capEnd = true,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, p);
    const r = typeof radius === 'number' ? radius : radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(-Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize();
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nor.push(n.x, n.y, n.z);
      uv.push(t, j / radial);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = (i + 1) * (radial + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  if (capEnd) {
    // 末端用一个圆顶收口
    curve.getPointAt(1, p);
    const tan = curve.getTangentAt(1);
    const r = typeof radius === 'number' ? radius : radius(1);
    const c = pos.length / 3;
    pos.push(p.x + tan.x * r * 0.6, p.y + tan.y * r * 0.6, p.z + tan.z * r * 0.6);
    nor.push(tan.x, tan.y, tan.z);
    uv.push(1, 0.5);
    const last = tubular * (radial + 1);
    for (let j = 0; j < radial; j++) idx.push(last + j, c, last + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * 简单“炉火反射光”补丁：给材质加一个无阴影、零光源开销的暖色衰减光斑，
 * 按世界坐标距离计算（模拟火光照在炉膛砖墙、炉台上的效果）。
 */
export interface GlowUniforms {
  uGlowPos: { value: THREE.Vector3 };
  uGlowColor: { value: THREE.Color };
  uGlowStrength: { value: number };
  uGlowRadius: { value: THREE.Vector3 };
}

export function createGlowUniforms(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius: THREE.Vector3): GlowUniforms {
  return {
    uGlowPos: { value: pos.clone() },
    uGlowColor: { value: new THREE.Color(color) },
    uGlowStrength: { value: 1 },
    uGlowRadius: { value: radius.clone() },
  };
}

/** 每个材质身上挂了哪些光斑（WeakMap：不放进 userData，材质 clone 时不会被 JSON 深拷贝坏） */
const glowsOf = new WeakMap<THREE.Material, GlowUniforms[]>();

/**
 * 给材质叠加一个光斑；同一材质可以叠多个（例如书架：落地灯侧光 + 书架顶画灯），
 * 第 i 个光斑的 uniform 名带后缀 i，着色器里逐个累加。
 */
export function addGlow(material: THREE.MeshStandardMaterial, glow: GlowUniforms): void {
  const list = glowsOf.get(material);
  if (list) {
    // 已经改造过：只追加光斑，缓存键跟着变（光斑个数不同 = 不同的着色器）
    list.push(glow);
    return;
  }
  const glows = [glow];
  glowsOf.set(material, glows);
  const prev = material.onBeforeCompile;
  // 缓存键必须叠加在原有键上：材质若已有自己的着色器改造（如书脊），不能和普通 glow 材质共用同一个编译程序
  const baseKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    let decl = 'varying vec3 vGlowWorld;';
    let sum = '';
    glows.forEach((gl, i) => {
      shader.uniforms[`uGlowPos${i}`] = gl.uGlowPos;
      shader.uniforms[`uGlowColor${i}`] = gl.uGlowColor;
      shader.uniforms[`uGlowStrength${i}`] = gl.uGlowStrength;
      shader.uniforms[`uGlowRadius${i}`] = gl.uGlowRadius;
      decl += `
uniform vec3 uGlowPos${i};
uniform vec3 uGlowColor${i};
uniform float uGlowStrength${i};
uniform vec3 uGlowRadius${i};`;
      sum += `
        {
          vec3 gd = (vGlowWorld - uGlowPos${i}) / uGlowRadius${i};
          totalEmissiveRadiance += diffuseColor.rgb * uGlowColor${i} * (uGlowStrength${i} * exp(-dot(gd, gd)));
        }`;
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vGlowWorld;`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        #ifdef USE_INSTANCING
          vGlowWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vGlowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${decl}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${sum}`);
  };
  material.customProgramCacheKey = () => `${baseKey}|glow${glows.length}`;
}

/**
 * 炉膛内壁专用：不参与常规光照（避免炉火点光把炉膛照成一片平涂橙色），
 * 亮度完全由“离火床的距离 + 越往上越黑的烟熏”决定，并跟随炉火闪烁。
 */
export function fireboxMaterial(map: THREE.Texture, glow: GlowUniforms): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlowWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGlowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGlowWorld;
        uniform vec3 uGlowPos;
        uniform vec3 uGlowColor;
        uniform float uGlowStrength;
        uniform vec3 uGlowRadius;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 gd = (vGlowWorld - uGlowPos) / (uGlowRadius * vec3(0.9, 1.1, 1.2));
          float g = exp(-dot(gd, gd));
          float soot = (1.0 - smoothstep(0.12, 0.95, vGlowWorld.y));
          outgoingLight = diffuseColor.rgb * uGlowColor * (0.04 + uGlowStrength * g * 1.5) * soot;
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'firebox';
  return mat;
}
