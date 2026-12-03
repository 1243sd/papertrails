import { MathUtils } from 'three';

const turn = Math.PI * 2;
const axle = ['thigh', 'shin', 'foot'];

export function createWeddingWalk(model, role, scale) {
  const legs = ['L', 'R'].map(side => axle.map(name => model.getObjectByName(role + '_' + side + '_' + name)));
  if (legs.some(leg => leg.some(bone => !bone?.isBone))) return null;
  const gait = role === 'groom'
    ? { cycle:1.86, reach:.108, lift:.055, drop:.035 }
    : { cycle:1.62, reach:.079, lift:.047, drop:.027 };
  const bones = legs.map(([thigh, shin, foot]) => ({
    thigh, shin, foot,
    upperLength: shin.position.length(), lowerLength: foot.position.length(),
    rest: [thigh, shin, foot].map(bone => bone.quaternion.clone()),
  }));
  const initialPhase = role === 'groom' ? .28 : .63;
  let phase = initialPhase;
  let blend = 0;

  function reset() {
    phase = initialPhase;
    blend = 0;
    model.position.y = 0;
    for (const { thigh, shin, foot, rest } of bones) {
      thigh.quaternion.copy(rest[0]);
      shin.quaternion.copy(rest[1]);
      foot.quaternion.copy(rest[2]);
    }
  }

  return {
    reset,
    update(dt, distance) {
      if (!(dt > 0)) return false;
      const moving = distance / dt > .08;
      if (!moving && blend === 0) return false;
      blend = MathUtils.lerp(blend, moving ? Math.min(1, distance / (dt * 1.6)) : 0, 1 - Math.exp(-dt * 15));
      if (!moving && blend < .014) {
        reset();
        return true;
      }
      phase = (phase + distance / gait.cycle) % 1;
      const drop = blend * (gait.drop - .0045 * Math.cos(phase * turn * 2));
      model.position.y = -drop * scale;

      for (const [i, { thigh, shin, foot, upperLength: a, lowerLength: b, rest }] of bones.entries()) {
        const u = (phase + .5 * i) % 1;
        // The planted foot travels back at a constant rate. The other lifts, swings and plants.
        const swing = MathUtils.clamp((u - .52) / .48, 0, 1);
        const forward = blend * gait.reach * (u < .52
          ? 1 - 2 * u / .52
          : -1 + 2 * MathUtils.smoothstep(swing, 0, 1));
        const lift = blend * gait.lift * Math.sin(Math.PI * swing) ** 1.22;
        const down = a + b - drop - lift;
        const reach = Math.min(a + b, Math.hypot(down, forward));
        const kneeAngle = Math.PI - Math.acos(MathUtils.clamp((a*a + b*b - reach*reach) / (2*a*b), -1, 1));
        const hipAngle = Math.atan2(forward, down)
          + Math.acos(MathUtils.clamp((a*a + reach*reach - b*b) / (2*a*reach), -1, 1));
        thigh.quaternion.copy(rest[0]);
        thigh.rotateX(-hipAngle);
        shin.quaternion.copy(rest[1]);
        shin.rotateX(kneeAngle);
        foot.quaternion.copy(rest[2]);
        foot.rotateX(hipAngle - kneeAngle + blend * .13 * Math.sin(swing * turn));
      }
      return true;
    },
  };
}

