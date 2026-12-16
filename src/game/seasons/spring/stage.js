import * as THREE from 'three';
import { createCherrySwing } from './swing.js';
import { CONFIG } from '../../../core/config.js';
import { loadTreasureSprites } from '../../treasure-companions.js';
import { createSpringCastleWalk } from './castle-walk.js';
import { disposeSpringModel, loadSpringCastle } from './models.js';
import { addPaperSign } from './signs.js';
import { addSpringVapor } from './vapor.js';
import { createCastleArtMotion } from './castle-art.js';

function springSkyReflection() {
  const width = 64, height = 32;
  const pixels = new Uint8Array(width * height * 4);
  const zenith = new THREE.Color('#9dcff7'), horizon = new THREE.Color('#fff7ee');
  const cloudShade = new THREE.Color('#75655A'), color = new THREE.Color();
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    // A darker lower hemisphere gives the iron its curved silhouette and a sky reflection.
    color.copy(horizon).lerp(t >= .5 ? zenith : cloudShade, Math.min(1, Math.abs(t - .5) * (t >= .5 ? 2 : 6)));
    for (let x = 0; x < width; x++) {
      pixels.set([color.r * 255, color.g * 255, color.b * 255, 255], (y * width + x) * 4);
    }
  }
  const environment = new THREE.DataTexture(pixels, width, height);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  environment.colorSpace = THREE.LinearSRGBColorSpace;
  environment.magFilter = environment.minFilter = THREE.LinearFilter;
  environment.needsUpdate = true;
  return environment;
}

export function createSpringStage({ assets, debug = false, jawPreview = false, grayPreview = false }) {
  const lookdev = !grayPreview;
  const own = (resource) => { owned.add(resource); return resource; };
  const owned = new Set();
  const scene = new THREE.Scene();
  scene.name = 'spring-garden';
  scene.background = new THREE.Color('#b8d7e9');
  if (lookdev) {
    scene.environment = own(springSkyReflection());
    scene.environmentIntensity = .64;
  }
  const camera = new THREE.PerspectiveCamera(43, 1, .055, 260);
  const abort = new AbortController();
  const palette = new Map();
  const makeCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

  function add(parent, object, name, x, y, z) {
    object.name = name;
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }

  function group(parent, name, x = 0, y = 0, z = 0) {
    return add(parent, new THREE.Group(), name, x, y, z);
  }

  function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
    const object = add(parent, new THREE.Mesh(own(geometry), material), '', x, y, z);
    object.castShadow = true;
    object.receiveShadow = true;
    return object;
  }

  function paper(color) {
    if (!palette.has(color)) {
      const tint = new THREE.Color(color);
      if (!lookdev) {
        const luminance = tint.r * .2126 + tint.g * .7152 + tint.b * .0722;
        tint.setRGB(luminance, luminance, luminance);
      }
      palette.set(color, own(new THREE.MeshStandardMaterial({ color: tint, roughness: .85 })));
    }
    return palette.get(color);
  }

  function texture(canvas) {
    const map = own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }

  const tools = { own, group, mesh, paper, texture, makeCanvas, scene };
  const garden = group(scene, 'spring-castle-interaction');
  garden.visible = false;
  const photoMount = group(garden, 'spring-memory-frame-mount');
  const tagMount = group(garden, 'spring-memory-tag-mount');
  mesh(photoMount, new THREE.BoxGeometry(.22, 1.42, .23), paper('#a58b66'), 0, -.66, .44);
  const exit = addPaperSign(tools, garden, 'garden-exit-sign', '↶ 离开城堡', .92, .29);
  mesh(exit.sign, new THREE.BoxGeometry(.085, .67, .072), paper('#ab9270'), 0, -.36, -.038);

  const sky = mesh(scene, new THREE.SphereGeometry(175, 32, 16), own(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      upper: { value: new THREE.Color(lookdev ? '#61a9e9' : '#659fda') },
      horizon: { value: new THREE.Color(lookdev ? '#cce6fc' : '#e8f3ff') },
      below: { value: new THREE.Color(lookdev ? '#8cbfea' : '#8eb8d6') },
    },
    vertexShader: 'varying vec3 air; void main(){ air = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 air;
      uniform vec3 upper;
      uniform vec3 horizon;
      uniform vec3 below;
      void main(){
        float h = normalize(air).y;
        vec3 light = mix(horizon, upper, smoothstep(0.01, 0.77, h));
        light = mix(light, below, smoothstep(-0.05, 0.76, -h));
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })));
  sky.castShadow = sky.receiveShadow = false;
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.onBeforeRender = (_renderer, _scene, view) => {
    sky.position.copy(view.position);
    sky.updateMatrixWorld();
  };
  const cloudPositions = Array.from({ length: 30 }, (_, i) => {
    const angle = i * 2.399963;
    const outer = i < 16;
    const radius = (outer ? 64 : 21) + (i % 7) * (outer ? 7.5 : 5.5);
    return [
      Math.cos(angle) * radius, outer ? -12 + (i % 5) * 3.7 : -12 - (i % 5) * 4.6,
      Math.sin(angle) * radius, (outer ? 40 : 23) + (i % 4) * 7, 7 + (i % 4) * 2.5,
      outer ? .78 : .58, i % 3,
    ];
  });
  const clouds = group(scene, 'spring-sky');
  const drift = addSpringVapor(tools, clouds, cloudPositions);
  const viewPoint = new THREE.Vector3();
  function skyMotion(time) {
    drift(time);
    // While orbiting beneath the deck, keep foreground clouds off the castle.
    if (!data) return;
    const depth = -viewPoint.copy(data.points.CAMERA_LOOK_AT).applyMatrix4(camera.matrixWorldInverse).z;
    const orbit = THREE.MathUtils.smoothstep(depth, 24, 40);
    if (!orbit) return;
    for (const cloud of clouds.children) {
      const z = -viewPoint.copy(cloud.position).applyMatrix4(camera.matrixWorldInverse).z;
      cloud.material.opacity *= 1 - orbit * (1 - THREE.MathUtils.smoothstep(z, depth - 6, depth + 5));
    }
  }

  const sun = new THREE.DirectionalLight(lookdev ? '#fff3e7' : '#ffffff', lookdev ? 2.65 : 2.05);
  sun.position.set(lookdev ? -44 : -35, 49, lookdev ? 27 : 28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 26, bottom: -26, near: 5, far: 112 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .075;
  sun.shadow.bias = -.00032;
  const fill = new THREE.DirectionalLight(lookdev ? '#e6eeff' : '#ffffff', lookdev ? .85 : .44);
  fill.position.set(26, lookdev ? 14 : -16, lookdev ? -30 : 35);
  scene.add(sun, fill, lookdev
    ? new THREE.HemisphereLight('#ecf5ff', '#bcb5c8', 1.10)
    : new THREE.HemisphereLight('#f5f5f5', '#bdbdbd', 1.64));

  const actor = group(garden, 'spring-traveller');
  const pose = group(actor, 'spring-traveller-pose');
  const costume = assets.travellerSkins.get('spring');
  const puppet = costume.clone(true);
  pose.add(puppet);
  pose.scale.setScalar(1.74 / CONFIG.TRAVELLER_HEIGHT);
  puppet.traverse((node) => {
    if (node.name === 'base_tab') node.visible = false;
    if (node.isMesh) node.castShadow = node.visible;
  });
  const joints = ['arm_l', 'arm_r', 'leg_l', 'leg_r'].flatMap((name) => {
    const node = puppet.getObjectByName(name);
    return node ? [{ node, rest: node.rotation.clone() }] : [];
  });
  const mixer = new THREE.AnimationMixer(puppet);
  const clip = costume.animations.find(({ name }) => name === 'walk');
  const walk = clip ? mixer.clipAction(clip) : null;
  const shadow = mesh(actor, new THREE.CircleGeometry(.46, 20), own(new THREE.MeshBasicMaterial({
    color: '#4b5236', transparent: true, opacity: .19, depthWrite: false,
  })), 0, .013, 0);
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = shadow.receiveShadow = false;

  function setFlightPose(lift, pitch = 0, bank = 0, flutter = 0) {
    pose.position.set(0, 0, 0);
    pose.rotation.set(pitch * lift, 0, bank * lift);
    for (const { node, rest } of joints) {
      node.rotation.copy(rest);
      const side = node.name.endsWith('_l') ? 1 : -1;
      if (node.name.startsWith('arm')) node.rotation.z += side * lift * .84;
      else node.rotation.x -= lift * (.24 + side * flutter);
    }
  }

  function setInteractionPose(sit, pet) {
    pose.position.set(0, -.11 * sit - .08 * pet, -.62 * sit);
    pose.rotation.set(.07 * sit + .39 * pet, 0, .09 * pet);
    for (const { node, rest } of joints) {
      node.rotation.copy(rest);
      if (node.name.startsWith('leg')) node.rotation.x -= sit * 1.38;
      else node.rotation.x -= .25 * sit + (node.name === 'arm_l' ? 1.04 : .24) * pet;
    }
  }

  const cats = CONFIG.animals.companion.members.map(({ coat }, i) => {
    const root = group(garden, coat);
    const canvas = makeCanvas(256, 192);
    const material = own(new THREE.MeshBasicMaterial({ map: texture(canvas), alphaTest: .35, side: THREE.DoubleSide }));
    const card = mesh(root, new THREE.PlaneGeometry(.88, .66), material, 0, .325, 0);
    card.visible = card.castShadow = card.receiveShadow = false;
    return { coat, root, card, material, context: canvas.getContext('2d'), facing: i ? -1 : 1, pose: '' };
  });
  let sprites;
  function poseCat(cat, name) {
    const poses = sprites?.frames[cat.coat]?.poses;
    const stamp = name + ':' + cat.facing;
    if (!poses?.sit || cat.pose === stamp) return;
    cat.pose = stamp;
    const { x, y, w, h, ax, footY } = poses[name] ?? poses.sit;
    const g = cat.context;
    g.clearRect(0, 0, 256, 192);
    g.setTransform(cat.facing, 0, 0, 1, cat.facing < 0 ? 256 : 0, 0);
    g.drawImage(sprites.sheet, x, y, w, h, 128 - ax * .86, 192 - footY * .86, w * .86, h * .86);
    g.resetTransform();
    cat.card.visible = true;
    cat.material.map.needsUpdate = true;
  }
  loadTreasureSprites().then((value) => {
    if (!abort.signal.aborted) sprites = value;
  }, () => {});

  let data, nav, artMotion, swing;
  const ready = loadSpringCastle(abort.signal, grayPreview).then((loaded) => {
    if (abort.signal.aborted) {
      disposeSpringModel(loaded.castle);
      return;
    }
    data = loaded;
    nav = createSpringCastleWalk(data.navigation, data.castle.matrixWorld);
    const { points } = data;
    const { x, y, z } = points.LANDING_POINT;
    for (const dx of [-2, 0, 2]) for (const dz of [-2, 0, 2]) {
      if (nav.resolve(points.LANDING_POINT, x + dx, z + dz) !== y) throw new Error('春季降落区不在安全草地上');
    }
    data.castle.name = 'spring-sky-castle';
    scene.add(data.castle);
    for (const [key, object] of [
      ['ENTRY_START', actor], ['PHOTO_FRAME', photoMount], ['MESSAGE_TAG', tagMount],
      ['CAT_LEFT', cats[0].root], ['CAT_RIGHT', cats[1].root], ['EXIT', exit.sign],
    ]) object.position.copy(points[key]);
    actor.visible = false;
    actor.rotation.y = Math.PI;
    exit.sign.position.y += .72;
    data.castle.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        // Close front and back faces of the thin canvas otherwise shadow each other.
        const wingCanvas = node.parent?.name.startsWith('WING_') && node.material.name?.endsWith('Weathered ochre sailcloth');
        node.receiveShadow = !wingCanvas;
      }
    });
    swing = createCherrySwing({ group, mesh, paper }, data.castle);
    artMotion = createCastleArtMotion({ ...tools, swing }, data.castle, lookdev);
    if (debug) {
      const meshes = nav.debug();
      meshes.name = 'spring-navigation-debug';
      for (const child of meshes.children) own(child.material);
      scene.add(meshes);
      const marker = new THREE.SphereGeometry(.15, 8, 6);
      const anchorMaterial = own(new THREE.MeshBasicMaterial({ color: '#f9cf76' }));
      for (const [id, point] of Object.entries(points)) {
        const item = mesh(meshes, marker, anchorMaterial);
        item.name = 'debug-' + id;
        item.position.copy(point);
        item.castShadow = item.receiveShadow = false;
      }
    }
    garden.visible = true;
    return data;
  });

  return {
    ...tools, scene, camera, garden, photoMount, tagMount, actor, pose, shadow, setFlightPose, setInteractionPose, walk, mixer,
    exit, cats, poseCat, skyMotion, ready, debug, jawPreview,
    get data() { return data; },
    get nav() { return nav; },
    get swing() { return swing; },
    artMotion(time) { artMotion?.(time); },
    dispose() {
      abort.abort();
      mixer.stopAllAction();
      mixer.uncacheRoot(puppet);
      if (data) disposeSpringModel(data.castle);
      nav?.dispose();
      sun.shadow.dispose();
      for (const resource of owned) resource.dispose();
      owned.clear();
    },
  };
}
