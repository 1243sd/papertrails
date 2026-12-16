import * as THREE from 'three';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const v = (x, y, z) => new THREE.Vector3(x, y, z);
export const flightPhases = [
  ['TAKEOFF', 1.85], ['ASCENT', 6.4], ['AERIAL_ORBIT', 12.4], ['DESCENT', 5.6], ['LANDING', 1.05],
];

export function createSpringFlight(stage, controller) {
  const { actor, camera, data } = stage;
  const { ENTRY_START: start, LANDING_POINT: landing, CAMERA_LOOK_AT: target } = data.points;
  const controls = [start, ...data.ascent, ...data.orbit.slice(1), ...data.descent.slice(1), landing];
  const curve = new THREE.CatmullRomCurve3(controls);
  const samples = 48;
  curve.arcLengthDivisions = (controls.length - 1) * samples;
  const lengths = curve.getLengths();
  const total = lengths.at(-1);
  const knots = [0, 1, data.ascent.length, data.ascent.length + data.orbit.length - 1, controls.length - 2, controls.length - 1];
  const arc = knots.map((index) => lengths[index * samples] / total);
  const direction = v(0, 0, 0);
  const orbitEye = v(0, 0, 0);
  const eye = v(0, 0, 0);
  const look = v(0, 0, 0);
  const home = v(0, 0, 0);
  const introTarget = target.clone().add(v(0, -2.1, 1.3));
  const underside = v(-31, -12.2, 41);
  const undersideTarget = v(0, -4, 1);

  function homePose() {
    const radius = fitRadius();
    home.set(-.14, .035, 1).multiplyScalar(radius * 1.17).add(introTarget);
    return { eye: home, look: introTarget };
  }

  function fitRadius() {
    return Math.max(48, 48 * 1.24 / camera.aspect);
  }

  function orbitPose(position) {
    const angle = Math.atan2(position.x, position.z);
    const radius = Math.max(56, fitRadius()) * (1 + .043 * Math.sin(angle * 2));
    orbitEye.set(target.x + Math.sin(angle) * radius, target.y + radius, target.z + Math.cos(angle) * radius);
    return orbitEye;
  }

  function placeActor(phase, normalized) {
    const phaseIndex = flightPhases.findIndex(([name]) => name === phase);
    const prepare = phase === 'TAKEOFF' ? smoothstep(normalized, 0, .27) : 1;
    const t = phase === 'TAKEOFF' ? Math.max(0, (normalized - .24) / .76) ** 1.65
      : phase === 'LANDING' ? 1 - (1 - normalized) ** 2 : normalized;
    const distance = lerp(arc[phaseIndex], arc[phaseIndex + 1], t);
    curve.getPointAt(distance, actor.position);
    curve.getTangentAt(distance, direction);
    const heading = Math.atan2(direction.x, direction.z);
    actor.rotation.y = heading;
    if (phase === 'TAKEOFF') {
      actor.rotation.y = Math.PI + Math.atan2(Math.sin(heading - Math.PI), Math.cos(heading - Math.PI)) * prepare;
    }
    if (phase === 'LANDING') {
      actor.rotation.y += Math.atan2(Math.sin(Math.PI - heading), Math.cos(Math.PI - heading)) * normalized;
    }
    let lift = 1;
    if (phase === 'TAKEOFF') {
      lift = prepare * .37 + t * .63;
      actor.position.y -= .13 * Math.sin(prepare * Math.PI) * (1 - t);
      stage.pose.scale.y = stage.pose.scale.x * (1 - .13 * Math.sin(prepare * Math.PI));
    } else if (phase === 'LANDING') {
      lift = 1 - smoothstep(normalized, 0, .9);
      stage.pose.scale.y = stage.pose.scale.x * (1 - .08 * Math.sin(normalized * Math.PI));
    } else stage.pose.scale.y = stage.pose.scale.x;
    stage.setFlightPose(lift, clamp(.31 - direction.y * .46, -.26, .62),
      Math.sin(distance * 31) * .20, Math.sin(distance * 150) * .15);
    stage.shadow.visible = actor.position.y <= .12;
  }

  function cameraPose(phase, u) {
    const aerial = orbitPose(actor.position);
    if (phase === 'AERIAL_ORBIT') {
      eye.copy(aerial);
      look.copy(target);
    } else if (phase === 'ASCENT') {
      const scale = fitRadius() / 48;
      eye.copy(underside).multiplyScalar(scale);
      look.copy(undersideTarget);
      const arrive = smoothstep(u, .34, 1);
      eye.lerp(aerial, arrive);
      look.lerp(target, arrive);
      const open = 1 - smoothstep(u, 0, .48);
      eye.lerp(homePose().eye, open);
      look.lerp(introTarget, open);
    } else if (phase === 'DESCENT' || phase === 'LANDING') {
      const follow = controller.cameraPose();
      const blend = phase === 'LANDING' ? 1 : smoothstep(u, .04, .96);
      const side = Math.sin(u * Math.PI) * 2.6;
      eye.copy(aerial).lerp(follow.eye, blend);
      if (phase === 'DESCENT') eye.x += side;
      look.copy(target).lerp(follow.look, blend);
    } else {
      const hero = homePose();
      eye.copy(hero.eye);
      look.copy(hero.look);
    }
    return { eye, look };
  }

  function land() {
    actor.position.copy(landing);
    actor.rotation.y = Math.PI;
    stage.pose.scale.y = stage.pose.scale.x;
    stage.setFlightPose(0);
    stage.shadow.visible = true;
  }

  if (stage.debug) {
    const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getSpacedPoints(420)),
      new THREE.LineBasicMaterial({ color: '#f04d9b', depthTest: false }));
    path.name = 'spring-flight-debug';
    stage.own(path.geometry);
    stage.own(path.material);
    stage.scene.add(path);
    const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(controls),
      new THREE.PointsMaterial({ color: '#75304d', size: .55, depthTest: false }));
    stage.own(dots.geometry);
    stage.own(dots.material);
    stage.scene.add(dots);
  }

  return { homePose, placeActor, cameraPose, land };
}
