export const moonDirection = [-.395, .235, -.888];

export const nightSky = `
  uniform float skyTime;

  float stars(vec2 uv, float density, float cutoff, float size, bool flares) {
    vec2 grid = uv * density;
    vec2 cell = floor(grid);
    float seed = cloudHash(cell);
    vec2 center = .18 + .64 * vec2(cloudHash(cell + 13.7), cloudHash(cell - 28.1));
    vec2 delta = fract(grid) - center;
    float radius = size * mix(.5, 1.45, cloudHash(cell + 113.2));
    float aa = min(.18, .48 * max(fwidth(grid.x), fwidth(grid.y)));
    float point = 1. - smoothstep(max(0., radius - aa), radius + aa, length(delta));
    float twinkle = pow(.5 + .5 * sin(skyTime * (.85 + seed * 1.8) + seed * 275.), 3.);
    if (!flares) return step(cutoff, seed) * point * (.4 + .6 * twinkle);
    vec2 streak = abs(vec2(delta.x + .25 * delta.y, delta.y - .25 * delta.x));
    float arms = exp(-streak.x * 10. - streak.y * 79.)
      + exp(-streak.y * 9. - streak.x * 72.);
    return step(cutoff, seed) * (point * (.20 + .87 * twinkle) + arms * (1.35 * twinkle));
  }

  vec3 summerNight(vec3 d) {
    vec3 sky = mix(vec3(.028, .048, .106), vec3(.006, .010, .036), smoothstep(-.04, .48, d.y));
    vec2 uv = vec2(atan(d.x, -d.z), asin(d.y));
    float scatter = smoothstep(.015, .14, d.y);
    float grains = stars(uv, 123., .81, .076, false) * .22;
    float bright = stars(uv + vec2(.71, .29), 25., .87, .034, true);
    float fine = stars(uv + vec2(.51, .23), 183., .865, .064, false) * .12;
    sky += scatter * (vec3(.48, .65, 1.) * (grains + fine) + vec3(.88, .94, 1.) * bright);

    vec3 moon = normalize(vec3(${moonDirection.join(', ')}));
    vec3 right = normalize(cross(moon, vec3(0., 1., 0.)));
    vec3 up = cross(right, moon);
    vec2 p = vec2(dot(d, right), dot(d, up)) / .028;
    float radius = length(p);
    float visible = step(.0, dot(d, moon));
    sky += visible * vec3(.047, .072, .15) * exp(-1.5 * radius);
    if (visible > .5 && radius < 1.03) {
      float disk = 1. - smoothstep(.977, 1.022, radius);
      float crescent = smoothstep(.84, .882, length(p + vec2(.48, .17)));
      float textureLight = .77 + .37 * cloudFbm(p * 8. + 2.1) - .31 * cloudNoise(p * 2.8 + vec2(2.3, 4.1));
      sky = mix(sky, vec3(.96, 1.02, 1.22) * textureLight, disk * crescent);
    }

    float phase = mod(skyTime, 12.);
    if (phase > 2.4 && phase < 3.9) {
      float progress = (phase - 2.4) / 1.5;
      vec2 travel = normalize(vec2(-1., -.36));
      vec2 head = vec2(.62, .27) + progress * vec2(-.33, -.12);
      vec2 offset = uv - head;
      float tail = dot(offset, -travel);
      float width = abs(dot(offset, vec2(-travel.y, travel.x)));
      float streak = exp(-width * width / .000008) * smoothstep(-.008, .006, tail)
        * exp(-23. * max(0., tail)) * (1. - smoothstep(.08, .15, tail));
      float core = exp(-dot(offset, offset) / .000023);
      float flare = smoothstep(0., .18, progress) * (1. - smoothstep(.78, 1., progress));
      sky += vec3(.59, .78, 1.42) * flare * (.62 * streak + 1.6 * core);
    }
    return sky;
  }
`;
