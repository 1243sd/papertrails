import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
const marks = [];
let last = 0;
for (let i = 0; i < 24; i++) {
  await new Promise((r) => setTimeout(r, 500));
  const f = await page.evaluate(() => (window.__cabin ? window.__cabin.scheduler.totalFrames : -1));
  marks.push(`${((Date.now() - t0) / 1000).toFixed(1)}s:${f}(+${f - last})`);
  last = f;
}
console.log(marks.join('  '));
const info = await page.evaluate(() => ({ programs: window.__cabin.pipeline.renderer.info.programs.length }));
console.log(JSON.stringify(info));
await browser.close();
