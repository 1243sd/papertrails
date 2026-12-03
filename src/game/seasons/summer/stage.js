import * as THREE from 'three';
import { addSummerEnvironment } from './environment.js';
import { buildSummerCastle } from './castle.js';
import { buildSummerGardens } from './gardens.js';
import { buildSummerDecor } from './decor.js';
import { addSummerAtmosphere } from './atmosphere.js';
import { createSummerWaterfront } from './waterfront.js';
import { addSummerFestivity } from './festivity.js';
import { addSummerFountains } from './fountains.js';
import { addSummerFireworks } from './fireworks.js';
import { entranceWalkBounds } from './shoreline.js';
import { addEntranceGarden } from './entrance-garden.js';
import { disposeSummerMeshes, loadSummerModels } from './models.js';
import { finishSummerCastle } from './castle-look.js';
import { skyReflection } from './sky-reflection.js';
import { castleBase, castleDepth, castleScale, createCastleWalk } from './castle-walk.js';
import { armInArmOffset, createWeddingCouple } from './wedding-couple.js';

const areas = [
  entranceWalkBounds,
  [-2.56, 2.56, -18, 8],
  [-11.9, 11.9, -46, -18],
];

const memories = [
  ['invitation', '婚礼邀请函', -3.8, 16.7],
  ['preparation', '筹备的点滴', -11.1, 12.2],
  ['vows', '誓言与承诺', 7.5, 11.7],
  ['eve', '婚礼前夜', 12.0, 15.2],
  ['wedding', '我们的婚礼', 0, -33.7],
  ['future-letter', '写给未来的我们', 0, -48.9],
];

function label(number, text) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  ctx.font = '500 31px "Microsoft YaHei", sans-serif';
  const width = Math.ceil(ctx.measureText(text).width) + 116;
  const left = (canvas.width - width) / 2;
  ctx.beginPath();
  ctx.roundRect(left, 5, width, 69, 34);
  ctx.fillStyle = '#28323edd';
  ctx.fill();
  ctx.strokeStyle = '#ffe8b8a0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fffff1';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 78, 41);
  ctx.font = '500 28px Georgia, serif';
  ctx.fillStyle = '#ffdb9f';
  ctx.fillText(String(number).padStart(2, '0'), left + 20, 41);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false }));
  sprite.scale.set(5.4, 1.125, 1);
  return sprite;
}

export function createSummerStage(quality, { loadModels = true, renderer, audio } = {}) {
  const scene = new THREE.Scene();
  scene.name = 'summer-lake';
  const camera = new THREE.PerspectiveCamera(45, 1, .15, 625);
  const { lake, sun, direction, setNight, updateAir, shadeMountain } = addSummerEnvironment(
    scene, quality, { mountainOffset: loadModels ? undefined : 0 },
  );
  if (loadModels) lake.position.y=castleBase+.016*castleScale;
  setNight(false);
  const reflection = renderer ? skyReflection(renderer) : null;
  if (reflection) {
    scene.environment = reflection.texture;
    scene.environmentIntensity = .76;
  }
  const cube = new THREE.BoxGeometry();
  const standard = (color) => new THREE.MeshStandardMaterial({ color, roughness: .87 });
  const stone = standard('#ccc7bc'), light = standard('#e0d9c9'), edge = standard('#a7a099');
  const grass = standard('#839889'), rock = standard('#746f6b'), paving = standard('#bcb1a0');
  const gold = standard('#be9c68'), dusk = standard('#687586'), rose = standard('#b99a98');
  const collision = [];

  function group(parent, name, x = 0, z = 0) {
    const object = new THREE.Group();
    object.name = name;
    object.position.set(x, 0, z);
    parent.add(object);
    return object;
  }

  function mesh(parent, geometry, material, x, y, z) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }

  function box(parent, material, w, h, d, x, y, z) {
    const object = mesh(parent, cube, material, x, y, z);
    object.scale.set(w, h, d);
    return object;
  }

  function barrier(parent, material, w, h, d, x, z) {
    collision.push([parent.position.x + x - w / 2 - .32, parent.position.x + x + w / 2 + .32,
      parent.position.z + z - d / 2 - .32, parent.position.z + z + d / 2 + .32]);
    return box(parent, material, w, h, d, x, h / 2, z);
  }

  function land(name, corners) {
    const outline = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(outline, { depth: .94, bevelEnabled: false });
    const object = mesh(scene, geometry, [grass, rock], 0, -.94, 0);
    object.name = name;
    object.rotation.x = -Math.PI / 2;
  }

  function arch(parent, x, z, radius, height) {
    barrier(parent, light, .50, height, .64, x - radius, z);
    barrier(parent, light, .50, height, .64, x + radius, z);
    mesh(parent, new THREE.TorusGeometry(radius, .25, 6, 24, Math.PI), light, x, height, z);
    mesh(parent, new THREE.TorusGeometry(radius + .29, .06, 6, 24, Math.PI), gold, x, height, z);
  }

  const entranceGarden = addEntranceGarden(scene, quality);

  const bridge = group(scene, 'summer-bridge', 0, -5);
  if (!loadModels) {
  box(bridge, stone, 5.8, .54, 26.1, 0, -.24, 0);
  for (const side of [-1, 1]) {
    box(bridge, edge, .18, .54, 26, side * 2.8, .32, 0);
    box(bridge, light, .22, .11, 26, side * 2.8, .64, 0);
    box(bridge, gold, .075, .018, 25.8, side * 2.32, .04, 0);
    for (let z = -12.5; z <= 12.5; z += 5) {
      box(bridge, light, .43, 1.06, .5, side * 2.8, .53, z);
      box(bridge, gold, .49, .10, .55, side * 2.8, 1.09, z);
    }
  }
  for (let z = -11; z <= 11; z += 2) box(bridge, paving, 4.64, .015, .055, 0, .051, z);
  }

  const island = group(scene, 'summer-courtyard');
  if (!loadModels) {
  land('summer-island', [[-12.5, -17.3], [-13.5, -22.8], [-13.7, -40], [-12.7, -47.0],
    [-8.7, -48.5], [9.2, -48.5], [13.5, -44.8], [13.5, -23], [12.0, -17.3]]);
  box(island, stone, 23.9, .042, 10.7, 0, .022, -23.15);
  box(island, stone, 23.9, .042, 6.5, 0, .022, -43.9);
  box(island, light, 15.0, .048, 13.6, 0, .024, -34.5);
  const baluster = new THREE.LatheGeometry([[.09, 0], [.11, .035], [.064, .15], [.094, .25], [.052, .42], [.095, .48]]
    .map(([radius, y]) => new THREE.Vector2(radius, y)), 8);
  const balusterPositions = [];
  for (const side of [-1, 1]) {
    box(island, paving, 2.15, .022, 13.7, side * 10.8, .02, -34.7);
    const length = side === 1 ? 26.2 : 27.6;
    const mid = -18.6 - length / 2;
    box(island, edge, .26, .16, length, side * 12.28, .089, mid);
    box(island, light, .24, .115, length, side * 12.28, .635, mid);
    for (let z = -18.9; z > -18.5 - length; z -= .76) balusterPositions.push([side * 12.28, z]);
  }
  box(island, edge, 19.6, .16, .26, 0, .089, -47.70);
  box(island, light, 19.6, .115, .24, 0, .635, -47.70);
  for (let x = -9.4; x < 9.6; x += .76) balusterPositions.push([x, -47.70]);
  const balustrade = new THREE.InstancedMesh(baluster, light, balusterPositions.length);
  const offset = new THREE.Matrix4();
  for (const [i, [x, z]] of balusterPositions.entries()) balustrade.setMatrixAt(i, offset.makeTranslation(x, .12, z));
  island.add(balustrade);
  for (const z of [-20.64, -23.76, -26.9, -42, -45.6]) {
    box(island, paving, 23.1, .013, .045, 0, .066, z);
  }
  }

  const castle = group(scene, 'summer-castle', 0, loadModels ? castleDepth : -34.8);
  if (!loadModels) buildSummerCastle(castle, { box, barrier, mesh, arch, standard, gold, paving });
  const ceremony = group(castle,'summer-ceremony-stage',0,.62);
  if (!loadModels) ceremony.removeFromParent();
  const chandelierLight = new THREE.PointLight('#ffd6a2', 32, 8.8);
  chandelierLight.position.set(0, 4.4, -34.18);
  scene.add(chandelierLight);
  if (!loadModels) createSummerWaterfront(scene, { group, mesh, box, standard });
  const decor = buildSummerDecor(scene, { mesh, group, standard });
  const fountains = addSummerFountains(scene, quality, loadModels);
  const updateFestivity = addSummerFestivity(scene);
  const obstacles = [...buildSummerGardens(scene), ...decor.obstacles, ...fountains.obstacles, ...entranceGarden.obstacles];
  const updateAtmosphere = addSummerAtmosphere(scene, quality);
  const fireworks = addSummerFireworks(scene, quality, audio);
  let castleFinish, navigation, night = false, wallPreset = 'opal';
  let ambientTime = 0;

  function update(dt) {
    ambientTime += dt;
    decor.update(ambientTime);
    updateAtmosphere(ambientTime, night);
    updateFestivity(ambientTime);
    fountains.update(ambientTime, night);
    updateAir(ambientTime);
    scene.environmentRotation.y = .14 + Math.sin(ambientTime*.045)*.22;
    castleFinish?.update(ambientTime,direction);
    couple.update(ambientTime);
  }

  const landmarks = group(scene, 'summer-landmarks');
  for (const [i, [id, title, x, z]] of memories.entries()) {
    const site = group(landmarks, 'summer-' + id, x, z);
    const baseRadius = i === 2 || i === 3 ? 1.65 : .95;
    mesh(site, new THREE.CylinderGeometry(baseRadius, baseRadius, .10, 24), edge, 0, .064, 0);
    if (i === 0 || i === 5) {
      barrier(site, light, .72, 1.04, .66, 0, 0);
      box(site, i === 0 ? rose : gold, i === 0 ? 1.0 : .97, .58, .43, 0, 1.20, 0);
    } else if (i === 1) {
      for (const [x, h, z] of [[-.65, 1.35, -.15], [0, 1.75, -.30], [.65, 1.12, 0]]) {
        barrier(site, light, .54, h, .42, x, z);
        box(site, dusk, .36, .42, .04, x, h - .31, z + .23);
      }
    } else if (i === 2 || i === 3) {
      for (const x of [-1.15, 1.15]) for (const z of [-.95, .95]) barrier(site, light, .19, 1.86, .19, x, z);
      const material = i === 2 ? light : dusk;
      const cover = mesh(site, new THREE.ConeGeometry(1.98, .96, 4), material, 0, 2.30, 0);
      cover.rotation.y = Math.PI / 4;
      barrier(site, i === 2 ? light : rose, .64, .62, .50, 0, -.37);
    } else {
      arch(site, 0, -.76, 1.25, 2.1);
    }
    const marker = label(i + 1, title);
    marker.position.y = [2.18, 2.37, 3.27, 3.27, 2.74, 2.14][i];
    site.add(marker);
  }

  const capsule = new THREE.CapsuleGeometry(.28, .69, 4, 10);
  const head = new THREE.SphereGeometry(.245, 12, 8);
  function standIn(name, x, z, color) {
    const root = group(scene, name, x, z);
    mesh(root, capsule, standard(color), 0, .72, 0);
    mesh(root, head, light, 0, 1.54, 0);
    mesh(root, head, gold, 0, 1.45, -.17).scale.set(.50, .22, .64);
    return root;
  }
  const player = standIn('summer-player', .3, 19.65, '#8796a2');
  const partner = standIn('summer-partner', player.position.x + armInArmOffset.x,
    player.position.z + armInArmOffset.z, '#d1a8a6');
  const couple = createWeddingCouple(player, partner, sun);
  update(0);

  scene.traverse((object) => {
    if (!object.isMesh) return;
    const materials = [object.material].flat();
    if (!materials.some((material) => material.isMeshStandardMaterial)) return;
    object.receiveShadow = true;
    if (object.isInstancedMesh || materials.some((material) => material.transparent)
      || object.name === 'summer-shoreline' || object.name === 'summer-island') return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    object.castShadow = (max.y - min.y) * object.scale.y > .34;
  });
  const shadedPlayer = player.position.clone(), shadedPartner = partner.position.clone();
  const shadowStep = quality === 'low' ? .16 ** 2 : .075 ** 2;
  function refreshShadows() {
    if (shadedPlayer.distanceToSquared(player.position) < shadowStep
      && shadedPartner.distanceToSquared(partner.position) < shadowStep) return;
    shadedPlayer.copy(player.position);
    shadedPartner.copy(partner.position);
    sun.shadow.needsUpdate = true;
  }

  const inside = (x, z, [left, right, far, near]) => x >= left && x <= right && z >= far && z <= near;
  let disposed = false;
  const unobstructed = (x,z) => !collision.some((shape)=>inside(x,z,shape))
    && !obstacles.some(([cx,cz,rx,rz])=>((x-cx)/rx)**2+((z-cz)/rz)**2<=1);
  const onShore = (x,z) => inside(x,z,areas[0]) && unobstructed(x,z);
  if (loadModels) scene.userData.modelsReady = Promise.all([
    couple.load(() => disposed),
    loadSummerModels(scene, lake, sun, () => disposed, (model,walk) => {
      model.scale.setScalar(castleScale);
      model.position.y = castleBase;
      navigation = createCastleWalk(walk,onShore,unobstructed);
      ceremony.position.y = navigation.height(0,castleDepth+.62) ?? 0;
      for(const site of landmarks.children) site.position.y=navigation.height(site.position.x,site.position.z) ?? 0;
      chandelierLight.position.set(0,ceremony.position.y+4.4,castleDepth+.62);
      castleFinish = finishSummerCastle(model,{detailed:true,lightQuality:quality});
      castleFinish.setWall(wallPreset);
      castleFinish.setNight(night);
      castleFinish.update(ambientTime,direction);
      scene.userData.castleOptics = castleFinish;
      scene.userData.castleWalk = navigation;
    }, shadeMountain),
  ]).then(models => models.flat());
  return {
    scene, camera, player, partner, couple, update, refreshShadows, fireworks,
    setNight(value) {
      night = value;
      if (!value) fireworks.stop();
      setNight(value);
      entranceGarden.setNight(value);
      chandelierLight.visible = !value;
      scene.environmentIntensity = value ? .46 : .76;
      castleFinish?.setNight(value);
      update(0);
    },
    setWall(preset) {
      wallPreset = preset;
      castleFinish?.setWall(preset);
    },
    resolveFootstep(from,x,z) {
      return navigation ? navigation.resolve(from,x,z) : onShore(x,z) ? 0 : null;
    },
    pickGround(ray) { return navigation?.pick(ray) ?? null; },
    routeTo(from,target) { return navigation?.route(from,target); },
    walkable(x, z) {
      if (loadModels) return unobstructed(x,z) && (navigation ? navigation.height(x,z)!==null : onShore(x,z));
      return areas.some((area) => inside(x, z, area))
        && !collision.some((shape) => inside(x, z, shape))
        && !obstacles.some(([cx, cz, rx, rz]) => ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1);
    },
    dispose() {
      disposed = true;
      fireworks.stop();
      navigation?.dispose();
      disposeSummerMeshes(scene, lake);
      lake.geometry.dispose();
      lake.dispose();
      sun.shadow.dispose();
      reflection?.dispose();
    },
  };
}
