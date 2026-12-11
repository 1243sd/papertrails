import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 } });
const p = await b.newPage();
// 记录每个程序创建时是否处在 compileAsync 期间
await p.evaluateOnNewDocument(() => {
  window.__progLog = [];
  const orig = WebGL2RenderingContext.prototype.linkProgram;
  WebGL2RenderingContext.prototype.linkProgram = function (pr) { window.__progLog.push(performance.now()); return orig.call(this, pr); };
});
await p.goto(url, { waitUntil: 'load', timeout: 90000 });
await new Promise((r) => setTimeout(r, 3000));
const r = await p.evaluate(() => {
  const R = window.__cabin.pipeline.renderer;
  const gl = R.getContext();
  const log = window.__progLog;
  return { parallel: !!gl.getExtension('KHR_parallel_shader_compile'), links: log.length, first: (log[0] / 1000).toFixed(2), last: (log[log.length - 1] / 1000).toFixed(2), programs: R.info.programs.length, keys: R.info.programs.map((x) => x.name || x.cacheKey.slice(0, 40)).slice(0, 200) };
});
console.log(JSON.stringify({ ...r, keys: undefined }));
const counts = {}; for (const k of r.keys) counts[k] = (counts[k] || 0) + 1;
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} × ${k}`).join('\n'));
await b.close();
