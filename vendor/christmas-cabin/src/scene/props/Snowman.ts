/**
 * 左下角地板上的雪人摆件（位置见 config/layout.ts 的 FLOOR_CORNER.snowman）：树下礼物堆前面、马灯旁边那块空地板。
 * 模型：Sketchfab「Snowman」by sheana（CC BY 4.0，https://sketchfab.com/3d-models/snowman-40866883e11240cdada7bd1ee1528df7），
 * 红围巾、红手套、带冬青的黑礼帽，像壁炉架上的陶瓷 / 树脂圣诞摆件。7368 个三角形、三张 1K 贴图，
 * 几何由 scripts/import-polyhaven.mjs 打包（源文件在 assets-src/sketchfab/snowman/）。
 *
 * 点它：雪人蹦一下（落地时压扁再弹回）、脑袋左右摇（顶点着色器里只转脖子以上那部分，整只雪人是一个网格），
 * 身边飘起一小撮金色星光；配一声软绵绵的“噗”和一串铃铛。
 */
import * as THREE from 'three';
import { animator, ease } from '../../app/Animator';
import { audio } from '../../audio/AudioEngine';
import { FLOOR_CORNER, RUG } from '../../config/layout';
import { particles } from '../../effects/Particles';
import { hitbox, type Interactive } from '../../interaction/Interaction';
import snowmanData from '../../models/data/snowman';
import { buildModel } from '../../models/polyhaven';
import { addGlow, createGlowUniforms } from '../helpers';
import { markDynamic } from '../mergeStatic';
import { contactShadow } from './HearthCorner';

/** 地毯面的高度（Rug.ts：12 mm 厚的板） */
const RUG_TOP = 0.012;
/** 模型原始尺寸（导入后，单位米）：高约 1.0 m，身体最宽处半径约 0.29 m；脖子在 0.5 m 处 */
const MODEL_H = 1.0;
const MODEL_R = 0.29;
const NECK_Y = 0.5;
/** 摆在地上的高度（含礼帽）约 40 cm */
const HEIGHT = 0.4;

export class Snowman {
  readonly group = new THREE.Group();
  readonly interactives: Interactive[] = [];
  private busy = false;

  constructor() {
    this.group.name = 'snowman';
    const P = FLOOR_CORNER.snowman;
    const onRug = Math.abs(P.x - RUG.x) < RUG.width / 2 && Math.abs(P.z - RUG.z) < RUG.depth / 2;
    const y0 = onRug ? RUG_TOP : 0;
    const s = (HEIGHT / MODEL_H) * P.scale;

    const root = new THREE.Group();
    root.position.set(P.x, y0, P.z);
    root.rotation.y = P.rotY;
    this.group.add(root);
    root.add(contactShadow(MODEL_R * s * 2.4, MODEL_R * s * 2.3, 0.6, 0.002));

    // 旁边马灯照在雪人身上的暖光（这个角落离树灯、炉火都远，不补这一层的话白色的雪人会显成一团暗灰）：
    // 光团在雪人朝马灯的那一侧，朝灯的半边更亮，背光面自然暗下去
    const L = FLOOR_CORNER.lantern;
    const lampLight = createGlowUniforms(new THREE.Vector3(P.x + (L.x - P.x) * 0.45, y0 + 0.2, P.z + (L.z - P.z) * 0.45 + 0.08), '#ffd6a8', new THREE.Vector3(0.42, 0.42, 0.42));
    lampLight.uGlowStrength.value = 0.28;

    // 摇头：脖子以上的顶点绕脖子转（yaw 左右摇、roll 歪头），脖子附近 4 cm 平滑过渡，不会断开
    const uHead = { value: new THREE.Vector2() };
    const model = buildModel(snowmanData, {
      materials: {
        snowman: {
          fallback: '#e4e2de',
          customize: (mat) => {
            mat.onBeforeCompile = (shader) => {
              shader.uniforms.uHead = uHead;
              const rot = `
                float hw = smoothstep(${(NECK_Y - 0.03).toFixed(3)}, ${(NECK_Y + 0.05).toFixed(3)}, position.y);
                float hy = uHead.x * hw, hr = uHead.y * hw;
                mat3 headRot = mat3(cos(hy), 0.0, -sin(hy), 0.0, 1.0, 0.0, sin(hy), 0.0, cos(hy))
                             * mat3(cos(hr), sin(hr), 0.0, -sin(hr), cos(hr), 0.0, 0.0, 0.0, 1.0);`;
              shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec2 uHead;')
                .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${rot}\n objectNormal = headRot * objectNormal;\n#ifdef USE_TANGENT\n objectTangent = headRot * objectTangent;\n#endif`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed = headRot * (transformed - vec3(0.0, ${NECK_Y.toFixed(3)}, 0.0)) + vec3(0.0, ${NECK_Y.toFixed(3)}, 0.0);`);
            };
            mat.customProgramCacheKey = () => 'snowman-head';
            mat.side = THREE.FrontSide;
            addGlow(mat, lampLight);
          },
        },
      },
    });
    model.scale.setScalar(s);
    model.traverse((o) => {
      // 阴影贴图只在启动时画一次：会蹦的东西不往地上投静态影子，地上用接触阴影
      o.castShadow = false;
      o.frustumCulled = true;
    });
    // 整只雪人（蹦的时候一起动）
    const body = new THREE.Group();
    body.add(model);
    root.add(body);
    markDynamic(root);

    // —— 点击 ——
    // 碰撞盒只包住下面的大雪球：脑袋和礼帽正好挡在后面两只礼物盲盒的点击中心前面，点那里要点到礼物
    const hbH = NECK_Y * s;
    const hb = hitbox(new THREE.CylinderGeometry(MODEL_R * s, MODEL_R * s, hbH, 10), 0, hbH / 2, 0);
    root.add(hb);
    const headTop = new THREE.Vector3();
    this.interactives.push({
      id: 'snowman',
      hitboxes: [hb],
      shots: ['overview'],
      hint: () => '雪人 · 打个招呼',
      onClick: () => {
        audio.play('plush');
        audio.play('bells');
        root.localToWorld(headTop.set(0, HEIGHT * P.scale + 0.04, 0));
        particles().burst(headTop, { count: 18, mix: [0.15, 0.85, 0], dir: new THREE.Vector3(0, 1, 0.3), spread: 0.8, speed: [0.25, 0.6], jitter: 0.06, size: 0.45 });
        if (this.busy) return;
        this.busy = true;
        const D = 1.9;
        animator.tween({
          duration: D,
          ease: ease.linear,
          onUpdate: (_k, t) => {
            const sec = t * D;
            // 蹦一下：0–0.42 s 在空中，落地压扁再弹两下
            const air = sec < 0.42 ? Math.sin((sec / 0.42) * Math.PI) : 0;
            const land = sec >= 0.42 ? Math.sin((sec - 0.42) * 16) * Math.exp(-(sec - 0.42) * 5) : -0.5 * Math.sin(Math.min(1, sec / 0.08) * Math.PI) * 0.3;
            body.position.y = 0.05 * air;
            body.scale.set(1 + 0.07 * land, 1 - 0.1 * land + 0.04 * air, 1 + 0.07 * land);
            // 摇头
            uHead.value.set(0.35 * Math.sin(sec * 7) * Math.exp(-sec * 1.4), 0.08 * Math.sin(sec * 7 + 1) * Math.exp(-sec * 1.4));
          },
          onComplete: () => {
            body.position.y = 0;
            body.scale.set(1, 1, 1);
            uHead.value.set(0, 0);
            this.busy = false;
          },
        });
      },
    });
  }
}
