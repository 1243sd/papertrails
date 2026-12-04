import * as THREE from 'three';

const sparkCounts = { low: 96, med: 150, high: 224 };
const spiral = /* glsl */`
  const float TAU = 6.2831853;
  vec3 spiralPoint(float lift, float angle) {
    float radius = mix(.655, .135, lift);
    radius += .018 * sin(angle * 2.0 + lift * 10.0);
    return vec3(cos(angle) * radius, .33 + 1.19 * lift, sin(angle) * radius);
  }
  float orbitAngle(float lift, float time) {
    return lift * TAU * 2.64 - time * .66 + .6;
  }
`;

export function createWinterTreeLight(tree, owned) {
  const clock = { value: 0 };
  const strength = { value: 0 };
  const viewportHeight = { value: 720 };
  const uniforms = { clock, strength };
  const ribbonGeometry = new THREE.BufferGeometry();
  const sections = 152;
  const path = [], indices = [];
  for (let strand = 0; strand < 2; strand++) {
    for (let i = 0; i <= sections; i++) {
      const lift = i / sections, j = path.length / 3;
      path.push(lift, -1, strand, lift, 1, strand);
      if (i < sections) indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  ribbonGeometry.setAttribute('position', new THREE.Float32BufferAttribute(path, 3));
  ribbonGeometry.setIndex(indices);
  const ribbonMaterial = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */`
      uniform float clock;
      varying float across, progress, strand;
      ${spiral}
      void main() {
        progress = position.x;
        across = position.y;
        strand = position.z;
        float angle = orbitAngle(progress, clock) + strand * (1.35 + .22 * sin(progress * 7.0) + .17 * clock);
        vec3 spacing = vec3(cos(angle), 0.0, sin(angle)) * (.065 - .039 * progress) * strand;
        vec4 center = modelViewMatrix * vec4(spiralPoint(progress, angle) + spacing, 1.0);
        vec4 ahead = modelViewMatrix * vec4(spiralPoint(progress + .002, angle + .0332) + spacing, 1.0);
        vec2 tangent = ahead.xy - center.xy;
        vec2 side = normalize(vec2(-tangent.y, tangent.x) + vec2(.00001, 0.0));
        float width = mix(.026, .015, progress) * mix(1.05, .79, strand) * length(modelViewMatrix[0].xyz);
        center.xy += side * across * width;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: /* glsl */`
      uniform float clock, strength;
      varying float across, progress, strand;
      void main() {
        float rim = abs(across);
        float core = exp(-rim * rim * 37.0);
        float halo = exp(-rim * rim * 6.2) * .45;
        float travel = .5 + .5 * cos(6.2831853 * (mix(3.15, 4.3, strand) * progress - mix(.34, .28, strand) * clock + .35 * strand));
        float flicker = .82 + .18 * sin(progress * 33.0 + clock * 1.7);
        float ends = smoothstep(0.0, .088, progress) * (1.0 - smoothstep(.91, 1.0, progress));
        float alpha = strength * ends * (.20 + .80 * pow(travel, 2.55)) * flicker * mix(1.0, .66, strand);
        vec3 hue = mix(vec3(.98, .23, .035), vec3(1.0, .81 + .10 * strand, .39 + .23 * strand), core);
        gl_FragColor = vec4(hue, alpha * (.70 * core + halo));
        #include <colorspace_fragment>
      }`,
  });
  const ribbon = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  ribbon.name = 'winter-tree-gold-stream';
  ribbon.frustumCulled = false;
  tree.add(ribbon);

  const star = tree.getObjectByName('christmas-star');
  const flareGeometry = new THREE.PlaneGeometry(.93, .93);
  const flareMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */`
      varying vec2 uvPoint;
      void main() {
        uvPoint = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float clock, strength;
      varying vec2 uvPoint;
      void main() {
        vec2 p = uvPoint;
        float angle = .14 + .1 * sin(clock * .57);
        vec2 axes = abs(mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p);
        float radius = length(p);
        float pulse = pow(.5 + .5 * sin(clock * 1.49 + .65), 4.6);
        float reach = .62 + .36 * pulse;
        float rayX = exp(-axes.y * 23.0) * (1.0 - smoothstep(.22, reach, axes.x));
        float rayY = exp(-axes.x * 23.0) * (1.0 - smoothstep(.22, reach, axes.y));
        float glint = (rayX + .88 * rayY) * (.13 + .53 * pulse);
        float halo = exp(-radius * radius * 7.5) * (.18 + .17 * pulse);
        float alpha = (glint + halo) * (1.0 - smoothstep(.78, 1.0, radius)) * strength;
        vec3 hue = mix(vec3(1.0, .49, .13), vec3(1.0, .92, .64), clamp(glint * 2.0, 0.0, 1.0));
        gl_FragColor = vec4(hue, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const flare = new THREE.Mesh(flareGeometry, flareMaterial);
  flare.name = 'winter-tree-star-flare';
  flare.position.copy(star.position);
  flare.position.z += .13;
  tree.add(flare);

  const sparkGeometry = new THREE.BufferGeometry();
  const seeds = [];
  for (let i = 0; i < sparkCounts.high; i++) {
    const offset = (i * .6180339) % 1;
    const variation = (i * .4142136 + .19) % 1;
    seeds.push(offset, variation, i % 4 === 1 ? 2 : i % 11 === 0 ? 1 : 0);
  }
  sparkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
  const sparkMaterial = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, viewportHeight },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */`
      uniform float clock, strength, viewportHeight;
      varying float glow, accent, tint;
      ${spiral}
      void main() {
        tint = position.y;
        bool ember = position.z > 1.5;
        accent = ember ? 0.0 : position.z;
        float lift = fract(position.x + clock * mix(.055, .115, tint));
        float angle = orbitAngle(lift, clock) + (tint - .5) * 1.45 + .18 * sin(lift * 17.0 + position.x * 29.0);
        vec3 point = spiralPoint(lift, angle);
        point.xz += vec2(cos(angle), sin(angle)) * (.018 + .12 * tint * tint);
        point.y += .038 * sin(clock * 1.9 + position.x * 53.0);
        if (ember) {
          lift = fract(position.x + clock * mix(.13, .24, tint));
          angle = position.x * TAU * 7.0 + clock * (.18 + .13 * tint) + .20 * sin(lift * 7.0);
          float radius = mix(.29, .72, sqrt(tint)) + .06 * lift;
          point = vec3(cos(angle) * radius, .055 + lift * (.30 + .29 * tint), sin(angle) * radius);
        }
        vec4 view = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * view;
        float worldSize = (.020 + .024 * tint + .022 * accent) * length(modelViewMatrix[0].xyz) * (ember ? .80 : 1.0);
        gl_PointSize = clamp(worldSize * viewportHeight * projectionMatrix[1][1] / (-2.0 * view.z), 1.4, 13.0);
        float sparkle = .5 + .5 * sin(clock * mix(1.6, 5.0, tint) + position.x * 153.0);
        float lifetime = smoothstep(.0, .09, lift) * (1.0 - smoothstep(.88, 1.0, lift));
        glow = strength * lifetime * mix(.26, .94, pow(sparkle, 3.1)) * (ember ? .78 : 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying float glow, accent, tint;
      void main() {
        vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
        float r = length(p);
        float core = 1.0 - smoothstep(.035, .36, r);
        float halo = (1.0 - smoothstep(.15, .97, r)) * .39;
        float rays = exp(-min(p.x, p.y) * 22.0) * (1.0 - smoothstep(.1, .94, max(p.x, p.y)));
        vec3 hue = mix(vec3(1.0, .38, .08), vec3(1.0, .88, .51), .12 + .88 * max(core, tint * .67));
        gl_FragColor = vec4(hue, glow * clamp(core + halo + accent * rays * .55, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  sparks.name = 'winter-tree-gold-sparks';
  sparks.frustumCulled = false;
  const viewport = new THREE.Vector4();
  sparks.onBeforeRender = renderer => {
    viewportHeight.value = renderer.getCurrentViewport(viewport).w;
  };
  tree.add(sparks);
  for (const resource of [ribbonGeometry, ribbonMaterial, flareGeometry, flareMaterial, sparkGeometry, sparkMaterial]) owned.add(resource);

  return {
    update(time, light) {
      clock.value = time;
      strength.value = light;
      ribbon.visible = sparks.visible = flare.visible = light > 0;
    },
    setQuality(quality) {
      sparkGeometry.setDrawRange(0, sparkCounts[quality] ?? sparkCounts.med);
    },
  };
}
