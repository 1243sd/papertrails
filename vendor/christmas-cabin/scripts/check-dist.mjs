#!/usr/bin/env node
/**
 * Wallpaper Engine 离线打包自检（零依赖）。
 *   node scripts/check-dist.mjs dist        公开版（npm run check / release）
 *   node scripts/check-dist.mjs dist-gift   礼物版（npm run gift）
 * 检查打包结果能否直接放进壁纸引擎、在 file:// 下无报错运行：
 *   1. index.html 只有经典脚本（无 type="module"、无 crossorigin），资源都是相对路径且文件存在
 *   2. 不引用任何外网资源（CDN 脚本 / 样式 / 字体 / 图片 / 音频 / 模型）
 *   3. 没有把大资源 base64 内联进 HTML / JS（CEF 启动解析崩溃风险）
 *   4. project.json 合法：type=web、file、preview 存在；每个属性 key 都在 wallpaperBridge 里处理
 *   5. personal.js（私人内容，记事本可改）能正常执行；里面写的照片 / BGM 文件在不在 dist 里（不在只提醒：运行时自动用占位画 / 内置唱片和八音盒）
 *   6. 写实贴图
 *   7. 公开版防泄露：private/ 里的任何文件、礼物版 personal.js 里的任何一句私人文字都不能出现在公开版里
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const edition = process.argv[2] || 'dist';
const dist = path.join(root, edition);
const isGift = edition !== 'dist';
const results = [];
const ok = (msg) => results.push({ level: 'ok', msg });
const warn = (msg) => results.push({ level: 'warn', msg });
const fail = (msg) => results.push({ level: 'fail', msg });
const read = (p) => fs.readFileSync(p, 'utf8');
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`✗ 没有找到 ${edition}/index.html —— 先运行 ${isGift ? 'npm run gift' : 'npm run build'}`);
  process.exit(1);
}

// —— 1. index.html ——
const html = read(path.join(dist, 'index.html'));
if (/type\s*=\s*["']module["']/i.test(html)) fail('index.html 含 <script type="module">：file:// 下会被 CORS 拦截');
else ok('index.html 只有经典脚本（无 ES Module）');
if (/\bcrossorigin\b/i.test(html)) fail('index.html 含 crossorigin 属性：file:// 下会加载失败');
else ok('index.html 无 crossorigin 属性');
const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
for (const r of refs) {
  if (/^(https?:)?\/\//i.test(r)) fail(`index.html 引用了外网资源：${r}`);
  else if (r.startsWith('/')) fail(`index.html 用了绝对路径 ${r}（file:// 下会指向磁盘根目录）`);
  else if (!fs.existsSync(path.join(dist, r))) fail(`index.html 引用的文件不存在：${r}`);
}
if (refs.length) ok(`index.html 引用的 ${refs.length} 个资源都是相对路径且存在`);

// —— 2 / 3. 资源扫描 ——
const files = [];
const walk = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else files.push({ p, rel: path.relative(dist, p).replace(/\\/g, '/'), size: fs.statSync(p).size });
  }
};
walk(dist);
const remoteAsset = /["'(](https?:\/\/[^"')\s]+\.(?:js|mjs|css|woff2?|ttf|otf|png|jpe?g|webp|gif|mp3|ogg|wav|glb|gltf|hdr|ktx2)(?:\?[^"')\s]*)?)["')]/gi;
let remoteHits = 0;
for (const f of files.filter((x) => /\.(js|css|html)$/.test(x.rel))) {
  const src = read(f.p);
  for (const m of src.matchAll(remoteAsset)) {
    fail(`${f.rel} 引用外网资源：${m[1]}`);
    remoteHits++;
  }
  if (/\bimport\s*\(\s*["']/.test(src)) fail(`${f.rel} 含动态 import()：file:// 下会被 CORS 拦截`);
  const big = [...src.matchAll(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{100000,}/gi)];
  if (big.length) fail(`${f.rel} 内联了 ${big.length} 个超过 75 KB 的 base64 资源`);
}
if (!remoteHits) ok('没有任何外网 CDN / 字体 / 图片 / 音频 / 模型引用（完全离线）');
ok('没有大资源 base64 内联');

const total = files.reduce((s, f) => s + f.size, 0);
const biggest = [...files].sort((a, b) => b.size - a.size).slice(0, 4);
ok(`dist 共 ${files.length} 个文件，${kb(total)}；最大：${biggest.map((f) => `${f.rel} ${kb(f.size)}`).join('，')}`);
if (fs.statSync(path.join(dist, 'index.html')).size > 100 * 1024) warn('index.html 超过 100 KB');

// —— 4. project.json ——
let project = null;
try {
  project = JSON.parse(read(path.join(dist, 'project.json')));
  ok('project.json 是合法 JSON');
} catch (e) {
  fail(`project.json 缺失或不是合法 JSON：${e.message}`);
}
if (project) {
  if (project.type !== 'web') fail(`project.json 的 type 应为 "web"，现在是 ${project.type}`);
  if (project.file !== 'index.html') fail(`project.json 的 file 应为 "index.html"`);
  if (!project.preview) warn('project.json 没有 preview 预览图');
  else if (!fs.existsSync(path.join(dist, project.preview))) fail(`预览图 ${project.preview} 不存在`);
  else ok(`预览图 ${project.preview} 存在（${kb(fs.statSync(path.join(dist, project.preview)).size)}）`);
  const bridge = read(path.join(root, 'src/app/wallpaperBridge.ts'));
  // 属性读取的写法是 p.<key>；排除辅助函数里的 p.value
  const handled = new Set([...bridge.matchAll(/\bp\.([a-z0-9_]+)/gi)].map((m) => m[1]).filter((k) => k !== 'value'));
  // schemecolor 是 WE 自带属性；custom 只控制属性栏里“自定义内容”几项的显示（condition），不影响画面
  const builtin = new Set(['schemecolor', 'custom']);
  for (const [k, v] of Object.entries(project.general?.properties ?? {})) {
    if (v.condition && !/^[a-z0-9_]+\.value\b/i.test(v.condition)) fail(`属性 ${k} 的 condition 写法不对：${v.condition}`);
    const ref = v.condition?.match(/^([a-z0-9_]+)\.value/i)?.[1];
    if (ref && !(ref in project.general.properties)) fail(`属性 ${k} 的 condition 引用了不存在的属性 ${ref}`);
    if (!/^[a-z0-9]+$/i.test(k)) fail(`属性 key ${k} 只能用英文字母和数字（WE 规定）`);
  }
  const props = Object.keys(project.general?.properties ?? {});
  const missing = props.filter((k) => !builtin.has(k) && !handled.has(k));
  if (missing.length) fail(`project.json 里这些属性没有在 wallpaperBridge 中处理：${missing.join(', ')}`);
  else ok(`project.json 的 ${props.length} 个属性都已接到 wallpaperBridge`);
  const unused = [...handled].filter((k) => !props.includes(k));
  if (unused.length) warn(`wallpaperBridge 处理了 project.json 里没有的属性：${unused.join(', ')}`);
}

// —— 5. 私人内容（personal.js：普通脚本，壁纸启动时先于主程序执行）——
const personalPath = path.join(dist, 'personal.js');
if (!fs.existsSync(personalPath)) fail('dist 里没有 personal.js（public/personal.js 是私人内容的唯一来源）');
else if (!/<script src="\.\/personal\.js"><\/script>[\s\S]*<script src="[^"]*assets\/app\.js">/.test(html)) fail('index.html 里 personal.js 必须在主程序 assets/app.js 之前加载');
else {
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(read(personalPath), sandbox, { filename: 'personal.js', timeout: 1000 });
  } catch (e) {
    fail(`personal.js 有语法错误，壁纸会改用通用默认文字：${e.message}`);
  }
  const P = sandbox.window.CABIN_PERSONAL;
  if (P && typeof P === 'object') {
    const photos = Array.isArray(P.photos) ? P.photos : [];
    const pages = P.storybook && Array.isArray(P.storybook.pages) ? P.storybook.pages.length : 0;
    const gifts = Array.isArray(P.gifts) ? P.gifts.length : 0;
    const records = Array.isArray(P.records) ? P.records : [];
    const events = Array.isArray(P.events) ? P.events : [];
    ok(`personal.js 可正常执行：${photos.length} 张照片、绘本 ${pages} 页、${gifts} 张兑换券、${events.length} 个自定义日子、留声机歌单 ${records.length ? `${records.length} 首` : '空（用内置 12 首圣诞唱片）'}`);
    if (photos.length > 8) warn(`personal.js 写了 ${photos.length} 张照片，树上只有 8 个挂点，多出的不会显示`);
    if (pages !== 3) warn(`绘本固定 3 页（3 个立体场景），personal.js 写了 ${pages} 页：多的不显示，少的用通用文字补`);
    if (gifts !== 3) warn(`树下固定 3 个礼盒，personal.js 写了 ${gifts} 张兑换券：多的不显示，少的用通用文字补`);
    if (!P.christmasLetter || typeof P.christmasLetter.body !== 'string') warn('personal.js 没有写圣诞信（christmasLetter），圣诞当天金色礼盒里会是一句通用祝福');
    for (const e of events) if (!e || !(e.month >= 1 && e.month <= 12) || !(e.day >= 1 && e.day <= 31)) warn(`自定义日子写法不对（会被忽略）：${JSON.stringify(e)}`);
    const srcs = [...photos.map((x) => x && x.src), P.musicBox && P.musicBox.src, P.shelfPhoto, ...records.map((x) => x && x.src)].filter((x) => typeof x === 'string' && x);
    const missing = [];
    for (const s of srcs) {
      if (/^[a-z]:[\\/]|^\//i.test(s)) fail(`personal.js 里的路径 ${s} 是绝对路径，请改成相对路径（如 photos/01.jpg）`);
      else if (!fs.existsSync(path.join(dist, s))) missing.push(s);
      else ok(`私人文件 ${s} 已打包（${kb(fs.statSync(path.join(dist, s)).size)}）`);
    }
    if (missing.length) warn(`还没放进来的私人文件（运行时显示占位画 / 内置唱片和八音盒，不报错）：${missing.join('、')}`);
  } else if (!results.some((r) => r.level === 'fail' && r.msg.startsWith('personal.js'))) fail('personal.js 没有设置 window.CABIN_PERSONAL');
}

// —— 6. 写实贴图（油画 / 地毯等，代码里以 'textures/xxx.jpg' 相对路径加载）——
const srcFiles = [];
const walkSrc = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walkSrc(p);
    else if (p.endsWith('.ts')) srcFiles.push(p);
  }
};
walkSrc(path.join(root, 'src'));
const texRefs = new Set();
for (const f of srcFiles) for (const m of read(f).matchAll(/'(textures\/[^']+\.(?:jpe?g|png|webp))'/gi)) texRefs.add(m[1]);
for (const t of texRefs) {
  const p = path.join(dist, t);
  if (!fs.existsSync(p)) warn(`贴图 ${t} 不在 dist 里：会显示程序生成的占位（放进 public/${t} 后重新打包）`);
  else {
    const size = fs.statSync(p).size;
    if (size > 8 * 1024 * 1024) warn(`贴图 ${t} 有 ${kb(size)}，偏大：建议缩到长边 2048 像素、质量 85 的 jpg，启动更快`);
    else ok(`写实贴图 ${t} 已打包（${kb(size)}）`);
  }
}

// —— 7. 公开版防泄露 ——
const runPersonal = (p) => {
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(read(p), sandbox, { timeout: 1000 });
  } catch {
    /* 语法错误由第 5 项报告 */
  }
  return sandbox.window.CABIN_PERSONAL;
};
const sentences = (v, out, min = 0) => {
  if (typeof v === 'string') for (const line of v.split('\n')) if (line.trim().length >= min) out.add(line.trim());
  if (v && typeof v === 'object') for (const x of Object.values(v)) sentences(x, out, min);
  return out;
};
const priv = path.join(root, 'private');
if (!isGift && fs.existsSync(priv)) {
  const hash = (p) => crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');
  const distHashes = new Map(files.map((f) => [hash(f.p), f.rel]));
  let privFiles = 0;
  let leaks = 0;
  const walkPriv = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walkPriv(p);
      else if (e.name !== '说明.txt') {
        privFiles++;
        const hit = distHashes.get(hash(p));
        if (hit) {
          fail(`公开版里有私人文件：${hit}（和 private/${path.relative(priv, p).replace(/\\/g, '/')} 一模一样）`);
          leaks++;
        }
      }
    }
  };
  walkPriv(priv);
  if (!leaks) ok(`公开版不含 private/ 里的任何文件（核对了 ${privFiles} 个）`);
  // 礼物版 personal.js 里的每一句文字（4 个字以上）都不能出现在公开版里；公开模板里本来就有的通用句子不算
  const pp = path.join(priv, 'personal.js');
  if (fs.existsSync(pp)) {
    const mine = sentences(runPersonal(pp), new Set(), 4);
    const shared = sentences(runPersonal(path.join(root, 'public/personal.js')), new Set());
    const publicText = files.filter((f) => /\.(js|html|json|txt)$/.test(f.rel)).map((f) => read(f.p)).join('\n');
    // 文件路径（photos/01.jpg 之类）不是私人文字：公开版代码里本来就有这些默认路径
    // 源代码里本来就有的通用句子（内置默认文字，如「生日快乐」）也不算泄露
    const srcText = srcFiles.map((p) => read(p)).join('\n');
    const leaked = [...mine].filter((x) => !/^[\w./-]+\.[a-z0-9]+$/i.test(x) && !shared.has(x) && !srcText.includes(x) && publicText.includes(x));
    for (const x of leaked.slice(0, 5)) fail(`公开版里出现了礼物版的私人文字：「${x.slice(0, 30)}」`);
    if (!leaked.length) ok(`公开版不含礼物版 personal.js 里的任何私人文字（核对了 ${mine.size} 句）`);
  }
} else if (isGift) {
  warn('这是礼物版：含私人照片和文字，只拷给她用，不要上传创意工坊或 GitHub');
}

// —— 输出 ——
const icon = { ok: '✓', warn: '!', fail: '✗' };
for (const r of results) console.log(`${icon[r.level]} ${r.msg}`);
const failed = results.filter((r) => r.level === 'fail').length;
console.log(failed ? `\n自检未通过：${failed} 项需要处理` : `\n自检通过：${edition}/ 可以直接作为 Wallpaper Engine 网页壁纸使用${isGift ? '（礼物版）' : '（公开版，可以上传创意工坊）'}`);
process.exit(failed ? 1 : 0);
