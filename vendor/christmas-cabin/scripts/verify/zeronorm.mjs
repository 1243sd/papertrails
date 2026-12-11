// 全场景检查：法线里有没有零向量 / 非数（零法线在着色器里归一化 = NaN → 泛光扩散成整屏黑）
import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto(url + '?stats&quality=high');
await p.waitForFunction(() => window.__cabin, { timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));
console.log(await p.evaluate(() => {
  const out = [];
  window.__cabin.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.visible) return;
    const a = o.geometry.attributes.normal; if (!a) return;
    let zero = 0, bad = 0;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (!Number.isFinite(x + y + z)) bad++; else if (x * x + y * y + z * z < 1e-8) zero++; }
    if (zero || bad) { let p = o, path = []; while (p && p.type !== 'Scene') { path.unshift(p.name || p.type); p = p.parent; } out.push(`${path.join('/')} zero=${zero} nan=${bad} mat=${o.material.type} ${o.material.color ? o.material.color.getHexString() : ''}`); }
  });
  return out.join('\n') || '全场景没有零法线 / 非数法线';
}));
await b.close();
