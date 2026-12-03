import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mountainRetreat } from './mountains.js';

const loader = new GLTFLoader();

export function summerModelSlots(scene) {
  const get = (name) => scene.getObjectByName('summer-' + name);
  const castle = get('castle'), bridge = get('bridge'), courtyard = get('courtyard');
  const gate = get('floral-gate'), wedding = get('wedding');
  const stageFloor = ['ceremony-stage', 'ceremony-trim'].map(get);
  return [
    ['castle-sanctuary', castle, castle.children.filter((object) => !stageFloor.includes(object))],
    ['ceremony-bridge', bridge, [...bridge.children]],
    ['front-courtyard', courtyard, [...courtyard.children]],
    ['main-stage', castle, stageFloor],
    ['wedding-arch', gate, gate.children.filter((object) => !object.isInstancedMesh && !object.material.transparent)],
    ['vow-arch', wedding, wedding.children.slice(1, -1)],
    ['lake-shore', scene, [get('shoreline'), get('island')]],
    ['mountain-range', scene, ['blue-ridge', 'green-foothill', 'lakeside-hills'].map(get)],
    ['golden-snow-peak', scene, [get('golden-peak')]],
  ];
}

export function disposeSummerMeshes(root, ignoreMesh = null) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse((object) => {
    if (object === ignoreMesh) return;
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const material of [object.material].flat()) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

export function loadSummerModels(scene, lake, sun, isDisposed, finishCastle, shadeMountain) {
  const replaced = new Set(['ceremony-bridge','front-courtyard','main-stage']);
  const slots = [...summerModelSlots(scene).filter(([id])=>!replaced.has(id)), ['lake-surface', lake, []]];
  const folder = import.meta.env.BASE_URL+'models/summer/';
  return Promise.all(slots.map(async ([id, parent, fallback]) => {
    let model;
    try {
      let navigation;
      if (id === 'castle-sanctuary') {
        const [asset,walk] = await Promise.all([
          fetch(folder+'summer-crystal-castle-detail.glb.bin'),
          fetch(folder+'summer-crystal-castle-walk.json'),
        ]);
        if (!asset.ok || !walk.ok) throw new Error(`Detailed castle data did not load (${asset.status}, ${walk.status})`);
        const archive = asset.body.pipeThrough(new DecompressionStream('gzip'));
        const [glb,layout] = await Promise.all([new Response(archive).arrayBuffer(),walk.json()]);
        ({scene:model}=await loader.parseAsync(glb,folder));
        navigation=layout;
      } else {
        ({ scene: model } = await loader.loadAsync(folder+`summer-${id}.glb`));
      }
      if (isDisposed()) { disposeSummerMeshes(model); return false; }
      if (parent === lake) {
        const surface = model.getObjectByName('summer-water-plane');
        if (!surface?.isMesh) throw new Error('Missing lake surface geometry');
        const previous = lake.geometry;
        lake.geometry = surface.geometry.clone();
        previous.dispose();
        disposeSummerMeshes(model);
        return true;
      }
      const mountain = id === 'mountain-range' || id === 'golden-snow-peak';
      if (id === 'lake-shore') {
        // The runtime terrain includes the extended entrance garden.
        for (const name of ['summer-island','summer-shoreline']) {
          const previous = model.getObjectByName(name);
          if (previous) previous.visible = false;
        }
      }
      model.traverse((object) => {
        if (!object.isMesh) return;
        const source = object.userData.cast === undefined ? object.parent.userData : object.userData;
        object.castShadow = !mountain && (source.cast ?? (object.isInstancedMesh && id !== 'front-courtyard'));
        object.receiveShadow = !mountain && (source.receive ?? true);
        if (object.material.isMeshBasicMaterial) {
          object.material.toneMapped = false;
          if (mountain) object.material.fog = false;
        }
      });
      if (mountain) {
        model.position.z -= mountainRetreat;
        shadeMountain(model);
      }
      model.name = 'summer-model-' + id;
      parent.add(model);
      if (id === 'castle-sanctuary') finishCastle?.(model,navigation);
      for (const object of fallback) if(object && object.name !== 'summer-shoreline') object.visible = false;
      sun.shadow.needsUpdate = true;
      return true;
    } catch (error) {
      if (model) {
        model.removeFromParent();
        disposeSummerMeshes(model);
      }
      if (!isDisposed()) console.warn(`Summer scene asset failed to load: ${id}.`, error);
      return false;
    }
  })).then((loaded) => slots.filter((_, index) => loaded[index]).map(([id]) => id));
}
