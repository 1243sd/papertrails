// 设计稿原型：不改项目代码，在页面里临时加光 / 影 / 光束 / 调色，渲染一张“早上应该长什么样”
import puppeteer from 'puppeteer-core';
const [, , url, out, time, variant = 'full'] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080 } });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`${url}?stats&quality=high&time=${time}`);
await p.waitForFunction(() => document.getElementById('scene').classList.contains('ready'), { timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));
const info = await p.evaluate(async (variant) => {
  const T = await import('file:///D:/xiangmu/Wallpaper%20Engine/node_modules/three/build/three.module.js');
  const c = window.__cabin;
  c.scheduler.setPaused(true);
  document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none'));
  const scene = c.scene;
  const R = c.pipeline.renderer;
  const log = [];
  // 1) 正面补光（光照探针）减弱并偏冷：雪地反上来的冷光
  scene.traverse((o) => {
    if (o.isLightProbe) { o.intensity *= 0.62; o.sh.coefficients.forEach((v) => v.multiply(new T.Vector3(0.86, 0.92, 1.08))); log.push('probe'); }
    if (o.isHemisphereLight) { o.intensity *= 0.7; log.push('hemi'); }
  });
  // 2) 太阳：在窗外后方低角度照进来，后墙挡住，只有窗洞透光 → 地上一块真实的窗形光斑 + 物体的轮廓光
  const sun = new T.DirectionalLight(new T.Color('#ffd9a8'), 5.5);
  sun.position.set(5.6, 3.9, -9.0);
  sun.target.position.set(1.2, 0, -1.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 24 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  // 3) 光束：从窗洞斜射进来的几道体积光（加法混合、两端淡出）
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.12, 'rgba(255,255,255,0.9)'); g.addColorStop(0.7, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  const h = x.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, 64, 256);
  const tex = new T.CanvasTexture(cv);
  const beamMat = new T.MeshBasicMaterial({ map: tex, color: new T.Color('#ffd9a0').multiplyScalar(variant === "nobeam" ? 0 : 0.24), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const from = new T.Vector3(3.35, 2.1, -3.95);
  const dir = new T.Vector3().subVectors(sun.target.position, sun.position).normalize();
  for (const [ox, oy, w] of [[-0.35, 0.3, 0.32], [0.05, -0.1, 0.45], [0.38, 0.45, 0.26], [0.1, 0.75, 0.3]]) {
    const L = 3.1;
    const m = new T.Mesh(new T.PlaneGeometry(w, L), beamMat);
    const start = from.clone().add(new T.Vector3(ox, oy, 0));
    m.position.copy(start).addScaledVector(dir, L / 2);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().negate());
    m.rotateY(0.9);
    m.renderOrder = 5;
    scene.add(m);
  }
  // 4) 让墙、地面接收太阳阴影；房间本身投影（后墙挡光），窗帘投影
  scene.traverse((o) => { if (o.isMesh && o.name !== 'hitbox') { o.receiveShadow = true; } });
  R.shadowMap.needsUpdate = true;
  for (let i = 0; i < 3; i++) c.pipeline.render(0.016);
  return log.join(',');
}, variant);
// 5) 调色：白天降低饱和、柔化对比、高光偏暖（原型用 CSS 滤镜近似，正式做进最终调色 pass）
if (variant !== 'nograde') await p.evaluate(() => (document.getElementById('scene').style.filter = 'saturate(0.8) contrast(0.95) sepia(0.07) brightness(1.03)'));
await new Promise((r) => setTimeout(r, 400));
await p.screenshot({ path: out });
console.log('ok', info);
await b.close();
