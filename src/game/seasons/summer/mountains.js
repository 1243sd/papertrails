import * as THREE from 'three';

export const mountainRetreat = 38;
const columns = 244;
const rows = 60;

export function ridgeHeightAt(mesh, x, z) {
  const positions = mesh.geometry.attributes.position;
  const rowSize = columns + 1;
  const x0 = positions.getX(0), z0 = positions.getZ(0);
  const u = (x - mesh.position.x - x0) * columns / (positions.getX(columns) - x0);
  const v = (z - mesh.position.z - z0) * rows / (positions.getZ(rows * rowSize) - z0);
  if (u < 0 || u > columns || v < 0 || v > rows) return -Infinity;
  const col = Math.min(columns - 1, Math.floor(u)), row = Math.min(rows - 1, Math.floor(v));
  const index = row * rowSize + col;
  const s = u - col, t = v - row;
  const near = positions.getY(index), right = positions.getY(index + 1);
  const left = positions.getY(index + rowSize), far = positions.getY(index + rowSize + 1);
  return mesh.position.y + (s + t <= 1
    ? near + s * (right - near) + t * (left - near)
    : far + (1 - s) * (left - far) + (1 - t) * (right - far));
}

function ridgeShadow(positions, index, width, depth, sun) {
  const baseColumn = index % (columns + 1);
  const baseRow = Math.floor(index / (columns + 1));
  const dx = sun.x * columns / (2 * width), dz = sun.z * rows / (2 * depth);
  const surface = positions[index * 3 + 1];
  let occlusion = 0;
  for (let travel = 3.2; travel <= 97; travel += 3.2) {
    const u = baseColumn + dx * travel, v = baseRow + dz * travel;
    if (u < 0 || u >= columns || v < 0 || v >= rows) break;
    const col = Math.floor(u), row = Math.floor(v);
    const a = (row * (columns + 1) + col) * 3 + 1;
    const b = a + (columns + 1) * 3;
    const near = THREE.MathUtils.lerp(positions[a], positions[a + 3], u - col);
    const far = THREE.MathUtils.lerp(positions[b], positions[b + 3], u - col);
    const blocker = THREE.MathUtils.lerp(near, far, v - row);
    occlusion = Math.max(occlusion, blocker - surface - sun.y * travel);
    if (occlusion > 6.1) break;
  }
  return THREE.MathUtils.smoothstep(occlusion, .35, 6.1);
}

function ridge(name, x, z, width, depth, height, peaks, haze, sunlight, golden = false) {
  const positions = [], fields = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const u = col / columns * 2 - 1, v = row / rows * 2 - 1;
      let elevation = 0, shoulder = 0;
      for (const [cx, cz, h, w, d, angle] of peaks) {
        const across = u - cx + (v - cz) * angle + .024 * Math.sin(v * 7 + cx * 8);
        const forward = v - cz;
        const distance = Math.hypot(across / w, forward / (forward > 0 ? d : d * .73));
        const carving = h * Math.max(0, 1 - distance) ** .79;
        shoulder = Math.max(Math.min(elevation, carving), shoulder);
        elevation = Math.max(elevation, carving);
      }
      const field = u + v * .17 + .042 * Math.sin(v * 8 + u * 5.2);
      const ravine = Math.sin(field * 53 + v * 4.9) * .53 + Math.sin(field * 91 - v * 10.3) * .22;
      const ledges = Math.sin(u * 32 - v * 28 + Math.sin(u * 12 + v * 4) * .9);
      const stoneCuts = Math.sin(u * 117 + v * 28) * Math.sin(v * 70 - u * 33);
      const margin = THREE.MathUtils.smoothstep(1 - Math.abs(u), 0, .20)
        * THREE.MathUtils.smoothstep(1 - Math.abs(v), 0, .16);
      const heightRatio = (elevation + shoulder * .075)
        * (1 + ravine * .145 + ledges * .052 + stoneCuts * .025) * margin;
      positions.push(u * width, heightRatio * height - 1.2, v * depth);
      fields.push([u, v, heightRatio, ravine, ledges]);
      if (col === columns || row === rows) continue;
      const a = row * (columns + 1) + col, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const face = new THREE.Vector3();
  const color = new THREE.Color(), ice = new THREE.Color();
  const rockShadow = new THREE.Color('#4c536e'), rockLight = new THREE.Color('#948698');
  const grassShadow = new THREE.Color('#21523e'), grassLight = new THREE.Color('#7d9c55');
  const snowShadow = new THREE.Color('#a3add1'), snowLight = new THREE.Color('#fff2e4');
  const rust = new THREE.Color('#9b514c'), flame = new THREE.Color('#f46732'), gold = new THREE.Color('#ffc34a');
  const sunriseIce = new THREE.Color(), meadow = new THREE.Color(), mist = new THREE.Color('#a5b2cb');
  const colors = [], glows = [];
  for (const [i, [u, v, elevation, ravine, ledges]] of fields.entries()) {
    face.fromBufferAttribute(normals, i);
    const incidence = face.dot(sunlight);
    const shadow = ridgeShadow(positions, i, width, depth, sunlight);
    const exposure = THREE.MathUtils.smoothstep(incidence, -.29, .78) * (1 - shadow * .86);
    const altitude = elevation * height;
    const snowLine = (golden ? 41 : 33) + Math.sin(u * 19 - v * 7) * 3.6 + ledges * 2.0;
    const snowCover = THREE.MathUtils.smoothstep(altitude + face.y * 2.7 - Math.abs(ravine) * 2.2, snowLine, snowLine + 6.4);
    const cliff = 1 - THREE.MathUtils.smoothstep(face.y, .34, .83);
    const streak = Math.abs(ravine + .13 * Math.sin(u * 133 + v * 21));
    const outcrop = cliff * THREE.MathUtils.smoothstep(streak + Math.max(0, ledges) * .19, .32, .60);
    const frost = snowCover * (1 - outcrop * .82);
    color.copy(rockShadow).lerp(rockLight, exposure * (.80 + ledges * .10));
    const canopy = .47 + Math.sin(u * 86 + v * 36) * Math.sin(v * 56 - u * 27) * .22 + ravine * .14;
    meadow.copy(grassShadow).lerp(grassLight, exposure * .72 + canopy * .19);
    const treeLine = height <= 24 ? 21 : 15;
    const growth = 1 - THREE.MathUtils.smoothstep(altitude, treeLine, treeLine + 10.5);
    color.lerp(meadow, growth * (.86 + face.y * .14));
    ice.copy(snowShadow).lerp(snowLight, .18 + exposure * .79);
    const dawnLine = .50 + Math.sin(u * 17 + v * 6) * .05;
    const summit = golden ? snowCover * THREE.MathUtils.smoothstep(elevation + exposure * .073, dawnLine, dawnLine + .235) : 0;
    const facing = THREE.MathUtils.smoothstep(incidence, .045, .71) * (1 - shadow * .94);
    if (summit > 0) {
      sunriseIce.copy(rust).lerp(flame, THREE.MathUtils.smoothstep(facing, 0, .56));
      sunriseIce.lerp(gold, THREE.MathUtils.smoothstep(facing, .40, .95));
      ice.lerp(sunriseIce, summit * (.60 + facing * .40));
    }
    const valleyMist = (1 - THREE.MathUtils.smoothstep(elevation, .025, .44)) * .14;
    color.lerp(ice, Math.max(frost, summit * .87)).lerp(mist, (haze + valleyMist) * (1 - summit * .79));
    colors.push(color.r, color.g, color.b);
    if (golden) glows.push(summit * THREE.MathUtils.smoothstep(facing, .32, .87));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (golden) geometry.setAttribute('sunlight', new THREE.Float32BufferAttribute(glows, 1));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  mesh.position.set(x, 0, z);
  mesh.name = name;
  return mesh;
}

function addSummitGlow(scene, summit) {
  const surface = summit.geometry.attributes.position;
  const sunlight = summit.geometry.attributes.sunlight;
  const vertices = [], uv = [], strengths = [], indices = [];
  for (let col = 0; col <= columns; col++) {
    let highest = col;
    for (let row = 1; row <= rows; row++) {
      const candidate = row * (columns + 1) + col;
      if (surface.getY(candidate) > surface.getY(highest)) highest = candidate;
    }
    const strength = sunlight.getX(highest);
    const height = surface.getY(highest);
    const x = surface.getX(highest), z = surface.getZ(highest);
    vertices.push(x, height - .23, z + 1.35, x, height + .95 + strength * 3.3, z + 1.35);
    uv.push(col / columns, 0, col / columns, 1);
    strengths.push(strength, strength);
    if (col < columns) {
      const a = col * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strengths, 1));
  geometry.setIndex(indices);
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { time, tint: { value: new THREE.Color('#ff873e') } },
    vertexShader: `
      attribute float strength;
      varying vec2 veilUV;
      varying float lightReach;
      void main() {
        veilUV = uv;
        lightReach = strength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 tint;
      varying vec2 veilUV;
      varying float lightReach;
      void main() {
        float falloff = 1.0 - smoothstep(0.01, 1.0, veilUV.y);
        float shimmer = 0.86 + 0.14 * sin(veilUV.x * 31.0 - time * 0.83);
        gl_FragColor = vec4(tint, falloff * falloff * lightReach * shimmer * 0.45);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const glow = new THREE.Mesh(geometry, material);
  glow.name = 'summer-sunrise-halo';
  glow.position.copy(summit.position);
  scene.add(glow);
  return (elapsed) => { time.value = elapsed; };
}

function panorama(name, x, z, width, originalWidth, depth, height, peaks, haze, sunlight, golden = false) {
  const ratio = originalWidth / width;
  const phase = height * .037;
  const wings = [-.96, -.79, -.64, -.48, .48, .63, .79, .95].map((offset, i) => {
    const a = phase + i * 2.39;
    return [offset + Math.sin(a) * .023, -.079 + Math.cos(a) * .119, .76 + Math.sin(a * 1.39) * .13,
      .185 + Math.cos(a) * .027, .74 + Math.sin(a * .83) * .09, Math.cos(a * 1.12) * .145];
  });
  const middle = peaks.map(([u, v, h, w, d, slant]) => [u * ratio, v, h, w * ratio, d, slant * ratio]);
  return ridge(name, x, z, width, depth, height, [...wings, ...middle], haze, sunlight, golden);
}

export function addSummerMountains(scene, sunlight) {
  const summit = panorama('summer-golden-peak', -67, -349, 397, 155, 51, 68, [
    [-.88, .05, .53, .30, .69, -.14], [-.68, -.07, .78, .28, .81, .16],
    [-.43, -.12, .91, .31, .83, -.18], [-.24, -.055, .72, .35, .75, .17],
    [-.06, -.161, 1, .29, .83, -.14], [.15, -.09, .83, .31, .76, .23],
    [.41, -.15, .89, .29, .73, -.18], [.67, -.07, .68, .33, .74, .24],
    [.89, .082, .47, .28, .69, -.11],
  ], .38, sunlight, true);
  scene.add(
    summit,
    panorama('summer-blue-ridge', -54, -283, 330, 143, 43, 43, [
      [-.92, .068, .51, .33, .72, .19], [-.71, -.08, .76, .36, .73, -.13],
      [-.46, -.135, .85, .37, .81, .17], [-.23, -.09, .74, .34, .77, -.21],
      [.025, .025, .89, .36, .74, .07], [.25, -.113, .80, .36, .77, -.15],
      [.48, -.043, .81, .35, .68, .21], [.70, -.121, .86, .35, .78, -.19],
      [.92, .033, .48, .31, .71, .11],
    ], .40, sunlight),
    panorama('summer-green-foothill', -40, -227, 281, 132, 36, 24, [
      [-.90, .12, .42, .38, .64, .14], [-.71, -.053, .65, .36, .78, -.13],
      [-.48, -.07, .71, .37, .80, .15], [-.22, .06, .58, .36, .71, -.15],
      [.04, -.07, .84, .39, .81, .16], [.29, .022, .70, .39, .73, .16],
      [.55, -.06, .67, .36, .74, -.19], [.79, .08, .58, .35, .67, .05],
      [.95, .115, .29, .27, .66, -.06],
    ], .23, sunlight),
    panorama('summer-lakeside-hills', -44, -197, 259, 139, 30, 12.9, [
      [-.91, .10, .38, .34, .67, -.09], [-.68, -.01, .70, .39, .73, .14],
      [-.35, -.09, .86, .42, .76, -.12], [-.01, .008, .51, .39, .75, .15],
      [.30, -.10, .75, .38, .71, -.17], [.61, .049, .65, .36, .72, .12],
      [.86, .10, .37, .33, .65, -.11],
    ], .16, sunlight),
  );
  return addSummitGlow(scene, summit);
}
