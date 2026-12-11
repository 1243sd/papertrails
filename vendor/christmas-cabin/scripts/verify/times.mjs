// 一天里的几个时刻：各截一张全景（?time=HH:MM）
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , base, out, ...times] = process.argv;
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } });
const errs = [];
for (const t of times) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errs.push(`${t}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(`${t}: ${m.text().slice(0, 200)}`));
  await page.goto(`${base}?stats&quality=high&time=${t}`, { waitUntil: 'load' });
  // 等着色器编译完、画面淡入结束（canvas 加上 ready 后还有 1.6 秒淡入）
  await page.waitForFunction(() => document.getElementById('scene').classList.contains('ready'), { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  await page.evaluate(() => document.querySelectorAll('.stats').forEach((e) => (e.style.display = 'none')));
  await page.mouse.move(760, 40);
  await new Promise((r) => setTimeout(r, 1500));
  await page.screenshot({ path: `${out}/${t.replace(':', '')}.png` });
  await page.close();
}
console.log(errs.length ? errs.join('\n') : 'no page errors');
await browser.close();
