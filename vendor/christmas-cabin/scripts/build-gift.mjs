#!/usr/bin/env node
/**
 * 礼物版打包（npm run gift）：公开版 dist/ + private/ 里的私人内容 → dist-gift/
 *
 * 两个版本只有一套代码、一次构建：
 *   - dist/       公开版（创意工坊 / GitHub）：public/ 里的通用内容，没有任何私人照片、文字、歌
 *   - dist-gift/  礼物版：把 private/ 整个目录按原路径覆盖上去（personal.js、photos/、audio/……）
 * private/ 在 .gitignore 里，永远不会被提交到 GitHub；dist-gift/ 也是。
 * 礼物版不要上传创意工坊：直接把 dist-gift 整个文件夹拷到她电脑的 Wallpaper Engine 里（见 docs/操作清单.md）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const gift = path.join(root, 'dist-gift');
const priv = path.join(root, 'private');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('✗ 没有 dist/index.html：先运行 npm run build');
  process.exit(1);
}
if (!fs.existsSync(path.join(priv, 'personal.js'))) {
  console.error('✗ 没有 private/personal.js：礼物版的私人内容放在 private/ 里（见 private/说明.txt）');
  process.exit(1);
}

fs.rmSync(gift, { recursive: true, force: true });
fs.cpSync(dist, gift, { recursive: true });

// private/ 按原路径覆盖（说明文件不拷）
const copied = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const src = path.join(dir, e.name);
    const rel = path.relative(priv, src);
    if (e.isDirectory()) walk(src);
    else if (!/^说明\.txt$/.test(rel)) {
      const dst = path.join(gift, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      copied.push(rel.split(path.sep).join('/'));
    }
  }
};
walk(priv);

// 清单：她在 Wallpaper Engine 里看到的名字
const pj = path.join(gift, 'project.json');
const project = JSON.parse(fs.readFileSync(pj, 'utf8'));
project.title = '圣诞暖光小屋 · 给你的';
project.description = '给你的圣诞小屋。到处都可以点一点：圣诞树、壁炉、留声机、八音盒、水晶球、睡猫、树下的礼物、茶几上的绘本、树上的拍立得。';
fs.writeFileSync(pj, JSON.stringify(project, null, 2) + '\n');

console.log(`✓ 礼物版：dist/ + private/ 的 ${copied.length} 个私人文件 → dist-gift/`);
for (const c of copied) console.log(`    ${c}`);
