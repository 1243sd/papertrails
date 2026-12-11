/** 圣诞老人的雪橇 + 四只奔跑的驯鹿（右侧领头的是红鼻子鲁道夫），外加一圈模糊光晕（着色器里做金色辉光） */
export function drawSleigh(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.scale(canvas.width / 2048, canvas.height / 512);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  /** 一只奔跑中的驯鹿（朝右）：身体、拱起的脖子、头和口鼻、耳朵、分叉鹿角、前腿前伸 / 后腿后蹬、上翘的短尾 */
  const reindeer = (x: number, y: number, s: number, phase: number, red: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    // 身体
    ctx.beginPath();
    ctx.moveTo(62, -6);
    ctx.bezierCurveTo(50, -30, -10, -30, -52, -22);
    ctx.bezierCurveTo(-72, -18, -78, 4, -66, 16);
    ctx.bezierCurveTo(-40, 26, 20, 26, 48, 20);
    ctx.bezierCurveTo(66, 16, 70, 6, 62, -6);
    ctx.fill();
    // 脖子 + 头
    ctx.beginPath();
    ctx.moveTo(40, -18);
    ctx.bezierCurveTo(58, -40, 70, -66, 86, -80);
    ctx.lineTo(102, -70);
    ctx.bezierCurveTo(88, -52, 76, -24, 64, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(98, -78, 20, 12, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(118, -68, 12, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // 耳朵
    ctx.beginPath();
    ctx.moveTo(86, -86);
    ctx.lineTo(74, -100);
    ctx.lineTo(90, -92);
    ctx.fill();
    // 鹿角：主枝 + 三个分叉
    ctx.lineWidth = 5;
    for (const side of [0, 1]) {
      const ox = side ? 4 : -6;
      ctx.beginPath();
      ctx.moveTo(92 + ox, -88);
      ctx.bezierCurveTo(88 + ox, -110, 78 + ox, -126, 62 + ox, -136);
      ctx.moveTo(86 + ox, -106);
      ctx.lineTo(100 + ox, -122);
      ctx.moveTo(78 + ox, -122);
      ctx.lineTo(86 + ox, -142);
      ctx.moveTo(68 + ox, -131);
      ctx.lineTo(58 + ox, -146);
      ctx.stroke();
    }
    // 腿：前腿向前伸、后腿向后蹬（相位让四只的步子错开）
    ctx.lineWidth = 9;
    const kick = Math.sin(phase) * 8;
    const leg = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(bx, by, cx, cy);
      ctx.stroke();
    };
    leg(46, 12, 74, 30 + kick, 92, 22 + kick);
    leg(36, 14, 60, 40 - kick, 82, 40 - kick);
    leg(-50, 12, -80, 26 - kick, -104, 22 - kick);
    leg(-56, 10, -76, 36 + kick, -98, 40 + kick);
    // 小尾巴
    ctx.lineWidth = 7;
    leg(-68, -12, -80, -22, -84, -30);
    ctx.restore();
    if (red) {
      // 鲁道夫的红鼻子（RGB 里画成红色，着色器按颜色上色 → 发红光）
      // save/restore：红色只用于鼻子，不能漏给后面画的雪橇、礼物袋和圣诞老人
      ctx.save();
      ctx.fillStyle = '#ff2a20';
      ctx.beginPath();
      ctx.arc(x + 130 * s, y - 70 * s, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const draw = () => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    // 四只驯鹿，两两错开一点高度，领头的是鲁道夫
    const deer: [number, number, number][] = [
      [1180, 250, 0.9],
      [1430, 226, 0.9],
      [1680, 204, 0.9],
      [1925, 182, 0.88],
    ];
    deer.forEach(([x, y, s], i) => reindeer(x, y, s, i * 1.7, i === deer.length - 1));
    // 缰绳：从圣诞老人手里分到每只驯鹿的胸前
    ctx.lineWidth = 3;
    for (const [x, y, s] of deer) {
      ctx.beginPath();
      ctx.moveTo(760, 236);
      ctx.quadraticCurveTo((760 + x) / 2, 300, x + 50 * s, y - 2 * s);
      ctx.stroke();
    }
    // 雪橇车身：后高前低，前端向上卷起
    ctx.beginPath();
    ctx.moveTo(300, 330);
    ctx.bezierCurveTo(290, 250, 320, 190, 380, 186);
    ctx.lineTo(420, 186);
    ctx.bezierCurveTo(430, 230, 470, 250, 560, 252);
    ctx.lineTo(760, 252);
    ctx.bezierCurveTo(820, 252, 850, 220, 846, 186);
    ctx.bezierCurveTo(844, 160, 816, 152, 806, 170);
    ctx.bezierCurveTo(798, 184, 820, 196, 826, 186);
    ctx.bezierCurveTo(830, 260, 790, 330, 700, 336);
    ctx.lineTo(360, 340);
    ctx.closePath();
    ctx.fill();
    // 滑橇：两根支柱 + 前端卷起的长滑板
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(250, 392);
    ctx.lineTo(820, 392);
    ctx.bezierCurveTo(900, 392, 930, 340, 896, 314);
    ctx.bezierCurveTo(874, 298, 852, 320, 872, 334);
    ctx.stroke();
    ctx.lineWidth = 8;
    for (const sx of [400, 640]) {
      ctx.beginPath();
      ctx.moveTo(sx, 336);
      ctx.lineTo(sx - 12, 392);
      ctx.stroke();
    }
    // 身后鼓鼓的礼物袋（扎口）
    ctx.beginPath();
    ctx.moveTo(330, 200);
    ctx.bezierCurveTo(250, 120, 300, 30, 400, 40);
    ctx.bezierCurveTo(470, 50, 500, 140, 470, 196);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(392, 44);
    ctx.lineTo(372, 12);
    ctx.lineTo(416, 22);
    ctx.fill();
    // 圣诞老人：圆滚滚的身子、伸向前的手臂（握缰绳）、脑袋、胡子、往后飘的帽子 + 毛球
    ctx.beginPath();
    ctx.ellipse(610, 180, 82, 76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(650, 170);
    ctx.quadraticCurveTo(720, 200, 760, 236);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(762, 238, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(640, 84, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(612, 96);
    ctx.bezierCurveTo(630, 150, 690, 150, 676, 92);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(604, 70);
    ctx.bezierCurveTo(600, 30, 640, 20, 676, 54);
    ctx.bezierCurveTo(620, 30, 560, 40, 520, 76);
    ctx.lineTo(604, 70);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(516, 80, 15, 0, Math.PI * 2);
    ctx.fill();
  };
  /** 在实心轮廓上刻出细缝（擦掉 alpha）：大块发光面被分成几块，细节才读得出来 */
  const carve = () => {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    const cut = (w: number, path: () => void) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      path();
      ctx.stroke();
    };
    // 雪橇上沿：把圣诞老人和礼物袋从车身上分开
    cut(7, () => {
      ctx.moveTo(300, 252);
      ctx.bezierCurveTo(300, 210, 330, 190, 380, 190);
      ctx.lineTo(420, 190);
      ctx.bezierCurveTo(432, 234, 472, 256, 560, 258);
      ctx.lineTo(770, 258);
    });
    // 车身侧面的卷草纹
    cut(5, () => {
      ctx.moveTo(350, 312);
      ctx.bezierCurveTo(440, 326, 600, 326, 730, 300);
      ctx.moveTo(760, 288);
      ctx.arc(744, 288, 16, 0, Math.PI * 1.6);
    });
    // 圣诞老人：腰带、胡子下缘、帽檐、手臂下缘
    cut(7, () => {
      ctx.moveTo(532, 200);
      ctx.quadraticCurveTo(610, 222, 690, 196);
    });
    cut(5, () => {
      ctx.moveTo(604, 106);
      ctx.quadraticCurveTo(640, 122, 680, 102);
      ctx.moveTo(598, 72);
      ctx.quadraticCurveTo(640, 56, 682, 70);
      ctx.moveTo(660, 192);
      ctx.quadraticCurveTo(712, 216, 744, 248);
    });
    // 礼物袋扎口
    cut(6, () => {
      ctx.moveTo(374, 50);
      ctx.lineTo(420, 42);
    });
    ctx.restore();
  };
  // 外圈柔光晕（模糊、半透明）+ 清晰轮廓：着色器里轮廓发金光、光晕做柔和的辉光
  ctx.filter = 'blur(16px)';
  ctx.globalAlpha = 0.45;
  draw();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  draw();
  carve();
  ctx.restore();
}
