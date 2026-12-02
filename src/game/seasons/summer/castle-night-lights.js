import * as THREE from 'three';

// Lighting positions use the detailed GLB's local coordinates.
const interior = [
  [0, 16.5, 3, 0xffc184, 225, 23],
  [0, 15.5, -12, 0xffbd87, 165, 20],
  [0, 29, 6, 0xf5a9d7, 330, 21],
  [0, 43, 3, 0x99cbff, 285, 19],
];

function softLightTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) * 2 / size - 1;
    const y = (Math.floor(i / size) + .5) * 2 / size - 1;
    const radius = Math.hypot(x, y);
    data.fill(255, i * 4, i * 4 + 3);
    data[i * 4 + 3] = Math.round(255 * Math.exp(-5.8 * radius * radius) * (1 - THREE.MathUtils.smoothstep(radius, .55, 1)));
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createCastleNightLights(model, anchors, scale) {
  const fixtures = new THREE.Group();
  fixtures.name = 'Castle interior night lights';
  fixtures.visible = false;
  model.add(fixtures);
  const lights = [];
  const texture = softLightTexture();
  const halos = [];
  function point(position, color, energy, range) {
    const light = new THREE.PointLight(color, 0, range * scale);
    light.position.copy(position);
    fixtures.add(light);
    lights.push({ light, intensity: energy * scale ** 2 });
  }
  function halo(position, width, height, color, opacity) {
    const material = new THREE.SpriteMaterial({ color, map: texture, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.set(width, height, 1);
    fixtures.add(sprite);
    halos.push({ material, opacity });
  }

  for (const anchor of anchors) {
    const position = model.worldToLocal(anchor.getWorldPosition(new THREE.Vector3()));
    const portal = anchor.userData.weddingLamp.includes('portal');
    point(position, portal ? 0xffab65 : 0xffb679, portal ? 135 : 82, portal ? 13 : 12);
    halo(position, 3.1, 3.6, 0xffae63, .42);
  }
  for (const [x, y, z, color, energy, range] of interior) {
    point(new THREE.Vector3(x, y, z), color, energy, range);
  }
  for (const side of [-1, 1]) {
    // Mount the entrance lights on the jambs. The sightline down the aisle stays clear.
    point(new THREE.Vector3(side * 5.6, 12.4, 20.6), 0xffab6a, 225, 15);
    for (const [bay, x] of [20.4, 26.2, 32.0, 37.8].entries()) {
      point(new THREE.Vector3(side * x, 8.7, 11.2), bay % 2 ? 0xffbe80 : 0xffa660, 160, 10.5);
    }
    point(new THREE.Vector3(side * 61.7, 6.4, 13.4), 0xffb671, 125, 13);
    point(new THREE.Vector3(side * 13.8, 23, 5.3), side < 0 ? 0xf5a2d6 : 0xc6afff, 290, 20);
    point(new THREE.Vector3(side * 26.4, 17.7, 3.3), 0xb5d9ff, 235, 17);
    point(new THREE.Vector3(side * 35, 13.8, 1.5), 0xdfbdff, 165, 13);
    point(new THREE.Vector3(side * 19.5, 12.5, -10.2), 0xffbb86, 175, 15);
    point(new THREE.Vector3(side * 31.5, 10.7, -9.7), 0xffb579, 148, 12);
  }
  return {
    setNight(night) { fixtures.visible = night; },
    update(pulse) {
      if (!fixtures.visible) return;
      for (const { light, intensity } of lights) light.intensity = intensity * pulse;
      for (const { material, opacity } of halos) material.opacity = opacity * pulse;
    },
  };
}
