import * as THREE from 'three';

function unitNoise(seed) {
  const value = Math.sin(seed * 91.713 + 17.57) * 43813.37;
  return value - Math.floor(value);
}

function crystalSites(model, crystals, limit) {
  const modelInverse = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const transform = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();
  const point = new THREE.Vector3();
  const cells = new Map();
  for (const mesh of new Set(crystals)) {
    const { index } = mesh.geometry;
    const position = mesh.geometry.getAttribute('position');
    transform.multiplyMatrices(modelInverse, mesh.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 15) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(transform);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(transform);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(transform);
      point.copy(a).multiplyScalar(.28).addScaledVector(b, .31).addScaledVector(c, .41);
      if (point.y < 9) continue;
      normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      if (normal.lengthSq() < .0004) continue;
      normal.normalize();
      const key = [
        Math.floor(point.x / 5), Math.floor(point.y / 6),
        Math.floor(point.z / 6), Math.sign(normal.z),
      ].join(',');
      const score = unitNoise(point.x * .37 + point.y * 3.7 + point.z * 1.1);
      if (!cells.has(key) || score > cells.get(key).score) {
        cells.set(key, { position: point.clone().addScaledVector(normal, .048), normal: normal.clone(), score });
      }
    }
  }
  return [...cells.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

export function addCastleCrystalGlints(model, crystals, quality) {
  const sites = crystalSites(model, crystals, quality === 'low' ? 84 : 116);
  const palette = ['#dff3ff', '#eee3ff', '#ffedf3', '#fffbef'].map(color => new THREE.Color(color));
  const geometry = new THREE.BufferGeometry();
  const light = new THREE.Float32BufferAttribute(new Float32Array(sites.length), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sites.flatMap(({ position }) => position.toArray()), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sites.flatMap(({ normal }) => normal.toArray()), 3));
  geometry.setAttribute('sparkLight', light);
  geometry.setAttribute('sparkTint', new THREE.Float32BufferAttribute(sites.flatMap((_, i) => palette[i % palette.length].toArray()), 3));
  geometry.setAttribute('sparkSize', new THREE.Float32BufferAttribute(sites.map((_, i) => .32 + .29 * unitNoise(i + 17)), 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { viewportHeight: { value: 600 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      uniform float viewportHeight;
      attribute float sparkLight, sparkSize;
      attribute vec3 sparkTint;
      varying float strength;
      varying vec3 tint;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        float angle = dot(normalize(normalMatrix * normal), normalize(-view.xyz));
        strength = sparkLight * smoothstep(-.35, .33, angle);
        tint = sparkTint;
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(sparkSize * length(modelMatrix[0].xyz) * projectionMatrix[1][1]
          * viewportHeight / max(3., -view.z), 2., 13.);
      }`,
    fragmentShader: `
      varying float strength;
      varying vec3 tint;
      void main() {
        vec2 p = abs(gl_PointCoord * 2. - 1.);
        float glow = .20 * exp(-9. * dot(p, p));
        float core = 1. - smoothstep(.04, .30, length(p));
        float rays = exp(-18. * min(p.x, p.y)) * (1. - smoothstep(.10, .92, max(p.x, p.y)));
        gl_FragColor = vec4(tint, strength * (.58 * core + .38 * rays + glow));
        #include <colorspace_fragment>
      }`,
  });
  const sparks = new THREE.Points(geometry, material);
  const viewport = new THREE.Vector4();
  sparks.name = 'castle-crystal-glints';
  sparks.visible = false;
  sparks.onBeforeRender = renderer => { material.uniforms.viewportHeight.value = renderer.getCurrentViewport(viewport).w; };
  model.add(sparks);

  const timing = sites.map((_, i) => [4.5 + 3.8 * unitNoise(i + 1), 9 * unitNoise(i + 351)]);
  return {
    setNight(value) { sparks.visible = value; },
    update(time) {
      if (!sparks.visible) return;
      timing.forEach(([period, offset], i) => {
        const elapsed = time + offset;
        const cycle = Math.floor(elapsed / period);
        const phase = elapsed - cycle * period;
        const seed = i * 13.73 + cycle * 1.93;
        const age = phase - .25 - unitNoise(seed) * (period - 1.25);
        const strength = THREE.MathUtils.smoothstep(age, 0, .15)
          * (1 - THREE.MathUtils.smoothstep(age, .16, .52 + .32 * unitNoise(seed + .4)));
        light.setX(i, strength * (.67 + .31 * unitNoise(seed + .8)));
      });
      light.needsUpdate = true;
    },
  };
}
