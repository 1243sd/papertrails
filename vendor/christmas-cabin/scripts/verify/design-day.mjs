import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [, , dir, out] = process.argv;
const im = (n) => 'data:image/png;base64,' + fs.readFileSync(`${dir}/${n}.png`).toString('base64');
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage();
await p.setViewport({ width: 1600, height: 900 });
const items = [
  ['#ffd27a', '① 阳光从拱形窗斜射进来（主光）', '清晨低角度的太阳在窗外，后墙挡住、只有窗洞透光：地上一块真实的窗格光斑和家具投影，树梢、扶手椅、礼盒边缘被逆光勾出一圈金边。光斑和影子跟着太阳走：早上长、偏金，中午短、偏白，下午换个方向又变长。阴影只在太阳挪动时重画（约 10 分钟一次），不违反「阴影不每帧重画」。'],
  ['#a8c8ff', '② 正面补光改成雪地反上来的冷柔光', '上一轮为了提亮加的是正面平光，所有东西一样亮、没有明暗，这正是廉价感的主要来源。改成偏冷、偏弱的柔光，正面依然看得清，但有了朝光面 / 背光面，暖阳和冷影形成冷暖对比。整体亮度和现在差不多（实测原型 67～71，现在 62～70）。'],
  ['#ffe9b0', '③ 透窗的光束 + 光束里的浮尘', '几道从窗洞斜射到地毯上的柔和光束（两端淡出），空气浮尘集中在光束里慢慢飘。这是“早晨”最直接的信号，也是电影里冬日清晨的标准画面。'],
  ['#d9c2a0', '④ 白天的胶片调色', '白天饱和度降约 20%，对比柔一点，高光偏暖、暗部偏冷。大红窗帘、礼盒、拐杖糖、墨绿墙纸不再像塑料玩具；夜晚的调色不变。'],
  ['#9fe0a8', '⑤ 圣诞树白天的质感（廉价感专项）', '现在的树枝是平面卡片：颜色单一的深绿、边缘锯齿，白天一照就像剪纸。改：针叶由内到外的明暗（靠树干暗、枝梢亮）、几种绿色随机混合、枝梢逆光透亮；边缘抗锯齿。树灯白天保持点亮但柔和。'],
  ['#ffb3c0', '⑥ 圣诞早晨的小细节（克制）', '窗玻璃边缘的晨霜被阳光照到时闪一下；壁炉白天是小火 + 一缕上升的青烟；茶几上的热可可冒热气（已有）。不加新的大件，避免画面变杂。'],
];
await p.setContent(`<style>
body{margin:0;background:#16120f;color:#eee;font:15px/1.6 "Microsoft YaHei",sans-serif;padding:20px 24px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:14.5px;color:#bbb;font-weight:normal;margin:0 0 14px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px}.g img{width:100%;border-radius:6px;display:block}.cap{font-size:13px;color:#aaa;margin:3px 0 6px}
.row{display:flex;gap:16px;margin-top:6px}.row img{width:300px;border-radius:6px}
.lg{display:grid;grid-template-columns:1fr 1fr;gap:10px 24px;margin-top:10px}.it b{display:block}.it p{margin:2px 0 0;color:#ccc;font-size:13.5px}
.note{margin-top:12px;padding:10px 14px;background:#231c16;border-radius:6px;color:#d8cbb8;font-size:13.5px}
</style>
<h1>设计稿：白天 / 早晨（待确认，未写代码）</h1>
<h2>问题：白天屋里亮了，但光是“从镜头正面平打”的——没有方向、没有影子、颜色过饱和，建模的瑕疵全露出来，看着廉价。思路：让光有方向（阳光从窗户斜射进来）、空气里有光、颜色像胶片，而不是靠调暗。</h2>
<div class="g">
<div><img src="${im('now0830')}"><div class="cap">现在 · 早上 8:30（正面平光，颜色偏艳）</div></div>
<div><img src="${im('p0830')}"><div class="cap">原型 · 早上 8:30（在现有场景里临时加光、影、光束、调色渲染出来的，不是手绘）</div></div>
<div><img src="${im('now1300')}"><div class="cap">现在 · 中午 13:00</div></div>
<div><img src="${im('p1300')}"><div class="cap">原型 · 中午 13:00</div></div>
</div>
<div class="row"><img src="${im('tree2x')}"><div style="flex:1"><b style="color:#9fe0a8">白天暴露的建模问题（2 倍放大）</b><p style="color:#ccc;font-size:13.5px;margin:4px 0">圣诞树枝叶是一片片平面卡片：同一种深绿、边缘锯齿、没有里外明暗，夜里靠灯光盖住，白天就像剪纸。这是白天廉价感的第二大来源（第一是平光）。<br>原型只是方向示意，还有两个已知粗糙处：后墙暂时没参与挡光（书架侧面多了一道不该有的亮光）、光束还偏弱，正式做时会处理。</p></div></div>
<div class="lg">${items.map(([c, t, d]) => `<div class="it"><b style="color:${c}">${t}</b><p>${d}</p></div>`).join('')}</div>
<div class="note">性能：新增一盏投影的太阳光，阴影只在太阳位置变化时重画（约 10 分钟一次）；光束几块透明面片，浮尘复用现有粒子；调色并入现有的最终调色 pass。夜晚画面完全不变。做完逐个时段 2 倍放大检查，再交付。</div>`);
await new Promise((r) => setTimeout(r, 600));
await p.screenshot({ path: out, fullPage: true });
await b.close();
