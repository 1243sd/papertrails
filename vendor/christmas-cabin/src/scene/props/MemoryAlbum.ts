import * as THREE from 'three';
import { LANG } from '../../app/i18n';
import { hitbox, type Interaction } from '../../interaction/Interaction';
import { DISPLAY, SHELF_ITEM_Z, shelfSurfaceY } from '../Bookshelf';

export function addMemoryAlbum(scene: THREE.Scene, interaction: Interaction, open: () => void): void {
  const group = new THREE.Group();
  group.position.set(DISPLAY.lower.frameX + 0.15, shelfSurfaceY(DISPLAY.lower.lv) + 0.105, SHELF_ITEM_Z + 0.11);
  group.rotation.y = -0.15;
  const card = document.createElement('canvas');
  card.width = 256;
  card.height = 256;
  const ctx = card.getContext('2d')!;
  ctx.fillStyle = '#532a25';
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d2a864';
  ctx.strokeRect(15, 15, 226, 226);
  ctx.fillStyle = '#f7dca6';
  ctx.font = 'bold 29px serif';
  ctx.textAlign = 'center';
  ctx.fillText(LANG === 'en' ? 'Winter' : '冬日', 128, 110);
  ctx.fillText(LANG === 'en' ? 'Memories' : '回忆', 128, 155);
  const texture = new THREE.CanvasTexture(card);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.21), new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }));
  cover.position.z = 0.014;
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.207, 0.022), new THREE.MeshStandardMaterial({ color: '#caa57f' }));
  const hit = hitbox(new THREE.BoxGeometry(0.19, 0.23, 0.08));
  group.add(pages, cover, hit);
  scene.add(group);
  interaction.register({ id: 'winter-memories', hitboxes: [hit], hint: () => LANG === 'en' ? 'Winter Memories' : '冬日回忆', shots: ['overview'], onClick: open });
}
