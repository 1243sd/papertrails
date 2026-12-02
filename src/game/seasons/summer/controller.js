import * as THREE from 'three';

const directions = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createSummerController({ camera, player, partner, walkable, resolveFootstep, pickGround, routeTo }) {
  const keys = new Set();
  const route = [];
  const direction = new THREE.Vector2();
  const goal = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ray = new THREE.Raycaster();
  const cursor = new THREE.Vector2();
  const orbit = new THREE.Spherical(), offsetFromAim = new THREE.Vector3();
  let yaw = 0, tilt = 0, zoom = 1;
  let terraceSide = 1, showActive = false, watching = false;

  function move(object, x, z) {
    const p = object.position;
    if (x) {
      const y=resolveFootstep(p,p.x+x,p.z);
      if(y!==null)p.set(p.x+x,y,p.z);
    }
    if (z) {
      const y=resolveFootstep(p,p.x,p.z+z);
      if(y!==null)p.set(p.x,y,p.z+z);
    }
  }

  function followCamera(dt) {
    const p = player.position;
    if (Math.abs(p.x) > 9 && p.z > -44) terraceSide = Math.sign(p.x);
    const rear = THREE.MathUtils.smoothstep(-p.z, 38.9, 43.9);
    const angle = rear * Math.PI / 2;
    const offset = 1.2 + (camera.aspect < 1 ? .9 : 3.45) * THREE.MathUtils.smoothstep(p.z, -12, 19);
    const shoreline = THREE.MathUtils.smoothstep(p.z, 6, 16) * THREE.MathUtils.smoothstep(Math.abs(p.x), 6, 17);
    const waterView = THREE.MathUtils.smoothstep(p.z, 0, 17);
    const frontView = waterView * (1 - THREE.MathUtils.smoothstep(Math.abs(p.x), 2, 9));
    eye.set(p.x + offset * (1 - rear) + terraceSide * 14.8 * Math.sin(angle) - Math.sign(p.x) * shoreline * 5.6,
      p.y+5.35+offset*.14+rear*2+shoreline*.65+waterView*1.22,p.z+14.7*Math.cos(angle));
    aim.set(p.x*.70+offset*.46*frontView,p.y+1.55+rear*.66+2.7*frontView,p.z-15*(1-rear)-2*rear);
    const terraceShow = showActive && p.z < -42.7;
    if (terraceShow && !watching) {
      yaw = tilt = 0;
      zoom = 1;
    }
    watching = terraceShow;
    if (watching) {
      eye.set(p.x + 3.35,p.y + 4.4,p.z + 8.1);
      aim.set(p.x*.32,p.y + 14,p.z - 62);
    }
    if (yaw || tilt || zoom !== 1) {
      orbit.setFromVector3(offsetFromAim.subVectors(eye, aim));
      orbit.theta += yaw;
      orbit.phi = THREE.MathUtils.clamp(orbit.phi + tilt, .10, Math.PI / 2 - .065);
      orbit.radius *= zoom;
      eye.copy(aim).add(offsetFromAim.setFromSpherical(orbit));
    }
    camera.position.lerp(eye, 1 - Math.exp(-dt * 6));
    camera.lookAt(aim);
    camera.updateMatrixWorld();
  }

  function clear() {
    route.length = 0;
    keys.clear();
  }

  return {
    clear,
    rotate(dx, dy) {
      yaw = (yaw - dx * .006) % (Math.PI * 2);
      tilt = THREE.MathUtils.clamp(tilt + dy * .005, -1.55, .60);
      followCamera(Infinity);
    },
    zoomBy(delta) {
      zoom = THREE.MathUtils.clamp(zoom * Math.exp(delta * .0016), .36, 2.8);
      followCamera(Infinity);
    },
    resize(width, height) {
      camera.aspect = width / height;
      camera.fov = camera.aspect < 1 ? 59 : 45;
      camera.updateProjectionMatrix();
      followCamera(Infinity);
    },
    keydown({ code, ctrlKey, altKey, metaKey }) {
      if (!Object.hasOwn(directions, code) || ctrlKey || altKey || metaKey) return false;
      keys.add(code);
      route.length = 0;
      return true;
    },
    keyup({ code }) { keys.delete(code); },
    walkTo(x, y) {
      cursor.set(x, y);
      ray.setFromCamera(cursor, camera);
      const surface = pickGround(ray.ray);
      if(surface) {
        route.length=0;
        route.push(...(routeTo(player.position,surface) ?? []));
        return;
      }
      if (!ray.ray.intersectPlane(ground, goal) || !walkable(goal.x, goal.z)) return;
      const from = player.position.z;
      const to = goal.z;
      route.length = 0;
      if (from > 8 && to < 8) route.push([0, 8.4]);
      if (from < -18 && to > -18) route.push([0, -18.4]);
      if (from >= -18 && to < -18) route.push([0, -18.45]);
      if (from <= 8 && to > 8) route.push([0, 8.45]);
      route.push([goal.x, goal.z]);
    },
    update(dt, fireworksActive) {
      showActive = fireworksActive;
      const p = player.position;
      direction.set(0, 0);
      for (const key of keys) {
        const [x, z] = directions[key];
        direction.x += x;
        direction.y += z;
      }
      if (route[0]) direction.set(route[0][0] - p.x, route[0][1] - p.z);
      const distance = direction.length();
      if (distance > 0) {
        const step = Math.min(6.2 * dt, route.length ? distance : Infinity);
        direction.multiplyScalar(step / distance);
        move(player, direction.x, direction.y);
      }
      if (route.length && Math.hypot(route[0][0] - p.x, route[0][1] - p.z) < .14) route.shift();
      const side = walkable(p.x + 1.07, p.z + .35) ? 1.07 : -1.07;
      direction.set(p.x + side - partner.position.x, p.z + .35 - partner.position.z);
      direction.clampLength(0, 7.2 * dt);
      move(partner, direction.x, direction.y);
      followCamera(dt);
    },
  };
}
