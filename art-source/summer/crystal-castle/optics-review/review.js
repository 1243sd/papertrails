import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCutCrystal, createOpal, createWindowGlass, paneColors, setCrystalFinish, setWallFinish } from '../../../../src/game/seasons/summer/crystal-materials.js';
import { skyReflection, studioBackdrop } from '../../../../src/game/seasons/summer/sky-reflection.js';
import { CAUSTIC_COUNT, createCrystalCaustics } from '../../../../src/game/seasons/summer/crystal-caustics.js';
import portalUrl from './crystal-portal.glb?url';

const lights = {
  sky: { backdrop: [0x243759, 0x6c83a8, 0x202641], ambient: .43, environment: .85, crystalLight: 1.11, sun: .36,
    color: 0xdbe8ff, glass: .035, caustics: .23, warm: .15, fill: .34 },
  sun: { backdrop: [0x283657, 0x8c7484, 0x22283e], ambient: .23, environment: .84, crystalLight: 1.25, sun: 2.65,
    color: 0xffe1bd, glass: .70, caustics: 2.05, warm: .44, fill: .32 },
  night: { backdrop: [0x11172f, 0x38466a, 0x12172b], ambient: .13, environment: .44, crystalLight: .67, sun: .52,
    color: 0xa9c7ff, glass: .48, caustics: 1.12, warm: 1.13, fill: .21 },
};
const viewpoints = {
  front: [[0, 3.04, 11.65], [0, 2.47, .60]],
  angle: [[5.65, 4.7, 12.25], [0, 2.37, .74]],
  side: [[10.5, 3.48, 3.75], [0, 2.39, .36]],
  inside: [[.28, 1.68, 2.67], [0, 2.10, -.74]],
  rose: [[.65, 4.21, 2.83], [0, 3.91, .34]],
  facets: [[3.30, 4.35, .66], [2.11, 3.11, -.54]],
};

// These coordinates and colours match the cut panes built in build_optics_sample.py.
const windowCenter = new THREE.Vector3(0, 3.89, .34);
const paneShader = paneColors.map((value, i) => {
  const rgb = new THREE.Color(value).toArray().map(v => v.toFixed(4));
  return `if (sector < ${i + 1}.0) return vec3(${rgb.join(',')});`;
}).join('\n');
const uniforms = {
  uOpticsSun: { value: new THREE.Vector3() },
  uOpticsTint: { value: new THREE.Color() },
  uOpticsProjection: { value: 0 },
  uWindowLampPosition: { value: new THREE.Vector3(0, 3.96, -.25) },
  uWindowLampActive: { value: false },
  uCausticBrightness: { value: 0 },
  uFacetTint: { value: 1 },
};

function installOptics(material, role) {
  const receiver = role !== 'crystal';
  material.customProgramCacheKey = () => 'portal-optics-' + role;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    if (receiver) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOpticsPosition;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpticsPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    }
    const projection = `
      varying vec3 vOpticsPosition;
      uniform float uCausticBrightness;
      uniform int uCausticCount;
      uniform vec4 uCausticSpots[${CAUSTIC_COUNT}];
      uniform vec4 uCausticDirections[${CAUSTIC_COUNT}];
      uniform vec3 uCausticColors[${CAUSTIC_COUNT}];
      uniform vec3 uCausticMinimum;
      uniform vec3 uCausticMaximum;
      uniform vec3 uWindowLampPosition;
      uniform bool uWindowLampActive;
      vec3 crystalCaustics(vec3 normal) {
        if (uCausticBrightness < 0.003 || uCausticCount == 0 ||
            any(lessThan(vOpticsPosition, uCausticMinimum)) ||
            any(greaterThan(vOpticsPosition, uCausticMaximum))) return vec3(0.0);
        vec3 n = inverseTransformDirection(normal, viewMatrix);
        vec3 light = vec3(0.0);
        for (int i = 0; i < ${CAUSTIC_COUNT}; i++) {
          if (i >= uCausticCount) break;
          vec4 spot = uCausticSpots[i];
          vec4 ray = uCausticDirections[i];
          vec3 delta = vOpticsPosition - spot.xyz;
          float d2 = dot(delta, delta);
          if (d2 > spot.w * spot.w * 3.2) continue;
          vec3 tangent = ray.xyz - n * dot(n, ray.xyz);
          float along = dot(delta, tangent) * inversesqrt(max(0.025, dot(tangent, tangent))) / spot.w;
          float across2 = max(0.0, d2 / (spot.w * spot.w) - along * along);
          float width = mix(0.26, 0.73, smoothstep(-0.8, 0.7, along));
          float radius = 0.54 * along * along + across2 / (width * width);
          float beam = exp(-2.5 * radius) * (1.0 - smoothstep(0.73, 1.38, radius));
          light += beam * ray.w * uCausticColors[i] * max(0.0, -dot(n, ray.xyz));
        }
        return light * uCausticBrightness;
      }
      vec3 portalPane(float sector) {
        ${paneShader}
        return vec3(0.0);
      }
      vec3 portalProjection(vec3 normal) {
        vec3 incoming = uWindowLampActive ? uWindowLampPosition - vOpticsPosition : uOpticsSun;
        if (abs(incoming.z) < 0.0001 || uOpticsProjection <= 0.0) return vec3(0.0);
        float ray = (${windowCenter.z} - vOpticsPosition.z) / incoming.z;
        if (ray <= 0.035 || (uWindowLampActive && ray >= 1.0)) return vec3(0.0);
        vec2 uv = (vOpticsPosition + ray * incoming).xy - vec2(0.0, ${windowCenter.y});
        float radius = length(uv);
        float softness = 0.014 + ray * 0.0045;
        float wedge = mod(atan(uv.y, uv.x) + 6.2831853, 6.2831853) / 0.7853982;
        float border = min(fract(wedge), 1.0 - fract(wedge));
        float lead = mix(0.23, 1.0, smoothstep(0.0, 0.095, border));
        float rim = 1.0 - smoothstep(0.354 - softness, 0.354 + softness, radius);
        float join = smoothstep(0.098, 0.121, radius);
        vec3 tint = pow(mix(portalPane(2.0), portalPane(floor(wedge)), join), vec3(1.65));
        float incidence = max(0.0, dot(normal, (viewMatrix * vec4(normalize(incoming), 0.0)).xyz));
        float falloff = uWindowLampActive ? 1.0 / (1.0 + 0.45 * dot(incoming, incoming)) : 1.0;
        return tint * rim * mix(1.0, lead, join) * uOpticsProjection * falloff * (0.29 + 0.71 * incidence);
      }
    `;
    const spectralHighlights = `
      float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.4);
      vec3 reflectedTint = mix(vec3(0.78, 0.90, 1.13), 0.56 + uOpticsTint * 0.61, uFacetTint);
      outgoingLight += totalSpecular * (reflectedTint - 1.0) * (0.14 + 0.73 * edge);
    `;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uOpticsSun;
        uniform vec3 uOpticsTint;
        uniform float uOpticsProjection;
        uniform float uFacetTint;
        ${receiver ? projection : ''}
      `)
      .replace('#include <opaque_fragment>', `${receiver ? `
        vec3 dispersed = crystalCaustics(normal);
        float peak = max(max(dispersed.r, dispersed.g), dispersed.b);
        // Reserve contrast for the narrow refracted spectrum even on sunlit ivory.
        vec3 spectrum = pow(dispersed / max(0.001, peak), vec3(2.4));
        float redirected = 0.89 * smoothstep(0.026, 0.48, peak);
        outgoingLight = mix(outgoingLight, 0.21 * outgoingLight + 1.20 * spectrum, redirected)
          + portalProjection(normal);
      ` : spectralHighlights}
        #include <opaque_fragment>`);
    if (!receiver) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // The asset's existing flat normals keep the tint stable across each cut face.
        vec3 face = inverseTransformDirection(normal, viewMatrix);
        float side = smoothstep(-0.60, 0.60, dot(face, vec3(0.83, 0.24, 0.49)));
        float cap = smoothstep(0.04, 0.78, face.y);
        vec3 facet = mix(vec3(0.66, 0.91, 1.16), vec3(1.12, 0.69, 1.04), side);
        facet = mix(facet, vec3(0.90, 0.78, 1.13), cap * 0.74);
        diffuseColor.rgb *= mix(vec3(1.0), facet, uFacetTint * 0.57);
      `);
    }
    if (role === 'wall') {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_IRIDESCENCE
          vec3 p = vOpticsPosition;
          float layers = 0.5 + 0.5 * sin(2.3*p.y + 1.9*p.x + 3.4*p.z + 0.62*sin(3.2*p.y - 3.8*p.z));
          material.iridescenceThickness = mix(180.0, 420.0, layers);
        #endif
      `);
    }
  };
}

async function start() {
  const viewport = document.querySelector('#viewport');
  const status = document.querySelector('#status');
  const play = document.querySelector('#play');
  const slider = document.querySelector('#phase');
  const causticsButton = document.querySelector('#caustics');
  const warmButton = document.querySelector('#warm-lights');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.01;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  viewport.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .06, 70);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = .65;
  controls.maxDistance = 20;
  controls.maxPolarAngle = Math.PI * .52;
  controls.enableDamping = true;
  controls.dampingFactor = .095;
  const environment = skyReflection(renderer);
  scene.environment = environment.texture;
  const backdrops = new Map(Object.entries(lights).map(([key, preset]) => [key, studioBackdrop(...preset.backdrop)]));

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: .3, far: 21 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .026;
  sun.shadow.bias = -.0001;
  sun.shadow.radius = 2;
  const fill = new THREE.HemisphereLight(0xd2dfff, 0x9b92ab);
  const bounce = new THREE.DirectionalLight(0xe6e9ff, .55);
  bounce.position.set(-4, 3, 6);
  const warm = new THREE.PointLight(0xffb877, 0, 5, 2);
  warm.position.set(0, 2.56, -.41);
  const traceryLamp = new THREE.PointLight(0xffd8ae, 0, 1.65, 2);
  traceryLamp.position.copy(uniforms.uWindowLampPosition.value);
  const crystalLamps = [-1, 1].map(side => {
    const lamp = new THREE.PointLight(0xffe0c4, 0, 1.48, 2);
    lamp.position.set(side * 2.17, 3.37, -.98);
    return lamp;
  });
  scene.add(sun, sun.target, fill, bounce, warm, traceryLamp, ...crystalLamps);
  const nightSources = crystalLamps.map(({ position }) => ({ position, range: 1.32, strength: 1.65 }));

  const { scene: asset } = await new GLTFLoader().loadAsync(portalUrl);
  scene.add(asset);
  const wall = createOpal();
  const crystals = new Map();
  const gems = [];
  const receivers = [];
  const panes = new Map();
  const finishes = new Map();
  let lantern, meshCount = 0;
  asset.traverse(obj => {
    if (!obj.isMesh) return;
    meshCount++;
    const source = obj.material;
    const name = source.name;
    const crystal = name.startsWith('MAT_FACETED_CRYSTAL');
    const stained = name.startsWith('MAT_STAINED_CRYSTAL_GLASS');
    obj.castShadow = !crystal && !stained;
    obj.receiveShadow = true;
    if (name === 'MAT_OPAL_CRYSTAL_WALL') {
      obj.material = wall;
      receivers.push(obj);
    } else if (crystal) {
      const index = Number(name.at(-1)) - 1;
      const material = createCutCrystal(obj, index);
      if (obj.geometry.boundingBox.max.y - obj.geometry.boundingBox.min.y > .36) {
        gems.push(obj);
        // The direct shadow leaves room for the light returned by the refracted paths.
        obj.castShadow = true;
        obj.receiveShadow = false;
      }
      material.envMap = environment.texture;
      installOptics(material, 'crystal');
      crystals.set(material, index);
      obj.material = material;
    } else if (stained) {
      const index = Number(name.at(-1)) - 1;
      if (!panes.has(index)) panes.set(index, createWindowGlass(index));
      obj.material = panes.get(index);
    } else if (name === 'MAT_LANTERN_CORE') {
      lantern ??= source.clone();
      obj.material = lantern;
    } else {
      if (name !== 'MAT_CHAMPAGNE_GOLD') receivers.push(obj);
      if (!finishes.has(name)) {
        const material = source.clone();
        if (name === 'MAT_CHAMPAGNE_GOLD') {
          material.color.setHex(0xcaad8a);
          material.metalness = .80;
          material.roughness = .26;
        } else {
          material.color.setHex(name === 'MAT_PROJECTION_STONE' ? 0x9f9eae : 0xe5e4f1);
          material.roughness = name === 'MAT_PROJECTION_STONE' ? .39 : .27;
          material.clearcoat = .44;
          material.clearcoatRoughness = .20;
          installOptics(material, 'receiver');
        }
        finishes.set(name, material);
      }
      obj.material = finishes.get(name);
    }
  });
  installOptics(wall, 'wall');
  asset.updateMatrixWorld(true);
  const caustics = createCrystalCaustics(gems, receivers);
  Object.assign(uniforms, caustics.uniforms);
  const height = new THREE.Box3().setFromObject(asset).getSize(new THREE.Vector3()).y;
  if (height < 4.9 || height > 5.2 || panes.size !== 8 || crystals.size < 3 || !lantern ||
      [...panes.values(), ...crystals.keys()].some(material => !material.isMeshPhysicalMaterial || material.transmission <= .5)) {
    throw new Error('拱门尺寸或 GLB 透射材质不完整');
  }

  let time = Number(slider.value);
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let wallMode, lightMode, crystalMode;
  let causticsEnabled = true;
  let warmEnabled = true;
  let redraw = true;
  let mode;
  const tintA = new THREE.Color(0x9cc5ff);
  const tintB = new THREE.Color(0xffb7e0);
  const tintC = new THREE.Color(0xc9b4ff);
  function select(kind, key) {
    redraw = true;
    for (const button of document.querySelectorAll(`button[data-${kind}]`)) {
      button.setAttribute('aria-pressed', String(button.dataset[kind] === key));
    }
  }
  function setWall(key) {
    wallMode = key;
    setWallFinish(wall, key);
    select('wall', key);
  }
  function setCrystal(key) {
    crystalMode = key;
    for (const [material, index] of crystals) setCrystalFinish(material, index, key);
    uniforms.uFacetTint.value = key === 'rainbow' ? 1 : 0;
    select('crystal', key);
  }
  function setLight(key) {
    lightMode = key;
    mode = lights[key];
    scene.background = backdrops.get(key);
    scene.environmentIntensity = mode.environment;
    for (const material of crystals.keys()) material.envMapIntensity = mode.crystalLight;
    sun.color.setHex(mode.color);
    sun.intensity = mode.sun;
    fill.intensity = mode.ambient;
    bounce.intensity = mode.fill;
    select('light', key);
  }
  function setView(key) {
    const [eye, target] = viewpoints[key];
    camera.position.fromArray(eye);
    controls.target.fromArray(target);
    controls.update();
    select('view', key);
  }
  function setPlaying(value) {
    playing = value;
    redraw = true;
    play.textContent = playing ? '暂停' : '播放';
    play.setAttribute('aria-pressed', String(playing));
  }
  function renderFrame() {
    const wave = Math.PI * 2 * time;
    uniforms.uOpticsSun.value.set(-.31 + .20 * Math.sin(wave), .80 + .045 * Math.cos(wave), -.48).normalize();
    sun.position.copy(uniforms.uOpticsSun.value).multiplyScalar(10);
    scene.environmentRotation.y = .13 + .24 * Math.sin(wave);
    for (const material of crystals.keys()) material.envMapRotation.y = scene.environmentRotation.y;
    const tint = .5 + .5 * Math.sin(wave + .5);
    uniforms.uOpticsTint.value.copy(tintA).lerp(tintC, tint).lerp(tintB, tint * tint * .52);
    const flicker = 1 + .035 * Math.sin(wave*3 + .25) + .016 * Math.sin(wave*7 + .70);
    const nighttime = lightMode === 'night';
    const warmLevel = warmEnabled ? flicker : 0;
    const fixtureLevel = nighttime ? warmLevel : 0;
    warm.intensity = mode.warm * 14 * warmLevel;
    lantern.emissiveIntensity = mode.warm * .52 * warmLevel;
    traceryLamp.intensity = .72 * fixtureLevel;
    for (const lamp of crystalLamps) lamp.intensity = .89 * fixtureLevel;
    uniforms.uWindowLampActive.value = nighttime;
    uniforms.uOpticsProjection.value = mode.glass * (nighttime ? fixtureLevel : 1);
    uniforms.uCausticBrightness.value = causticsEnabled ? mode.caustics * (nighttime ? fixtureLevel : 1) : 0;
    if (uniforms.uCausticBrightness.value > 0) {
      caustics.update(uniforms.uOpticsSun.value, crystalMode, nighttime ? nightSources : null);
    }
    renderer.render(scene, camera);
  }
  function resize() {
    renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
    camera.aspect = viewport.clientWidth / viewport.clientHeight;
    // Maintain vertical framing in a narrow viewport without clipping the piers.
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    redraw = true;
  }

  for (const [kind, change] of [['wall', setWall], ['light', setLight], ['crystal', setCrystal], ['view', setView]]) {
    for (const button of document.querySelectorAll(`button[data-${kind}]`)) {
      button.addEventListener('click', () => change(button.dataset[kind]));
    }
  }
  play.addEventListener('click', () => setPlaying(!playing));
  causticsButton.addEventListener('click', () => {
    causticsEnabled = !causticsEnabled;
    redraw = true;
    causticsButton.setAttribute('aria-pressed', String(causticsEnabled));
  });
  warmButton.addEventListener('click', () => {
    warmEnabled = !warmEnabled;
    redraw = true;
    warmButton.setAttribute('aria-pressed', String(warmEnabled));
  });
  slider.addEventListener('input', () => {
    setPlaying(false);
    time = Number(slider.value);
  });
  setWall('opal');
  setCrystal('rainbow');
  setLight('sun');
  setView('angle');
  setPlaying(playing);
  new ResizeObserver(resize).observe(viewport);
  resize();
  renderFrame();
  status.hidden = true;
  let previous = performance.now();
  renderer.setAnimationLoop(now => {
    const delta = Math.min(.35, Math.max(0, (now - previous) * .001));
    previous = now;
    if (playing) {
      time = (time + delta / 96) % 1;
      slider.value = String(time);
    }
    const moved = controls.update();
    if (!playing && !moved && !redraw) return;
    renderFrame();
    redraw = false;
  });

  return {
    setToneMapping: name => {
      renderer.toneMapping = name === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
      redraw = true;
    },
    inspect: () => ({
      height, meshCount, paneMaterials: panes.size, wallMode, lightMode, crystalMode, playing, time,
      wallTransmission: wall.transmission, wallTransparent: wall.transparent, wallRoughness: wall.roughness,
      crystalTransmissions: [...new Set(Array.from(crystals.keys(), material => material.transmission))],
      crystalColors: [...new Set(Array.from(crystals.keys(), material => material.color.getHexString()))],
      glassNames: [...new Set(Array.from(panes.values(), material => material.name))],
      alphaBlendedOptics: [...panes.values(), ...crystals.keys()].some(material => material.transparent || material.opacity !== 1),
      outputColorSpace: renderer.outputColorSpace, toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure, environment: scene.environment.mapping,
      crystalCaustics: uniforms.uCausticBrightness.value > 0 ? caustics.inspect() : [],
      causticSource: uniforms.uCausticBrightness.value > 0 ? (lightMode === 'night' ? 'warm-lamps' : 'sun') : 'none',
      sun: sun.position.toArray(), rimColor: uniforms.uOpticsTint.value.toArray(),
      warm: warm.intensity, projection: uniforms.uOpticsProjection.value,
      triangles: renderer.info.render.triangles, glError: renderer.getContext().getError(),
    }),
  };
}

window.portalOptics = start().catch(error => {
  document.querySelector('#status').textContent = '水晶拱门加载失败。请用支持 WebGL 的浏览器打开。';
  console.error(error);
  throw error;
});
