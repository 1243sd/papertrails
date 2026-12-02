import * as THREE from 'three';

// The small optics preview and both castle scenes use the same material families.

export const walls = {
  pearl: { color: 0xeeeaf4, roughness: .34, transmission: .025, clearcoat: .26,
    clearcoatRoughness: .25, iridescence: .07, thickness: .14 },
  opal: { color: 0xe9e8f5, roughness: .22, transmission: .12, clearcoat: .8,
    clearcoatRoughness: .12, iridescence: .35, thickness: .20 },
  mist: { color: 0xd3c4ec, roughness: .12, transmission: .52, clearcoat: .95,
    clearcoatRoughness: .063, iridescence: .52, thickness: .36 },
};

const ice = { color: 0xbbdfff, roughness: .061, transmission: .90, dispersion: .10, iridescence: .28,
  attenuationColor: 0xb8d9f5 };
const rainbow = [
  { color: 0xa9ddf7, roughness: .073, transmission: .86, dispersion: .23, iridescence: .65, attenuationColor: 0xadd6f5 },
  { color: 0xd3b9f2, roughness: .086, transmission: .83, dispersion: .22, iridescence: .73, attenuationColor: 0xbba9ed },
  { color: 0xf0b9d7, roughness: .087, transmission: .82, dispersion: .19, iridescence: .66, attenuationColor: 0xe8b4d5 },
];

function tune(material, { color, attenuationColor, ...values }) {
  Object.assign(material, values);
  material.color.setHex(color);
  if (attenuationColor !== undefined) material.attenuationColor.setHex(attenuationColor);
  material.needsUpdate = true;
}

export function createOpal() {
  return new THREE.MeshPhysicalMaterial({ name: 'MAT_OPAL_PEARL', ...walls.opal, metalness: .02,
    ior: 1.46, attenuationColor: 0xc2d8ef, attenuationDistance: 1.9, iridescenceIOR: 1.3,
    iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 });
}

export function setWallFinish(material, preset) {
  tune(material, walls[preset]);
}

export function createCutCrystal(mesh, sourceIndex) {
  const { geometry } = mesh;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  const thickness = Math.min(.55, Math.max(.055, 1.22 * Math.max(size.x, size.z)));
  return new THREE.MeshPhysicalMaterial({
    name: sourceIndex === 0 ? 'MAT_CLEAR_CRYSTAL' : 'MAT_CLEAR_CRYSTAL_' + (sourceIndex + 1),
    ...rainbow[sourceIndex], ior: 1.5, thickness,
    clearcoat: 1, clearcoatRoughness: .043, attenuationDistance: 2,
    iridescenceIOR: 1.3, iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 600,
  });
}

export function setCrystalFinish(material, sourceIndex, preset) {
  tune(material, preset === 'ice' ? ice : rainbow[sourceIndex]);
}

const glass = [
  ['MAT_GLASS_ICE_BLUE', 0xa8dbfc],
  ['MAT_GLASS_LAVENDER', 0xbfa9ee],
  ['MAT_GLASS_ROSE_PINK', 0xefb6d9],
  ['MAT_GLASS_CHAMPAGNE', 0xf4d9ae],
];
const paneFamilies = [0, 1, 2, 3, 0, 1, 2, 0];
export const paneColors = paneFamilies.map(family => glass[family][1]);

export function createWindowGlass(sourceIndex) {
  const [name, color] = glass[paneFamilies[sourceIndex]];
  return new THREE.MeshPhysicalMaterial({ name, color, transmission: .76, ior: 1.5,
    roughness: .095, thickness: .15, clearcoat: 1, clearcoatRoughness: .085, iridescence: .45,
    iridescenceIOR: 1.3, iridescenceThicknessMinimum: 130, iridescenceThicknessMaximum: 420, dispersion: .17,
    attenuationColor: color, attenuationDistance: 1.2 });
}
