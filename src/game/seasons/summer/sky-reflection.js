import * as THREE from 'three';

// Linear HDR radiance for the preview. Small bright sky openings remain
// distinct in the sharp crystal reflection and blur naturally on opal.
function panorama(width, height, sample) {
  const pixels = new Float32Array(width * height * 4);
  let index = 0;
  for (let row = 0; row < height; row++) {
    const elevation = Math.PI * ((row + .5) / height - .5);
    const horizon = Math.cos(elevation);
    const y = Math.sin(elevation);
    for (let column = 0; column < width; column++) {
      const azimuth = 2 * Math.PI * ((column + .5) / width - .5);
      const [r, g, b] = sample(Math.cos(azimuth) * horizon, y, Math.sin(azimuth) * horizon);
      pixels[index++] = r;
      pixels[index++] = g;
      pixels[index++] = b;
      pixels[index++] = 1;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const highlights = [
  [[-.43, .19, .88], [21, 29, 38], 70],
  [[.91, .34, .24], [19, 15, 25], 75],
  [[-.95, .12, -.29], [10, 15, 22], 74],
  [[-.33, .37, -.87], [11, 8.2, 5.7], 58],
  [[.09, .92, -.38], [2.25, 2.8, 3.4], 17],
].map(([direction, color, power]) => [new THREE.Vector3(...direction).normalize(), color, power]);

export function skyReflection(renderer) {
  const radiance = panorama(512, 256, (x, y, z) => {
    const upper = Math.max(0, y);
    const horizon = Math.exp(-Math.pow((y - .03) / .25, 2));
    const rgb = [.14 + .28 * upper + .18 * horizon, .15 + .30 * upper + .17 * horizon,
      .185 + .42 * upper + .20 * horizon];
    for (const [{ x: dx, y: dy, z: dz }, color, power] of highlights) {
      const intensity = Math.pow(Math.max(0, x * dx + y * dy + z * dz), power);
      for (let channel = 0; channel < 3; channel++) rgb[channel] += intensity * color[channel];
    }
    return rgb;
  });
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(radiance);
  pmrem.dispose();
  radiance.dispose();
  return environment;
}

export function studioBackdrop(top, horizon, shade) {
  const zenith = new THREE.Color(top).toArray();
  const rim = new THREE.Color(horizon).toArray();
  const nadir = new THREE.Color(shade).toArray();
  return panorama(128, 64, (x, y, z) => {
    const band = Math.exp(-Math.pow((y + .08) / .22, 2)) * (.59 + .41 * Math.max(0, x * .55 - z * .83));
    const base = y > -.08 ? zenith : nadir;
    return base.map((component, i) => THREE.MathUtils.lerp(component, rim[i], band));
  });
}
