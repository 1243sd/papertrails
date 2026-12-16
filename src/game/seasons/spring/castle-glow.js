import * as THREE from 'three';

function addWindRibbons(stage, time) {
  const geometry = stage.own(new THREE.PlaneGeometry(1, 1, 54, 1));
  for (const pass of [0, 1, 2]) {
    const material = stage.own(new THREE.ShaderMaterial({
      uniforms: { time, pass: { value: pass } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `
        uniform float time, pass;
        varying vec2 stroke;
        void main() {
          stroke = uv;
          float a = time * .22 + pass * 2.0944 + uv.x * .96;
          float span = sin(uv.x * 3.14159);
          float radius = pass * .86 + sin(a * 2.) * .72;
          vec3 p = vec3((15.2 + radius) * cos(a),
            6.2 + pass * 2.25 + 1.6 * sin(a * 1.9) + position.y * .68 * span,
            (24. + radius) * sin(a));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform float pass;
        varying vec2 stroke;
        void main() {
          float edge = abs(stroke.y - .5) * 2.;
          float lengthFade = pow(sin(stroke.x * 3.14159), .91);
          vec3 peach = vec3(.99, .57, .77);
          vec3 lilac = vec3(.67, .58, 1.);
          vec3 mint = vec3(.5, .95, .88);
          vec3 tint = mix(mix(peach, lilac, stroke.x), mint, pass * .39);
          float opacity = .28 * (1. - edge) + .34 * exp(-19. * edge);
          gl_FragColor = vec4(tint, opacity * lengthFade);
          #include <colorspace_fragment>
        }`,
    }));
    const ribbon = new THREE.Mesh(geometry, material);
    ribbon.name = 'spring-wind-ribbon-' + pass;
    ribbon.frustumCulled = false;
    stage.scene.add(ribbon);
  }
}

export function createCastleGlow(stage, canopies, swing) {
  const count = 240;
  const seeds = [], positions = [], hues = [];
  const palette = ['#ffbadc', '#ffe6ae', '#bcece9', '#e6d0ff'].map(color => new THREE.Color(color));
  for (let i = 0; i < count; i++) {
    const phase = i * .61803399 % 1;
    const height = i * .75487766 % 1;
    const radius = i * .56984029 % 1;
    const crown = canopies[i % canopies.length];
    const anchor = i < 84 && crown ? crown : new THREE.Vector3(0, 6, 0);
    positions.push(...anchor.toArray());
    seeds.push(phase, height, radius, i < 84 ? 0 : i < 176 ? 1 : 2);
    hues.push(...palette[i % palette.length].toArray());
  }
  const geo = stage.own(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 4));
  geo.setAttribute('tint', new THREE.Float32BufferAttribute(hues, 3));
  const uniforms = { time: { value: 0 }, sweep: { value: 0 },
    perch: { value: swing?.floor ?? new THREE.Vector3() } };
  addWindRibbons(stage, uniforms.time);
  const material = stage.own(new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 seed;
      attribute vec3 tint;
      uniform float time, sweep;
      uniform vec3 perch;
      varying vec4 glow;
      void main() {
        float a = seed.x * 6.283185 + time * .37;
        float twinkle = .34 + .66 * pow(.5 + .5 * sin(time * 1.9 + seed.y * 49.), 2.);
        vec3 p;
        if (seed.w < .5) {
          float drift = fract(seed.y + time * .082);
          float radius = .5 + seed.z * 3.6;
          p = position + vec3(cos(a) * radius + drift * 2., .6 - drift * 5.8, sin(a) * radius);
          twinkle *= sin(drift * 3.14159);
        } else if (seed.w < 1.5) {
          float stream = seed.y > .5 ? 1. : -1.;
          a = stream * (seed.x * 2.9 + time * .19) + seed.y * .23;
          p = position + vec3(cos(a) * (12. + seed.z * 4.),
            sin(2.0*a) * 2.8 + seed.z * 3. + stream * 3.4, sin(a) * (23. + seed.z * 2.8));
          twinkle *= .77;
        } else {
          float trail = fract(seed.x + time * .86);
          float swingZ = sin(sweep - trail * .84) * .99;
          p = perch + vec3((seed.y - .5) * (1.1 + trail), .69 + trail * .62 + .19 * sin(seed.z * 5.),
            swingZ + .17 * sin(trail * 6. + seed.z * 7.));
          twinkle *= sin(trail * 3.14159);
        }
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((4. + 5. * seed.z) * (seed.w > 1.5 ? 1.05 : 1.) *
          (1. + 10. / max(4., -view.z)), 3., 22.);
        glow = vec4(tint, twinkle * (seed.w > 1.5 && sweep == 0. ? 0. : 1.));
      }`,
    fragmentShader: `
      varying vec4 glow;
      void main() {
        vec2 uv = abs(gl_PointCoord - .5) * 2.;
        float r = length(uv);
        float halo = pow(max(0., 1. - r), 2.);
        float cross = exp(-36. * min(uv.x, uv.y)) * pow(max(0., 1. - r), 1.8);
        gl_FragColor = vec4(glow.rgb, (halo * .63 + cross * .38) * glow.a);
        #include <colorspace_fragment>
      }`,
  }));
  const stars = new THREE.Points(geo, material);
  stars.name = 'spring-castle-glow';
  stars.frustumCulled = false;
  stage.scene.add(stars);
  return time => {
    uniforms.time.value = time;
    uniforms.sweep.value = swing?.trailPhase ?? 0;
  };
}
