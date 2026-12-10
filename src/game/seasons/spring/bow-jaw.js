import { MathUtils, Quaternion, Vector3 } from 'three';

const OPEN_ANGLE = 25;
const MAX_ANGLE = 30;
const OPEN_TIME = .4;
const CLOSE_TIME = .28;
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);

const smooth = (t) => t * t * (3 - 2 * t);
const closingEase = (t) => t * t * t * (4 - 3 * t);
const biteSteps = [
  { angle: OPEN_ANGLE, duration: OPEN_TIME, ease: smooth },
  { angle: OPEN_ANGLE, duration: .2, ease: smooth },
  { angle: 0, duration: CLOSE_TIME, ease: closingEase, impact: true },
  { angle: 1.5, duration: .06, ease: smooth },
  { angle: 0, duration: .06, ease: smooth },
];

/** Angles are in degrees and update takes elapsed seconds. */
export function createBowJaw(root, { onImpact } = {}) {
  const assembly = root.getObjectByName('Bow_Assembly');
  if (!assembly) return null;

  function requireNode(name) {
    const node = assembly.getObjectByName(name);
    if (!node) throw new Error(`Bow_Assembly is missing ${name}`);
    return node;
  }

  const pivot = requireNode('Bow_JawPivot');
  const sign = pivot.userData.jawOpenSign;
  if (sign !== 1 && sign !== -1) throw new Error('Bow_JawPivot jawOpenSign must be 1 or -1');
  const trigger = assembly.getObjectByName('Mouth_BiteTrigger');
  const targets = new WeakMap();

  const rotor = assembly.getObjectByName('Mouth_InnerRotor');
  const rotatingParts = [
    pivot,
    requireNode('Hinge_Left_RotatingPin'),
    requireNode('Hinge_Right_RotatingPin'),
    ...(rotor ? [rotor] : []),
  ].map((node) => ({ node, rest: node.quaternion.clone(), ratio: node === rotor ? 2.5 : 1 }));

  const actuators = ['Left', 'Right'].map((side) => {
    const node = (part) => requireNode(`Actuator_${side}_${part}`);
    return {
      fixedEnd: node('FixedEnd'),
      movingEnd: node('MovingEnd'),
      parts: ['Body', 'Rod'].map((part) => {
        const object = node(part);
        const rest = object.quaternion.clone();
        return { object, rest, axis: Y_AXIS.clone().applyQuaternion(rest), moving: part === 'Rod' };
      }),
    };
  });

  const fixed = new Vector3();
  const moving = new Vector3();
  const localFixed = new Vector3();
  const localMoving = new Vector3();
  const rotation = new Quaternion();
  let angle = 0;
  let motion = null;

  function pose(nextAngle) {
    angle = nextAngle;
    const radians = MathUtils.degToRad(angle) * sign;
    for (const { node, rest, ratio } of rotatingParts) {
      node.quaternion.copy(rest).multiply(rotation.setFromAxisAngle(X_AXIS, radians * ratio));
    }

    for (const { fixedEnd, movingEnd, parts } of actuators) {
      fixedEnd.getWorldPosition(fixed);
      movingEnd.getWorldPosition(moving);
      for (const { object, rest, axis, moving: onMovingEnd } of parts) {
        object.parent.worldToLocal(localFixed.copy(fixed));
        object.parent.worldToLocal(localMoving.copy(moving));
        object.position.copy(onMovingEnd ? localMoving : localFixed);
        // Swing from the authored orientation to preserve each clevis's roll.
        localMoving.sub(localFixed);
        if (localMoving.lengthSq() > 0) {
          rotation.setFromUnitVectors(axis, localMoving.normalize());
          object.quaternion.copy(rest).premultiply(rotation);
        }
      }
    }
  }

  function interrupt() {
    const previous = motion;
    motion = null;
    previous?.resolve?.(false);
  }

  function animateTo(nextAngle, duration, ease) {
    if (!Number.isFinite(nextAngle)) return;
    interrupt();
    const target = MathUtils.clamp(nextAngle, 0, MAX_ANGLE);
    if (target !== angle) {
      motion = { steps: [{ angle: target, duration, ease }], index: 0, elapsed: 0, from: angle };
    }
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    while (motion && dt > 0) {
      const active = motion;
      const step = active.steps[active.index];
      const consumed = Math.min(dt, step.duration - active.elapsed);
      active.elapsed += consumed;
      dt -= consumed;

      if (active.elapsed < step.duration - 1e-10) {
        pose(MathUtils.lerp(active.from, step.angle, step.ease(active.elapsed / step.duration)));
        return;
      }

      pose(step.angle);
      active.index++;
      active.elapsed = 0;
      active.from = angle;
      if (active.index === active.steps.length) {
        motion = null;
        active.resolve?.(true);
      }
      if (step.impact) onImpact?.();
    }
  }

  /** Concurrent bites share a promise. An interrupted bite resolves false. */
  function bite() {
    if (motion?.promise) return motion.promise;
    interrupt();
    const active = { steps: biteSteps, index: 0, elapsed: 0, from: angle };
    active.promise = new Promise((resolve) => { active.resolve = resolve; });
    motion = active;
    return active.promise;
  }

  function tryBite(target) {
    const radius = trigger?.userData.triggerRadius;
    if (!target?.isObject3D || !(target.biteable === true || target.userData.biteable === true) || !(radius > 0)) {
      return Promise.resolve(false);
    }
    if (trigger.getWorldPosition(fixed).distanceToSquared(target.getWorldPosition(moving)) > radius * radius) {
      return Promise.resolve(false);
    }
    if (targets.has(target)) return targets.get(target);
    const pending = bite().then((complete) => {
      targets.delete(target);
      if (complete) target.onBite?.();
      return complete;
    });
    targets.set(target, pending);
    return pending;
  }

  pose(0);
  return {
    open(openAngle = OPEN_ANGLE) {
      animateTo(openAngle, OPEN_TIME, smooth);
    },
    close() {
      animateTo(0, CLOSE_TIME, closingEase);
    },
    bite,
    tryBite,
    setAngle(nextAngle) {
      if (!Number.isFinite(nextAngle)) return;
      interrupt();
      pose(MathUtils.clamp(nextAngle, 0, MAX_ANGLE));
    },
    getAngle() {
      return angle;
    },
    reset() {
      interrupt();
      pose(0);
    },
    update,
  };
}
