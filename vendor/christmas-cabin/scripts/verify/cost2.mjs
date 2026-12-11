// 本轮新增物件的开销拆分（1080p，集成显卡）：逐项隐藏后的实测帧率
import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } });
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(9000);
await page.mouse.move(760, 330);
const rate = async (ms = 4000) => {
  await sleep(2500);
  const a = await page.evaluate(() => window.__cabin.scheduler.totalFrames);
  await sleep(ms);
  return +(((await page.evaluate(() => window.__cabin.scheduler.totalFrames)) - a) / (ms / 1000)).toFixed(1);
};
const vis = (name, v, onlyFur = false) =>
  page.evaluate(
    ({ name, v, onlyFur }) => {
      const o = window.__cabin.scene.getObjectByName(name);
      if (!o) return 'missing';
      if (onlyFur) o.traverse((c) => c.name === 'fur' && (c.visible = v));
      else o.visible = v;
      return 'ok';
    },
    { name, v, onlyFur },
  );
const out = {};
out.all = await rate();
await vis('hearth-corner', false, true);
out.noCornerFur = await rate();
await vis('hearth-corner', true, true);
await vis('hearth-corner', false);
out.noCorner = await rate();
await vis('hearth-corner', true);
await vis('gramophone', false);
await vis('chalkboard', false);
await vis('reading-card', false);
out.noGramBoard = await rate();
await vis('gramophone', true);
await vis('chalkboard', true);
await vis('reading-card', true);
out.allAgain = await rate();
out.info = await page.evaluate(() => {
  const r = window.__cabin.pipeline.renderer.info;
  return { calls: r.render.calls, tris: r.render.triangles };
});
console.log(JSON.stringify(out));
await browser.close();
