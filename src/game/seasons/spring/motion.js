import * as THREE from 'three';
import { createSpringController } from './controller.js';
import { createSpringFlight, flightPhases } from './flight.js';
import { createSpringInteractions } from './interactions.js';
import { createBowJaw } from './bow-jaw.js';

const duration = new Map(flightPhases);
const nextFlight = new Map(flightPhases.map(([phase], index) => [
  phase, flightPhases[index + 1]?.[0] ?? 'FREE_EXPLORATION',
]));

export function createSpringMotion(stage, reveal, reduced, audio) {
  const controller = createSpringController(stage);
  const gaze = new THREE.Vector3();
  const focal = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const to = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  let state = 'LOADING', elapsed = 0, ambient = 0, paused;
  let flight, interactions, jaw, bowView, photo = 0, reading = 0, snap = true;
  let closing = false;

  function enter(next) {
    state = next;
    elapsed = 0;
  }

  function loaded() {
    interactions = createSpringInteractions(stage, controller, audio, reduced);
    flight = createSpringFlight(stage, controller);
    if (stage.jawPreview) {
      const { castle } = stage.data;
      const target = castle.getObjectByName('Bite_Target');
      const contact = castle.getObjectByName('Bite_ContactPoint');
      jaw = createBowJaw(castle, { onImpact: interactions.playJawImpact });
      if (!jaw || !target || !contact) throw new Error('春季船首缺少咬合装置或定位点');
      const look = contact.getWorldPosition(new THREE.Vector3());
      look.y += .8;
      bowView = { look, anchor: target.getWorldPosition(new THREE.Vector3()), eye: new THREE.Vector3() };
    }
    enter(reduced() ? 'BOARD_PROMPT' : 'ARRIVAL');
    positionCamera(0);
  }

  function biteJaw() {
    if (!jaw) return;
    if (!audio?.muted) audio?.unlock();
    return jaw.bite();
  }

  function begin() {
    if (state !== 'BOARD_PROMPT' && state !== 'BOARD_DEFERRED') return;
    biteJaw();
    if (reduced()) finishFlight();
    else enter('TAKEOFF');
  }

  function finishFlight(skip = false) {
    flight.land();
    stage.actor.visible = true;
    enter('FREE_EXPLORATION');
    snap = skip || reduced();
  }

  function exitPrompt() {
    if (state === 'EXIT_CONFIRM') {
      ({ state, elapsed } = paused);
      paused = undefined;
      return;
    }
    if (!flight || state === 'CLOSING') {
      close();
      return;
    }
    controller.stop();
    paused = { state, elapsed };
    enter('EXIT_CONFIRM');
  }

  function close() {
    if (closing) return;
    interactions?.reset();
    jaw?.reset();
    controller.stop();
    paused = { state: paused?.state ?? state, elapsed: paused?.elapsed ?? elapsed };
    enter('CLOSING');
    closing = true;
  }

  function view(next) {
    if (next === 'FREE_EXPLORATION') {
      if (state !== 'PHOTO_VIEW' && state !== 'MESSAGE_READING') return;
      controller.restoreActor();
    } else {
      if (state !== 'FREE_EXPLORATION') return;
      controller.stop();
      controller.showActor();
    }
    enter(next);
  }

  function update(dt) {
    ambient += reduced() ? 0 : dt;
    stage.skyMotion(ambient);
    stage.artMotion(ambient);
    elapsed += dt;
    if (state === 'ARRIVAL' && elapsed >= .55) enter('BOARD_PROMPT');
    if (duration.has(state)) {
      let seconds = duration.get(state);
      while (seconds && elapsed >= seconds) {
        const remainder = elapsed - seconds;
        const next = nextFlight.get(state);
        if (next === 'FREE_EXPLORATION') finishFlight();
        else enter(next);
        elapsed = remainder;
        seconds = duration.get(state);
      }
      if (seconds) {
        flight.placeActor(state, elapsed / seconds);
        if (stage.jawPreview) stage.actor.visible = state !== 'TAKEOFF';
      }
    }
    if (state !== 'EXIT_CONFIRM') jaw?.update(dt);
    if (state === 'FREE_EXPLORATION') controller.update(Math.min(dt, .075));
    const poseState = paused?.state ?? state;
    const mix = reduced() ? 1 : 1 - Math.exp(-dt * 11);
    photo = THREE.MathUtils.lerp(photo, Number(poseState === 'PHOTO_VIEW'), mix);
    reading = THREE.MathUtils.lerp(reading, Number(poseState === 'MESSAGE_READING'), mix);
    const explored = ['FREE_EXPLORATION', 'PHOTO_VIEW', 'MESSAGE_READING', 'INTERACTING'].includes(poseState);
    reveal.pose(explored ? 1 : 0, explored ? 1 : 0, reading, photo);
    for (let i = 0; i < stage.cats.length; i++) {
      const cat = stage.cats[i];
      cat.root.visible = explored;
      if (interactions?.current?.cat !== i) stage.poseCat(cat, (ambient + 4 * i) % 13 > 11 ? 'tail_up' : 'sit');
      cat.card.rotation.y = Math.atan2(stage.camera.position.x - cat.root.position.x, stage.camera.position.z - cat.root.position.z);
    }
    interactions?.update(dt, ambient);
    if (state === 'INTERACTING' && !interactions.current) enter('FREE_EXPLORATION');
    positionCamera(dt);
  }

  function positionCamera(dt = 0) {
    if (!flight) return;
    const phase = paused?.state ?? state;
    const seconds = duration.get(phase);
    const propsView = phase === 'INTERACTING' ? interactions?.cameraPose() : null;
    const showingBow = bowView && ['ARRIVAL', 'BOARD_PROMPT', 'BOARD_DEFERRED', 'TAKEOFF'].includes(phase);
    if (showingBow) {
      const scale = Math.max(1, 1.05 / stage.camera.aspect);
      bowView.eye.set(6.2, 2.1, 13.4).multiplyScalar(scale).add(bowView.anchor);
    }
    const view = showingBow ? bowView : seconds ? flight.cameraPose(phase, (paused?.elapsed ?? elapsed) / seconds)
      : ['FREE_EXPLORATION', 'PHOTO_VIEW', 'MESSAGE_READING', 'INTERACTING'].includes(phase)
        ? propsView ?? controller.cameraPose() : flight.homePose();
    eye.copy(view.eye);
    to.copy(view.look);
    if (photo > .001 || reading > .001) {
      const isPhoto = photo >= reading;
      const object = isPhoto ? reveal.photo : reveal.tag;
      const { frameWidth, frameHeight } = reveal.dimensions;
      const w = isPhoto ? frameWidth : 2.32;
      const h = isPhoto ? frameHeight : 2.87;
      const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
      const distance = Math.max(w / (.84 * stage.camera.aspect), h / (isPhoto ? .72 : .76)) / (2 * half);
      object.getWorldPosition(focal);
      object.getWorldQuaternion(orientation);
      normal.set(0, 0, 1).applyQuaternion(orientation);
      focal.addScaledVector(normal, .06);
      const amount = isPhoto ? photo : reading;
      to.lerp(focal, amount);
      eye.lerp(focal.clone().addScaledVector(normal, distance), amount);
    }
    const follow = (phase === 'FREE_EXPLORATION' && !controller.first) || phase === 'INTERACTING';
    const factor = follow && !snap && !reduced() ? 1 - Math.exp(-dt * 9) : 1;
    stage.camera.position.lerp(eye, factor);
    gaze.lerp(to, factor);
    stage.camera.lookAt(gaze);
    stage.camera.updateMatrixWorld();
    const fov = THREE.MathUtils.lerp(stage.camera.fov, propsView?.fov ?? 43, factor);
    const targetFov = propsView?.fov ?? 43;
    const settledFov = Math.abs(fov - targetFov) < .01 ? targetFov : fov;
    if (settledFov !== stage.camera.fov) {
      stage.camera.fov = settledFov;
      stage.camera.updateProjectionMatrix();
    }
    snap = false;
  }

  return {
    loaded, begin, finishFlight, exitPrompt, close, update, positionCamera, controller, view,
    startProp(id) { if (state === 'FREE_EXPLORATION' && interactions?.start(id)) enter('INTERACTING'); },
    stopProp() { if (state === 'INTERACTING') interactions.stop(); },
    resetProps() { interactions?.reset(); jaw?.reset(); },
    biteJaw,
    get jaw() { return jaw; },
    get interactions() { return interactions; },
    error() { enter('LOAD_ERROR'); },
    defer() { if (state === 'BOARD_PROMPT') enter('BOARD_DEFERRED'); },
    prompt() { if (state === 'BOARD_DEFERRED') enter('BOARD_PROMPT'); },
    get flying() { return duration.has(state); },
    get state() { return state; },
    get opacity() { return closing ? Math.min(1, elapsed / .25) : 0; },
    get closed() { return closing && (elapsed >= .25 || reduced()); },
  };
}
