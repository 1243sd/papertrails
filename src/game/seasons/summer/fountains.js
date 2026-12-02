import * as THREE from 'three';

const islandFountains = [[-12.2, -23.3, .022], [12.2, -23.3, .022]];
const legacyFountains = [[-6.7, -22.68, 0], [6.7, -22.68, 0]];

export function addSummerFountains(parent, quality, detailed) {
  const locations = detailed ? islandFountains : legacyFountains;
  const fountains = new THREE.Group();
  fountains.name = 'summer-wedding-fountains';
  parent.add(fountains);
  const stone = new THREE.MeshStandardMaterial({ color: 0xffe4da, roughness: .37 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd1a871, metalness: .51, roughness: .28 });
  const pool = new THREE.MeshStandardMaterial({ color: 0x8dc5d8, emissive: 0x5f83a3,
    emissiveIntensity: .18, roughness: .19, metalness: .31 });
  const water = new THREE.MeshBasicMaterial({ color: 0xdaf6ff, transparent: true, opacity: .64, depthWrite: false });
  const crystal = new THREE.MeshBasicMaterial({ color: 0xe4f5ff, transparent: true, opacity: .85 });
  const turn = Math.PI * 2;
  function lathe(profile) {
    return new THREE.LatheGeometry(profile.map(([radius,y]) => new THREE.Vector2(radius,y)), 36);
  }
  function mount(root, geometry, material, height = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = height;
    root.add(mesh);
    return mesh;
  }
  const basin = lathe([[.01,.01],[1.32,.01],[1.62,.14],[1.66,.36],[1.53,.48],[1.43,.46],[1.43,.29],[.01,.29]]);
  const pedestal = lathe([[.34,.32],[.37,.45],[.23,.51],[.13,1.12],[.44,1.19],[.51,1.32],[.48,1.38],[.30,1.34],[.01,1.28]]);
  const finial = lathe([[.16,1.29],[.14,1.51],[.26,1.57],[.29,1.69],[.20,1.72],[.01,1.68]]);
  const rim = new THREE.TorusGeometry(1.58,.025,6,48).rotateX(-Math.PI / 2);
  const rippleGeometry = new THREE.RingGeometry(.94,1,40).rotateX(-Math.PI / 2);
  const surface = new THREE.CylinderGeometry(1.45,1.45,.017,40);
  const jetCount = 9;
  const beads = quality === 'low' ? 5 : 7;
  const drops = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), crystal, locations.length * jetCount * beads);
  drops.name = 'summer-fountain-droplets';
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.frustumCulled = false;
  fountains.add(drops);
  const arcs = [], ripples = [];

  for (const [x,z,y] of locations) {
    const bowl = new THREE.Group();
    bowl.position.set(x,y,z);
    fountains.add(bowl);
    mount(bowl, basin, stone).castShadow = true;
    mount(bowl, rim, gold, .412);
    mount(bowl, surface, pool, .355);
    mount(bowl, pedestal, stone).castShadow = true;
    mount(bowl, finial, gold);
    for (let i = 0; i < 2; i++) {
      const ripple = mount(bowl, rippleGeometry, new THREE.MeshBasicMaterial({
        color: 0xd8f4fc, transparent: true, depthWrite: false, opacity: .6,
      }), .37 + i * .003);
      ripples.push(ripple);
    }
    for (let i = 0; i < jetCount; i++) {
      const a = i * turn / (jetCount - 1);
      const center = i === jetCount - 1;
      const radius = center ? .18 : 1.26, height = center ? 3.72 : 2.82;
      const dx = Math.cos(a), dz = Math.sin(a);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(.055 * dx, 1.70, .055 * dz),
        new THREE.Vector3(radius * .42 * dx, height, radius * .42 * dz),
        new THREE.Vector3(radius * dx, center ? 1.72 : .375, radius * dz),
      );
      mount(bowl, new THREE.TubeGeometry(curve, 18, center ? .027 : .021, 5, false), water);
      arcs.push({ curve, offset: bowl.position });
    }
  }

  const form = new THREE.Object3D();
  function update(time, night = false) {
    pool.emissiveIntensity = night ? .58 : .18;
    water.color.setHex(night ? 0xc6ddff : 0xdaf6ff);
    crystal.color.setHex(night ? 0xe4dcff : 0xe4f5ff);
    for (const [i, ripple] of ripples.entries()) {
      const phase = (time * .68 + i * .51) % 1;
      ripple.scale.setScalar(.15 + phase * 1.23);
      ripple.material.opacity = .58 * Math.sin(Math.PI * phase);
    }
    for (const [i, { curve, offset }] of arcs.entries()) {
      for (let j = 0; j < beads; j++) {
        const phase = (time * .88 + j / beads + i * .137) % 1;
        curve.getPoint(phase, form.position).add(offset);
        form.rotation.set(0, 0, phase);
        form.scale.set(.044, .080, .044);
        form.updateMatrix();
        drops.setMatrixAt(i * beads + j, form.matrix);
      }
    }
    drops.instanceMatrix.needsUpdate = true;
  }
  return { update, obstacles: locations.map(([x,z]) => [x,z,1.85,1.85]) };
}
