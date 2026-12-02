import * as THREE from 'three';
import { petalShape } from '../spring/bloom.js';
import { summerGust } from './silk-wind.js';

export function addSummerAtmosphere(scene, quality, includeShore = true) {
  const geometry = new THREE.ShapeGeometry(petalShape(.18, .27, .025), 5);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, .065 * Math.sin(vertices.getY(i) * 9) - Math.abs(vertices.getX(i)) * .3);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff', side: THREE.DoubleSide, roughness: .68, emissive: '#8f4d56', emissiveIntensity: .17,
  });
  const count = quality === 'low' ? 88 : 138;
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
  const castleZones = [[-9,-22.5,10,11],[9,-22.5,10,11],[0,-13,6,18],[0,-47,18,9]];
  const zones = includeShore ? [[0,16,26,15], [0,6,15,13], ...castleZones] : castleZones;
  const paths = Array.from({ length: count }, (_, i) => {
    petals.setColorAt(i, palette[i % palette.length]);
    const [x,z,width,depth] = zones[i % zones.length];
    return {
      x: x + (random() - .5) * width,
      z: z + (random() - .5) * depth,
      phase: random(),
      speed: .052 + random() * .034,
      size: .58 + random() * .84,
    };
  });
  scene.add(petals);

  const fireflyCount = quality === 'low' ? 66 : 110;
  const fireflyPaths = Array.from({ length: fireflyCount }, (_, i) => {
    const [x,z,width,depth] = zones[i % zones.length];
    return [x + (random() - .5) * width, .8 + random() * 2.75 + (z < -45 ? 2 : 0),
      z + (random() - .5) * depth, random() * Math.PI * 2];
  });
  const fireflyGeometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(fireflyCount * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const pulses = new THREE.BufferAttribute(new Float32Array(fireflyCount), 1).setUsage(THREE.DynamicDrawUsage);
  fireflyGeometry.setAttribute('position', positions);
  fireflyGeometry.setAttribute('pulse', pulses);
  const fireflies = new THREE.Points(fireflyGeometry, new THREE.ShaderMaterial({
    vertexShader: `
      attribute float pulse;
      varying float light;
      void main() {
        light = pulse;
        vec4 view = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(1.5 + (65. + 120. * pulse) * length(modelMatrix[0].xyz) / max(1., -view.z), 2., 15.);
      }`,
    fragmentShader: `
      varying float light;
      void main() {
        float distanceToCore = length(gl_PointCoord * 2. - 1.);
        float core = .65 * exp(-6. * distanceToCore * distanceToCore)
          + .35 * (1. - smoothstep(.08, .31, distanceToCore));
        gl_FragColor = vec4(vec3(.86, 1., .25), light * core);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  fireflies.name = 'summer-fireflies';
  fireflies.frustumCulled = false;
  scene.add(fireflies);
  const form = new THREE.Object3D();

  return (time, night = false) => {
    petals.visible = !night;
    fireflies.visible = night;
    if (night) {
      for (const [i, [x, y, z, phase]] of fireflyPaths.entries()) {
        const flight = phase + time * (.58 + i % 4 * .14);
        positions.setXYZ(i, x + Math.sin(flight) * .78, y + Math.cos(flight * .78) * .57,
          z + Math.sin(flight * .66) * .67);
        pulses.setX(i, .06 + .92 * Math.max(0, Math.sin(time * (1.8 + i % 5 * .33) + phase * 2)) ** 4);
      }
      positions.needsUpdate = pulses.needsUpdate = true;
      return;
    }
    const gust = summerGust(time);
    for (const [i, { x, z, phase, speed, size }] of paths.entries()) {
      const fall = (time * speed + phase) % 1;
      const swing = time * (.57 + speed) + i * 2.18;
      const envelope = Math.min(1, fall * 12, (1 - fall) * 14);
      form.position.set(x + Math.sin(swing) * .62 + (fall - .5) * (2.6 + 2.4 * gust),
        .26 + (z < -42 ? 2 : 0) + (1 - fall) * 6.6, z + Math.cos(swing * .74) * .78 + gust * 1.3);
      form.rotation.set(swing * .95, swing * .89, swing);
      form.scale.setScalar(size * envelope);
      form.updateMatrix();
      petals.setMatrixAt(i, form.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  };
}
