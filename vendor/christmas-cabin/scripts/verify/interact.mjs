// 交互全流程自动验收：按碰撞盒投影到屏幕的真实位置做左键点击，逐步截图并记录帧率/音频状态
// 用法: node interact.mjs <url> <outDir> [w] [h]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const [, , url, outDir, w = '1600', h = '900'] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--window-size=${w},${h}`, '--autoplay-policy=user-gesture-required'],
  defaultViewport: { width: +w, height: +h, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 8000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function state() {
  return page.evaluate(() => {
    const c = window.__cabin;
    return { shot: c.rig.shot, depth: c.interaction.depth, fps: +c.scheduler.measuredFps.toFixed(1), target: c.scheduler.targetFps, audio: c.audio.audibleCount, tweens: c.animator.active };
  });
}
async function where(id) {
  return page.evaluate((id) => {
    const c = window.__cabin;
    const it = c.interaction.items.find((x) => x.id === id);
    if (!it) return null;
    const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor());
    v.project(c.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, id);
}
async function click(id, dx = 0, dy = 0) {
  const p = await where(id);
  if (!p) throw new Error('no interactive ' + id);
  await page.mouse.move(p.x + dx, p.y + dy, { steps: 4 });
  await sleep(350);
  await page.mouse.click(p.x + dx, p.y + dy);
  return p;
}
async function hover(id) {
  const p = await where(id);
  await page.mouse.move(p.x, p.y, { steps: 6 });
  await sleep(700);
  return p;
}
async function snap(name) {
  await page.screenshot({ path: `${outDir}/${name}.png` });
  const s = await state();
  console.log(name.padEnd(22), JSON.stringify(s));
}
async function clickEmpty() {
  await page.mouse.move(40, 120, { steps: 3 });
  await sleep(200);
  await page.mouse.click(40, 120);
}

const steps = [];
const step = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    console.log('FAIL', name, e.message);
    steps.push(name);
  }
};

await step('idle', async () => snap('00-idle'));
await step('hover-cat', async () => {
  await hover('cat');
  await snap('01-hover-cat');
});
await step('pet-cat', async () => {
  await click('cat');
  await sleep(600);
  await snap('02-pet-cat');
});
await step('stocking', async () => {
  await click('stocking-1');
  await sleep(450);
  await snap('03-stocking');
});
await step('fire', async () => {
  await click('fire');
  await sleep(500);
  await snap('04-fire');
});
await step('tree', async () => {
  await click('tree', -90, 150);
  await sleep(1400);
  await snap('05-tree-mode');
});
await step('window', async () => {
  await click('window');
  await sleep(3200);
  await snap('06-window-sleigh');
});
await step('gift', async () => {
  await click('gift-1');
  await sleep(1700);
  await snap('07-gift-coupon');
  await page.mouse.click(200, 200);
  await sleep(1200);
});
await step('polaroid', async () => {
  await click('polaroid-1');
  await sleep(2100);
  await snap('08-photo-front');
  await click('polaroid-1');
  await sleep(1300);
  await snap('09-photo-back');
  await clickEmpty();
  await sleep(2200);
  await snap('10-back-overview');
});
await step('table', async () => {
  await click('table');
  await sleep(2200);
  await snap('11-table');
  await click('carousel');
  await sleep(2500);
  await click('jack-in-the-box');
  await sleep(2600);
  await click('nutcracker');
  await sleep(250);
  await snap('12-table-props');
});
await step('book', async () => {
  await click('book-closed');
  await sleep(2400);
  await snap('13-book-1');
  await click('book-right');
  await sleep(1700);
  await snap('14-book-2');
  await click('book-right');
  await sleep(1700);
  await snap('15-book-3');
  await clickEmpty();
  await sleep(2200);
  await snap('16-back-table');
  await clickEmpty();
  await sleep(2400);
  await snap('17-back-overview');
});
await step('idle-after', async () => {
  await page.mouse.move(800, 300);
  await sleep(6000);
  await snap('18-idle-after');
});

console.log('failed steps:', steps.length ? steps.join(',') : 'none');
console.log(logs.slice(0, 60).join('\n'));
await browser.close();
