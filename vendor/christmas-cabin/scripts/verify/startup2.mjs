// 启动分段计时：脚本执行完 → 第一帧 → 画面 ready（淡入开始）→ load 事件
import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 } });
const p = await b.newPage();
await p.evaluateOnNewDocument(() => {
  window.__marks = {};
  const iv = setInterval(() => {
    const m = window.__marks;
    if (!m.cabin && window.__cabin) m.cabin = performance.now();
    if (!m.frame && window.__cabin && window.__cabin.scheduler.totalFrames > 0) m.frame = performance.now();
    const s = document.getElementById('scene');
    if (!m.ready && s && s.classList.contains('ready')) { m.ready = performance.now(); clearInterval(iv); }
  }, 20);
  addEventListener('DOMContentLoaded', () => (window.__marks.dcl = performance.now()));
  addEventListener('load', () => (window.__marks.load = performance.now()));
});
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__marks.ready && window.__marks.load, { timeout: 90000 });
const r = await p.evaluate(() => Object.fromEntries(Object.entries(window.__marks).map(([k, v]) => [k, (v / 1000).toFixed(2) + 's'])));
console.log(JSON.stringify(r));
await b.close();
