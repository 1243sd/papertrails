// 私人内容验收：全景 / 每张拍立得正面 + 背面 / 绘本 3 页 / 3 张兑换券
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , url, out] = process.argv;
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(9000);
await page.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
const where = (id) => page.evaluate((id) => { const c = window.__cabin; const it = c.interaction.items.find((x) => x.id === id); const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }, id);
const click = async (id) => { const p = await where(id); await page.mouse.move(p.x, p.y, { steps: 3 }); await sleep(250); await page.mouse.click(p.x, p.y); };
const empty = async () => { await page.mouse.move(760, 330); await page.mouse.click(760, 330); };
await page.mouse.move(760, 330);
await sleep(800);
await page.screenshot({ path: `${out}/00-全景.png` });
for (let i = 0; i < 6; i++) {
  await click(`polaroid-${i}`);
  await sleep(2100);
  await page.mouse.move(1900, 60);
  await sleep(200);
  await page.screenshot({ path: `${out}/p${i + 1}-正面.png`, clip: { x: 610, y: 150, width: 700, height: 800 } });
  await click(`polaroid-${i}`);
  await sleep(1300);
  await page.mouse.move(1900, 60);
  await sleep(200);
  await page.screenshot({ path: `${out}/p${i + 1}-背面.png`, clip: { x: 610, y: 150, width: 700, height: 800 } });
  await empty();
  await sleep(2300);
}
for (let i = 0; i < 3; i++) {
  await click(`gift-${i}`);
  await sleep(1800);
  await page.screenshot({ path: `${out}/g${i + 1}-兑换券.png`, clip: { x: 660, y: 360, width: 600, height: 340 } });
  await page.mouse.click(200, 200);
  await sleep(1500);
}
await click('table');
await sleep(2400);
await click('book-closed');
await sleep(2600);
for (let k = 0; k < 3; k++) {
  await page.mouse.move(1900, 60);
  await sleep(300);
  await page.screenshot({ path: `${out}/b${k + 1}-绘本.png` });
  if (k < 2) { await click('book-right'); await sleep(1900); }
}
console.log(errs.length ? errs.join('\n') : 'no page errors');
await browser.close();
