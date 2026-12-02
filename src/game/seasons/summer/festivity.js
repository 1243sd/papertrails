import * as THREE from 'three';
import { summerGust } from './silk-wind.js';

const balloonsPalette = ['#e7bb66', '#fff1dc', '#e4a0b1', '#c9bedf', '#f3cfb2'].map((shade) => new THREE.Color(shade));
const turn = Math.PI * (3 - Math.sqrt(5));

export function addSummerFestivity(scene, includeShore = true) {
  const root = new THREE.Group();
  root.name = 'summer-wedding-festivity';
  scene.add(root);
  const standard = color => new THREE.MeshStandardMaterial({ color, roughness: .73 });
  function mesh(parent, geometry, material, x, y, z) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  const stone = standard('#e3d5b5');
  const brass = standard('#c39b64');
  const weights = new THREE.CylinderGeometry(.26, .34, .19, 12);
  const knot = new THREE.SphereGeometry(.094, 9, 6);
  const loop = new THREE.TorusGeometry(.19, .046, 7, 18);
  const ribbon = new THREE.MeshStandardMaterial({ color: '#d99db0', roughness: .53, side: THREE.DoubleSide });
  function bow(x, y, z) {
    for (const side of [-1, 1]) {
      const fabric = mesh(root, loop, ribbon, x + .146 * side, y + .034, z);
      fabric.scale.set(.82, .43, .48);
      fabric.rotation.z = side * .34;
    }
    mesh(root, knot, brass, x, y, z + .012).scale.set(.55, .55, .42);
  }
  const shoreClusters = [
    [-5.98, 13.88, .24, 3.64, 6], [9.58, 15.22, .24, 3.15, 6],
    [-6.06, 21.45, .24, 3.50, 5], [8.16, 22.72, .24, 3.18, 5],
    [-2.89, 2.5, 1.19, 3.55, 3, true], [2.89, -7.5, 1.19, 3.55, 3, true],
  ];
  const islandClusters = [
    [-8.7, -20.2, .25, 3.80, 7], [8.7, -20.2, .25, 3.90, 7],
    [-17.4, -24.5, .25, 3.25, 5], [17.4, -24.5, .25, 3.35, 6],
    [-4.8, -48.2, 2.62, 5.48, 5], [4.8, -48.2, 2.62, 5.58, 5],
    [-22.8, -58.6, .50, 3.30, 4], [22.8, -58.6, .54, 3.37, 4],
  ];
  const clusters = includeShore ? [...shoreClusters, ...islandClusters] : islandClusters;
  const pieces = [];
  for (const [i, [x, z, base, height, count, onRailing]] of clusters.entries()) {
    if (!onRailing) mesh(root, weights, stone, x, base - .12, z);
    bow(x, base + .042, z);
    for (let j = 0; j < count; j++) {
      const angle = i * turn + j * turn;
      const radius = j ? .40 + .17 * (j % 3) : .035;
      pieces.push({
        x, z, base,
        dx: Math.cos(angle) * radius,
        dz: Math.sin(angle) * radius,
        height: height + (j ? -.24 + j % 3 * .27 : .46),
        size: count === 3 ? .73 + .08 * j : .85 + (i + j) % 4 * .10,
        angle,
        shade: balloonsPalette[(i * 3 + j) % balloonsPalette.length],
      });
    }
  }
  const shell = new THREE.LatheGeometry([
    [.01, -.54], [.064, -.49], [.13, -.42], [.248, -.29], [.345, -.10], [.373, .12],
    [.33, .32], [.235, .46], [.106, .536], [0, .555],
  ].map(([radius, height]) => new THREE.Vector2(radius, height)), 20);
  const film = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .32, metalness: .11, clearcoat: .64, clearcoatRoughness: .26 });
  const balloons = new THREE.InstancedMesh(shell, film, pieces.length);
  balloons.name = 'summer-wedding-balloons';
  balloons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  balloons.frustumCulled = false;
  for (const [i, { shade }] of pieces.entries()) balloons.setColorAt(i, shade);
  root.add(balloons);

  const bend = 6;
  const wires = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(pieces.length * bend * 6), 3).setUsage(THREE.DynamicDrawUsage);
  wires.setAttribute('position', points);
  const strings = new THREE.LineSegments(wires,
    new THREE.LineBasicMaterial({ color: '#dfc6a7', transparent: true, opacity: .68, depthWrite: false }));
  strings.frustumCulled = false;
  root.add(strings);

  const pole = new THREE.CylinderGeometry(.024, .045, 2.9, 7);
  const cord = new THREE.LineBasicMaterial({ color: '#b79b76' });
  const silk = ['#fff1d9', '#e4a3b8', '#d8bee3', '#dfb366'].map((shade) =>
    new THREE.MeshStandardMaterial({ color: shade, roughness: .82, side: THREE.DoubleSide }));
  const pennants = includeShore ? [[-11.3, -6.0, 10.45, .52], [7.05, 11.22, 14.12, -.42]] : [];
  for (const [i, [from, to, z, skew]] of pennants.entries()) {
    mesh(root, pole, brass, from, 1.45, z);
    mesh(root, pole, brass, to, 1.45, z + skew);
    mesh(root, knot, brass, from, 2.94, z);
    mesh(root, knot, brass, to, 2.94, z + skew);
    const rope = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(from, 2.86, z),
      new THREE.Vector3((from + to) / 2, 1.90, z + skew / 2),
      new THREE.Vector3(to, 2.86, z + skew),
    );
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rope.getPoints(28)), cord));
    for (let j = 0; j < 10; j++) {
      const t = (j + .5) / 10;
      const a = rope.getPoint(t - .031), b = rope.getPoint(t + .031);
      const x = (a.x + b.x) / 2 + .04 * Math.sin(j * turn);
      const y = (a.y + b.y) / 2 - .34;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        a.x, a.y, a.z, x, y, (a.z + b.z) / 2 + .12 * Math.sin(j * 1.17), b.x, b.y, b.z,
      ], 3));
      geometry.computeVertexNormals();
      mesh(root, geometry, silk[(i + j) % silk.length], 0, 0, 0);
    }
  }

  const form = new THREE.Object3D();
  const tip = new THREE.Vector3();
  return (time) => {
    const gust = summerGust(time);
    for (const [i, { x, z, base, dx, dz, height, size, angle }] of pieces.entries()) {
      const sway = Math.sin(time * 1.07 + angle);
      form.position.set(x + dx + sway * .16 + gust * .20, height + Math.sin(time * 1.30 + angle) * .14,
        z + dz + Math.sin(time * .89 + angle * 1.2) * .12 + gust * .22);
      form.rotation.set(.055 * Math.cos(time + angle), angle, -.085 * sway);
      form.scale.set(size, size, size);
      form.updateMatrix();
      balloons.setMatrixAt(i, form.matrix);

      tip.set(0, -.53, 0).applyMatrix4(form.matrix);
      let px = x, py = base, pz = z;
      const twist = .078 * Math.cos(angle + time);
      for (let j = 0; j < bend; j++) {
        const vertex = (i * bend + j) * 2;
        const t = (j + 1) / bend;
        const bow = Math.sin(t * Math.PI);
        points.setXYZ(vertex, px, py, pz);
        px = THREE.MathUtils.lerp(x, tip.x, t) + bow * .085 * sway;
        py = THREE.MathUtils.lerp(base, tip.y, t);
        pz = THREE.MathUtils.lerp(z, tip.z, t) + bow * twist;
        points.setXYZ(vertex + 1, px, py, pz);
      }
    }
    balloons.instanceMatrix.needsUpdate = true;
    points.needsUpdate = true;
  };
}
