import * as THREE from 'three';
import { summerGust } from './silk-wind.js';

const gateZ = 11.95;
const sides = [-1, 1];
const tau = Math.PI * 2;

export function buildSummerDecor(scene, { mesh, group, standard }, shoreOnly = false) {
  const gate = group(scene, 'summer-floral-gate', 0, gateZ);
  const root = group(scene, 'summer-ceremony-decor');
  const ivory = standard('#f6e8cd');
  const gold = new THREE.MeshStandardMaterial({ color: '#d1a871', metalness: .55, roughness: .3 });
  const silk = new THREE.MeshStandardMaterial({
    color: '#ffebec', side: THREE.DoubleSide, transparent: true, opacity: .68, depthWrite: false, roughness: .42,
  });
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe4b0', toneMapped: false });
  const crystal = new THREE.MeshStandardMaterial({
    color: '#d5e7ed', emissive: '#ffe2bb', emissiveIntensity: .42, roughness: .2, metalness: .12,
  });
  const column = new THREE.CylinderGeometry(.91, 1, 1, 12);
  const ring = new THREE.TorusGeometry(1, .052, 6, 36);
  const drop = new THREE.OctahedronGeometry(1);
  const cloths = [];
  const bouquets = [];

  function piece(parent, geometry, material, x, y, z, w, h, d) {
    const model = mesh(parent, geometry, material, x, y, z);
    model.scale.set(w, h, d);
    return model;
  }

  function band(parent, material, x, y, z, radius, width = .9) {
    const model = piece(parent, ring, material, x, y, z, radius, radius, width);
    model.rotation.x = -Math.PI / 2;
    return model;
  }

  function lantern(parent, x, y, z, hanging, scale) {
    const bottom = y - .24 * scale;
    piece(parent, column, gold, x, y + hanging / 2, z, .021, hanging, .021);
    piece(parent, drop, glow, x, bottom, z, .092 * scale, .27 * scale, .092 * scale);
    band(parent, gold, x, y, z, .27 * scale, .46 * scale);
    band(parent, gold, x, bottom - .16 * scale, z, .17 * scale, .3 * scale);
    for (let i = 0; i < 7; i++) {
      const a = i * tau / 7, dx = Math.cos(a) * .23 * scale, dz = Math.sin(a) * .23 * scale;
      const pendant = piece(parent, drop, crystal, x + dx, bottom, z + dz, .052 * scale, .23 * scale, .052 * scale);
      pendant.rotation.y = a;
      piece(parent, column, gold, x + dx, y - .055 * scale, z + dz, .009, .13 * scale, .009);
    }
  }

  const arch = new THREE.TorusGeometry(3.63, .079, 8, 48, Math.PI);
  const crest = new THREE.TorusGeometry(3.74, .032, 6, 48, Math.PI);
  for (const z of [-.20, .20]) {
    piece(gate, arch, ivory, 0, 3.62, z, 1, .70, 1);
    piece(gate, crest, gold, 0, 3.62, z + .037, 1, .70, 1);
  }
  for (const side of sides) {
    const x = side * 3.66;
    piece(gate, column, ivory, x, .21, 0, .44, .40, .44);
    piece(gate, column, ivory, x, 1.96, 0, .165, 3.37, .165);
    for (const y of [.38, .53, 3.47, 3.6]) piece(gate, column, gold, x, y, 0, .239, .102, .239);
    band(gate, gold, x, 1.42, 0, .225, .35);
    lantern(gate, side * 2.68, 4.36, .16, .96, .96);

    const cloth = new THREE.PlaneGeometry(1, 1, 12, 24);
    const points = cloth.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const u = points.getX(i) + .5;
      const v = .5 - points.getY(i);
      const tie = .76;
      const gathered = THREE.MathUtils.smoothstep(v, 0, tie);
      const hem = THREE.MathUtils.smoothstep(v, tie, 1);
      const across = u - .5;
      const center = THREE.MathUtils.lerp(2.83, 3.62, gathered) - .20 * hem;
      const width = THREE.MathUtils.lerp(1.32, .22, gathered) + hem * 1.05;
      const top = 3.71 + .70 * Math.sqrt(Math.max(0, 3.63 ** 2 - (2.83 + across * 1.29) ** 2));
      const y = top * (1 - v) + (.16 + .37 * Math.abs(across)) * v;
      points.setXYZ(i, side * (center + across * width), y,
        .17 + Math.sin(u * tau * 3.2) * (.09 + .09 * hem) - .13 * Math.sin(v * Math.PI));
    }
    cloth.computeVertexNormals();
    cloth.computeBoundingSphere();
    cloth.boundingSphere.radius += .16;
    mesh(gate, cloth, silk, 0, 0, 0);
    cloths.push({ points, rest: points.array.slice(), side });
    for (let i = 0; i < 26; i++) {
      const a = .16 + i * .036;
      bouquets.push([side * Math.cos(a) * 3.68, 3.62 + Math.sin(a) * 2.54, .24, i]);
    }
    for (let i = 0; i < 14; i++) {
      bouquets.push([x + Math.sin(i * 2.3) * .19, 1.55 + i * .16, Math.cos(i * 3) * .16 + .16, i + 4]);
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = Math.PI / 2 + (i - 4) * .035;
    bouquets.push([Math.cos(a) * 3.68, 3.62 + Math.sin(a) * 2.54, .28, i]);
  }

  const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 6), standard('#ffffff'), bouquets.length * 5);
  const foliage = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), standard('#ffffff'), bouquets.length * 2);
  petals.castShadow = true;
  foliage.castShadow = true;
  const form = new THREE.Object3D();
  const ink = new THREE.Color();
  const roses = ['#fff1d9', '#e8b4c2', '#fff2e2', '#c7bade', '#fad3c8'];
  for (const [i, [x, y, z, phase]] of bouquets.entries()) {
    const color = roses[phase % roses.length];
    const size = .115 + (phase * 7 % 6) * .009;
    for (let p = 0; p < 5; p++) {
      const a = p * tau / 5 + phase;
      form.position.set(x + Math.cos(a) * size * .76, y + Math.sin(a) * size * .64, z + p % 2 * .035);
      form.scale.set(size * .85, size * .56, size * .39);
      form.rotation.set(.12, 0, a);
      form.updateMatrix();
      petals.setMatrixAt(i * 5 + p, form.matrix);
      petals.setColorAt(i * 5 + p, ink.set(color));
    }
    for (let p = 0; p < 2; p++) {
      form.position.set(x - .07 + .16 * p, y + Math.sin(phase) * .135, z - .06);
      form.scale.set(.19, .09, .067);
      form.rotation.set(0, .38 * p, .75 - p * 1.4);
      form.updateMatrix();
      foliage.setMatrixAt(i * 2 + p, form.matrix);
      foliage.setColorAt(i * 2 + p, ink.set(p ? '#6b895c' : '#446950'));
    }
  }
  gate.add(foliage, petals);
  if (shoreOnly) return { update };
  lantern(root, 0, 4.74, -32.5, 1.60, 2.12);
  lantern(root, -1.35, 4.78, -36.45, 1.56, 1.05);
  lantern(root, 1.35, 4.78, -36.45, 1.56, 1.05);

  for (const side of sides) {
    for (const z of [-12.5, -2.5, 2.5]) {
      const ribbon = new THREE.PlaneGeometry(1, 1, 24, 2);
      const points = ribbon.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const p = points.getX(i) + .5, across = points.getY(i);
        points.setXYZ(i, side * (2.96 + Math.sin(p * Math.PI) * .09),
          .95 - Math.sin(p * Math.PI) * .43 - across * (.069 + .185 * Math.sin(p * Math.PI)), z + p * 5);
      }
      ribbon.computeVertexNormals();
      mesh(root, ribbon, silk, 0, 0, 0);
      cloths.push({ points, rest: points.array.slice(), side, railing: true });
    }
  }

  for (const z of [16.72, -24.24]) {
    band(root, gold, 0, .065, z, 1.80, .14);
    band(root, gold, 0, .065, z, 1.72, .13);
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8;
      const petal = piece(root, ring, gold, Math.cos(a) * .63, .062, z + Math.sin(a) * .63, .69, .23, .14);
      petal.rotation.set(-Math.PI / 2, 0, -a, 'YXZ');
    }
  }

  function update(time) {
    const gust = summerGust(time);
    for (const { points, rest, side, railing } of cloths) {
      for (let i = 0; i < points.count; i++) {
        if (railing) {
          const t = i % 25 / 24;
          points.setX(i, rest[i * 3] + side * .15 * Math.sin(t * Math.PI) * Math.sin(time * 2.7 + t * 5));
          continue;
        }
        const v = Math.floor(i / 13) / 24;
        points.setZ(i, rest[i * 3 + 2] + Math.sin(time * 1.83 + v * 6 + side + i % 13 * .21) * (.1 + .21 * gust) * v);
      }
      points.needsUpdate = true;
    }
  }
  return {
    update,
    obstacles: [[-3.66, gateZ, .64, .64], [3.66, gateZ, .64, .64]],
  };
}
