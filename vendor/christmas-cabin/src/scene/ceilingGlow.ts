/**
 * 天花板与墙面上半截的暖色反光（唯一来源）。
 * 真实房间里，炉火和圣诞树的光会先照亮天花板，再从天花板漫回墙的上半截；场景里的点光源都离地很低、衰减很快，
 * 照不到 3 米多高的天花板，结果画面最上方是一条死黑——16:10、4:3、竖屏这些比 16:9 更「高」的屏幕会把这一条完整露出来。
 * 这里用两个高斯光斑（只是材质里多算一项自发光，不是灯，不增加任何光源 / 阴影开销）补上这层反光：
 *   - fire：壁炉上方，跟着火力和炉火闪烁（Fire.update 驱动，闪烁幅度减半——漫反射比直射光柔和）
 *   - tree：圣诞树上方，跟着树灯颜色（ChristmasTree.update 驱动）
 * 挂在天花板木板、木梁、顶角线和墙纸上（Room.ts）。
 */
import * as THREE from 'three';
import { FIREPLACE, ROOM, TREE } from '../config/layout';
import { createGlowUniforms } from './helpers';

export const ceilingGlow = {
  fire: createGlowUniforms(new THREE.Vector3(FIREPLACE.x, ROOM.height - 0.15, ROOM.backZ + 1.3), '#ff9a55', new THREE.Vector3(3.0, 1.7, 2.8)),
  tree: createGlowUniforms(new THREE.Vector3(TREE.x, ROOM.height - 0.2, TREE.z + 0.7), '#ffc27a', new THREE.Vector3(2.3, 1.5, 2.3)),
};

/** 夜里（火力满、树灯亮）的强度；白天由 day.fire / day.tree 压低 */
export const CEILING_GLOW = { fire: 1.15, tree: 0.75 };
