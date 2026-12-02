import * as THREE from 'three';

export const CAUSTIC_COUNT = 32;
const offset = .00035;
const bands = [
  { ior: 1.519, color: new THREE.Vector3(.025, .49, 1.0) },
  { ior: 1.553, color: new THREE.Vector3(.33, .045, 1.0) },
  { ior: 1.473, color: new THREE.Vector3(1.0, .036, .29) },
];
const ice = new THREE.Vector3(.048, .62, 1.0);

function facesOf(mesh) {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const faces = [];
  const point = i => new THREE.Vector3()
    .fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i < (index ? index.count : position.count); i += 3) {
    const a = point(i), b = point(i + 1), c = point(i + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    const area = normal.length() / 2;
    if (area <= 1e-8) continue;
    const center = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const samples = area > .008 ? [center, center.clone().lerp(a, .62), center.clone().lerp(c, .62)] : [center];
    faces.push({ a, b, c, normal: normal.normalize(), area, samples });
  }
  return faces;
}

function refract(incident, normal, ratio, output) {
  const cosine = -incident.dot(normal);
  const discriminant = 1 - ratio * ratio * (1 - cosine * cosine);
  if (discriminant < 0) return false;
  output.copy(incident).multiplyScalar(ratio)
    .addScaledVector(normal, ratio * cosine - Math.sqrt(discriminant)).normalize();
  return true;
}

export function createCrystalCaustics(gems, receivers, scale = 1) {
  const crystals = gems.map(facesOf);
  const spots = Array.from({ length: CAUSTIC_COUNT }, () => new THREE.Vector4());
  const directions = Array.from({ length: CAUSTIC_COUNT }, () => new THREE.Vector4());
  const colors = Array.from({ length: CAUSTIC_COUNT }, () => new THREE.Vector3());
  const minimum = new THREE.Vector3();
  const maximum = new THREE.Vector3();
  const count = { value: 0 };
  const uniforms = { uCausticCount: count, uCausticSpots: { value: spots },
    uCausticDirections: { value: directions }, uCausticColors: { value: colors },
    uCausticMinimum: { value: minimum }, uCausticMaximum: { value: maximum } };
  const inside = new THREE.Ray();
  const sceneRay = new THREE.Raycaster();
  sceneRay.near = .021 * scale;
  sceneRay.far = 3.5 * scale;
  const entryDirection = new THREE.Vector3();
  const intersection = new THREE.Vector3();
  const exit = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const travel = new THREE.Vector3();
  const receiverNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const previous = new THREE.Vector3();
  const hits = [];
  const selected = [];
  const slots = new Uint8Array(crystals.length);
  const directional = [null];
  let previousSources;
  let previousTint;

  function trace(faces, entry, sample, ior) {
    refract(entryDirection, entry.normal, 1 / ior, inside.direction);
    inside.origin.copy(sample).addScaledVector(inside.direction, offset);
    for (let bounce = 0; bounce <= 2; bounce++) {
      let closest = Infinity;
      let boundary;
      for (const face of faces) {
        if (inside.direction.dot(face.normal) <= 0 ||
            !inside.intersectTriangle(face.a, face.b, face.c, false, intersection)) continue;
        const distance = inside.origin.distanceToSquared(intersection);
        if (distance >= closest || distance < offset * offset) continue;
        closest = distance;
        exit.copy(intersection);
        boundary = face;
      }
      if (!boundary) return false;
      outward.copy(boundary.normal).negate();
      if (refract(inside.direction, outward, ior, travel)) return true;
      inside.direction.reflect(boundary.normal);
      inside.origin.copy(exit).addScaledVector(inside.direction, offset);
    }
    return false;
  }

  function update(sunDirection, tint, pointSources = null) {
    if (previousTint === tint && previousSources === pointSources &&
        (pointSources || previous.dot(sunDirection) > .999998)) return;
    previous.copy(sunDirection);
    previousTint = tint;
    previousSources = pointSources;
    hits.length = 0;
    for (const [gem, faces] of crystals.entries()) {
      for (const face of faces) {
        if (face.area < .0017 * scale * scale) continue;
        for (const sample of face.samples) {
          for (const source of pointSources ?? directional) {
            let irradiance = 1;
            if (source) {
              entryDirection.subVectors(sample, source.position);
              const distance = entryDirection.length();
              if (distance > source.range || distance < .04) continue;
              entryDirection.divideScalar(distance);
              if (entryDirection.dot(face.normal) > -.10) continue;
              sceneRay.set(source.position, entryDirection);
              sceneRay.near = .012;
              sceneRay.far = distance - .008;
              if (sceneRay.intersectObjects(receivers, false).length) continue;
              irradiance = source.strength / (1 + 1.5 * distance * distance);
            } else {
              entryDirection.copy(sunDirection).negate();
            }
            const facing = -face.normal.dot(entryDirection);
            if (facing < .10) continue;
            sceneRay.near = .021 * scale;
            sceneRay.far = 3.5 * scale;
            for (const { ior, color } of bands) {
              if (!trace(faces, face, sample, ior)) continue;
              sceneRay.ray.origin.copy(exit).addScaledVector(travel, offset);
              sceneRay.ray.direction.copy(travel);
              const [hit] = sceneRay.intersectObjects(receivers, false);
              if (!hit) continue;
              normalMatrix.getNormalMatrix(hit.object.matrixWorld);
              receiverNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
              const incidence = Math.max(0, -travel.dot(receiverNormal));
              const width = Math.sqrt(face.area) / scale;
              const energy = width * facing * incidence * irradiance / (1 + .5 * hit.distance / scale);
              if (energy < .007) continue;
              hits.push({ point: hit.point, beam: travel.clone(), energy, color, gem,
                radius: scale * THREE.MathUtils.clamp(width * .57 / Math.max(.60, incidence), .038, .105),
                receiver: hit.object.name });
            }
          }
        }
      }
    }
    hits.sort((a, b) => b.energy - a.energy);
    selected.length = 0;
    slots.fill(0);
    for (const hit of hits) {
      if (slots[hit.gem] === 8 ||
          selected.some(other => other.color === hit.color && other.point.distanceToSquared(hit.point) < .0016 * scale * scale)) continue;
      slots[hit.gem]++;
      selected.push(hit);
      if (selected.length === CAUSTIC_COUNT) break;
    }
    count.value = selected.length;
    minimum.setScalar(Infinity);
    maximum.setScalar(-Infinity);
    for (let i = 0; i < count.value; i++) {
      const { point, beam, energy, color, radius } = selected[i];
      spots[i].set(point.x, point.y, point.z, radius);
      directions[i].set(beam.x, beam.y, beam.z, Math.min(.56, energy * 6.4));
      colors[i].copy(tint === 'ice' ? ice : color);
      if (pointSources) {
        colors[i].y *= .88;
        colors[i].z *= .77;
      }
      const edge = radius * 1.8;
      minimum.x = Math.min(minimum.x, point.x - edge);
      minimum.y = Math.min(minimum.y, point.y - edge);
      minimum.z = Math.min(minimum.z, point.z - edge);
      maximum.x = Math.max(maximum.x, point.x + edge);
      maximum.y = Math.max(maximum.y, point.y + edge);
      maximum.z = Math.max(maximum.z, point.z + edge);
    }
  }

  return { uniforms, update, inspect: () => selected.map(({ point, energy, receiver }) => ({
    point: point.toArray(), energy, receiver,
  })) };
}
