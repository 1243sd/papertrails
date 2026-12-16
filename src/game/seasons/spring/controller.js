import * as THREE from 'three';

const movement = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const walkingDistance = 12;
const sightseeingDistance = 52;

export function createSpringController(stage) {
  const { actor, camera, pose, walk, mixer } = stage;
  const keys = new Set();
  const velocity = new THREE.Vector2();
  const rightForward = new THREE.Vector2();
  const wanted = new THREE.Vector2();
  const eye = new THREE.Vector3();
  const orbitEye = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const look = new THREE.Vector3();
  const offset = new THREE.Vector3();
  let path = [], first = false, yaw = 0, distance = 7.5, idleTime = 0;
  let followPitch = .29, firstPitch = 0, orbitPitch = .035, wide = 0;

  function cameraPose(observing = false, reduced = false) {
    focus.set(actor.position.x, actor.position.y + (first ? 1.63 : 1.28), actor.position.z);
    const rest = observing ? smoothstep(idleTime, .35, 1.2) : 0;
    const pullback = reduced ? 0 : 5 * smoothstep(distance, 3, 7.5);
    const reach = lerp(Math.min(distance, walkingDistance), Math.min(distance + pullback, sightseeingDistance), rest);
    const castle = stage.data?.points.CAMERA_LOOK_AT;
    wide = !first && castle ? smoothstep(reach, 17, 34) : 0;
    // Clear the deck on the way out, then orbit the castle freely above or below it.
    const angle = first ? firstPitch : lerp(followPitch, orbitPitch, smoothstep(wide, .38, 1));
    const cos = Math.cos(angle);
    offset.set(Math.sin(yaw) * cos, Math.sin(angle), Math.cos(yaw) * cos);
    if (first) {
      eye.copy(focus);
      look.copy(focus).addScaledVector(offset, -1);
      look.y += 2 * offset.y;
    } else {
      const wantedDistance = reach * Math.max(1, .98 / camera.aspect);
      eye.copy(focus).addScaledVector(offset, wantedDistance);
      const wall = stage.nav?.wallDistance(focus, eye);
      if (wall !== null && wall !== undefined) eye.copy(focus).addScaledVector(offset, Math.max(.12, wall - .28));
      look.copy(focus);
      if (wide > 0) {
        const orbitDistance = (54 + Math.max(0, reach - 34)) * Math.max(1, .98 / camera.aspect);
        orbitEye.copy(castle).addScaledVector(offset, orbitDistance);
        eye.lerp(orbitEye, wide);
        look.lerp(castle, wide);
      }
    }
    return { eye, look };
  }

  function stop() {
    path = [];
    keys.clear();
    velocity.set(0, 0);
    idleTime = 0;
    walk?.stop();
  }

  function toggle() {
    first = !first;
    pose.visible = !first;
  }

  function walkTo(goal) {
    path = stage.nav.route(actor.position, goal);
    return path.length > 0;
  }

  function update(dt) {
    rightForward.set(0, 0);
    for (const key of keys) {
      const [right, forward] = movement[key];
      rightForward.x += right;
      rightForward.y += forward;
    }
    const hasInput = rightForward.lengthSq() > 0;
    wanted.set(0, 0);
    if (hasInput) {
      path = [];
      const { x, y } = rightForward.normalize();
      wanted.set(Math.cos(yaw) * x - Math.sin(yaw) * y, -Math.sin(yaw) * x - Math.cos(yaw) * y);
    } else if (path.length) {
      const [x, z] = path[0];
      wanted.set(x - actor.position.x, z - actor.position.z).normalize();
    }
    const smooth = 1 - Math.exp(-dt * 13);
    const speed = path.length ? 3.65 : 3.45;
    velocity.lerp(wanted.multiplyScalar(speed), smooth);
    idleTime = hasInput || path.length || velocity.lengthSq() >= .001 ? 0 : Math.min(1.2, idleTime + dt);
    if (velocity.lengthSq() < .001 || !dt) {
      walk?.stop();
      return;
    }

    let dx = velocity.x * dt, dz = velocity.y * dt;
    if (path.length) {
      const [x, z] = path[0];
      const remaining = Math.hypot(x - actor.position.x, z - actor.position.z);
      const advance = Math.min(remaining, Math.hypot(dx, dz));
      dx = remaining ? (x - actor.position.x) * advance / remaining : 0;
      dz = remaining ? (z - actor.position.z) * advance / remaining : 0;
    }
    const at = actor.position;
    function move(mx, mz) {
      const y = stage.nav.resolve(at, at.x + mx, at.z + mz);
      if (y === null || Math.hypot(mx, mz) < 1e-6) return false;
      at.set(at.x + mx, y, at.z + mz);
      return true;
    }
    if (move(dx, dz) || (hasInput && (move(dx, 0) || move(0, dz)))) {
      const heading = Math.atan2(dx, dz);
      actor.rotation.y += Math.atan2(Math.sin(heading - actor.rotation.y), Math.cos(heading - actor.rotation.y)) * smooth;
      walk?.play();
      mixer.update(dt * lerp(.8, 1.65, velocity.length() / speed));
    } else {
      velocity.set(0, 0);
      walk?.stop();
      path = [];
    }
    if (path.length && Math.hypot(at.x - path[0][0], at.z - path[0][1]) < .006) {
      path.shift();
      if (!path.length) velocity.set(0, 0);
    }
  }

  return {
    update, cameraPose, stop, toggle,
    key(code, held) {
      if (!Object.hasOwn(movement, code)) return false;
      if (held) keys.add(code);
      else keys.delete(code);
      return true;
    },
    drag(dx, dy) {
      yaw -= dx * .006;
      if (first) firstPitch = clamp(firstPitch - dy * .006, -1.02, 1.1);
      else if (wide > .62) orbitPitch = clamp(orbitPitch + dy * .006, -1.25, 1.35);
      else followPitch = clamp(followPitch + dy * .006, .05, 1.20);
    },
    zoom(delta) { distance = clamp(distance * Math.exp(delta * .0011), 2.8, sightseeingDistance); },
    go(ray) {
      const goal = stage.nav.pick(ray);
      if (!goal) return;
      walkTo(goal);
    },
    walkTo,
    get walkingTo() { return path.length > 0; },
    showActor() { pose.visible = true; },
    restoreActor() { pose.visible = !first; },
    get first() { return first; },
  };
}
