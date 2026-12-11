// 穿模检查：两人角各物件（不含羊皮毯、接触阴影、绒毛）两两之间，以及和矮凳 / 茶几 / 猫窝的包围盒是否相交
import puppeteer from 'puppeteer-core';
const [, , url] = process.argv;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 9000));
const res = await page.evaluate(() => {
  const c = window.__cabin;
  const B = c.camera.position.constructor; // Vector3
  const scene = c.scene;
  const THREEBox = (() => {
    // 用场景里任一对象拿到 Box3 构造器
    let box = null;
    scene.traverse((o) => { if (!box && o.geometry && o.geometry.boundingBox !== undefined) box = o; });
    return null;
  })();
  const boxOf = (root) => {
    const min = new B(Infinity, Infinity, Infinity);
    const max = new B(-Infinity, -Infinity, -Infinity);
    const v = new B();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.name === 'hitbox') return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.type === 'MeshBasicMaterial' && m.transparent) return; // 接触阴影
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 400))) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        min.min(v);
        max.max(v);
      }
    });
    return { min: min.toArray().map((x) => +x.toFixed(3)), max: max.toArray().map((x) => +x.toFixed(3)) };
  };
  const corner = scene.getObjectByName('hearth-corner');
  const items = corner.children.slice(1).map((o, i) => ({ name: ['坐垫红', '坐垫白', '托盘', '格纹拖鞋', '粉拖鞋'][i] ?? 'item' + i, box: boxOf(o) }));
  const named = (n, label) => { const o = scene.getObjectByName(n); return o ? { name: label, box: boxOf(o) } : null; };
  const others = [named('pouf', '矮凳'), named('cat-bed', '猫窝')].filter(Boolean);
  const hit = (a, b) => a.box.min[0] < b.box.max[0] && a.box.max[0] > b.box.min[0] && a.box.min[2] < b.box.max[2] && a.box.max[2] > b.box.min[2] && a.box.min[1] < b.box.max[1] && a.box.max[1] > b.box.min[1];
  const out = [];
  const all = [...items, ...others];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < all.length; j++) if (hit(items[i], all[j])) out.push(`${items[i].name} × ${all[j].name}`);
  return { items: items.map((x) => `${x.name} x[${x.box.min[0]},${x.box.max[0]}] z[${x.box.min[2]},${x.box.max[2]}]`), others: others.map((x) => x.name), overlaps: out };
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
