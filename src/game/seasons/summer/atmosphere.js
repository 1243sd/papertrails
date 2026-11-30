import * as THREE from 'three';
import { petalShape } from '../spring/bloom.js';

function glowTexture() {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
      const offset = (y * size + x) * 4;
      pixels.fill(255, offset, offset + 3);
      pixels[offset + 3] = 255 * Math.max(0, 1 - distance) ** 2;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function addSummerAtmosphere(scene, quality) {
  const geometry = new THREE.ShapeGeometry(petalShape(.18, .27, .025), 5);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, .065 * Math.sin(vertices.getY(i) * 9) - Math.abs(vertices.getX(i)) * .3);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff', side: THREE.DoubleSide, roughness: .68, emissive: '#8f4d56', emissiveIntensity: .17,
  });
  const count = quality === 'low' ? 63 : 98;
  const petals = new THREE.InstancedMesh(geometry, material, count);
  petals.name = 'summer-drifting-petals';
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  petals.frustumCulled = false;
  const palette = ['#e9a5ab', '#facbd1', '#fbe3c5', '#f6dbc9', '#d7b3cf'].map((color) => new THREE.Color(color));
  let seed = 453917;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const paths = Array.from({ length: count }, (_, i) => {
    petals.setColorAt(i, palette[i % palette.length]);
    const zone = i % 3;
    return {
      x: (random() - .5) * (zone === 1 ? 7.7 : 22.4),
      z: [10.9, -8.5, -23.8][zone] + (random() - .5) * [14.7, 20.5, 16.8][zone],
      phase: random(),
      speed: .052 + random() * .034,
      size: .48 + random() * .76,
    };
  });
  scene.add(petals);

  const dustCount = quality === 'low' ? 82 : 145;
  const dustPaths = Array.from({ length: dustCount }, (_, i) => {
    const range = i % 2 ? 22 : 13;
    return [(random() - .5) * range, .5 + random() * 5.3, (random() - .5) * 27 + (i % 2 ? -18 : 12), random() * Math.PI * 2];
  });
  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3).setUsage(THREE.DynamicDrawUsage);
  dustGeometry.setAttribute('position', dustPositions);
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    color: '#ffd898', map: glowTexture(), transparent: true, depthWrite: false, size: .17,
    blending: THREE.AdditiveBlending, opacity: .70, toneMapped: false,
  }));
  dust.frustumCulled = false;
  scene.add(dust);
  const form = new THREE.Object3D();

  return (time) => {
    for (const [i, { x, z, phase, speed, size }] of paths.entries()) {
      const fall = (time * speed + phase) % 1;
      const swing = time * (.57 + speed) + i * 2.18;
      const envelope = Math.min(1, fall * 12, (1 - fall) * 14);
      form.position.set(x + Math.sin(swing) * .62 + (fall - .5) * 2.35, .26 + (1 - fall) * 6.6,
        z + Math.cos(swing * .74) * .62);
      form.rotation.set(swing * .95, swing * .89, swing);
      form.scale.setScalar(size * envelope);
      form.updateMatrix();
      petals.setMatrixAt(i, form.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
    for (const [i, [x, y, z, phase]] of dustPaths.entries()) {
      const phaseTime = phase + time * .62;
      dustPositions.setXYZ(i, x + Math.sin(phaseTime) * .51, y + Math.cos(phaseTime * .68) * .28,
        z + Math.sin(phaseTime * .54) * .45);
    }
    dustPositions.needsUpdate = true;
  };
}
