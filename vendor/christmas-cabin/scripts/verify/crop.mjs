// node crop.mjs <in.png> <out.png> x y w h  → 2× 放大裁切
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , inp, out, x, y, w, h] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage();
await p.setViewport({ width: +w * 2, height: +h * 2 });
const data = 'data:image/png;base64,' + fs.readFileSync(inp).toString('base64');
await p.setContent(`<body style="margin:0;overflow:hidden"><div style="width:${w * 2}px;height:${h * 2}px;background:url(${data}) -${x * 2}px -${y * 2}px / 3840px 2160px;image-rendering:auto"></div>`);
await new Promise((r) => setTimeout(r, 300));
await p.screenshot({ path: out });
await b.close();
