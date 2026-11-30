import * as THREE from 'three';
import { shoreEdge } from './shoreline.js';

const greens = ['#446955', '#52785c', '#64866a', '#799a70'];
const flowers = ['#fff1d8', '#fff9ee', '#e7adba', '#bdc0e4', '#e7d8ef'];
const stone = ['#a8a395', '#b5ad9c', '#8c9290'];
const pineGreens = ['#2d5045', '#426550', '#4d7259', '#688567'].map((shade) => new THREE.Color(shade));
const pineHaze = new THREE.Color('#8b9eae');
const turn = Math.PI * (3 - Math.sqrt(5));
const shorelineTrees = [
  [-18.5, 10.8, 7.9], [-23.3, 9.8, 6.5], [-15.6, 8.2, 6.2], [-20.0, 5.6, 5.2],
  [-24.0, 1.8, 7.5], [-31.5, -.6, 5.5], [-25.7, -5.4, 5.8], [-28.7, -10.1, 7.4],
  [-37.5, -14.3, 6.5], [-32.1, -18.8, 5.3], [-40.7, -27.4, 8.4], [-46.0, -29, 5.7],
  [-42.6, -38.5, 6.5], [-50.4, -45.4, 8.4], [-57.0, -57, 6.9], [-61, -65, 8.7],
  [-70, -76, 7.2], [-68, -89, 6.0], [-82, -105, 8.9], [-95, -121, 7.5], [-99, -138, 8.6],
  [19.2, 11.4, 7.8], [25.6, 9.6, 6.2], [15.25, 7.1, 5.9], [21.2, 4.4, 5.9],
  [23.3, -2.4, 6.6], [31.0, -6.5, 6.0], [21.7, -9.8, 4.2], [25.9, -15.7, 7.2],
  [23.7, -22.6, 4.9], [31.2, -27.0, 7.6], [30.4, -38.8, 5.8], [39.2, -41.3, 8.0],
  [34.8, -52.2, 6.8], [43.6, -60, 7.8], [43.0, -73.6, 5.7], [49.4, -84.4, 8.2],
  [52.5, -97, 6.1], [56.9, -112, 7.9], [64.7, -132, 6.7], [66.1, -144, 8.4],
].map(([x, z, height], i) => {
  const side = Math.sign(x);
  return [z < 6.4 ? shoreEdge(side, z) + side * (1.8 + (i * 11 % 7) * .81) : x, z, height];
});
const bankMounds = [
  [-29, 13, 10, 2.05, 10], [-40, -4, 11, 2.35, 14], [-41, -23, 10, 1.64, 12],
  [-54, -40, 9.6, 2.35, 13], [-65, -62, 9.1, 2.15, 14], [-82, -96, 8.5, 1.73, 17],
  [28, 13, 10, 1.70, 10.5], [35.5, -4, 10.6, 2.46, 15], [41, -24, 10.8, 2.35, 14.5],
  [44.0, -45, 10.5, 1.72, 15], [52, -70, 10.8, 2.41, 16], [63.5, -106, 12.6, 1.95, 18],
].map(([x, z, radiusX, height, radiusZ]) => {
  const side = Math.sign(x);
  if (z > 6.4) return [x, z, radiusX, height, radiusZ];
  const inland = Math.max(Math.abs(shoreEdge(side, z)) + radiusX + 2.2,
    Math.abs(shoreEdge(side, z - radiusZ)) + radiusX * .45);
  return [side * inland, z, radiusX, height, radiusZ];
});

function turf(x, z) {
  return Math.max(0, 1 - x * x - z * z) ** 1.5;
}

function bankHeight(x, z) {
  return Math.max(0, ...bankMounds.map(([cx, cz, rx, height, rz]) =>
    height * turf((x - cx) / rx, (z - cz) / rz) - .045));
}

function pineBough() {
  const geometry = new THREE.ConeGeometry(1, 1, 13, 4);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const angle = Math.atan2(z, x);
    const fan = 1 + .093 * Math.cos(angle * 5 + y * 2.3) + .043 * Math.sin(angle * 7);
    const drop = Math.hypot(x, z) * (.042 * Math.sin(angle * 4 + y * 1.4) + .025 * Math.cos(angle * 7));
    points.setXYZ(i, x * fan, y + drop, z * fan);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function buildSummerGardens(scene) {
  const root = new THREE.Group();
  root.name = 'summer-gardens';
  scene.add(root);

  const foliage = [], blooms = [], trunks = [], cypress = [], pines = [], rims = [], earth = [], rocks = [], urns = [];
  const lampBases = [], lampShafts = [], lampCaps = [], lampGlass = [];
  const obstacles = [];
  const matrix = new THREE.Object3D();
  const color = new THREE.Color();

  function batch(geometry, entries, { castShadow = false, glow = false } = {}) {
    const material = glow
      ? new THREE.MeshBasicMaterial({ color: '#ffde96', toneMapped: false })
      : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .87 });
    const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
    mesh.castShadow = castShadow;
    for (const [i, [x, y, z, w, h, d, shade, angle = 0]] of entries.entries()) {
      matrix.position.set(x, y, z);
      matrix.scale.set(w, h, d);
      matrix.rotation.y = angle;
      matrix.updateMatrix();
      mesh.setMatrixAt(i, matrix.matrix);
      if (shade) mesh.setColorAt(i, color.set(shade));
    }
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  }

  function bed(x, z, rx, rz, count, pink = 0) {
    rims.push([x, .18, z, rx * 1.08, .30, rz * 1.08, '#d7cbaa']);
    earth.push([x, .34, z, rx, .05, rz, '#596853']);
    obstacles.push([x, z, rx * 1.08 + .28, rz * 1.08 + .28]);
    for (let i = 0; i < count; i++) {
      const distance = Math.sqrt((i + .4) / count) * .91;
      const a = i * turn + pink;
      const px = x + Math.cos(a) * distance * rx;
      const pz = z + Math.sin(a) * distance * rz;
      const scale = .16 + i % 5 * .028;
      foliage.push([px, .43 + i % 3 * .05, pz, scale * 1.52, scale, scale * 1.25, greens[i % 4], a]);
      const y = .65 + (i % 5) * .035;
      const shade = flowers[(i * 3 + pink) % 5];
      for (let p = 0; p < 4; p++) {
        const angle = a + p * Math.PI / 2;
        blooms.push([px + Math.cos(angle) * scale * .53, y, pz + Math.sin(angle) * scale * .53,
          scale * .66, scale * .46, scale * .53, shade, angle]);
      }
      blooms.push([px, y + scale * .35, pz, scale * .34, scale * .26, scale * .34, '#f7db9e']);
    }
  }

  function columnTree(x, z, h) {
    trunks.push([x, h * .13, z, .10, h * .25, .10, '#6d574c']);
    cypress.push([x, h * .53, z, h * .12, h * .44, h * .12, greens[0]]);
    cypress.push([x, h * .70, z, h * .083, h * .30, h * .09, greens[2], .35]);
  }

  function lantern(x, z, y = 0, tall = .85) {
    const candle = y + tall + .18;
    lampBases.push([x, y + .07, z, .24, .14, .24, '#e0ceb2']);
    lampShafts.push([x, y + tall / 2, z, .047, tall, .047, '#87745b']);
    lampGlass.push([x, candle, z, .127, .28, .127]);
    lampCaps.push([x, candle + .18, z, .153, .17, .153, '#b99258', Math.PI / 4]);
    lampBases.push([x, candle - .16, z, .17, .06, .17, '#b99258']);
  }

  function flowerUrn(x, z) {
    urns.push([x, .04, z, .78, 1, .78, '#ddd0b3']);
    obstacles.push([x, z, .73, .73]);
    foliage.push([x, .91, z, .43, .19, .43, greens[0]]);
    for (let i = 0; i < 15; i++) {
      const angle = i * turn;
      const r = .34 * Math.sqrt(i / 14);
      const px = x + Math.cos(angle) * r, pz = z + Math.sin(angle) * r;
      blooms.push([px, 1.08 + i % 5 * .043, pz, .14, .12, .14, flowers[i % flowers.length], angle]);
    }
  }

  for (const side of [-1, 1]) {
    bed(side * 4.72, 20.4, 1.42, 2.16, 24, side === 1 ? 2 : 0);
    bed(side * 8.15, 18.18, 1.83, 1.13, 22, side === 1 ? 3 : 1);
    bed(side * 5.12, 9.72, 1.57, .76, 18, 1);
    bed(side * 12.46, 9.35, 2.52, .79, 25, 2);
    bed(side * 15.2, 17.2, 1.64, 1.30, 20, 2);
    columnTree(side * 7.9, 9.05, 2.2);
    columnTree(side * 18.7, 19.88, 2.6);
    flowerUrn(side * 3.62, 23.6);
    flowerUrn(side * 6.2, 15.48);
    flowerUrn(side * 8.92, -18.22);
    for (const [x, z] of [[3.25, 17.9], [6.12, 13.0], [3.31, 8.7], [13.77, 12.9]]) lantern(side * x, z);

    for (const z of [-17.5, -7.5, 2.5, 7.5]) lantern(side * 2.80, z, 1.14, .19);
    for (const z of [-19.3, -22.65]) {
      lantern(side * 4.44, z - .25, .04, 1.29);
    }
    bed(side * 6.65, -19.3, 1.87, 1.14, 19, 0);
    for (const z of [-21.28, -27.38]) {
      columnTree(side * 9.25, z, 3.3);
      bed(side * 9.25, z, .77, .77, 8, 1);
    }
    for (const z of [-30.45, -34.19, -38.13, -43.02]) lantern(side * 12.24, z, .61, .64);
    for (const x of [3.72, 7.55]) bed(side * x, -46.96, 1.12, .57, 12, 1);
    lantern(side * 2.16, -47.53, .09, .95);

    for (const [i, [x, z]] of [[24.8, 2], [28.2, -6.2], [32.5, -13.6], [27.7, -18.7], [33, -22.6],
      [36, -34], [42, -30], [40.6, -38.5], [30.7, -4.0], [33.8, 3.5]].entries()) {
      const bankX = shoreEdge(side, z) + side * (2.0 + x % 2.2);
      const onShore = i % 2 === 0 ? -1.0 : -.5;
      const inner = bankX + side * onShore, outer = bankX - side * 1.22;
      rocks.push([inner, .13 + bankHeight(inner, z + 1.8), z + 1.8, 1.03 + i % 3 * .23, .66, .88, stone[i % 3], i]);
      rocks.push([outer, -.09 + bankHeight(outer, z - 2.33), z - 2.33, 1.52, .48, 1.06, stone[(i + 1) % 3], -i]);
    }
  }

  const tiers = [[.216, .355, .37], [.193, .47, .36], [.151, .59, .33],
    [.122, .70, .29], [.093, .80, .255], [.057, .89, .23]];
  for (const [i, [x, z, height]] of shorelineTrees.entries()) {
    const fade = THREE.MathUtils.smoothstep(-z, 12, 150) * .55;
    const phase = i * turn;
    const girth = height * .044;
    const ground = bankHeight(x, z);
    trunks.push([x, ground + height * .34, z, girth, height * .68, girth, '#594c40', phase]);
    obstacles.push([x, z, girth + .28, girth + .28]);
    for (const [j, [radius, level, length]] of tiers.entries()) {
      const a = phase + j * turn;
      const size = height * radius * (1 + Math.sin(a * .63) * .083);
      const lean = j * height * .0038;
      const shade = pineGreens[(i + j) % pineGreens.length].clone().lerp(pineHaze, fade);
      pines.push([x + Math.cos(phase) * lean, ground + height * level, z + Math.sin(phase) * lean,
        size, height * length, size * (.88 + i % 3 * .047), shade, a]);
    }
  }

  const relief = new THREE.PlaneGeometry(2, 2, 24, 24).rotateX(-Math.PI / 2);
  const floor = relief.attributes.position;
  const banks = bankMounds.map(([x, z, rx, height, rz], i) => [x, -.045, z,
    rx, height, rz, i % 2 ? '#849986' : '#819781']);
  for (let i = 0; i < floor.count; i++) floor.setY(i, turf(floor.getX(i), floor.getZ(i)));
  relief.computeVertexNormals();
  batch(relief, banks);
  for (const [i, [x, z, rx, , rz]] of bankMounds.entries()) {
    for (let j = 0; j < 8; j++) {
      const a = i + j * turn;
      const cx = x + Math.cos(a) * rx * (.21 + (j % 3) * .13);
      const cz = z + Math.sin(a) * rz * (.25 + (j % 4) * .12);
      const ground = bankHeight(cx, cz);
      const width = .48 + j % 4 * .15;
      foliage.push([cx, ground + .25, cz, width * 1.4, width * .66, width, greens[(i + j) % 4], a]);
    }
  }
  batch(new THREE.SphereGeometry(1, 12, 8), foliage, { castShadow: true });
  batch(pineBough(), pines, { castShadow: true }).name = 'summer-shore-pines';
  batch(new THREE.IcosahedronGeometry(1, 1), blooms);
  batch(new THREE.CylinderGeometry(.57, .84, 1, 8), trunks, { castShadow: true });
  batch(new THREE.SphereGeometry(1, 10, 8), cypress, { castShadow: true });
  batch(new THREE.CylinderGeometry(1, .91, 1, 28), rims);
  batch(new THREE.CylinderGeometry(1, 1, 1, 24), earth);
  batch(new THREE.DodecahedronGeometry(1), rocks);
  batch(new THREE.LatheGeometry([[.01, 0], [.43, 0], [.46, .10], [.29, .21], [.24, .39],
    [.40, .58], [.53, .77], [.54, .92], [.46, .94], [.36, .78], [.01, .72]]
    .map(([radius, y]) => new THREE.Vector2(radius, y)), 20), urns, { castShadow: true });
  batch(new THREE.BoxGeometry(1, 1, 1), lampBases);
  batch(new THREE.CylinderGeometry(1, 1.16, 1, 8), lampShafts);
  batch(new THREE.ConeGeometry(1, 1, 4), lampCaps);
  batch(new THREE.BoxGeometry(1, 1, 1), lampGlass, { glow: true });
  return obstacles;
}
