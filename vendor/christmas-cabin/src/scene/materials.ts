/**
 * 共用材质库：同一种材质全场景只有一个实例（减少着色器程序与状态切换）。
 * 约定：用 worldUV() 生成的 UV 单位为米，贴图 repeat = 1 / 贴图代表的米数。
 */
import * as THREE from 'three';
import { PALETTE } from '../config/palette';
import { damaskTexture, woodTexture } from '../textures/procedural';

let lib: ReturnType<typeof build> | null = null;

function build() {
  const walnut = woodTexture('walnut');
  walnut.map.repeat.set(1 / 0.9, 1 / 0.9);
  walnut.roughness.repeat.copy(walnut.map.repeat);
  const surround = woodTexture('surround');
  surround.map.repeat.set(1 / 0.8, 1 / 0.8);
  surround.roughness.repeat.copy(surround.map.repeat);
  const wainscot = woodTexture('wainscot');
  wainscot.map.repeat.set(1 / 1.0, 1 / 1.0);
  wainscot.roughness.repeat.copy(wainscot.map.repeat);
  const damask = damaskTexture();
  damask.map.repeat.set(1 / 0.55, 1 / 0.55);
  damask.roughness.repeat.copy(damask.map.repeat);

  return {
    walnut: new THREE.MeshStandardMaterial({ map: walnut.map, roughnessMap: walnut.roughness, roughness: 0.9, metalness: 0 }),
    walnutGloss: new THREE.MeshStandardMaterial({ map: walnut.map, roughnessMap: walnut.roughness, roughness: 0.55, metalness: 0 }),
    surroundWood: new THREE.MeshStandardMaterial({ map: surround.map, roughnessMap: surround.roughness, roughness: 0.85 }),
    wainscot: new THREE.MeshStandardMaterial({ map: wainscot.map, roughnessMap: wainscot.roughness, roughness: 0.9 }),
    wallpaper: new THREE.MeshStandardMaterial({ map: damask.map, roughnessMap: damask.roughness, roughness: 1 }),
    paintedTrim: new THREE.MeshStandardMaterial({ color: '#2c2219', roughness: 0.75 }),
    brass: new THREE.MeshStandardMaterial({ color: PALETTE.brass, metalness: 1, roughness: 0.32 }),
    gold: new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.38 }),
    blackIron: new THREE.MeshStandardMaterial({ color: '#141210', metalness: 0.6, roughness: 0.55 }),
    velvet: new THREE.MeshPhysicalMaterial({
      color: PALETTE.velvet,
      roughness: 0.85,
      sheen: 1,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color(PALETTE.velvetSheen),
    }),
    velvetGreen: new THREE.MeshPhysicalMaterial({
      color: '#123020',
      roughness: 0.85,
      sheen: 1,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color('#6fd08a'),
    }),
    fur: new THREE.MeshPhysicalMaterial({
      color: '#e9e2d4',
      roughness: 1,
      sheen: 1,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#ffffff'),
    }),
    ivory: new THREE.MeshStandardMaterial({ color: PALETTE.ivory, roughness: 0.6 }),
    wax: new THREE.MeshStandardMaterial({ color: '#efe2c4', roughness: 0.55, emissive: '#ff9a40', emissiveIntensity: 0.06 }),
    slate: new THREE.MeshStandardMaterial({ color: '#1d1b1a', roughness: 0.55, metalness: 0.05 }),
  };
}

export function materials(): ReturnType<typeof build> {
  if (!lib) lib = build();
  return lib;
}
