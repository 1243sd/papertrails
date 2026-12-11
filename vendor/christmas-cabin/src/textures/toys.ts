/**
 * 软装与茶几摆件的 Canvas 贴图：拐杖糖条纹、旋转木马顶棚与木马、胡桃夹子与小丑的脸、惊吓盒彩绘。
 * 统一暗调复古配色：深红 #8c141b / 墨绿 #1d4a2e / 暗金 #c9a050 / 象牙白 #efe6d4。
 */
import * as THREE from 'three';
import { Rng } from '../utils/random';
import { alphaBleedTexture, makeCanvas, memo, toTexture } from './procedural';

export function candyStripeTexture(): THREE.Texture {
  return memo('candy-stripe', () => {
    const S = 128;
    const { c, ctx } = makeCanvas(S, S);
    ctx.fillStyle = '#efe6d8';
    ctx.fillRect(0, 0, S, S);
    // 对角条纹（可平铺）：u 沿管子长度，v 绕管一圈
    const stripe = (offset: number, width: number, color: string) => {
      ctx.fillStyle = color;
      for (let k = -2; k <= 2; k++) {
        const o = offset + k * S;
        ctx.beginPath();
        ctx.moveTo(o, 0);
        ctx.lineTo(o + width, 0);
        ctx.lineTo(o + width + S, S);
        ctx.lineTo(o + S, S);
        ctx.closePath();
        ctx.fill();
      }
    };
    stripe(0, 34, '#a8141c');
    stripe(52, 6, '#a8141c');
    stripe(64, 4, '#2a6a3a');
    const t = toTexture(c, { aniso: true });
    return t;
  });
}

/** 旋转木马圆锥顶棚：红 / 象牙白交替竖条 + 下沿金边 */
export function canopyTexture(): THREE.Texture {
  return memo('canopy', () => {
    const W = 512;
    const H = 128;
    const { c, ctx } = makeCanvas(W, H);
    const n = 12;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 ? '#efe6d4' : '#8c141b';
      ctx.fillRect((i / n) * W, 0, W / n + 1, H);
    }
    ctx.fillStyle = '#c9a050';
    ctx.fillRect(0, H - 10, W, 10); // 圆锥 UV 的 v=1 在顶点，金边画在画布底部 = 顶棚下沿
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = '#d8b264';
      ctx.fillRect((i / n) * W - 1, 0, 2, H);
    }
    return toTexture(c, { aniso: true });
  });
}

/** 顶棚下沿的扇形垂边（带透明） */
export function valanceTexture(): THREE.Texture {
  return memo('valance', () => {
    const W = 512;
    const H = 64;
    const { ctx } = makeCanvas(W, H);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (W / n);
      ctx.fillStyle = i % 2 ? '#efe6d4' : '#8c141b';
      ctx.beginPath();
      ctx.moveTo(x - W / n / 2, 0);
      ctx.lineTo(x + W / n / 2, 0);
      ctx.lineTo(x + W / n / 2, H * 0.4);
      ctx.arc(x, H * 0.4, W / n / 2, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c9a050';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    return alphaBleedTexture(ctx, W, H, [140, 20, 27]);
  });
}

/**
 * 胡桃夹子的脸（车削头部的 UV：u 绕一圈、脸正中 u = 0.5；v 自下巴 0 到额头 1）。
 * 彩绘木偶风格：大眼睛（眼白 + 蓝虹膜 + 高光 + 上眼线）、上挑的粗眉、红脸蛋。鼻子、胡子是立体件。
 */
export function nutcrackerFaceTexture(): THREE.Texture {
  return memo('nut-face2', () => {
    const W = 512;
    const H = 256;
    const { c, ctx } = makeCanvas(W, H);
    const skin = ctx.createLinearGradient(0, 0, W, 0);
    skin.addColorStop(0, '#d8a982');
    skin.addColorStop(0.5, '#f1cba4');
    skin.addColorStop(1, '#d8a982');
    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, W, H);
    const cx = W / 2;
    const yv = (v: number) => (1 - v) * H;
    for (const s of [-1, 1]) {
      const ex = cx + s * 30;
      const ey = yv(0.56);
      ctx.fillStyle = 'rgba(214,90,84,0.45)';
      ctx.beginPath();
      ctx.ellipse(cx + s * 46, yv(0.34), 16, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbf7f0';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c5590';
      ctx.beginPath();
      ctx.arc(ex + s * 1.5, ey + 1, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c0c10';
      ctx.beginPath();
      ctx.arc(ex + s * 1.5, ey + 1, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 2.5, ey - 2.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#18120e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 15, 12, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      // 粗眉：内低外高
      ctx.fillStyle = '#f4efe6';
      ctx.beginPath();
      ctx.moveTo(cx + s * 12, yv(0.68));
      ctx.quadraticCurveTo(cx + s * 30, yv(0.8), cx + s * 52, yv(0.78));
      ctx.lineTo(cx + s * 50, yv(0.72));
      ctx.quadraticCurveTo(cx + s * 30, yv(0.72), cx + s * 14, yv(0.64));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,110,100,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    return toTexture(c, { repeat: false, aniso: true });
  });
}

/** 惊吓盒里小丑的脸（贴在球体上，u=0.25 附近为正面，见 JackInBox 的旋转） */
export function jesterFaceTexture(): THREE.Texture {
  return memo('jester-face', () => {
    const W = 256;
    const H = 128;
    const { c, ctx } = makeCanvas(W, H);
    ctx.fillStyle = '#f4ddc4';
    ctx.fillRect(0, 0, W, H);
    const cx = W * 0.5;
    const cy = H * 0.52;
    for (const s of [-1, 1]) {
      // 弯弯的笑眼（粗一点，远处也看得出）+ 腮红 + 眼角的小菱形油彩
      ctx.strokeStyle = '#2a1a12';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx + s * 14, cy - 6, 7, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.fillStyle = 'rgba(225,80,95,0.7)';
      ctx.beginPath();
      ctx.arc(cx + s * 24, cy + 8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2f5aa0';
      ctx.beginPath();
      ctx.moveTo(cx + s * 14, cy - 22);
      ctx.lineTo(cx + s * 17, cy - 16);
      ctx.lineTo(cx + s * 14, cy - 10);
      ctx.lineTo(cx + s * 11, cy - 16);
      ctx.fill();
    }
    ctx.fillStyle = '#c8202a';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a1c22';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy + 6, 14, 0.25, Math.PI - 0.25);
    ctx.stroke();
    return toTexture(c, { repeat: false });
  });
}

/** 惊吓盒侧面彩绘：墨绿底 + 金框 + 星星 / 爱心 */
export function jackBoxPanelTexture(motif: 'star' | 'heart'): THREE.Texture {
  return memo(`jack-panel-${motif}`, () => {
    const S = 256;
    const { c, ctx } = makeCanvas(S, S);
    // 暖墨绿漆底：比盒身亮一档（面板在背光的那一侧也读得出图案）
    const bg = ctx.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.75);
    bg.addColorStop(0, '#3a7d55');
    bg.addColorStop(1, '#255a3c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    const rng = new Rng(3);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0, 0.04)})`;
      ctx.fillRect(rng.range(0, S), rng.range(0, S), 2, 2);
    }
    ctx.strokeStyle = '#c9a050';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, S - 28, S - 28);
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, S - 56, S - 56);
    ctx.fillStyle = motif === 'star' ? '#f0c870' : '#d0303a';
    ctx.beginPath();
    if (motif === 'star') {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const r = k % 2 ? 30 : 70;
        ctx.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r);
      }
    } else {
      const x = S / 2;
      const y = S / 2 - 50;
      const s = 120;
      ctx.moveTo(x, y + s * 0.3);
      ctx.bezierCurveTo(x, y, x - s * 0.5, y - s * 0.05, x - s * 0.5, y + s * 0.28);
      ctx.bezierCurveTo(x - s * 0.5, y + s * 0.55, x - s * 0.12, y + s * 0.72, x, y + s * 0.9);
      ctx.bezierCurveTo(x + s * 0.12, y + s * 0.72, x + s * 0.5, y + s * 0.55, x + s * 0.5, y + s * 0.28);
      ctx.bezierCurveTo(x + s * 0.5, y - s * 0.05, x, y, x, y + s * 0.3);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#efe6d4';
    ctx.lineWidth = 3;
    ctx.stroke();
    return toTexture(c, { repeat: false });
  });
}
