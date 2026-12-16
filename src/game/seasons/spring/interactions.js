import * as THREE from 'three';
import { createSpringInteractionEffects } from './interaction-effects.js';
import { createSpringInteractionSound } from './interaction-sound.js';

const descriptions = {
  fountain: { label: '欣赏喷泉', done: '离开喷泉', duration: 8 },
  flowers: { label: '看看这些花', done: '返回广场', detail: '风从广场穿过时，粉色和杏色的小花会一起摆动。' },
  bench: { label: '坐下来休息', done: '起身' },
  swing: { label: '荡秋千', done: '下秋千' },
  greenhouse: { label: '看看温室', done: '返回广场', detail: '拱形玻璃下养着喜欢暖光的幼苗和蕨类。从门前就能看见两排陶盆。' },
  telescope: { label: '眺望远方', done: '离开望远镜' },
  cat: { label: '摸摸猫猫', done: '放下手', duration: 3.6 },
};

// Hit areas match the visible props in meters. Stand offsets are relative to the Blender anchors.
const props = [
  { id: 'fountain', kind: 'fountain', anchor: 'FOUNTAIN', radius: 2.4, hit: [1.17, 1.48, 1.17] },
  { id: 'flowers', kind: 'flowers', anchor: 'FLOWER_BED_01', radius: 2.1, hit: [1.40, .94, .70] },
  { id: 'bench-west', kind: 'bench', anchor: 'BENCH_01', radius: 1.85, hit: [1.18, .94, .39], stand: [0, 0, .84] },
  { id: 'bench-east', kind: 'bench', anchor: 'BENCH_02', radius: 1.85, hit: [1.18, .94, .39], stand: [0, 0, .84] },
  { id: 'greenhouse', kind: 'greenhouse', anchor: 'GREENHOUSE_ENTRY', radius: 2, hit: [1.08, 2.22, .51] },
  { id: 'telescope', kind: 'telescope', anchor: 'TELESCOPE', radius: 1.55, hit: [.58, 1.24, .36], stand: [.95, -.15, 0] },
  { id: 'cat-left', kind: 'cat', anchor: 'CAT_LEFT', radius: 1.5, hit: [.47, .64, .37], cat: 0 },
  { id: 'cat-right', kind: 'cat', anchor: 'CAT_RIGHT', radius: 1.5, hit: [.47, .64, .37], cat: 1 },
];

const vector = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (x) => THREE.MathUtils.smoothstep(x, 0, 1);

export function createSpringInteractions(stage, controller, audio, reduced) {
  const entries = new Map();
  const { actor } = stage;
  const effects = createSpringInteractionEffects(stage);
  const sound = createSpringInteractionSound(audio);
  const hit = new THREE.Vector3();
  const sight = new THREE.Vector3(), approach = new THREE.Vector3();
  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  let active;

  const swing = stage.swing;
  const availableProps = swing?.available ? [...props,
    { id: 'swing', kind: 'swing', radius: 1.35, hit: [.61, 2.55, .37], stand: [0, 0, 1.12] },
  ] : props;
  for (const prop of availableProps) {
    const point = prop.kind === 'swing' ? swing.floor : stage.data.points[prop.anchor];
    if (entries.has(prop.id) || !descriptions[prop.kind] || !point || prop.radius <= 0 ||
      !prop.hit.every((value) => Number.isFinite(value) && value > 0)) {
      throw new Error('春季互动配置无效 ' + prop.id);
    }
    const [x, y, z] = prop.hit;
    const bottom = prop.kind === 'telescope' ? -.15 : -.025;
    const hitbox = new THREE.Box3(
      point.clone().add(vector(-x, bottom, -z)), point.clone().add(vector(x, y + bottom, z)),
    );
    const stand = prop.stand && point.clone().add(vector(...prop.stand));
    if (stand && stage.nav.resolve(stand, stand.x, stand.z) === null) throw new Error('互动站位不可达 ' + prop.id);
    entries.set(prop.id, { ...prop, ...descriptions[prop.kind], point, hitbox, stand });
  }

  function distance(entry) {
    if (entry.cat !== undefined && !stage.cats[entry.cat].card.visible) return Infinity;
    if (Math.abs(actor.position.y - entry.point.y) > .45) return Infinity;
    if (entry.kind === 'swing' && actor.position.x > entry.point.x + .43) return Infinity;
    return Math.hypot(actor.position.x - entry.point.x, actor.position.z - entry.point.z);
  }

  function reachable(entry, range) {
    if (range > entry.radius) return false;
    const at = actor.position;
    // Cast up to the face of the target, excluding its own collision volume.
    sight.copy(at).y += .86;
    approach.set(entry.point.x, sight.y, entry.point.z);
    if (entry.hitbox.containsPoint(approach)) {
      approach.x = THREE.MathUtils.clamp(at.x, entry.hitbox.min.x, entry.hitbox.max.x);
      approach.z = THREE.MathUtils.clamp(at.z, entry.hitbox.min.z, entry.hitbox.max.z);
    }
    return stage.nav.wallDistance(sight, approach) === null;
  }

  function nearby() {
    let result;
    let closest = Infinity;
    for (const entry of entries.values()) {
      const range = distance(entry);
      if (range < closest && reachable(entry, range)) {
        closest = range;
        result = { id: entry.id, label: entry.label, distance: range };
      }
    }
    return result;
  }

  function pick(ray) {
    let nearest = Infinity;
    let id;
    for (const entry of entries.values()) {
      if (!reachable(entry, distance(entry)) || !ray.intersectBox(entry.hitbox, hit)) continue;
      const range = ray.origin.distanceTo(hit);
      if (range >= nearest || stage.nav.wallDistance(ray.origin, hit) !== null) continue;
      nearest = range;
      id = entry.id;
    }
    return id;
  }

  function start(id) {
    const entry = entries.get(id);
    if (active || !entry || !reachable(entry, distance(entry))) return false;
    controller.stop();
    const needsWalk = entry.stand && actor.position.distanceTo(entry.stand) > .025;
    if (needsWalk && !controller.walkTo(entry.stand)) return false;
    if (!audio?.muted && (entry.kind === 'cat' || entry.kind === 'fountain')) audio?.unlock();
    active = { entry, phase: needsWalk ? 'approach' : 'use', time: 0, started: false };
    controller.showActor();
    return true;
  }

  function reset() {
    sound.stop();
    if (!active) return;
    if (active.entry.kind === 'swing' && active.phase !== 'approach') {
      actor.position.copy(active.entry.stand);
      actor.rotation.x = 0;
      swing.angle(0);
      swing.trailPhase = 0;
      stage.shadow.visible = true;
    }
    if (active.entry.cat !== undefined && active.facing !== undefined) stage.cats[active.entry.cat].facing = active.facing;
    active = undefined;
    controller.stop();
    controller.restoreActor();
    stage.setInteractionPose(0, 0);
  }

  function stop() {
    if (active?.entry.kind === 'swing' && active.phase === 'use' && !reduced()) {
      active.phase = 'stand';
      active.time = 0;
      active.release = active.angle ?? 0;
    } else if (active?.entry.kind === 'bench' && active.phase === 'use' && !reduced()) {
      active.release = smooth(active.time / .56);
      active.phase = 'stand';
      active.time = 0;
    } else if (active?.phase !== 'stand') reset();
  }

  function update(dt, ambient) {
    if (active?.phase === 'approach') {
      controller.update(Math.min(dt, .075));
      if (!controller.walkingTo) {
        const stand = active.entry.stand;
        if (actor.position.distanceTo(stand) > .035) reset();
        else {
          controller.stop();
          active.phase = 'use';
        }
      }
    }
    if (active && active.phase !== 'approach') {
      const { entry } = active;
      active.time += dt;
      if (entry.kind === 'swing') {
        stage.shadow.visible = false;
        if (active.phase === 'stand') {
          swing.angle(active.release * (1 - smooth(active.time / .48)));
          swing.place(actor, 1);
          const rise = smooth((active.time - .43) / .48);
          actor.position.lerp(entry.stand, rise);
          stage.setInteractionPose(1 - rise, 0);
          if (active.time >= .91) reset();
        } else {
          const sit = reduced() ? 1 : smooth(active.time / .56);
          const phase = Math.max(0, active.time - .56);
          active.angle = reduced() ? 0 : .23 * smooth(phase / 1.35) * Math.sin(phase * 1.48);
          swing.angle(active.angle);
          swing.trailPhase = reduced() ? 0 : phase * 1.48;
          swing.place(actor, sit);
          actor.position.lerp(entry.stand, 1 - sit);
          stage.setInteractionPose(sit, 0);
        }
      } else if (entry.kind === 'bench') {
        actor.rotation.y = 0;
        const sit = active.phase === 'stand' ? active.release * (1 - smooth(active.time / .43))
          : reduced() ? 1 : smooth(active.time / .56);
        stage.setInteractionPose(sit, 0);
        if (active.phase === 'stand' && active.time >= .43) reset();
      } else if (entry.kind === 'cat') {
        actor.rotation.y = Math.atan2(entry.point.x - actor.position.x, entry.point.z - actor.position.z);
        const cat = stage.cats[entry.cat];
        if (!active.started) active.facing = cat.facing;
        cat.facing = actor.position.x < cat.root.position.x ? -1 : 1;
        stage.poseCat(cat, active.time > 1.4 ? 'stretch' : 'tail_up');
        const stroke = .85 + .15 * Math.sin(active.time * 9);
        stage.setInteractionPose(0, reduced() ? .76 : smooth(active.time / .32) * stroke);
      } else if (entry.kind === 'telescope') {
        actor.rotation.y = -Math.PI / 2;
      }
      if (active && !active.started) {
        active.started = true;
        if (entry.kind === 'fountain' || entry.kind === 'cat') sound.play(entry.kind);
      }
      if (active && active.time >= (entry.duration ?? Infinity)) reset();
    }
    const entry = active?.phase === 'use' ? active.entry : undefined;
    effects.update(entry?.kind, reduced() ? .65 : active?.time ?? 0, entry?.point, ambient);
  }

  function cameraPose() {
    if (!active || active.phase === 'approach') return null;
    const { kind, point } = active.entry;
    let fov = 43;
    switch (kind) {
      case 'fountain':
        eye.copy(point).add(vector(-1.8, 2.65, 4.6));
        look.copy(point).add(vector(-.38, .94, 0));
        break;
      case 'flowers':
        eye.copy(point).add(vector(2.3, 1.95, 3.3));
        look.copy(point).add(vector(0, .83, .1));
        break;
      case 'bench':
        eye.copy(point).add(vector(2.15, 1.95, 4.2));
        look.copy(point).add(vector(0, .83, .3));
        break;
      case 'swing':
        eye.copy(point).add(vector(2.0, 2.6, 5.6));
        look.copy(point).add(vector(.38, 2.12, 0));
        fov = 48;
        break;
      case 'greenhouse':
        eye.copy(point).add(vector(-1.6, 2.43, 3));
        look.copy(point).add(vector(.25, 1.25, -3.6));
        break;
      case 'telescope':
        eye.copy(point).add(vector(-.61, 1.01, 0));
        look.copy(point).add(vector(-100, -6.8, -5.4));
        fov = 22;
        break;
      case 'cat':
        eye.copy(point).add(vector(1.15, 1.85, 3.45));
        look.copy(point).lerp(actor.position, .48).y += .73;
        break;
    }
    return { eye, look, fov };
  }

  return {
    start, stop, reset, update, nearby, pick, cameraPose,
    playJawImpact() { sound.play('jaw'); },
    get current() { return active?.entry; },
    get phase() { return active?.phase; },
    get scoped() { return active?.phase === 'use' && active.entry.kind === 'telescope'; },
  };
}
