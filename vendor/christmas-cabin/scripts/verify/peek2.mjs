// 通用截图：node peek2.mjs <url> <outPrefix> '<[["name",x,y,w,h],...]>' [clickId] [waitAfterClick]
import puppeteer from 'puppeteer-core';
const [, , url, out, clipsJson = '[]', clickId = '', wait = '0'] = process.argv;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: +(process.env.DPR || 1) } });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(9500);
await page.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
if (clickId) {
  const p = await page.evaluate((id) => { const c = window.__cabin; const it = c.interaction.items.find((x) => x.id === id); const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }, clickId);
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await sleep(200);
  await page.mouse.click(p.x, p.y);
  await sleep(+wait);
}
await page.mouse.move(760, 330);
await sleep(1200);
await page.screenshot({ path: `${out}-full.png` });
for (const [name, x, y, w, h] of JSON.parse(clipsJson)) await page.screenshot({ path: `${out}-${name}.png`, clip: { x, y, width: w, height: h } });
const info = await page.evaluate(() => ({ audio: window.__cabin.audio.audibleCount, target: window.__cabin.scheduler.targetFps }));
console.log(JSON.stringify(info));
console.log(errs.length ? errs.join('\n') : 'no page errors');
await browser.close();
