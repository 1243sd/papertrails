import * as THREE from 'three';
import { shoreEdge } from './shoreline.js';

const tau = Math.PI * 2;

export function createSummerWaterfront(scene, { group, mesh, box, standard }) {
  const root = group(scene, 'summer-waterfront');
  const ivory = standard('#f2e4c8');
  const shade = standard('#aca397');
  const gold = standard('#c19b62');
  const slate = standard('#607f8c');
  const blue = standard('#8196aa');
  const leaves = standard('#668d6d');
  const lavender = standard('#a18fac');
  const linen = new THREE.MeshStandardMaterial({
    color: '#eee3f4', side: THREE.DoubleSide, transparent: true, opacity: .72, depthWrite: false,
  });
  const radiance = new THREE.MeshBasicMaterial({ color: '#ffe1a6', toneMapped: false });
  const column = new THREE.CylinderGeometry(.84, 1, 1, 10);
  const terrace = new THREE.CylinderGeometry(1, .94, 1, 24);
  const finial = new THREE.OctahedronGeometry(1);
  const grip = new THREE.SphereGeometry(1, 9, 6);
  const roofProfile = [[2.39, 0], [2.35, .10], [2.12, .25], [1.79, .36],
    [1.38, .67], [1.03, 1.02], [.61, 1.30], [.28, 1.39], [0, 1.41]];
  const cupola = new THREE.LatheGeometry(roofProfile.map(([r, y]) => new THREE.Vector2(r, y)), 32);

  function at(parent, geometry, material, x, y, z, w, h, d) {
    const object = mesh(parent, geometry, material, x, y, z);
    object.scale.set(w, h, d);
    return object;
  }

  function drape(parent, start, end) {
    const geometry = new THREE.PlaneGeometry(1, 1, 16, 5);
    const points = geometry.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const t = points.getX(i) + .5;
      const v = .5 - points.getY(i);
      const sag = Math.sin(Math.PI * t);
      const sweep = Math.sin(t * 19) * .048 * v;
      points.setXYZ(i, THREE.MathUtils.lerp(start.x, end.x, t) * (1.01 + sweep),
        3.17 - sag * .49 - v * (.08 + sag * .31),
        THREE.MathUtils.lerp(start.z, end.z, t) * (1.01 + sweep));
    }
    geometry.computeVertexNormals();
    mesh(parent, geometry, linen, 0, 0, 0);
  }

  function pavilion(name, x, z, roof, sides, turn) {
    const place = group(root, name, x, z);
    at(place, terrace, shade, 0, -.45, 0, 3.35, 1.09, 2.92);
    at(place, terrace, ivory, 0, .12, 0, 3.42, .20, 2.98);
    at(place, terrace, gold, 0, .226, 0, 3.23, .055, 2.82);
    at(place, terrace, ivory, 0, .26, 0, 2.73, .083, 2.65);
    const shoreward = Math.sign(x);
    const from = 2.1;
    const landing = Math.max(4.8, (shoreEdge(shoreward, z - .16) - x) * shoreward + 1.32);
    const length = landing - from;
    const mid = shoreward * (from + length / 2);
    box(place, shade, length, .87, 2.25, mid, -.39, -.16);
    box(place, ivory, length + .043, .13, 2.34, mid, .10, -.16);
    for (const rail of [-1, 1]) {
      const railZ = -.16 + rail * 1.10;
      box(place, ivory, length, .12, .14, mid, .44, railZ);
      for (let distance = from + .11; distance < landing; distance += .82) {
        at(place, column, ivory, shoreward * distance, .276, railZ, .065, .29, .065);
      }
    }

    const colonnade = Array.from({ length: sides }, (_, i) => {
      const angle = turn + i * tau / sides;
      return { x: Math.cos(angle) * 1.96, z: Math.sin(angle) * 1.96 };
    });
    for (const [i, { x: cx, z: cz }] of colonnade.entries()) {
      at(place, column, ivory, cx, 1.78, cz, .133, 2.89, .133);
      for (const y of [.37, 3.07, 3.20]) at(place, column, y > 3.1 ? gold : ivory, cx, y, cz, .24, .13, .24);
      if (i % 2 === 0) drape(place, colonnade[i], colonnade[(i + 1) % sides]);
    }
    at(place, terrace, ivory, 0, 3.28, 0, 2.42, .21, 2.42);
    at(place, terrace, gold, 0, 3.397, 0, 2.49, .073, 2.49);
    at(place, cupola, roof, 0, 3.43, 0, 1, 1, 1);
    at(place, grip, gold, 0, 4.93, 0, .15, .16, .15);
    at(place, finial, gold, 0, 5.16, 0, .083, .29, .083);
    at(place, column, gold, 0, 2.99, 0, .037, .42, .037);
    at(place, finial, radiance, 0, 2.71, 0, .16, .24, .16);
    at(place, terrace, gold, 0, 2.79, 0, .23, .050, .23);
    for (let i = 0; i < 6; i++) {
      const a = i * tau / 6;
      at(place, finial, ivory, Math.cos(a) * .24, 2.64, Math.sin(a) * .24, .057, .15, .057);
    }
  }

  pavilion('summer-west-water-pavilion', -22.1, -12.5, blue, 6, .17);
  pavilion('summer-east-water-pavilion', 19.5, -17.8, slate, 8, .39);

  const pergola = group(root, 'summer-lake-pergola', -16.8, -58.2);
  pergola.rotation.y = -.14;
  at(pergola, terrace, shade, 0, -.48, 0, 4.0, 1.20, 2.32);
  at(pergola, terrace, ivory, 0, .132, 0, 4.03, .16, 2.38);
  at(pergola, terrace, gold, 0, .218, 0, 3.79, .032, 2.21);
  at(pergola, terrace, ivory, 0, .245, 0, 3.61, .064, 2.09);
  for (const side of [-1, 1]) {
    for (const row of [-1, 1]) {
      at(pergola, column, ivory, side * 2.56, 1.45, row * 1.09, .14, 2.40, .14);
      at(pergola, column, gold, side * 2.56, 2.60, row * 1.09, .21, .16, .21);
    }
    box(pergola, ivory, 5.49, .125, .22, 0, 2.71, side * 1.16);
    box(pergola, gold, 5.59, .041, .23, 0, 2.805, side * 1.16);
    at(pergola, terrace, shade, side * 3.12, .38, 0, .48, .28, .48);
    for (let i = 0; i < 9; i++) {
      const a = i * tau / 9;
      at(pergola, grip, i % 3 ? leaves : lavender, side * 3.12 + Math.cos(a) * .30,
        .58 + (i % 4) * .11, Math.sin(a) * .32, .29, .23, .28);
    }
  }
  for (let x = -2.74; x < 2.83; x += .36) box(pergola, ivory, .093, .12, 2.78, x, 2.85, 0);
  const swag = new THREE.PlaneGeometry(1, 1, 24, 3);
  const hem = swag.attributes.position;
  for (let i = 0; i < hem.count; i++) {
    const x = hem.getX(i) * 5.19;
    const sag = .17 + .28 * Math.cos(x * Math.PI / 5.31);
    hem.setXYZ(i, x, 2.66 - sag * (.5 - hem.getY(i)), 1.18 + Math.sin(x * 12.4) * .052);
  }
  swag.computeVertexNormals();
  mesh(pergola, swag, linen, 0, 0, 0);
  for (const x of [-1.65, 0, 1.65]) {
    at(pergola, column, gold, x, 2.43, .05, .018, .44, .018);
    at(pergola, finial, radiance, x, 2.17, .05, .104, .21, .104);
  }

  const clusters = [
    [-9.2, 2.6, 1.10], [-13.5, -.8, 1.6], [-15.1, -8.1, 1.2], [-19.4, -20.5, 1.62],
    [9.5, 3.1, 1.03], [12.5, -4.5, 1.52], [15.4, -9.7, 1.25], [16.9, -24.8, 1.10],
    [-16.9, -35.4, 1.1], [16.3, -39.6, 1.4], [-10.5, -51.3, 1.5],
    [-6.4, -53.3, 1.3], [-20.2, -63.8, 1.4],
  ];
  const pad = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16, .15, tau - .52), standard('#ffffff'), clusters.length * 6);
  const bloom = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), standard('#ffffff'), clusters.length * 13);
  const matrix = new THREE.Object3D();
  const tint = new THREE.Color();
  for (const [i, [x, z, r]] of clusters.entries()) {
    for (let j = 0; j < 6; j++) {
      const a = j * Math.PI * (3 - Math.sqrt(5)) + i * 2.47;
      const radius = r * Math.sqrt(j / 5);
      const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
      const size = .23 + (i * 5 + j * 3) % 7 * .038;
      matrix.position.set(px, -.785 + j * .003, pz);
      matrix.rotation.set(-Math.PI / 2, 0, a);
      matrix.scale.set(size * 1.18, size, 1);
      matrix.updateMatrix();
      pad.setMatrixAt(i * 6 + j, matrix.matrix);
      pad.setColorAt(i * 6 + j, tint.set(['#557d65', '#7b9673', '#466d65'][j % 3]));
    }
    for (let j = 0; j < 13; j++) {
      const a = j * tau / 6;
      const outer = j < 6;
      const tip = j < 12;
      const radius = outer ? .185 : tip ? .096 : 0;
      matrix.position.set(x + Math.cos(a) * radius, -.69 + (outer ? 0 : .085), z + Math.sin(a) * radius);
      matrix.rotation.set(0, -a, outer ? .65 : .93);
      matrix.scale.set(tip ? .15 : .092, tip ? .06 : .075, tip ? .078 : .092);
      matrix.updateMatrix();
      bloom.setMatrixAt(i * 13 + j, matrix.matrix);
      bloom.setColorAt(i * 13 + j, tint.set(tip ? (outer ? '#dca1b6' : '#fee0df') : '#ffcf74'));
    }
  }
  root.add(pad, bloom);

  for (const [i, [x, z]] of [[-9.0, -.9], [-12.3, -11.3], [-17.5, -3.6], [8.7, -3.9],
    [13.5, -11.6], [15.8, -20.6], [-15.5, -44.8], [9.7, -50.2]].entries()) {
    at(root, terrace, gold, x, -.74, z, .29, .12, .29);
    at(root, terrace, ivory, x, -.637, z, .22, .13, .22);
    at(root, finial, radiance, x, -.51, z, .068, .15, .068);
    for (let j = 0; j < 6; j++) {
      const a = i + j * tau / 6;
      const ornament = at(root, grip, shade, x + Math.cos(a) * .204, -.632, z + Math.sin(a) * .204, .134, .065, .072);
      ornament.rotation.set(.1, -a, .51);
    }
  }
}
