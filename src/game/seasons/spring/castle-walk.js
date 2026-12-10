import * as THREE from 'three';
import { findWalkPath } from '../walk-path.js';

const cell = 2;
const clearance = .24;
const step = .245;
const wallMargin = .05;
const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);

function triangleMesh(vertices, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingSphere();
  return new THREE.Mesh(geometry, material);
}

export function createSpringCastleWalk({ floors, walls }, transform) {
  if (![floors, walls].every((values) => Array.isArray(values) && values.length &&
    values.length % 9 === 0 && values.every(Number.isFinite))) {
    throw new Error('春季导航的三角网格数据无效');
  }
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const floorMesh = triangleMesh(floors, material);
  const wallMesh = triangleMesh(walls, material);
  if (transform) {
    for (const mesh of [floorMesh, wallMesh]) mesh.geometry.applyMatrix4(transform);
  }
  const points = floorMesh.geometry.attributes.position.array;
  const lookup = new Map();
  for (let i = 0; i < points.length; i += 9) {
    const xs = [points[i], points[i + 3], points[i + 6]];
    const zs = [points[i + 2], points[i + 5], points[i + 8]];
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) {
      for (let z = Math.floor(Math.min(...zs) / cell); z <= Math.floor(Math.max(...zs) / cell); z++) {
        const id = x + ',' + z;
        if (!lookup.has(id)) lookup.set(id, []);
        lookup.get(id).push(i);
      }
    }
  }
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const hits = [];
  const checked = new THREE.Vector3();

  function height(x, z, fromY = null) {
    let best = null;
    for (const i of lookup.get(key(x, z)) ?? []) {
      const ux = points[i + 3] - points[i], uz = points[i + 5] - points[i + 2];
      const vx = points[i + 6] - points[i], vz = points[i + 8] - points[i + 2];
      const area = ux * vz - uz * vx;
      if (Math.abs(area) < 1e-7) continue;
      const px = x - points[i], pz = z - points[i + 2];
      const u = (px * vz - pz * vx) / area, v = (ux * pz - uz * px) / area;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      const y = points[i + 1] + u * (points[i + 4] - points[i + 1]) + v * (points[i + 7] - points[i + 1]);
      if (fromY === null ? best === null || y > best
        : Math.abs(y - fromY) <= step && (best === null || Math.abs(y - fromY) < Math.abs(best - fromY))) best = y;
    }
    return best;
  }

  function wallDistance(from, to) {
    direction.subVectors(to, from);
    const distance = direction.length();
    if (distance < 1e-6) return null;
    ray.set(from, direction.multiplyScalar(1 / distance));
    ray.near = 0;
    ray.far = distance;
    hits.length = 0;
    ray.intersectObject(wallMesh, false, hits);
    return hits[0]?.distance ?? null;
  }

  function supported(x, z, y) {
    return height(x - clearance, z, y) !== null && height(x + clearance, z, y) !== null
      && height(x, z - clearance, y) !== null && height(x, z + clearance, y) !== null;
  }

  function resolve(from, x, z) {
    const dx = x - from.x, dz = z - from.z;
    const distance = Math.hypot(dx, dz);
    const segments = Math.max(1, Math.ceil(distance / .22));
    let y = from.y;
    for (let i = 1; i <= segments; i++) {
      const nextX = from.x + dx * i / segments, nextZ = from.z + dz * i / segments;
      y = height(nextX, nextZ, y);
      if (y === null || !supported(nextX, nextZ, y)) return null;
    }
    if (distance > 1e-6) {
      for (const offset of [-clearance, 0, clearance]) {
        const ox = -dz / distance * offset, oz = dx / distance * offset;
        origin.set(from.x + ox, from.y + .34, from.z + oz);
        checked.set(x + ox + dx / distance * wallMargin, y + .34, z + oz + dz / distance * wallMargin);
        if (wallDistance(origin, checked) !== null) return null;
      }
    }
    return y;
  }

  function pick(source) {
    ray.ray.copy(source);
    ray.near = 0;
    ray.far = 240;
    hits.length = 0;
    ray.intersectObject(floorMesh, false, hits);
    const floor = hits[0];
    if (!floor || !supported(floor.point.x, floor.point.z, floor.point.y)) return null;
    return wallDistance(source.origin, floor.point) === null ? floor.point : null;
  }

  function route(start, goal) {
    const floor = height(goal.x, goal.z, goal.y);
    if (floor === null || !supported(goal.x, goal.z, floor)) return [];
    const reaches = (from) => {
      const y = resolve(from, goal.x, goal.z);
      return y !== null && Math.abs(y - floor) < .07;
    };
    if (reaches(start)) return [[goal.x, goal.z]];
    const path = findWalkPath(start, goal, resolve, reaches, .45);
    return path.length ? path : findWalkPath(start, goal, resolve, reaches, .36);
  }

  return {
    height, resolve, pick, route, wallDistance,
    debug() {
      const group = new THREE.Group();
      for (const [mesh, color] of [[floorMesh, 0x1ecf82], [wallMesh, 0xff745c]]) {
        const proxy = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({
          color, wireframe: true, transparent: true, opacity: .6, depthWrite: false,
        }));
        proxy.position.y = .035;
        group.add(proxy);
      }
      return group;
    },
    dispose() {
      floorMesh.geometry.dispose();
      wallMesh.geometry.dispose();
      material.dispose();
    },
  };
}
