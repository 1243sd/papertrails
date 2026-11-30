import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { addSummerMountains } from './mountains.js';
import { addMountainMist, cloudNoise } from './mist.js';

const morningDirection = new THREE.Vector3(-.89, .34, .31).normalize();

const skyMaterial = () => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    zenith: { value: new THREE.Color('#7185b6') },
    horizon: { value: new THREE.Color('#b8b6d3') },
    light: { value: new THREE.Color('#ffc18c') },
    cloudShade: { value: new THREE.Color('#82708c') },
    cloudLight: { value: new THREE.Color('#ffc18e') },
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
    ${cloudNoise}
    void main() {
      vec3 d = normalize(direction);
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
      gl_FragColor = vec4(mix(sky, litCloud, clouds * band * 0.88), 1.0);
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

export function addSummerEnvironment(scene, quality) {
  scene.background = new THREE.Color('#c2bdc4');
  scene.fog = new THREE.Fog('#b3bac7', 48, 205);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(405, 32, 16), skyMaterial());
  sky.frustumCulled = false;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight('#c1d7f4', '#a38b86', 1.48));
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
  const updateMountainMist = addMountainMist(scene);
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
  return { lake, sun, updateAir(time) { updateSummitGlow(time); updateMountainMist(time); } };
}
