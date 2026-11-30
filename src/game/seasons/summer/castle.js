import * as THREE from 'three';

function stainedGlass() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const glass = ctx.createLinearGradient(0, 0, 100, 192);
  glass.addColorStop(0, '#c9c9df');
  glass.addColorStop(.46, '#647d9a');
  glass.addColorStop(1, '#405b72');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, 128, 192);
  function fill(points, color, width = 2.6) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = width;
    ctx.strokeStyle = '#cdb181';
    ctx.stroke();
  }
  const colors = ['#9f9cbf', '#749ba4', '#d6b2b6', '#bb93ab', '#adc3bd'];
  for (let y = 73, row = 0; y < 222; y += 32, row++) {
    for (const [col, x] of [13, 39, 64, 89, 115].entries()) {
      fill([[x, y - 17], [x + 13, y], [x, y + 17], [x - 13, y]], colors[(row * 3 + col) % colors.length]);
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 - Math.PI / 2;
    const point = (d, angle = a) => [64 + Math.cos(angle) * d, 42 + Math.sin(angle) * d];
    fill([point(4), point(28, a - .26), point(43), point(28, a + .26)], colors[i % colors.length], 2.1);
  }
  ctx.beginPath();
  ctx.arc(64, 42, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#f6d6a2';
  ctx.fill();
  ctx.strokeStyle = '#9b794e';
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildSummerCastle(castle, { box, barrier, mesh, arch, standard, gold, paving }) {
  const limestone = standard('#ded3bd');
  const molding = standard('#fff0d2');
  const undercut = standard('#93856f');
  const roof = standard('#5c7786');
  const roofTrim = standard('#8fa1a0');
  const brass = standard('#c49a5c');
  const glass = new THREE.MeshStandardMaterial({
    color: '#486477', roughness: .46, emissive: '#e9b07a', emissiveIntensity: .105,
  });
  const stained = new THREE.MeshStandardMaterial({
    color: '#ebdfef', map: stainedGlass(), roughness: .42, emissive: '#b79d98', emissiveIntensity: .072,
  });
  const column = new THREE.CylinderGeometry(1, 1.12, 1, 12);
  const ring = new THREE.TorusGeometry(1, .055, 8, 28);
  const orb = new THREE.SphereGeometry(1, 12, 8);
  const spire = new THREE.ConeGeometry(1, 1, 8);

  function at(geometry, material, x, y, z, w, h, d) {
    const object = mesh(castle, geometry, material, x, y, z);
    object.scale.set(w, h, d);
    return object;
  }

  const windowShape = new THREE.Shape();
  windowShape.moveTo(-.5, 0);
  windowShape.lineTo(.5, 0);
  windowShape.lineTo(.5, .85);
  windowShape.absarc(0, .85, .5, 0, Math.PI, false);
  windowShape.closePath();
  const windowGeometry = new THREE.ExtrudeGeometry(windowShape, {
    depth: .082, bevelEnabled: true, bevelSize: .027, bevelThickness: .021, bevelSegments: 2, curveSegments: 16,
  });
  const paneGeometry = new THREE.ShapeGeometry(windowShape, 16);
  const paneUV = paneGeometry.attributes.uv;
  for (let i = 0; i < paneUV.count; i++) paneUV.setXY(i, paneUV.getX(i) + .5, paneUV.getY(i) / 1.35);
  function lancet(x, y, z, width, height, turns = 0) {
    const frame = at(windowGeometry, molding, x, y, z, width, height, 1.1);
    frame.rotation.y = turns;
    const dx = Math.sin(turns), dz = Math.cos(turns);
    const pane = at(paneGeometry, stained, x + dx * .122, y + height * .086, z + dz * .122,
      width * .78, height * .84, 1);
    pane.rotation.y = turns;
    const mullion = box(castle, brass, .027, height * .73, .029, x + dx * .127, y + height * .46, z + dz * .127);
    mullion.rotation.y = turns;
    const sill = box(castle, molding, width * 1.22, .12, .28, x + dx * .075, y, z + dz * .075);
    sill.rotation.y = turns;
  }

  function pier(x, z, y, height, radius) {
    at(column, molding, x, y + height / 2, z, radius, height, radius);
    for (const offset of [.11, height - .13]) {
      box(castle, molding, radius * 2.85, .23, radius * 2.9, x, y + offset, z);
    }
    at(column, brass, x, y + height - .30, z, radius * 1.09, .10, radius * 1.09);
  }

  function rosette(x, y, z, radius) {
    at(ring, brass, x, y, z, radius, radius, .47);
    at(orb, glass, x, y, z + .005, radius * .94, radius * .94, .038);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const leaf = at(orb, i % 2 ? molding : brass, x + Math.cos(angle) * radius * .50,
        y + Math.sin(angle) * radius * .50, z + .025, radius * .34, radius * .14, .052);
      leaf.rotation.z = angle;
    }
    at(orb, molding, x, y, z + .046, radius * .20, radius * .20, .055);
  }

  for (const side of [-1, 1]) {
    const x = side * 7.65;
    barrier(castle, limestone, 3.55, 5.08, 1.03, side * 4.12, 6.04);
    barrier(castle, limestone, .98, 6.35, 10.7, side * 6.15, -.25);
    barrier(castle, limestone, 3.15, 7.12, 3.28, x, 3.0).position.y -= .011;
    box(castle, undercut, 3.29, .34, 3.43, x, .18, 3);
    box(castle, molding, 3.5, .21, 3.61, x, .47, 3);
    box(castle, molding, 3.47, .23, 3.59, x, 4.61, 3);
    box(castle, brass, 3.55, .085, 3.66, x, 4.78, 3);
    for (let i = 0; i < 6; i++) {
      for (const offset of [-1.43, 1.43]) {
        box(castle, i % 2 ? limestone : molding, i % 2 ? .30 : .48, .11, .12,
          x + offset, 1.09 + i * .53, 4.68);
      }
    }
    box(castle, molding, 3.68, .37, 3.77, x, 6.85, 3.0);
    box(castle, brass, 3.77, .10, 3.87, x, 7.08, 3);
    at(column, limestone, x, 7.58, 3, 1.46, 1.07, 1.46);
    at(column, molding, x, 8.13, 3, 1.72, .20, 1.72);
    at(spire, roof, x, 9.63, 3, 1.8, 3.0, 1.8);
    at(column, roofTrim, x, 8.25, 3, 1.78, .13, 1.78);
    at(spire, brass, x, 11.69, 3, .15, 1.35, .15);
    at(orb, brass, x, 11.12, 3, .23, .23, .23);
    for (const y of [1.3, 4.94]) {
      lancet(x, y, 4.66, .83, 1.12);
      lancet(x + side * 1.59, y, 3, .83, 1.12, side * Math.PI / 2);
    }
    for (const ox of [-1.15, 1.15]) {
      pier(x + ox, 4.69, .52, 4.02, .14);
      pier(x + ox, 4.68, 4.86, 1.8, .11);
    }
    for (const z of [-4.35, -1.8, .75]) {
      lancet(side * 6.66, 2.08, z, .92, 1.66, side * Math.PI / 2);
      pier(side * 6.7, z + 1.26, .19, 5.76, .17);
    }
    lancet(side * 4.45, 1.25, 6.59, 1.05, 1.71);
    rosette(side * 4.45, 4.25, 6.61, .26);
    pier(side * 3.02, 6.62, .27, 5.36, .21);
    pier(side * 5.78, 6.61, .27, 5.36, .21);
    box(castle, molding, 3.27, .16, .56, side * 4.18, .22, 6.63);
    box(castle, brass, 3.24, .065, .44, side * 4.18, 4.89, 6.59);

    const rearX = side * 5.54;
    at(column, limestone, rearX, 6.84, -4.05, 1.46, 1.5, 1.46);
    at(column, molding, rearX, 7.53, -4.05, 1.61, .23, 1.61);
    at(spire, roof, rearX, 8.7, -4.05, 1.62, 2.25, 1.62);
    at(spire, brass, rearX, 10.07, -4.05, .11, .71, .11);
  }

  barrier(castle, limestone, 12.9, 6.35, .76, 0, -5.3);
  for (const x of [-4.35, -2.18, 0, 2.18, 4.35]) {
    lancet(x, 1.64, -5.71, .99, 1.9, Math.PI);
  }
  box(castle, molding, 13.42, .32, 12.54, 0, 6.54, .02);
  box(castle, brass, 13.32, .073, 12.41, 0, 6.75, .02);
  for (const side of [-1, 1]) {
    box(castle, molding, .27, .135, 11.35, side * 6.64, .32, -.10);
    box(castle, brass, .13, .061, 11.26, side * 6.69, 5.71, -.10);
  }

  const face = new THREE.Shape();
  face.moveTo(-6.25, 3.19);
  face.lineTo(-1.99, 3.19);
  face.absarc(0, 3.19, 1.99, Math.PI, 0, true);
  face.lineTo(6.25, 3.19);
  face.lineTo(6.25, 6.38);
  face.lineTo(-6.25, 6.38);
  face.closePath();
  mesh(castle, new THREE.ExtrudeGeometry(face, { depth: .46, bevelEnabled: false, curveSegments: 24 }),
    limestone, 0, 0, 5.96);
  box(castle, molding, 12.61, .21, .52, 0, 5.68, 6.58);
  box(castle, brass, 12.4, .073, .57, 0, 5.52, 6.599);
  arch(castle, 0, 6.72, 1.99, 3.19);
  for (let i = 0; i < 13; i++) {
    const angle = (i + .5) * Math.PI / 13;
    const entry = box(castle, i === 6 ? brass : molding, .37, i === 6 ? .30 : .19, .12,
      Math.cos(angle) * 2.40, 3.19 + Math.sin(angle) * 2.40, 6.67);
    entry.rotation.z = angle - Math.PI / 2;
  }

  const pediment = new THREE.Shape();
  pediment.moveTo(-4.38, 0);
  pediment.lineTo(4.38, 0);
  pediment.lineTo(0, 1.95);
  pediment.closePath();
  mesh(castle, new THREE.ExtrudeGeometry(pediment, { depth: .63, bevelEnabled: false }),
    molding, 0, 5.86, 6.04);
  for (const side of [-1, 1]) {
    const cornice = box(castle, brass, 4.87, .10, .66, side * 2.25, 6.93, 6.39);
    cornice.rotation.z = side * -.42;
  }
  at(ring, molding, 0, 6.62, 6.71, .56, .56, .73);
  at(column, glass, 0, 6.62, 6.701, .453, .134, .453).rotation.x = Math.PI / 2;
  rosette(0, 6.62, 6.78, .439);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const x = side * (.82 + i * .39);
      const lip = box(castle, brass, .165, .082, .11, x, 5.99, 6.747);
      lip.rotation.z = side * .105;
    }
  }

  const centralZ = -.38;
  at(column, limestone, 0, 7.53, centralZ, 3.23, 1.67, 3.23);
  at(column, molding, 0, 8.35, centralZ, 3.4, .22, 3.4);
  at(column, brass, 0, 8.48, centralZ, 3.45, .10, 3.45);
  const profile = [[3.36, 0], [3.31, .52], [2.98, 1.34], [2.37, 2.0], [1.6, 2.58], [.82, 2.94], [.44, 3.05]];
  mesh(castle, new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40), roof, 0, 8.48, centralZ);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6, dx = Math.sin(angle), dz = Math.cos(angle);
    const trim = profile.map(([r, y]) => new THREE.Vector3((r + .012) * dx, y + 8.5, centralZ + (r + .012) * dz));
    const rib = new THREE.CatmullRomCurve3(trim);
    mesh(castle, new THREE.TubeGeometry(rib, 12, .027, 5), brass, 0, 0, 0);
    lancet(3.18 * dx, 6.96, centralZ + 3.18 * dz, .47, .80, angle);
  }
  at(column, brass, 0, 11.60, centralZ, .55, .24, .55);
  at(column, molding, 0, 12.00, centralZ, .38, .72, .38);
  at(spire, brass, 0, 12.87, centralZ, .50, 1.22, .50);

  for (const [width, y, z] of [[5.65, .048, 8.02], [5.04, .098, 7.58], [4.57, .145, 7.13]]) {
    box(castle, molding, width, .085, .49, 0, y, z);
    box(castle, brass, width - .14, .026, .05, 0, y + .05, z + .23);
  }
  const stage = mesh(castle, new THREE.CylinderGeometry(2.9, 3.1, .086, 32), paving, 0, .048, .62);
  stage.name = 'summer-ceremony-stage';
  const stageTrim = at(ring, gold, 0, .095, .62, 2.72, 2.72, .12);
  stageTrim.name = 'summer-ceremony-trim';
  stageTrim.rotation.x = -Math.PI / 2;
}
