// 左侧书架角验收：点落地灯 → 左侧不压暗、灯更亮、状态记住；再点 → 压暗回来；特写机位不压暗
// 茶几水晶球：茶几特写里真实左键点击 → 升到 60 帧、10 秒内雪落定并回落 30 帧
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , url, out] = process.argv;
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } });
const p = await b.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errs.push(m.text()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const load = async () => {
  await p.goto(url + '?stats&quality=high&time=22:00');
  await p.waitForFunction(() => document.getElementById('scene').classList.contains('ready'), { timeout: 60000 });
  await wait(2500);
  await p.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
};
const at = (id) => p.evaluate((id) => { const c = window.__cabin; const it = c.interaction.items.find((x) => x.id === id); const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }, id);
const shade = () => p.evaluate(() => +window.__cabin.pipeline.final.uniforms.uIconShade.value.toFixed(3));
const lamp = () => p.evaluate(() => { let L = 0; window.__cabin.scene.getObjectByName('floor-lamp').traverse((o) => o.isPointLight && (L = o.intensity)); return +L.toFixed(2); });
await load();
await p.evaluate(() => localStorage.removeItem('cabin.leftLamp'));
await load();
await p.mouse.move(960, 40);
const res = {};
res.defaultShade = await shade();
res.defaultLamp = await lamp();
await p.screenshot({ path: `${out}/lamp-off.png`, clip: { x: 0, y: 60, width: 760, height: 900 } });
let q = await at('floor-lamp');
await p.mouse.move(q.x, q.y, { steps: 3 });
await wait(400);
res.hover = await p.evaluate(() => window.__cabin.interaction.hoveredItem && window.__cabin.interaction.hoveredItem.id);
await p.mouse.click(q.x, q.y);
await wait(2600);
res.onShade = await shade();
res.onLamp = await lamp();
res.saved = await p.evaluate(() => localStorage.getItem('cabin.leftLamp'));
await p.mouse.move(960, 40);
await wait(600);
await p.screenshot({ path: `${out}/lamp-on.png`, clip: { x: 0, y: 60, width: 760, height: 900 } });
// 重新载入：还是亮着、而且一启动就是亮的（没有开灯动画）
await load();
res.afterReload = { leftLamp: await p.evaluate(() => window.__cabin.settings.get('leftLamp')), shade: await shade(), lamp: await lamp() };
q = await at('floor-lamp');
await p.mouse.click(q.x, q.y);
await wait(2600);
res.offAgain = { shade: await shade(), lamp: await lamp(), saved: await p.evaluate(() => localStorage.getItem('cabin.leftLamp')) };
// 特写机位：不压暗
await p.evaluate(() => window.__cabin.rig.goTo('table', 0.01));
await wait(2500);
res.tableShotShade = await shade();
// 水晶球（茶几特写里）
const pos = await at('snow-globe');
await p.mouse.move(pos.x, pos.y, { steps: 4 });
await wait(400);
await p.mouse.click(pos.x, pos.y);
await wait(1300);
res.during = await p.evaluate(() => ({ hint: window.__cabin.interaction.items.find((x) => x.id === 'snow-globe').hint(), target: window.__cabin.scheduler.targetFps }));
await wait(9500);
res.after = await p.evaluate(() => ({ hint: window.__cabin.interaction.items.find((x) => x.id === 'snow-globe').hint(), target: window.__cabin.scheduler.targetFps }));
console.log(JSON.stringify(res, null, 1));
console.log(errs.length ? errs.join('\n') : 'no console warnings/errors');
await b.close();
