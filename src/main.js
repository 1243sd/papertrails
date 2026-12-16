// Pop-up Atlas composition root.
// URL params: ?seed=N  ?quality=low|med|high  ?mute=1  ?hint=0  ?night=1  ?life=0  ?animals=0
import * as THREE from 'three';
import { CONFIG, QUALITY, TILE_SIZE } from './core/config.js';
import { bus } from './core/events.js';
import { state } from './core/state.js';
import { createLoop } from './core/loop.js';
import { loadAssets } from './assets/loader.js';
import { createWFC } from './world/wfc.js';
import { createWorld } from './world/world.js';
import { createTraveller } from './player/traveller.js';
import { createControls } from './player/controls.js';
import { createFollowCamera } from './camera/follow.js';
import { createRenderer } from './render/renderer.js';
import { createLights } from './render/lights.js';
import { createPost } from './render/post.js';
import { createMaterials } from './render/materials.js';
import { createPaperAudio } from './audio/paper.js';
import { createMusic } from './audio/music.js';
import { createIntermittentSound, createLoopingSound } from './audio/loop.js';
import birdsUrl from './audio/birds.wav?url';
import rainUrl from './audio/rain-loop.wav?url';
import leavesUrl from './audio/yezi.mp3?url';
import desertUrl from './audio/shamo.mp3?url';
import winterMusicUrl from './audio/winter.mp3?url';
import { createDayNight } from './render/daynight.js';
import { createLife } from './life/life.js';
import { createAnimals } from './life/animals.js';
import { createGame } from './game/index.js';
import { createViews } from './camera/views.js';
// Allocation-free two-dimensional length.
const hypot2 = (a, b) => Math.sqrt(a * a + b * b);
const placeNames = {
  blossom: '春日花林',
  desert: '夏日沙地',
  heartland: '秋日田野',
  pinewood: '雨雾松林 · 秋装',
  snow: '冬日雪地',
};

const params = new URLSearchParams(location.search);
const seedParam = parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : CONFIG.DEFAULT_SEED;
const quality = QUALITY[params.get('quality')] ? params.get('quality') : CONFIG.DEFAULT_QUALITY;
const muted = params.get('mute') === '1';
const showHint = params.get('hint') !== '0';

state.seed = seed;
state.quality = quality;

async function boot() {
  const canvas = document.getElementById('atlas');
  const hint = document.getElementById('hint');
  const place = document.getElementById('current-place');

  const scene = new THREE.Scene();
  const { renderer, setSize: setRendererSize } = createRenderer({ canvas, quality });
  const materials = createMaterials({ quality });
  const assets = await loadAssets({ materials, renderer, quality });
  materials.setTextures(assets.textures);
  const lights = createLights({ scene, quality });
  const wfc = createWFC({ seed });
  const world = createWorld({ scene, assets, wfc, materials, quality });
  const traveller = createTraveller({ scene, assets, world, materials });
  const follow = createFollowCamera({ aspect: window.innerWidth / Math.max(1, window.innerHeight) });
  const controls = createControls({ domElement: canvas, camera: follow.camera, traveller });
  const views = createViews({ follow }); // V cycles camera views
  const post = createPost({ renderer, scene, camera: follow.camera, quality });
  const audio = createPaperAudio({ muted });
  const music = createMusic({ audio });
  const biomeSounds = {
    blossom: createIntermittentSound(audio, birdsUrl, .5, { delay: 3, minGap: 20, maxGap: 35 }),
    desert: createLoopingSound(audio, desertUrl, .48),
    heartland: createLoopingSound(audio, leavesUrl, .48),
    pinewood: createLoopingSound(audio, rainUrl, .52),
  };
  let ambience;
  let winterTrack, restoreMapMusic;

  function updateWinterMusic(inSnow) {
    if (!inSnow) {
      if (restoreMapMusic) {
        restoreMapMusic();
        restoreMapMusic = undefined;
        winterTrack.currentTime = 0;
      }
      return;
    }
    if (restoreMapMusic) return;
    if (!winterTrack) {
      winterTrack = new Audio();
      winterTrack.preload = 'none';
      winterTrack.src = winterMusicUrl;
      winterTrack.loop = true;
      winterTrack.volume = .62;
    }
    restoreMapMusic = music.useSceneTrack(winterTrack);
  }
  const daynight = createDayNight({ scene, night: params.get('night') === '1' });
  // ambient life + weather (leaves, snow, rain, birds, chimney smoke, fireflies ...): 2 draw calls; ?life=0 disables it
  const life = params.get('life') === '0' || CONFIG.life.enabled === false ? null : createLife({ scene, assets, wfc, world, daynight, camera: follow.camera, quality, seed });
  // living animals (cats, sheep, hens, ducks ...): cut-paper cards on risen tiles, 2 draw calls; ?animals=0 disables them
  const animals = params.get('animals') === '0' || CONFIG.animals.enabled === false ? null : createAnimals({ scene, renderer, world, wfc, traveller, daynight, assets, seed, quality });
  // Gameplay progress is saved independently for each world seed.
  const game = createGame({ scene, renderer, world, wfc, traveller, follow, controls, lights, post, daynight, music, audio, life, assets, materials, seed, quality });
  follow.setAssistGate(game.modal);
  controls.setInputGate(game.modal);
  // N: day / night, M: shared map piano on / off (keys only - no on-screen UI)
  window.addEventListener('keydown', (e) => {
    if (game.treasureScene() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyN') daynight.toggle();
    else if (e.code === 'KeyV' && !game.modal()) views.next();
    else if (e.code === 'KeyM' && !restoreMapMusic) music.toggle();
  });

  // The tiles cast shadows through BatchedMeshes, everything else through plain meshes.
  // three uses ONE internal depth material for all shadow casters and re-derives its whole program-parameter
  // set whenever the object class flips (batched <-> plain) - twice per frame, ~6 kB of garbage each frame.
  // A second, identical depth material for the plain meshes removes the flip.
  const plainDepth = new THREE.MeshDepthMaterial();
  scene.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !o.isInstancedMesh && o.castShadow && !o.customDepthMaterial) o.customDepthMaterial = plainDepth; });

  // ---- one simulation tick (order is part of the contract) ------------------------------------
  const idle = { x: 0, z: 0 };
  const _right = new THREE.Vector3();
  let cursorSeason;
  let currentBiome;

  function update(dt) {
    state.time = loop.time;
    state.frame = loop.frame;
    const treasureScene = game.treasureScene();
    if (treasureScene) {
      updateWinterMusic(false);
      ambience?.stop();
      ambience = undefined;
      place.hidden = true;
      treasureScene.update(dt);
      return;
    }
    const input = game.modal() ? idle : controls.getInput(dt) || idle;
    traveller.update(dt, input);
    const p = traveller.position;
    const t = state.traveller;
    t.x = p.x; t.y = p.y; t.z = p.z;
    t.dirX = traveller.moveDir.x; t.dirZ = traveller.moveDir.z; t.speed = traveller.speed;
    _right.setFromMatrixColumn(follow.camera.matrixWorld, 0);
    const rl = hypot2(_right.x, _right.z) || 1;
    state.listener.x = p.x; state.listener.z = p.z;
    state.listener.rightX = _right.x / rl; state.listener.rightZ = _right.z / rl;
    world.update(dt, p, traveller.moveDir);
    views.update(dt);
    follow.update(dt, traveller);
    daynight.update(dt);
    traveller.wardrobe.update(dt, daynight.night);
    const biome = traveller.wardrobe.biome;
    updateWinterMusic(biome === 'snow');
    const nextAmbience = biomeSounds[biome];
    if (ambience !== nextAmbience) {
      ambience?.stop();
      ambience = nextAmbience;
    }
    ambience?.update();
    if (biome !== currentBiome) {
      currentBiome = biome;
      place.textContent = placeNames[biome] || '';
    }
    const season = traveller.wardrobe.season;
    if (season && season !== cursorSeason) {
      cursorSeason = season;
      canvas.style.setProperty('--season-cursor', `url("${import.meta.env.BASE_URL}cursors/${season}.svg") 3 3, auto`);
    }
    if (life) life.update(dt, p, follow.camera);
    if (animals) animals.update(dt);
    game.update(dt);
    const hidePlace = game.modal();
    if (place.hidden !== hidePlace) place.hidden = hidePlace;
    lights.update(dt, traveller, follow.camera);
    materials.update(dt);
  }

  function render(dt) {
    if (game.treasureScene()?.render()) return;
    post.setFocus(follow.focusPoint);
    post.render(dt);
    game.atlasmap.render(); // Drawn over the finished frame; no-op while closed.
  }

  const loop = createLoop({ update, render });

  // ---- resize -----------------------------------------------------------------------------------
  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    setRendererSize(w, h);
    follow.setAspect(w / h);
    post.setSize(w, h);
    bus.emit('resize', { width: w, height: h, dpr: renderer.getPixelRatio() });
  }
  window.addEventListener('resize', resize);

  // ---- hint (the only on-screen text) -----------------------------------------------------------
  if (showHint) {
    hint.classList.add('on');
    bus.once('input:first', () => hint.classList.remove('on'));
  } else hint.remove();

  // Find a safe initial position without skipping the opening fold animation.
  function initialPosition() {
    const x = 0; const z = 0;
    if (world.isWalkable(x, z)) return [x, z];
    for (let r = 0.25; r <= TILE_SIZE * 3; r += 0.25) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (world.isWalkable(nx, nz)) return [nx, nz];
      }
    }
    return [x, z];
  }

  // ---- start ------------------------------------------------------------------------------------------
  if (animals) await animals.ready;
  resize();
  const [x, z] = initialPosition();
  traveller.teleport(x, z);
  controls.clearTarget();
  update(0);
  follow.snap(traveller);
  _right.setFromMatrixColumn(follow.camera.matrixWorld, 0);
  const rl = hypot2(_right.x, _right.z) || 1;
  state.listener.rightX = _right.x / rl; state.listener.rightZ = _right.z / rl;
  if (world.faceCamera) world.faceCamera();
  if (life) life.update(0, traveller.position, follow.camera);
  lights.update(0, traveller, follow.camera);
  if (params.get('springJaw') === '1' || params.get('springLook') === '1') game.spring?.open();
  render(0);
  loop.start();
  void game.preloadScenes();
}

boot().catch((err) => {
  console.error('[atlas] boot failed', err);
  throw err;
});
