import puppeteer from 'puppeteer-core';
const [, , base, ...times] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
for (const t of times) {
  const p = await b.newPage();
  await p.goto(`${base}?stats&quality=high&time=${t}`);
  await p.waitForFunction(() => document.getElementById('scene').classList.contains('ready'), { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4000));
  const r = await p.evaluate(() => {
    const out = [];
    window.__cabin.scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uSeed && o.material.uniforms.uBright) out.push(o.material.uniforms.uBright.value.toFixed(2)); });
    return { candles: window.__cabin.day.candles.toFixed(2), flames: out.join(' ') };
  });
  console.log(t, JSON.stringify(r));
  await p.close();
}
await b.close();
