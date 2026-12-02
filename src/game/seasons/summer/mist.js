import * as THREE from 'three';

export const cloudNoise = `
  float cloudHash(vec2 p) {
    p = fract(p * vec2(137.241, 271.617));
    p += dot(p, p + 19.137);
    return fract(p.x * p.y);
  }
  float cloudNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x),
      mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0)), f.x), f.y);
  }
  float cloudFbm(vec2 p) {
    float n = cloudNoise(p) * 0.56;
    p = mat2(1.57, 1.15, -1.15, 1.57) * p + vec2(5.7, 1.9);
    n += cloudNoise(p) * 0.27;
    p = mat2(1.68, -1.1, 1.1, 1.68) * p + vec2(2.4, 8.1);
    return n + cloudNoise(p) * 0.17;
  }
`;

export function addMountainMist(scene) {
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time,
      cool: { value: new THREE.Color('#a6acc7') },
      peach: { value: new THREE.Color('#eec9c5') },
    },
    vertexShader: `
      attribute float density;
      attribute float phase;
      varying vec2 cloudUV;
      varying float cloudPhase;
      varying float cloudDensity;
      void main() {
        cloudUV = uv;
        cloudPhase = phase;
        cloudDensity = density;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 cool, peach;
      varying vec2 cloudUV;
      varying float cloudPhase;
      varying float cloudDensity;
      ${cloudNoise}

      void main() {
        float x = cloudUV.x, y = cloudUV.y;
        float drift = time * 0.027;
        float edge = smoothstep(0.0, 0.17, x) * (1.0 - smoothstep(0.83, 1.0, x));
        float crest = cloudNoise(vec2(x * 6.1 - drift, cloudPhase));
        float middle = 0.50 + (crest - 0.50) * 0.28 + sin(x * 7.7 + cloudPhase) * 0.075;
        float puffs = cloudFbm(vec2(x * 10.6 - drift, y * 3.6 + cloudPhase * 1.44));
        float width = 0.23 + 0.18 * crest;
        float plume = 1.0 - smoothstep(width * 0.20, width, abs(y - middle) + (0.53 - puffs) * 0.34);
        float opening = smoothstep(0.20, 0.68, puffs + crest * 0.17);
        float alpha = edge * plume * opening * cloudDensity;
        vec3 tint = mix(cool, peach, smoothstep(0.19, 0.81, y + puffs * 0.16));
        gl_FragColor = vec4(tint, alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const banks = [
    [-238, 9.1, -206, 113, 11.2, .36, -.11],
    [137, 9.5, -202, 134, 11.6, .40, .09],
    [-156, 8.1, -203, 117, 11.5, .42, -.14],
    [-65, 8.4, -197, 131, 10.0, .56, .05],
    [35, 7.35, -205, 132, 10.8, .48, .12],
    [-116, 15.4, -244, 132, 12.7, .65, -.09],
    [-23, 16.9, -247, 115, 13.0, .64, .12],
    [63, 15.9, -261, 97, 11.1, .48, -.06],
    [-221, 17.8, -253, 136, 12.9, .51, .13],
    [163, 16.4, -251, 121, 12.0, .49, -.16],
    [-138, 26.9, -304, 116, 13.4, .50, -.14],
    [-51, 28.6, -303, 136, 13.8, .56, .06],
    [37, 24.9, -313, 104, 11.3, .48, .14],
    [-221, 25.6, -311, 115, 12.8, .43, .15],
    [143, 27.1, -307, 121, 13.0, .46, -.10],
  ];
  const mist = new THREE.Group();
  mist.name = 'summer-mountain-mist';
  for (const [i, [x, y, z, width, height, density, rotation]] of banks.entries()) {
    const geometry = new THREE.PlaneGeometry(width, height, 12, 1);
    const points = geometry.attributes.position;
    for (let col = 0; col < points.count; col++) {
      const s = points.getX(col) / width;
      points.setZ(col, Math.sin(s * Math.PI) * 5.2);
    }
    geometry.setAttribute('density', new THREE.Float32BufferAttribute(Array(points.count).fill(density), 1));
    geometry.setAttribute('phase', new THREE.Float32BufferAttribute(Array(points.count).fill(i * 3.71 + .72), 1));
    const cloud = new THREE.Mesh(geometry, material);
    cloud.position.set(x, y, z);
    cloud.rotation.y = rotation;
    mist.add(cloud);
  }
  scene.add(mist);
  return (elapsed, night) => {
    time.value = elapsed;
    material.uniforms.cool.value.setHex(night ? 0x7086b7 : 0xa6acc7);
    material.uniforms.peach.value.setHex(night ? 0x9caacb : 0xeec9c5);
  };
}
