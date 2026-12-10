import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const base = import.meta.env.BASE_URL + 'models/spring/spring-sky-castle-';
const sites = [
  'ENTRY_START', 'LANDING_POINT', 'PLAZA_CENTER', 'PHOTO_FRAME', 'MESSAGE_TAG',
  'FOUNTAIN', 'BENCH_01', 'BENCH_02', 'FLOWER_BED_01', 'GREENHOUSE_ENTRY',
  'OBSERVATION_DECK', 'TELESCOPE', 'CAT_LEFT', 'CAT_RIGHT', 'EXIT', 'CAMERA_LOOK_AT',
];

export function disposeSpringModel(model) {
  const resources = new Set();
  model.traverse((node) => {
    if (!node.isMesh) return;
    resources.add(node.geometry);
    for (const material of [node.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
}

export async function loadSpringCastle(signal, jawPreview = false) {
  const asset = base + (jawPreview ? 'mechanical-jaw' : 'stacked-tree-detail');
  const [model, navigation] = await Promise.allSettled([
    new GLTFLoader().loadAsync(asset + '.glb'),
    fetch(asset + '.json', { signal }).then((response) => {
      if (!response.ok) throw new Error('春季导航加载失败（HTTP ' + response.status + '）');
      return response.json();
    }),
  ]);
  if (model.status === 'rejected') throw model.reason;
  const castle = model.value.scene;
  try {
    signal.throwIfAborted();
    if (navigation.status === 'rejected') throw navigation.reason;
    castle.updateMatrixWorld(true);
    function point(name) {
      const node = castle.getObjectByName(name);
      if (!node) throw new Error('春季城堡缺少锚点 ' + name);
      return node.getWorldPosition(new Vector3());
    }
    const points = Object.fromEntries(sites.map((key) => [key, point('ANCHOR_' + key)]));
    const readPath = (label, count) => Array.from({ length: count }, (_, index) =>
      point('FLIGHT_' + label + '_' + String(index).padStart(2, '0')));
    return {
      castle, points, navigation: navigation.value,
      ascent: readPath('ASCENT', 8), orbit: readPath('ORBIT', 13), descent: readPath('DESCENT', 7),
    };
  } catch (error) {
    disposeSpringModel(castle);
    throw error;
  }
}
