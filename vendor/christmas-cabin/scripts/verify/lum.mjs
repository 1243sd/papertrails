import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , dir, ...names] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage();
const R = { left: [0, 120, 260, 780], wall: [300, 60, 900, 200], rugMid: [1000, 830, 1300, 930], pouf: [580, 880, 720, 980], whiteCush: [1130, 930, 1240, 985], window: [1510, 160, 1760, 570], all: [0, 0, 1920, 1080] };
for (const n of names) {
  const data = 'data:image/png;base64,' + fs.readFileSync(`${dir}/${n}.png`).toString('base64');
  const r = await p.evaluate(async (data, R) => {
    const img = new Image(); img.src = data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const out = {};
    for (const [k, [x0, y0, x1, y1]] of Object.entries(R)) {
      const d = x.getImageData(x0, y0, x1 - x0, y1 - y0).data; let s = 0, mx = 0, clip = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; if (l > mx) mx = l; if (l > 245) clip++; }
      out[k] = `${(s / (d.length / 4)).toFixed(0)}${clip ? '/c' + ((clip / (d.length / 4)) * 100).toFixed(1) + '%' : ''}`;
    }
    return out;
  }, data, R);
  console.log(n, JSON.stringify(r));
}
await b.close();
