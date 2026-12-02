import * as THREE from 'three';

export function summerGust(time) {
  return .56 + .30 * Math.sin(time * .82) + .14 * Math.sin(time * 1.91 + .4);
}

// Find cloth panels within the export's material batches. Coincident vertices
// at split normals must get the same pin weight.
export function pinSilkPanels(geometry) {
  if (geometry.hasAttribute('windWeight')) return;
  const { index } = geometry;
  const positions = geometry.getAttribute('position');
  const parents = Int32Array.from({ length: positions.count }, (_, i) => i);
  function root(i) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  function join(a, b) { parents[root(a)] = root(b); }
  const samePosition = new Map();
  for (let i = 0; i < positions.count; i++) {
    const key = [positions.getX(i), positions.getY(i), positions.getZ(i)]
      .map(value => Math.round(value * 5000)).join(',');
    const previous = samePosition.get(key);
    if (previous === undefined) samePosition.set(key, i);
    else join(i, previous);
  }
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const a = index ? index.getX(i) : i;
    join(a, index ? index.getX(i + 1) : i + 1);
    join(a, index ? index.getX(i + 2) : i + 2);
  }
  const panels = new Map();
  for (let i = 0; i < positions.count; i++) {
    const key = root(i);
    if (!panels.has(key)) panels.set(key, []);
    panels.get(key).push(i);
  }
  const weights = new Float32Array(positions.count);
  const bounds = new THREE.Box3(), point = new THREE.Vector3(), span = new THREE.Vector3();
  for (const panel of panels.values()) {
    bounds.makeEmpty();
    for (const i of panel) bounds.expandByPoint(point.fromBufferAttribute(positions, i));
    bounds.getSize(span);
    const horizontal = Math.max(span.x, span.z);
    const tails = span.y > horizontal * .8;
    const axis = tails ? 1 : span.x >= span.z ? 0 : 2;
    const size = span.getComponent(axis);
    if (size < .07) continue;
    const start = bounds.min.getComponent(axis);
    for (const i of panel) {
      const value = point.fromBufferAttribute(positions, i).getComponent(axis);
      const t = THREE.MathUtils.clamp((value - start) / size, 0, 1);
      weights[i] = tails ? (1 - t) ** 1.6 : Math.sin(Math.PI * t) ** 1.6;
    }
  }
  geometry.setAttribute('windWeight', new THREE.BufferAttribute(weights, 1));
}

export function animateSilkMaterial(material, time) {
  material.customProgramCacheKey = () => 'summer-pinned-silk';
  material.onBeforeCompile = shader => {
    shader.uniforms.summerWindTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float summerWindTime;
        attribute float windWeight;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float phase = position.x * .21 + position.z * .13;
        float breeze = sin(summerWindTime * 1.9 + phase);
        float ripple = sin(summerWindTime * 3.1 + phase + position.y * 1.1);
        transformed += windWeight * vec3(.24 * breeze, .16 * (breeze + .4 * ripple), .62 * breeze + .21 * ripple);`);
  };
  material.needsUpdate = true;
}
