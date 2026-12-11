import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , base, out, ...times] = process.argv;
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 2 } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const t of times) {
  const p = await b.newPage();
  await p.goto(`${base}?stats&quality=high&time=${t}`);
  await p.waitForFunction(() => document.getElementById('scene').classList.contains('ready'), { timeout: 60000 });
  await sleep(2500);
  await p.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
  const pos = await p.evaluate(() => { const c = window.__cabin; const it = c.interaction.items.find((x) => x.id === 'window'); const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; });
  await p.mouse.move(pos.x, pos.y, { steps: 3 }); await sleep(200); await p.mouse.click(pos.x, pos.y);
  await sleep(2000);
  await p.mouse.move(760, 330);
  for (const [i, wait] of [[1, 900], [2, 1000], [3, 1000]]) { await sleep(wait); await p.screenshot({ path: `${out}/sleigh-${t.replace(':', '')}-${i}.png`, clip: { x: 1440, y: 120, width: 440, height: 300 } }); }
  await p.close();
}
await b.close();
