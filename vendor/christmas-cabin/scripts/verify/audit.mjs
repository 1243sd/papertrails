// 体验审计验收：悬停无字反馈 / 文字提示开关 / 底部控制栏停留才出现 / 属性栏覆盖（倒计时、落款、照片文件夹）/ 闲置自动回全景 / 小丑自动缩回
// 用法: node audit.mjs <url> <outDir> <photoDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const [, , url, outDir, photoDir] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1920,1080', '--allow-file-access-from-files'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(9000);

const R = {};
const check = (name, cond, detail) => {
  R[name] = (cond ? 'PASS' : 'FAIL') + (detail !== undefined ? ` (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : '');
};
const where = (id) =>
  page.evaluate((id) => {
    const c = window.__cabin;
    const it = c.interaction.items.find((x) => x.id === id);
    const v = it.hitboxes[0].getWorldPosition(new c.camera.position.constructor()).project(c.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, id);
const hintOf = (id) => page.evaluate((id) => window.__cabin.interaction.items.find((x) => x.id === id).hint(), id);
const hintVisible = () => page.evaluate(() => !!document.querySelector('.hint.visible'));
const hudVisible = () => page.evaluate(() => document.querySelector('.hud').classList.contains('visible'));
// 最近 2 秒出生的粒子数
const freshParticles = () =>
  page.evaluate(() => {
    const p = window.__cabin.scene.getObjectByName('particle-pool');
    const now = p.material.uniforms.uTime.value;
    return [...p.geometry.attributes.aBirth.array].filter((b) => b > now - 2 && b <= now + 0.2).length;
  });
const target = () => page.evaluate(() => window.__cabin.scheduler.targetFps);
const state = () => page.evaluate(() => ({ shot: window.__cabin.rig.shot, depth: window.__cabin.interaction.depth }));

// —— 0. 私人内容来自 personal.js ——
R.personalLoaded = await page.evaluate(() => (window.CABIN_PERSONAL ? 'PASS (window.CABIN_PERSONAL 已加载)' : 'FAIL'));

// —— 0b. 背景音乐：一启动留声机就在放；先停掉（留声机放歌时会飘音符粒子，会干扰下面的粒子计数）——
const music = () => page.evaluate(() => window.__cabin.audio.status);
check('bgm_autoPlaying', (await music()).record === 'playing', await music());
await page.evaluate(() => window.__cabin.audio.stopRecord());
await sleep(3000);

// —— 1. 悬停：划过不出字、不出微光；停住 0.7s 出 3 颗微光、不升帧；文字提示默认关 ——
await page.mouse.move(960, 300);
await sleep(2500);
const tree = await where('tree');
const before = await freshParticles();
await page.mouse.move(tree.x - 200, tree.y + 120, { steps: 2 });
await page.mouse.move(tree.x + 200, tree.y + 120, { steps: 8 });
await page.mouse.move(760, 330, { steps: 2 }); // 树和油画之间的空墙（不在任何可交互物体上；画面最上沿现在是可点的花环）
await sleep(900);
check('swipeOverTree_noGlint', (await freshParticles()) === before, { before, after: await freshParticles() });
await page.mouse.move(tree.x - 60, tree.y + 150, { steps: 4 });
await sleep(1300);
const glint = (await freshParticles()) - before;
check('dwellOnTree_glint', glint >= 1 && glint <= 3, `${glint} 颗`);
check('glint_noBoost', (await target()) === 30, `target ${await target()}`);
await page.screenshot({ path: `${outDir}/01-悬停微光.png`, clip: { x: tree.x - 260, y: tree.y - 60, width: 420, height: 380 } });
await sleep(1500);
const n2 = await freshParticles();
await sleep(1200);
check('glint_onlyOncePerHover', (await freshParticles()) <= n2, { n2, later: await freshParticles() });
await page.mouse.move(960, 300, { steps: 3 });
await sleep(600);

if (process.env.QUICK) { console.log(JSON.stringify(R, null, 1)); await browser.close(); process.exit(0); }
// —— 2. 屏幕上没有任何文字 / UI（壁纸就是壁纸）：鼠标在底部停留、悬停物体时都不出现 ——
await page.mouse.move(950, 955, { steps: 2 });
for (let k = 0; k < 6; k++) { await page.mouse.move(950 + k, 955); await sleep(80); }
await sleep(900);
const tr = await where('tree');
await page.mouse.move(tr.x - 50, tr.y + 160, { steps: 3 });
await sleep(1200);
const uiText = await page.evaluate(() => [...document.querySelectorAll('#ui *')].filter((e) => !e.closest('.stats') && e.offsetParent !== null && getComputedStyle(e).opacity !== '0' && e.textContent.trim()).map((e) => e.textContent.trim()).join(' | '));
check('noScreenText', uiText === '', uiText || '(无)');
await page.mouse.move(760, 330, { steps: 3 });
await sleep(600);

// —— 3. 属性栏覆盖：自定义倒计时（黑板显示最近的一个）/ 落款 ——
const wpl = (props) => page.evaluate((p) => window.wallpaperPropertyListener.applyUserProperties(p), props);
const cd = () => page.evaluate(() => window.__cabin.calendar.nextCountdown());
const base = await cd();
check('countdown_default_nearest', base.label === '距圣诞节' || base.days === 0, base);
await wpl({ cdlabel: { value: '距纪念日' }, cddate: { value: '2-14' }, cdtoday: { value: '纪念日快乐' }, signature: { value: '测试落款' } });
await sleep(300);
check('countdown_fartherCustom_notShown', (await cd()).label === base.label, await cd());
await wpl({ cddate: { value: '12-10' } });
await sleep(300);
check('countdown_nearerCustom_shown', (await cd()).label === '距纪念日', await cd());
await wpl({ cddate: { value: '不是日期' } });
await sleep(200);
check('countdown_badDate_ignored', (await cd()).label === base.label, await cd());

// —— 4. 照片文件夹 ——
const files = fs.readdirSync(photoDir).map((f) => path.join(photoDir, f).replace(/\//g, '\\'));
const shownCount = () => page.evaluate(() => window.__cabin.scene.getObjectByName('polaroids').children.filter((o) => o.type === 'Group' && o.visible).length);
check('photos_default6', (await shownCount()) === 6, await shownCount());
await wpl({ photodir: { value: photoDir.replace(/\//g, '\\') } });
await page.evaluate((f) => window.wallpaperPropertyListener.userDirectoryFilesAddedOrChanged('photodir', f), [...files, photoDir.replace(/\//g, '\\') + '\\说明.txt']);
await sleep(2500);
check('photoDir_count', (await shownCount()) === 3, await shownCount());
check('photoDir_caption1', (await hintOf('polaroid-0')) === '拍立得 · 第一次见面', await hintOf('polaroid-0'));
check('photoDir_caption2', (await hintOf('polaroid-1')) === '拍立得 · 海边的风', await hintOf('polaroid-1'));
check('photoDir_cameraName_noCaption', (await hintOf('polaroid-2')) === '拍立得', await hintOf('polaroid-2'));
check('photoDir_hiddenSlotsNotPickable', await page.evaluate(() => !window.__cabin.interaction.items.find((x) => x.id === 'polaroid-4').enabled()));
await page.mouse.move(960, 300);
await sleep(1200);
await page.screenshot({ path: `${outDir}/03-照片文件夹-全景.png` });
// 打开第一张：正面 + 背面（超长留言自动缩字号、落款来自属性栏）
let p0 = await where('polaroid-0');
await page.mouse.move(p0.x, p0.y, { steps: 3 });
await sleep(300);
await page.mouse.click(p0.x, p0.y);
await sleep(2200);
await page.screenshot({ path: `${outDir}/04-照片正面.png` });
p0 = await where('polaroid-0');
await page.mouse.click(p0.x, p0.y);
await sleep(1400);
await page.screenshot({ path: `${outDir}/05-照片背面.png` });
await page.mouse.click(60, 150);
await sleep(2400);
await page.evaluate((f) => window.wallpaperPropertyListener.userDirectoryFilesRemoved('photodir', [f]), files[2]);
await sleep(300);
check('photoDir_removeFile', (await shownCount()) === 2, await shownCount());
await wpl({ photodir: { value: '' } });
await sleep(1500);
check('photoDir_cleared_back6', (await shownCount()) === 6, await shownCount());

// —— 5. 兑换券落款 ——
let g = await where('gift-1');
await page.mouse.move(g.x, g.y, { steps: 3 });
await sleep(300);
await page.mouse.click(g.x, g.y);
await sleep(1800);
check('coupon3D_open', await page.evaluate(() => window.__cabin.interaction.depth === 1 && window.__cabin.rig.shot === 'card' && window.__cabin.scene.getObjectByName('reading-sheet').parent.children.some((o) => o.name === 'reading-sheet' && o.visible)), await page.evaluate(() => ({ depth: window.__cabin.interaction.depth, shot: window.__cabin.rig.shot })));
await page.mouse.click(200, 200);
await sleep(1500);
check('coupon3D_closedByBlankClick', await page.evaluate(() => window.__cabin.interaction.depth === 0), await page.evaluate(() => window.__cabin.interaction.depth));


// —— 5b. 留声机（开头已停）：全景点它 → 推近特写；特写里 点留声机 = 暂停 ⇄ 接着放（接着原处），右摞 = 下一首，左摞 = 上一首；点空白退回 ——
const gp = await where('gramophone');
await page.mouse.move(gp.x, gp.y, { steps: 3 });
await sleep(300);
await page.mouse.click(gp.x, gp.y);
await sleep(2400);
check('gramophone_zoomIn', (await state()).shot === 'gramophone' && (await music()).record === 'stopped', { ...(await state()), ...(await music()) });
const clickItem = async (id) => {
  const q = await where(id);
  await page.mouse.move(q.x, q.y, { steps: 2 });
  await sleep(250);
  await page.mouse.click(q.x, q.y);
};
const recFirst = (await music()).recordIndex;
await clickItem('gramophone-play');
await sleep(2200);
check('gramophone_resumeSameRecord', (await music()).record === 'playing' && (await music()).recordIndex === Math.max(0, recFirst), await music());
await clickItem('records-next');
await sleep(1600);
const afterNext = (await music()).recordIndex;
check('gramophone_next', (await music()).record === 'playing' && afterNext === (Math.max(0, recFirst) + 1) % (await page.evaluate(() => window.__cabin.audio.recordCount)), await music());
await clickItem('records-prev');
await sleep(1600);
check('gramophone_prev', (await music()).record === 'playing' && (await music()).recordIndex === Math.max(0, recFirst), await music());
await clickItem('gramophone-play');
await sleep(1600);
check('gramophone_pause', (await music()).record === 'stopped', await music());
await clickItem('gramophone-play');
await sleep(1600);
check('gramophone_play', (await music()).record === 'playing', await music());
await page.mouse.click(200, 120);
await sleep(2400);
check('gramophone_backToOverview', (await state()).shot === 'overview' && (await state()).depth === 0, await state());
await page.evaluate(() => window.__cabin.audio.toggleMusicBox());
await sleep(800);
check('gramophone_pausedByMusicBox', (await music()).record === 'paused' && (await music()).musicBox, await music());
await page.evaluate(() => window.__cabin.audio.toggleMusicBox());
await sleep(800);
check('gramophone_resumesAfterMusicBox', (await music()).record === 'playing' && !(await music()).musicBox, await music());
// 暂停（WE setPaused）时一个声音都不留
await page.evaluate(() => window.wallpaperPropertyListener.setPaused(true));
await sleep(600);
check('audio_silentWhenPaused', (await page.evaluate(() => window.__cabin.audio.audibleCount)) === 0, await page.evaluate(() => window.__cabin.audio.debug));
await page.evaluate(() => window.wallpaperPropertyListener.setPaused(false));
await sleep(500);

// —— 6. 茶几：小丑 25 秒自动缩回；鼠标 90 秒不动自动回全景 ——
let t = await where('table');
await page.mouse.move(t.x, t.y, { steps: 3 });
await sleep(300);
await page.mouse.click(t.x, t.y);
await sleep(2400);
const j = await where('jack-in-the-box');
await page.mouse.move(j.x, j.y, { steps: 3 });
await sleep(300);
await page.mouse.click(j.x, j.y);
await sleep(2600);
check('jester_open', (await hintOf('jack-in-the-box')).includes('按回去'), await hintOf('jack-in-the-box'));
await page.mouse.move(1900, 120);
const t0 = Date.now();
await sleep(26000);
check('jester_autoClosed', (await hintOf('jack-in-the-box')).includes('摇一摇'), await hintOf('jack-in-the-box'));
check('table_stillOpenBeforeIdle', (await state()).depth === 1, await state());
await sleep(Math.max(0, 93000 - (Date.now() - t0)));
await sleep(2500);
check('idle90s_autoHome', (await state()).depth === 0 && (await state()).shot === 'overview', await state());

// —— 7. 绘本最后一页的落款（属性栏落款）——
t = await where('table');
await page.mouse.move(t.x, t.y, { steps: 3 });
await page.mouse.click(t.x, t.y);
await sleep(2400);
let b = await where('book-closed');
await page.mouse.move(b.x, b.y, { steps: 3 });
await page.mouse.click(b.x, b.y);
await sleep(2600);
for (let k = 0; k < 2; k++) {
  b = await where('book-right');
  await page.mouse.move(b.x, b.y, { steps: 2 });
  await page.mouse.click(b.x, b.y);
  await sleep(1900);
}
await page.mouse.move(1900, 100);
await sleep(600);
await page.screenshot({ path: `${outDir}/07-绘本末页.png` });

console.log(JSON.stringify(R, null, 1));
const bad = Object.entries(R).filter(([, v]) => v.startsWith('FAIL'));
console.log(bad.length ? `FAILED: ${bad.map(([k]) => k).join(', ')}` : 'ALL PASS');
console.log(logs.filter((l) => !l.startsWith('[log]') && !l.startsWith('[debug]')).slice(0, 30).join('\n') || 'no console warnings/errors');
await browser.close();
