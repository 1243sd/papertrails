import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Vector3 } from 'three';
import { createBowJaw } from '../src/game/seasons/spring/bow-jaw.js';

function fixture(sign = 1) {
  function add(parent, name, x = 0, y = 0, z = 0) {
    const node = new Object3D();
    node.name = name;
    node.position.set(x, y, z);
    parent?.add(node);
    return node;
  }

  const ship = add(null, 'Ship', 7, 3, -5);
  ship.rotation.y = .65;
  ship.scale.setScalar(1.8);
  const bow = add(ship, 'Bow_Assembly');
  const jaw = add(bow, 'Bow_JawPivot');
  jaw.userData.jawOpenSign = sign;
  const tip = add(jaw, 'JawTip', 0, 0, 2);
  const upper = add(bow, 'Bow_UpperFixed', 0, 1, 2);
  add(bow, 'Mouth_InnerRotor');

  for (const [side, x] of [['Left', -1], ['Right', 1]]) {
    add(bow, `Hinge_${side}_RotatingPin`, x);
    add(bow, `Actuator_${side}_FixedEnd`, x, 1);
    add(jaw, `Actuator_${side}_MovingEnd`, x, 0, 1);
    for (const [part, y, z] of [['Body', 1, 0], ['Rod', 0, 1]]) {
      const node = add(bow, `Actuator_${side}_${part}`, x, y, z);
      node.rotation.x = 3 * Math.PI / 4;
      node.scale.setScalar(.8);
    }
  }
  return { ship, bow, jaw, tip, upper };
}

const world = (node) => node.getWorldPosition(new Vector3());

test('only nearby marked targets trigger a bite and a repeated target fires one callback', async () => {
  const { ship, bow } = fixture();
  const trigger = new Object3D();
  trigger.name = 'Mouth_BiteTrigger';
  trigger.userData.triggerRadius = 2.85;
  bow.add(trigger);
  const target = new Object3D();
  ship.add(target);
  const controller = createBowJaw(ship);
  assert.equal(await controller.tryBite(target), false);
  target.biteable = true;
  target.position.set(0, 0, 10);
  assert.equal(await controller.tryBite(target), false);
  target.position.set(0, 0, .8);
  let contacts = 0;
  target.onBite = () => { contacts++; };
  const bite = controller.tryBite(target);
  assert.equal(controller.tryBite(target), bite);
  controller.update(1.01);
  assert.equal(await bite, true);
  assert.equal(contacts, 1);
});
const near = (current, expected) => assert.ok(Math.abs(current - expected) < 1e-9, `${current} ≈ ${expected}`);

test('the jaw clamps to 0–30 degrees and uses the authored opening axis', () => {
  for (const sign of [-1, 1]) {
    const { bow, ship, jaw, tip, upper } = fixture(sign);
    const controller = createBowJaw(ship);
    const closed = world(tip);
    const fixedUpper = world(upper);

    controller.open(80);
    controller.update(.4);

    assert.equal(controller.getAngle(), 30);
    near(jaw.rotation.x, sign * Math.PI / 6);
    assert.ok(sign * (world(tip).y - closed.y) < 0);
    assert.deepEqual(world(upper), fixedUpper);
    for (const side of ['Left', 'Right']) {
      near(bow.getObjectByName(`Hinge_${side}_RotatingPin`).rotation.x, sign * Math.PI / 6);
    }

    controller.setAngle(-20);
    assert.equal(controller.getAngle(), 0);
    assert.equal(world(tip).distanceTo(closed), 0);
  }
});

test('a bite opens, holds, closes, recoils and returns to rest for ten cycles', async () => {
  const { ship } = fixture();
  const impactAngles = [];
  const controller = createBowJaw(ship, { onImpact: () => impactAngles.push(controller.getAngle()) });
  for (let index = 0; index < 10; index++) {
    const bite = controller.bite();
    assert.equal(controller.bite(), bite);
    controller.update(.2);
    near(controller.getAngle(), 12.5);
    controller.update(.2);
    assert.equal(controller.getAngle(), 25);
    controller.update(.2);
    assert.equal(controller.getAngle(), 25);
    controller.update(.28);
    assert.equal(controller.getAngle(), 0);
    assert.equal(impactAngles.length, index + 1);
    controller.update(.06);
    near(controller.getAngle(), 1.5);
    controller.update(.06);
    assert.equal(await bite, true);
    assert.equal(controller.getAngle(), 0);
  }
  assert.deepEqual(impactAngles, Array(10).fill(0));
});

test('commands interrupt a bite at the current pose and settle its promise', async () => {
  const { ship } = fixture();
  let impacts = 0;
  const controller = createBowJaw(ship, { onImpact: () => impacts++ });
  const interrupted = controller.bite();
  controller.update(.2);
  const angle = controller.getAngle();
  controller.close();
  assert.equal(controller.getAngle(), angle);
  assert.equal(await interrupted, false);
  controller.update(.28);
  assert.equal(controller.getAngle(), 0);
  assert.equal(impacts, 0);

  for (const interrupt of [() => controller.open(), () => controller.setAngle(19), controller.reset]) {
    const bite = controller.bite();
    controller.update(.1);
    interrupt();
    assert.equal(await bite, false);
  }
  controller.update(3);
  assert.equal(controller.getAngle(), 0);
  assert.equal(impacts, 0);

  const bite = controller.bite();
  controller.update(1);
  assert.equal(await bite, true);
  assert.equal(impacts, 1);
  assert.equal(controller.getAngle(), 0);
});

test('actuator bodies stay on the fixed clevises and their rods telescope without scaling', () => {
  const { ship, bow } = fixture();
  const controller = createBowJaw(ship);
  for (const side of ['Left', 'Right']) {
    const [fixedEnd, movingEnd, body, rod] = ['FixedEnd', 'MovingEnd', 'Body', 'Rod']
      .map((part) => bow.getObjectByName(`Actuator_${side}_${part}`));
    controller.reset();
    const fixed = world(fixedEnd);
    const closedLength = fixed.distanceTo(world(movingEnd));
    const parts = [body, rod];
    const scales = parts.map(({ scale }) => scale.clone());

    controller.setAngle(25);

    near(world(body).distanceTo(fixed), 0);
    near(world(rod).distanceTo(world(movingEnd)), 0);
    near(world(body).distanceTo(world(rod)), world(fixedEnd).distanceTo(world(movingEnd)));
    assert.ok(world(body).distanceTo(world(rod)) > closedLength);
    const direction = world(movingEnd).sub(fixed).normalize();
    for (const [index, part] of parts.entries()) {
      near(new Vector3(0, 1, 0).transformDirection(part.matrixWorld).dot(direction), 1);
      assert.deepEqual(part.scale, scales[index]);
    }
  }
});

test('only a present assembly needs valid opening metadata', () => {
  assert.equal(createBowJaw(new Object3D()), null);
  const { ship } = fixture(0);
  assert.throws(() => createBowJaw(ship), /jawOpenSign/);
});
