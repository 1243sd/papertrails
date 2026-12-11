// 随时间的帧率 / 内存 / 显存对象数：区分“泄漏”和“显卡发热降频”
import puppeteer from 'puppeteer-core';
const [, , url, secs = '60'] = process.argv;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080', '--enable-precise-memory-info'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } });
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(9000);
await page.mouse.move(760, 330);
const rows = [];
let last = await page.evaluate(() => window.__cabin.scheduler.totalFrames);
for (let t = 0; t < +secs; t += 10) {
  await sleep(10000);
  const s = await page.evaluate(() => {
    const r = window.__cabin.pipeline.renderer.info;
    return { f: window.__cabin.scheduler.totalFrames, cpu: window.__cabin.scheduler.measuredFps, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geo: r.memory.geometries, tex: r.memory.textures, prog: r.programs.length, calls: r.render.calls };
  });
  rows.push({ t: t + 10, fps: +((s.f - last) / 10).toFixed(1), heapMB: s.heap, geo: s.geo, tex: s.tex, prog: s.prog, calls: s.calls });
  last = s.f;
}
console.table(rows);
await browser.close();
