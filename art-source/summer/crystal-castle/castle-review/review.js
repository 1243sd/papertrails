import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { addSummerEnvironment } from '../../../../src/game/seasons/summer/environment.js';
import { finishSummerCastle } from '../../../../src/game/seasons/summer/castle-look.js';
import { skyReflection } from '../../../../src/game/seasons/summer/sky-reflection.js';
import { castleBase, castleDepth, castleScale } from '../../../../src/game/seasons/summer/castle-walk.js';
import { addSummerAtmosphere } from '../../../../src/game/seasons/summer/atmosphere.js';
import { addSummerFestivity } from '../../../../src/game/seasons/summer/festivity.js';
import { addSummerFountains } from '../../../../src/game/seasons/summer/fountains.js';
import { addEntranceGarden } from '../../../../src/game/seasons/summer/entrance-garden.js';
import { buildSummerDecor } from '../../../../src/game/seasons/summer/decor.js';
import { addSummerFireworks } from '../../../../src/game/seasons/summer/fireworks.js';

const viewpoints = {
  front: [[8,19,178],[0,23,-6],37],
  quarter: [[74,46,117],[0,21,1],45],
  rear: [[82,62,-141],[0,17,-31],49],
  arrival: [[30,58,225],[0,11,112],52],
  fireworks: [[9.3,19,-14.9],[0,45.7,-209.8],45],
};

async function loadCastle() {
  const loader = new GLTFLoader();
  let compressed;
  if (window.fullCastleArchive) {
    const encoded = window.fullCastleArchive;
    delete window.fullCastleArchive;
    const binary = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
    compressed = new Blob([binary]).stream();
  } else {
    const asset = new URL('../../../../models/summer/summer-crystal-castle-detail.glb.bin',document.baseURI);
    const response = await fetch(asset);
    if (!response.ok) throw new Error('Castle GLB request failed: '+response.status);
    compressed = response.body;
  }
  const stream = compressed.pipeThrough(new DecompressionStream('gzip'));
  return loader.parseAsync(await new Response(stream).arrayBuffer(),'');
}

async function start() {
  const viewport = document.querySelector('#viewport');
  const status = document.querySelector('#status');
  const play = document.querySelector('#play');
  const slider = document.querySelector('#phase');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  viewport.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37,1,.10,1300);
  const orbit = new OrbitControls(camera,renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = .105;
  orbit.minDistance = 2.2;
  orbit.maxDistance = 475;
  orbit.maxPolarAngle = Math.PI * .505;
  const reflection = skyReflection(renderer);
  scene.environment = reflection.texture;
  const {sun,lake,direction,setNight,updateAir} = addSummerEnvironment(scene,'low');
  scene.getObjectByName('summer-sky').scale.setScalar(1.8);
  lake.position.y = .016;
  scene.fog.near = 168;
  scene.fog.far = 520;
  sun.shadow.mapSize.setScalar(1536);
  Object.assign(sun.shadow.camera,{left:-94,right:94,top:53,bottom:-51,near:.5,far:260});
  sun.shadow.camera.updateProjectionMatrix();

  const {scene:model} = await loadCastle();
  scene.add(model);
  const finish = finishSummerCastle(model,{detailed:true,lightQuality:'low'});
  const garden = new THREE.Group();
  garden.position.set(0, -castleBase / castleScale, -castleDepth / castleScale);
  garden.scale.setScalar(1 / castleScale);
  scene.add(garden);
  const updateAtmosphere = addSummerAtmosphere(garden, 'low');
  const updateFestivity = addSummerFestivity(garden);
  const fountains = addSummerFountains(garden, 'low', true);
  const arrivalGarden = addEntranceGarden(garden, 'low');
  const fireworks = addSummerFireworks(garden, 'low');
  const shoreDecor = buildSummerDecor(garden, {
    group(parent,name,x=0,z=0) {
      const object = new THREE.Group();
      object.name = name;
      object.position.set(x,0,z);
      parent.add(object);
      return object;
    },
    mesh(parent,geometry,material,x,y,z) {
      const object = new THREE.Mesh(geometry,material);
      object.position.set(x,y,z);
      parent.add(object);
      return object;
    },
    standard: color => new THREE.MeshStandardMaterial({color,roughness:.87}),
  }, true);
  const plaque = finish.reliefs.find(object => object.name === 'East cupid carving') ?? finish.reliefs[0];
  if (plaque) {
    const focus=plaque.getWorldPosition(new THREE.Vector3());
    viewpoints.relief=[[focus.x+2.5,focus.y+1.05,focus.z+6.0],focus.toArray(),33];
  } else {
    document.querySelector('[data-view="relief"]').hidden = true;
  }
  if (finish.prismFocus) {
    const focus=finish.prismFocus;
    viewpoints.prism=[[focus.x+4,focus.y+2.8,focus.z+7.1], [focus.x,focus.y-.6,focus.z],34];
  } else {
    document.querySelector('[data-view="prism"]').hidden = true;
  }

  let night = false, wallMode = 'opal', dayWallMode = 'opal', viewMode = 'front';
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let time = Number(slider.value), redraw = true;
  function choose(group,name) {
    for (const button of document.querySelectorAll(`button[data-${group}]`)) {
      button.setAttribute('aria-pressed',String(button.dataset[group]===name));
    }
    redraw = true;
  }
  function lighting(name) {
    const nextNight = name === 'night';
    if (nextNight !== night) {
      if (nextNight) dayWallMode = wallMode;
      wall(nextNight ? 'mist' : dayWallMode);
    }
    night = nextNight;
    if (!night) fireworks.stop();
    choose('light',name);
    setNight(night);
    arrivalGarden.setNight(night);
    finish.setNight(night);
    scene.environmentIntensity = night ? .40 : .73;
    sun.shadow.needsUpdate = true;
  }
  function wall(name) {
    wallMode = name;
    finish.setWall(name);
    choose('wall',name);
  }
  function view(name) {
    viewMode = name;
    const [position,target,lens] = viewpoints[name];
    camera.position.fromArray(position);
    orbit.target.fromArray(target);
    orbit.maxPolarAngle = name === 'fireworks' ? Math.PI*.61 : Math.PI*.505;
    camera.fov=viewport.clientWidth<viewport.clientHeight ? lens*1.27 : lens;
    camera.updateProjectionMatrix();
    orbit.update();
    choose('view',name);
  }
  function animate(flag) {
    playing=flag;
    play.textContent=flag ? '暂停' : '播放';
    play.setAttribute('aria-pressed',String(flag));
    redraw=true;
  }
  function resize() {
    renderer.setSize(viewport.clientWidth,viewport.clientHeight,false);
    camera.aspect=viewport.clientWidth/viewport.clientHeight;
    camera.fov=viewpoints[viewMode][2]*(camera.aspect<1 ? 1.27 : 1);
    camera.updateProjectionMatrix();
    redraw=true;
  }
  for (const [group,handler] of [['light',lighting],['wall',wall],['view',view]]) {
    for (const button of document.querySelectorAll(`button[data-${group}]`)) {
      button.addEventListener('click',()=>handler(button.dataset[group]));
    }
  }
  play.addEventListener('click',()=>animate(!playing));
  function launchFireworks() {
    if (fireworks.active) return;
    lighting('night');
    view('fireworks');
    fireworks.start();
  }
  document.querySelector('#fireworks').addEventListener('click',launchFireworks);
  window.addEventListener('keydown',event=>{
    if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) launchFireworks();
  });
  slider.addEventListener('input',()=>{ time=Number(slider.value); animate(false); });
  lighting('sun');
  view('front');
  wall('opal');
  animate(playing);
  new ResizeObserver(resize).observe(viewport);
  resize();
  status.hidden=true;
  let previous=performance.now();
  renderer.setAnimationLoop(now=>{
    if (now-previous<33) return;
    const dt=Math.min(.4,(now-previous)*.001);
    previous=now;
    if (playing) {
      time=(time+dt)%96;
      slider.value=String(time);
    }
    const showingFireworks = fireworks.active;
    fireworks.update();
    if (!orbit.update() && !playing && !redraw && !showingFireworks) return;
    redraw=false;
    updateAir(time);
    updateAtmosphere(time, night);
    updateFestivity(time);
    fountains.update(time, night);
    shoreDecor.update(time);
    scene.environmentRotation.y = .18 + .18*Math.sin(time*.063);
    finish.update(time,direction);
    renderer.render(scene,camera);
  });
  return {
    inspect:()=>({ wallMode, viewMode, night, time, fireworks:fireworks.phase, transmission:finish.wall.transmission,
      glass:finish.glass, crystals:finish.crystals, prisms:finish.prismCount,
      reliefs:finish.reliefs.map(object=>object.name), paths:finish.inspect(),
      triangles:renderer.info.render.triangles, calls:renderer.info.render.calls,
      error:renderer.getContext().getError() }),
  };
}

window.castleReview = start().catch(error=>{
  document.querySelector('#status').textContent='城堡加载失败，请使用支持 WebGL 的浏览器打开。';
  console.error(error);
  throw error;
});
