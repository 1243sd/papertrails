import * as THREE from 'three';

const balloonsPalette = ['#e7bb66', '#fff1dc', '#e4a0b1', '#c9bedf', '#f3cfb2'].map((shade) => new THREE.Color(shade));
const turn = Math.PI * (3 - Math.sqrt(5));

export function addSummerFestivity(scene, { group, mesh, standard }) {
  const root = group(scene, 'summer-wedding-festivity');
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
  const clusters = [
    [-5.98, 13.88, .24, 3.64, 6], [9.58, 15.22, .24, 3.15, 6],
    [-6.06, 21.45, .24, 3.50, 5], [8.16, 22.72, .24, 3.18, 5],
    [-9.08, -24.41, .28, 3.70, 6], [9.10, -24.56, .28, 3.72, 6],
    [-2.89, 2.5, 1.19, 3.55, 3], [2.89, -7.5, 1.19, 3.55, 3],
    [-2.37, -46.68, .70, 2.87, 3], [2.40, -46.68, .70, 2.92, 3],
  ];
  const pieces = [];
  for (const [i, [x, z, base, height, count]] of clusters.entries()) {
    if (base < .5) {
      mesh(root, weights, stone, x, .12, z);
      bow(x, base + .042, z);
    } else if (base > 1) {
      bow(x, base + .03, z);
    }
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
  for (const [i, [from, to, z, skew]] of [[-11.3, -6.0, 10.45, .52], [7.05, 11.22, 14.12, -.42]].entries()) {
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
    for (const [i, { x, z, base, dx, dz, height, size, angle }] of pieces.entries()) {
      const sway = Math.sin(time * 1.07 + angle);
      form.position.set(x + dx + sway * .12, height + Math.sin(time * 1.30 + angle) * .106,
        z + dz + Math.sin(time * .89 + angle * 1.2) * .081);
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
