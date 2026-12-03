import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { addSummerMountains, mountainRetreat } from './mountains.js';
import { addMountainMist, cloudNoise } from './mist.js';
import { moonDirection, nightSky } from './night-sky.js';
import { addMountainConifers } from './conifers.js';

const morningDirection = new THREE.Vector3(-.89, .34, .31).normalize();
const lunarDirection = new THREE.Vector3(...moonDirection).normalize();

const skyMaterial = () => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    zenith: { value: new THREE.Color('#7185b6') },
    horizon: { value: new THREE.Color('#b8b6d3') },
    light: { value: new THREE.Color('#ffc18c') },
    cloudShade: { value: new THREE.Color('#82708c') },
    cloudLight: { value: new THREE.Color('#ffc18e') },
    night: { value: false },
    skyTime: { value: 0 },
  },
  vertexShader: `
    varying vec3 direction;
    void main() {
      direction = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying vec3 direction;
    uniform vec3 zenith, horizon, light, cloudShade, cloudLight;
    uniform bool night;
    ${cloudNoise}
    ${nightSky}
    vec3 summerDay(vec3 d) {
      vec3 sky = mix(horizon, zenith, smoothstep(-0.04, 0.58, d.y));
      vec3 brightHorizon = normalize(vec3(-0.73, 0.12, -0.66));
      float glow = pow(max(dot(d, brightHorizon), 0.0), 9.0);
      float haze = 1.0 - smoothstep(0.02, 0.51, d.y);
      sky = mix(sky, light, glow * (0.22 + 0.69 * haze));
      vec2 domain = vec2(d.x * 8.8 + d.z * 4.1, d.y * 19.5) + vec2(11.3, 4.7);
      float pattern = cloudFbm(domain * 0.48 + vec2(13.2, -9.3));
      float billow = cloudFbm(domain + vec2(pattern * 1.34, pattern * 0.40));
      float detail = cloudFbm(domain * 2.49 + vec2(-16.0, 8.3));
      float shape = billow + pattern * 0.20 + (detail - 0.5) * 0.102;
      float clouds = smoothstep(0.48, 0.68, shape);
      float band = smoothstep(0.073, 0.20, d.y) * (1.0 - smoothstep(0.59, 0.82, d.y));
      float rim = smoothstep(-0.025, 0.16, billow - cloudFbm(domain + vec2(pattern * 1.34 + 0.22, pattern * 0.40 + 0.28)));
      float edge = (1.0 - smoothstep(0.51, 0.73, shape)) * 0.26;
      vec3 litCloud = mix(cloudShade, cloudLight, clamp(0.15 + rim * 0.69 + edge + glow * 0.17, 0.0, 1.0));
      return mix(sky, litCloud, clouds * band * 0.88);
    }
    void main() {
      vec3 d = normalize(direction);
      gl_FragColor = vec4(night ? summerNight(d) : summerDay(d), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

const reflectorShader = Reflector.ReflectorShader;
const waterShader = {
  uniforms: {
    ...reflectorShader.uniforms,
    sunDirection: { value: morningDirection },
    glintColor: { value: new THREE.Color('#ffce8c') },
  },
  vertexShader: reflectorShader.vertexShader
    .replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 lakePosition;')
    .replace('vUv = textureMatrix', 'lakePosition = (modelMatrix * vec4(position, 1.0)).xyz; vUv = textureMatrix'),
  fragmentShader: `
    uniform vec3 color;
    uniform vec3 sunDirection;
    uniform vec3 glintColor;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec3 lakePosition;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec2 uv = vUv.xy / vUv.w;
      float ripple = sin(lakePosition.z * 2.3 + sin(lakePosition.x * 0.22) * 1.2);
      vec3 reflection = texture2D(tDiffuse, uv + vec2(ripple * 0.0018, ripple * 0.001)).rgb;
      vec3 view = normalize(cameraPosition - lakePosition);
      float reflected = mix(0.36, 0.76, pow(1.0 - max(0.0, view.y), 2.0));
      vec3 waveNormal = normalize(vec3(ripple * 0.035, 1.0, sin(lakePosition.x * 0.42 + lakePosition.z * 1.33) * 0.055));
      float sheen = pow(max(dot(view, reflect(-sunDirection, waveNormal)), 0.0), 6.0);
      gl_FragColor = vec4(mix(color, reflection, reflected) + 0.0025 * ripple + glintColor * sheen * 0.18, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function addSummerEnvironment(scene, quality, { mountainOffset = mountainRetreat } = {}) {
  scene.background = new THREE.Color('#c2bdc4');
  scene.fog = new THREE.Fog('#b3bac7', 48, 205);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial());
  sky.name = 'summer-sky';
  sky.frustumCulled = false;
  scene.add(sky);
  const hemisphere = new THREE.HemisphereLight('#c1d7f4', '#a38b86', 1.48);
  scene.add(hemisphere);
  const bounce = new THREE.DirectionalLight('#cadfff', .32);
  bounce.position.set(18, 12, 15);
  const sun = new THREE.DirectionalLight('#ffd194', 3.35);
  sun.name = 'summer-morning-sun';
  sun.target.position.set(0, 0, -11);
  sun.position.copy(sun.target.position).addScaledVector(morningDirection, 91);
  sun.castShadow = true;
  const { shadow } = sun;
  const resolution = quality === 'low' ? 1024 : 2048;
  shadow.mapSize.set(resolution, resolution);
  shadow.camera.left = -63;
  shadow.camera.right = 62;
  shadow.camera.top = 34;
  shadow.camera.bottom = -25;
  shadow.camera.near = 4;
  shadow.camera.far = 177;
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -.00024;
  shadow.normalBias = .036;
  shadow.radius = quality === 'low' ? 1.45 : 2.35;
  shadow.intensity = .96;
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  scene.add(bounce, sun, sun.target);
  const updateSummitGlow = addSummerMountains(scene, morningDirection);
  const snowPines = addMountainConifers(scene);
  const moonlitRidges = { value: false };
  function shadeMountain(root) {
    const materials = new Set();
    root?.traverse(object => {
      if (object.material?.isMeshBasicMaterial) materials.add(object.material);
    });
    for (const material of materials) {
      material.customProgramCacheKey = () => 'summer-moonlit-ridges';
      material.onBeforeCompile = shader => {
        shader.uniforms.moonlitRidges = moonlitRidges;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 ridgePosition;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nridgePosition = (modelMatrix * vec4(transformed, 1.)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform bool moonlitRidges;\nvarying vec3 ridgePosition;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            if (moonlitRidges) {
              float relief = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
              vec3 rock = mix(vec3(.015,.028,.058), vec3(.13,.20,.34), sqrt(max(0.,relief)));
              float drift = 2.8 * sin(ridgePosition.x * .092 + ridgePosition.z * .24)
                + 1.25 * sin(ridgePosition.x * .31 - ridgePosition.z * .53);
              float snowline = smoothstep(31., 43., ridgePosition.y + drift);
              vec3 snow = mix(vec3(.40,.54,.72), vec3(.89,.96,1.), smoothstep(.08,.70,relief));
              diffuseColor.rgb = mix(rock, snow, snowline);
            }`);
      };
      material.needsUpdate = true;
    }
  }
  for (const name of ['summer-golden-peak','summer-blue-ridge','summer-green-foothill','summer-lakeside-hills']) {
    const ridge = scene.getObjectByName(name);
    ridge.position.z -= mountainOffset;
    shadeMountain(ridge);
  }
  const updateMountainMist = addMountainMist(scene);
  for (const layer of [...snowPines, scene.getObjectByName('summer-mountain-mist'), scene.getObjectByName('summer-sunrise-halo')]) {
    layer.position.z -= mountainOffset;
  }
  const lake = new Reflector(new THREE.PlaneGeometry(900, 900), {
    color: new THREE.Color('#51738b'),
    textureWidth: quality === 'low' ? 512 : 768,
    textureHeight: quality === 'low' ? 320 : 480,
    multisample: 0,
    shader: waterShader,
  });
  lake.name = 'summer-water';
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(0, -.8, -42);
  scene.add(lake);
  const direction = new THREE.Vector3(), previous = morningDirection.clone();
  let night = false;
  function setNight(value) {
    night = value;
    sky.material.uniforms.night.value = night;
    moonlitRidges.value = night;
    for (const grove of snowPines) {
      grove.material.userData.frost.value = night;
      grove.material.color.set(night ? '#b5caff' : '#ffffff');
    }
    scene.fog.color.set(night ? '#52648e' : '#b3bac7');
    scene.background.set(night ? '#101a35' : '#c2bdc4');
    hemisphere.intensity = night ? .36 : .94;
    bounce.intensity = night ? .15 : .32;
    sun.color.set(night ? '#afc5ff' : '#ffdbad');
    sun.intensity = night ? .34 : 2.38;
    lake.material.uniforms.color.value.set(night ? '#27374f' : '#51738b');
    lake.material.uniforms.glintColor.value.set(night ? '#9ab4ea' : '#ffce8c');
    const halo=scene.getObjectByName('summer-sunrise-halo');
    if(halo)halo.visible=!night;
    shadow.needsUpdate = true;
  }
  return {
    lake, sun, direction, setNight, shadeMountain,
    updateAir(time) {
      sky.material.uniforms.skyTime.value = time;
      updateSummitGlow(time);
      updateMountainMist(time, night);
      direction.copy(morningDirection).applyAxisAngle(THREE.Object3D.DEFAULT_UP, .15*Math.sin(time*.045));
      if (night) direction.copy(lunarDirection);
      lake.material.uniforms.sunDirection.value.copy(direction);
      if (direction.distanceToSquared(previous) > .000055) {
        previous.copy(direction);
        sun.position.copy(sun.target.position).addScaledVector(direction,91);
        shadow.needsUpdate = true;
      }
    },
  };
}
