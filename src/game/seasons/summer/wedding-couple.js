import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeSummerMeshes } from './models.js';
import { createWeddingWalk } from './wedding-walk.js';

const scale = 2.85;
export const armInArmOffset = { x: .72, z: -.09 };
const loader = new GLTFLoader();

export function createWeddingCouple(player, partner, sun) {
  const arms = [];
  const veil = [];
  const gaits = [];
  let linked = 1;
  let fabricSpeed = 0, veilFrame = 0;

  return {
    get linked() { return linked; },
    setLinked(weight) {
      linked = weight;
      for (const [mesh, index] of arms) mesh.morphTargetInfluences[index] = weight;
    },
    setMotion(speed) { fabricSpeed = speed; },
    resetWalk() { for (const gait of gaits) gait?.reset(); },
    walk(dt, playerDistance, partnerDistance) {
      const lead = gaits[0]?.update(dt, playerDistance);
      const follow = gaits[1]?.update(dt, partnerDistance);
      if ((lead || follow) && playerDistance + partnerDistance < .002) sun.shadow.needsUpdate = true;
    },
    load(isDisposed) {
      const folder = import.meta.env.BASE_URL + 'models/summer/';
      return Promise.allSettled(['groom', 'bride'].map(role => loader.loadAsync(folder + 'summer-paper-' + role + '.glb')))
        .then(results => {
          const models = results.map(result => result.value?.scene);
          if (isDisposed() || models.some(model => !model)) {
            for (const model of models) if (model) disposeSummerMeshes(model);
            if (!isDisposed()) console.warn('Summer wedding characters did not load.', results.find(result => !result.value)?.reason);
            return [];
          }
          for (const [i, root] of [player, partner].entries()) {
            const model = models[i];
            model.name = i ? 'summer-model-paper-bride' : 'summer-model-paper-groom';
            model.scale.setScalar(scale);
            model.rotation.y = Math.PI;
            gaits.push(createWeddingWalk(model, i ? 'bride' : 'groom', scale));
            model.traverse(mesh => {
              if (!mesh.isMesh) return;
              mesh.receiveShadow = true;
              mesh.castShadow = !mesh.material.transparent;
              const index = mesh.morphTargetDictionary?.['Arm in arm'];
              if (index !== undefined) {
                arms.push([mesh, index]);
                mesh.morphTargetInfluences[index] = linked;
              }
              if (mesh.userData.veil_order !== undefined) {
                mesh.renderOrder = mesh.userData.veil_order;
                if (mesh.material.transparent) mesh.material.depthWrite = false;
              }
              if (mesh.userData.veil_motion) {
                const position = mesh.geometry.attributes.position;
                veil.push({ mesh, position, rest: position.array.slice(), strength: mesh.userData.veil_strength ?? 1 });
                mesh.frustumCulled = false;
              }
            });
            for (const fallback of root.children) fallback.visible = false;
            root.add(model);
          }
          sun.shadow.needsUpdate = true;
          return ['paper-groom', 'paper-bride'];
        });
    },
    update(time) {
      if (time - veilFrame < 1 / 24) return;
      veilFrame = time;
      for (const { mesh, position, rest, strength } of veil) {
        for (let i = 0; i < position.count; i++) {
          const at = i * 3;
          const x = rest[at], y = rest[at + 1], z = rest[at + 2];
          const along = Math.max(0, Math.min(1, (.577 - y) / .485));
          const weight = along ** 1.45 * strength;
          const wave = Math.sin(time * (2.15 + .7 * fabricSpeed) - along * 6.6 + x * 7.6);
          position.setXYZ(i, x + weight * (.014 + .014 * fabricSpeed) * wave,
            y + weight * (.072 * fabricSpeed + (.012 + .023 * fabricSpeed) * wave),
            z + weight * (-.18 * fabricSpeed + .027 * wave + .008 * Math.sin(time * 3.4 - along * 10 - x * 18)));
        }
        position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
    },
  };
}

