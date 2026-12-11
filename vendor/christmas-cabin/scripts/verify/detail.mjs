// 细节审查：全景分区 2 倍截图 + 茶几特写（小丑弹出）+ 掀盖礼盒 + 雪橇飞过
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , url, out] = process.argv;
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 2 } });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(10000);
await page.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
await page.mouse.move(760, 330);
await sleep(1500);
const regions = {
  'r1-树下礼物': [180, 700, 660, 330],
  'r2-树与照片': [300, 60, 520, 650],
  'r3-壁炉': [800, 380, 660, 520],
  'r4-窗': [1380, 80, 520, 560],
  'r5-右侧': [1420, 560, 500, 440],
  'r6-茶几': [1220, 830, 700, 250],
  'r7-两人角': [560, 840, 700, 240],
};
for (const [n, [x, y, w, h]] of Object.entries(regions)) await page.screenshot({ path: `${out}/${n}.png`, clip: { x, y, width: w, height: h } });
const where = (id) => page.evaluate((id) => { const c = window.__cabin; const it = c.interaction.items.find((x) => x.id === id); const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }, id);
const click = async (id) => { const p = await where(id); await page.mouse.move(p.x, p.y, { steps: 3 }); await sleep(200); await page.mouse.click(p.x, p.y); };
// 雪橇：点窗，飞到一半时截图
await click('window');
await sleep(3600);
await page.screenshot({ path: `${out}/r8-雪橇.png`, clip: { x: 1440, y: 100, width: 420, height: 300 } });
await sleep(5000);
// 掀盖礼盒：盖子弹起、纸片飞出前
await click('gift-2');
await sleep(700);
const g = await where('gift-2');
await page.screenshot({ path: `${out}/r9-掀盖礼盒.png`, clip: { x: g.x - 160, y: g.y - 180, width: 320, height: 260 } });
await sleep(2500);
await page.mouse.click(760, 330);
await sleep(2000);
// 茶几特写：小丑弹出
await click('table');
await sleep(2600);
await click('jack-in-the-box');
await sleep(2800);
await page.mouse.move(1900, 60);
await sleep(400);
await page.screenshot({ path: `${out}/r10-茶几特写.png` });
console.log(errs.length ? errs.join('\n') : 'no page errors');
await browser.close();
