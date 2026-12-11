// 美术精修第 1 轮验收：真实左键点击走完 全景 → 茶几特写 → 返回，同时记录帧率变频、阴影是否每帧重画、贴图是否加载
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , url, outDir, allowFiles = '1'] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1920,1080'];
if (allowFiles === '1') args.push('--allow-file-access-from-files');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args,
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 240)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(8000);
const frames = () => page.evaluate(() => window.__cabin.scheduler.totalFrames);
const rate = async (ms) => {
  const a = await frames();
  await sleep(ms);
  return +(((await frames()) - a) / (ms / 1000)).toFixed(1);
};
// 阴影贴图：统计 shadowMap 实际重画次数（three 每次重画都会把 needsUpdate 置回 false；这里包一层计数）
await page.evaluate(() => {
  const c = window.__cabin;
  const r = c.pipeline.renderer;
  window.__shadowRenders = 0;
  const sm = r.shadowMap;
  const orig = sm.render.bind(sm);
  sm.render = (...a) => {
    if (sm.autoUpdate || sm.needsUpdate) window.__shadowRenders++;
    return orig(...a);
  };
});
const hideUi = () => page.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
const r = {};
r.textures = await page.evaluate(() => {
  const out = {};
  window.__cabin.scene.traverse((o) => {
    const m = o.material;
    if (m && m.map && m.map.image && m.map.image.src && /textures\//.test(m.map.image.src)) out[m.map.image.src.split('/').pop()] = `${m.map.image.naturalWidth}x${m.map.image.naturalHeight}`;
  });
  return out;
});
r.shadowAutoUpdate = await page.evaluate(() => window.__cabin.pipeline.renderer.shadowMap.autoUpdate);
r.idleFps = await rate(3000);
r.targetIdle = await page.evaluate(() => window.__cabin.scheduler.targetFps);
await hideUi();
await page.screenshot({ path: `${outDir}/01-全景.png` });

const where = (id) =>
  page.evaluate((id) => {
    const c = window.__cabin;
    const it = c.interaction.items.find((x) => x.id === id);
    const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, id);
const p = await where('table');
await page.mouse.move(p.x, p.y);
await sleep(300);
await page.mouse.click(p.x, p.y);
r.targetDuringZoom = await page.evaluate(() => window.__cabin.scheduler.targetFps);
r.duringZoomFps = await rate(1000);
await sleep(1400);
r.afterZoomFps = await rate(3000);
r.targetAfterZoom = await page.evaluate(() => window.__cabin.scheduler.targetFps);
await page.mouse.move(1919, 300);
await sleep(600);
await hideUi();
await page.screenshot({ path: `${outDir}/02-茶几特写.png` });

// 茶几特写里各摆件仍然能悬停命中（新机位下碰撞盒正确）
const reach = {};
for (const id of ['carousel', 'nutcracker', 'jack-in-the-box', 'snow-globe', 'book-closed']) {
  const q = await where(id);
  await page.mouse.move(q.x, q.y);
  await sleep(450);
  reach[id] = await page.evaluate(() => window.__cabin.interaction.hoveredItem?.id ?? '(none)');
}
r.propsInTableShot = reach;
// 摇一下水晶球：升到 60 帧、雪落定后回落；整个过程中静态阴影不重画
{
  const q = await where('snow-globe');
  await page.mouse.move(q.x, q.y);
  await sleep(300);
  await page.mouse.click(q.x, q.y);
  await sleep(1000);
  r.globeShakeTarget = await page.evaluate(() => window.__cabin.scheduler.targetFps);
  await sleep(10000);
  r.globeSettledTarget = await page.evaluate(() => window.__cabin.scheduler.targetFps);
}
r.shadowRendersSinceStart = await page.evaluate(() => window.__shadowRenders);
// 返回全景
const back = await page.$('.hud-back, .back-pill, [data-back]');
if (back) await back.click();
else await page.mouse.click(60, 1000);
await sleep(2200);
r.afterBackFps = await rate(3000);
r.shadowRendersTotal = await page.evaluate(() => window.__shadowRenders);
// 局部特写：直接摆临时机位（不影响交互状态）
const closeups = [
  ['03-睡猫特写', [0.42, 0.52, -1.25], [0.2, 0.13, -2.2], 30],
  ['04-圣诞袜特写', [0.85, 1.02, -1.95], [0.85, 1.0, -3.6], 40],
];
for (const [name, p, t, fov] of closeups) {
  await page.evaluate((p, t, fov) => {
    const rig = window.__cabin.rig;
    rig.pos.set(...p);
    rig.target.set(...t);
    rig.baseFov = fov;
    rig.parallaxWeight = 0;
  }, p, t, fov);
  await sleep(1200);
  await hideUi();
  await page.screenshot({ path: outDir + '/' + name + '.png' });
}
console.log(JSON.stringify(r, null, 1));
console.log(logs.filter((l) => !l.startsWith('[log]') && !l.startsWith('[debug]')).join('\n') || 'no console warnings/errors');
await browser.close();
