import * as THREE from 'three';

// The deck is at y=9. This spot sits directly below a low starboard cherry bough.
export function createCherrySwing(stage, castle) {
  const floor = new THREE.Vector3(3.45, 9, -12);
  const root = stage.group(castle, 'spring-cherry-swing', ...floor.toArray());
  const axle = 4.05;
  const seatHeight = .55;
  const ropes = [-.43, .43];
  const wood = stage.paper('#956443');
  const rope = stage.paper('#d6b98c');
  const iron = stage.paper('#695445');
  const pivot = stage.group(root, 'spring-swing-pivot', 0, axle, 0);
  const seat = stage.group(pivot, 'spring-swing-seat', 0, seatHeight - axle, 0);
  for (let i = -1; i <= 1; i++) {
    stage.mesh(seat, new THREE.BoxGeometry(1.09, .08, .146), wood, 0, 0, i * .151);
  }
  const bark = [];
  castle.getObjectByName('REAR_DECK_CHERRY')?.traverse(node => {
    if (node.isMesh && node.material.name.startsWith('Cherry bark')) bark.push(node);
  });
  const up = new THREE.Vector3(0, 1, 0);
  const ray = new THREE.Raycaster();
  const anchors = ropes.map(x => {
    ray.set(root.localToWorld(new THREE.Vector3(x, 2.38, 0)), up);
    const attachment = ray.intersectObjects(bark, false)[0]?.point;
    return attachment && root.worldToLocal(attachment).y + .10;
  });
  root.visible = anchors.every(top => top > axle);
  ropes.forEach((x, i) => {
    if (!root.visible) return;
    const top = anchors[i];
    stage.mesh(root, new THREE.CylinderGeometry(.036, .036, top - axle, 9),
      rope, x, (top + axle) / 2, 0);
    stage.mesh(root, new THREE.TorusGeometry(.069, .018, 7, 12), iron, x, axle, 0);
    stage.mesh(pivot, new THREE.CylinderGeometry(.027, .027, axle - seatHeight, 9),
      rope, x, (seatHeight - axle) / 2, 0);
    stage.mesh(seat, new THREE.BoxGeometry(.13, .075, .46), wood, x, -.058, 0);
    const knot = stage.mesh(pivot, new THREE.TorusGeometry(.052, .016, 6, 10), rope,
      x, seatHeight - axle + .085, 0);
    knot.rotation.x = Math.PI / 2;
  });
  const rider = new THREE.Vector3();
  return {
    floor,
    available: root.visible,
    angle(value) { pivot.rotation.x = value; },
    place(actor, sit) {
      // The shared sitting pose offsets the hips backwards by .62 m.
      rider.set(0, seat.position.y - .46, .62 * sit);
      actor.position.copy(pivot.localToWorld(rider));
      actor.rotation.y = 0;
      actor.rotation.x = pivot.rotation.x;
    },
  };
}
