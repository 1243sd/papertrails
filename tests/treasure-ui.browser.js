import { createTreasureUI } from '../src/game/treasure-ui.js';
import { unzipSync } from 'fflate';
import { fixturePack } from './game.browser.js';
import { createCabinSettings } from '../src/game/winter/cabin-settings.js';
import { contentFilename, exportTreasureContent, loadProjectTreasureContent, readTreasureContent } from '../src/game/treasure-content.js';
import '../src/game/treasure.css';

export async function checkTreasureUI() {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const root = document.createElement('div');
  root.id = 'treasure-ui';
  document.body.replaceChildren(root);
  const artwork = document.createElement('canvas');
  artwork.width = 320; artwork.height = 180;
  const ctx = artwork.getContext('2d');
  ctx.fillStyle = '#deadc1'; ctx.fillRect(0, 0, 320, 180);
  ctx.fillStyle = '#ffece3'; ctx.fillRect(18, 18, 284, 144);
  const blob = await new Promise((resolve) => artwork.toBlob(resolve));
  let saved;
  const cabin = createCabinSettings(document.createElement('div'), { quality: () => 'medium', onChange() {} });
  const ui = createTreasureUI(root, () => {}, {
    getCabinMedia: cabin.mediaControls,
    storage: {
      load: async () => ({
        manifest: { title: '测试宝藏', treasures: {
          spring: { title: '测试春日宝藏', image: 'images/spring.png', message: '春日文字' },
        } },
        images: { 'images/spring.png': blob },
      }),
      async replace(pack) { saved = pack; },
      dispose() {},
    },
  });
  const dialog = root.querySelector('dialog');
  const stage = dialog.querySelector('.treasure-stage');
  try {
    await Promise.resolve();
    ui.showImport();
    const cards = [...dialog.querySelectorAll('.treasure-import-card')];
    assert(cards.length === 4, '导入页应分别展示四季宝箱');
    assert(cards[0].textContent.includes('广场上的回忆相框') &&
      cards[0].textContent.includes('广场上的植物铭牌') && cards[0].textContent.includes('春日文字'),
    '春日卡片应显示照片和正文各自的具体去处');
    assert(cards[2].textContent.includes('第六张长椅旁') && cards[3].textContent.includes('书架「冬日回忆」')
      && cards[3].textContent.includes('未导入'), '尚未填充的宝箱也应提供游戏内路径');
    dialog.querySelector('#treasure-tab-spring').click();
    const importPreview = cards[0].querySelector('img');
    await importPreview.decode();
    ui.close();
    assert(await fetch(importPreview.src).then(() => false, () => true), '离开导入页应释放照片缩略图');
    ui.showTreasure('spring', { title: '春日宝箱', color: '#e9a8b5' });
    const photo = dialog.querySelector('img');
    await photo.decode();
    assert(photo.naturalWidth === 320 && photo.naturalHeight === 180 && getComputedStyle(photo).objectFit === 'contain', '春季照片应按原比例显示');
    const oldUrl = photo.src;
    const companions = dialog.querySelector('.treasure-companions');
    assert(companions?.getAttribute('aria-hidden') === 'true', '宝藏弹窗需要显示不影响读屏的猫咪装饰');
    const cats = [...companions.querySelectorAll('canvas')];
    assert(cats.length === 2, '每个宝藏弹窗应有两只陪伴猫');
    const pixels = (cat) => [...cat.getContext('2d').getImageData(0, 0, cat.width, cat.height).data];
    async function waitForCats() {
      for (let i = 0; i < 120 && companions.hidden; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      assert(!companions.hidden, '猫咪贴图应完成加载');
    }
    await waitForCats();
    assert(companions.parentElement.matches('.treasure-header'), '春季猫咪应在页眉作为贴纸');
    const firstFrames = cats.map(pixels);
    assert(firstFrames.every((frame) => frame.some((channel) => channel > 0)), '两只猫均应绘制出独立透明贴图');
    assert(firstFrames[0].some((channel, i) => channel !== firstFrames[1][i]), '两只猫需要分别使用对应毛色的立绘');
    ui.close();
    assert(await fetch(oldUrl).then(() => false, () => true), '关闭时应释放照片 Object URL');
    assert(companions.hidden, '弹窗关闭后应停止并隐藏猫咪动画');
    assert(stage.hidden && !stage.querySelector('.treasure-stage-flake'), '关闭时应停下舞台和天气');
    let previous;
    for (const id of ['spring', 'spring', 'summer', 'autumn']) {
      ui.showTreasure(id, { title: '季节宝藏', color: '#e9a8b5' });
      await waitForCats();
      assert(companions.parentElement.matches('.treasure-header'), id + ' 的猫咪应作为顶部贴纸');
      assert(stage.dataset.scene === id && stage.querySelector(id === 'summer' ? '.treasure-stage-sun' : '.treasure-stage-flake'), id + ' 应有对应的天气效果');
      assert(stage.querySelector(`.treasure-stage-trim[data-season="${id}"]`), id + ' 纸页应有对应装饰');
      if (id === 'summer' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        assert(getComputedStyle(stage.querySelector('.treasure-stage-sun'), '::after').animationName === 'stage-rays', '夏季的光芒应有明暗动画');
      }
      for (let i = 0; i < 120 && !stage.dataset.pose; i++) await new Promise(requestAnimationFrame);
      assert(stage.dataset.pose, id + ' 的角色动作应加载完成');
      if (id === 'autumn') {
        for (let i = 0; i < 150 && stage.dataset.pose !== 'catch'; i++) await new Promise(requestAnimationFrame);
        assert(stage.dataset.pose === 'catch', '秋季角色走入后应伸手接枫叶');
      }
      const poses = cats.map(pixels);
      if (previous) assert(poses.every((pose, i) => pose.some((value, j) => value !== previous[i][j])), '重开或切换季节应更换两只猫的动作');
      await new Promise((resolve) => requestAnimationFrame(resolve));
      assert(cats.every((cat, i) => pixels(cat).every((value, j) => value === poses[i][j])), '贴纸姿势应在弹窗内保持固定');
      previous = poses;
      ui.close();
    }
    ui.showImport();
    const input = dialog.querySelector('input[type=file]');
    async function choose(file, status) {
      const files = new DataTransfer();
      files.items.add(file);
      input.files = files.files;
      input.dispatchEvent(new Event('change'));
      for (let i = 0; i < 300 && !dialog.textContent.includes(status); i++) await new Promise(requestAnimationFrame);
      assert(dialog.textContent.includes(status), '导入状态未更新');
    }
    await choose(await fixturePack(), '已导入：浏览器验收样包');
    assert(dialog.querySelectorAll('.treasure-import-state[data-filled="true"]').length === 4,
      '四季卡片应显示成功导入的内容');
    const springBefore = saved.manifest.treasures.spring.image;
    dialog.querySelector('#treasure-tab-autumn').click();
    assert(cards[0].hidden && !cards[2].hidden, '切换标签只显示当前季节');
    const sticker = cards[2].querySelector('input[aria-label*="聊天里的贴纸"]');
    const selected = new DataTransfer();
    selected.items.add(new File([blob], 'only-for-first-chat.png', { type: 'image/png' }));
    sticker.files = selected.files;
    sticker.dispatchEvent(new Event('change'));
    for (let i = 0; i < 300 && !dialog.textContent.includes('已保存到这里'); i++) {
      await new Promise(requestAnimationFrame);
    }
    const stickerPath = saved.manifest.treasures.autumn.memories?.firstChat?.sticker;
    assert(stickerPath?.endsWith('/only-for-first-chat.png') && saved.images[stickerPath]?.size === blob.size &&
      saved.manifest.treasures.spring.image === springBefore, '单张图片只能写入点选的秋日初识贴纸');
    async function edit(card, control, values, verify) {
      const details = [...card.querySelectorAll('.treasure-slot-editor')].find(control);
      details.open = true;
      const form = details.querySelector('form');
      for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
      form.requestSubmit();
      for (let i = 0; i < 300 && !verify(); i++) await new Promise(requestAnimationFrame);
      assert(verify(), '编辑应保存到当前宝箱和位置');
    }
    dialog.querySelector('#treasure-tab-spring').click();
    await edit(cards[0], editor => editor.querySelector('[name=title]'),
      { title: '我的春天', body: '写给植物铭牌' }, () => saved.manifest.treasures.spring.message === '写给植物铭牌');
    assert(saved.manifest.treasures.spring.image === springBefore, '编辑铭牌不应替换相框');
    dialog.querySelector('#treasure-tab-winter').click();
    await edit(cards[3], editor => editor.querySelector('[name=salutation]'),
      { salutation: '你好', body: '冬日第一段\n\n冬日第二段', signature: '我们' },
      () => saved.manifest.treasures.winter.letter.paragraphs[1] === '冬日第二段');
    await edit(cards[3], editor => editor.querySelector('[name=caption]'),
      { caption: '窗边的照片' }, () => saved.manifest.treasures.winter.photos?.[0]?.caption === '窗边的照片');
    assert(cards[3].textContent.includes('小屋里的相框、绘本和唱片') && cards[3].querySelector('[webkitdirectory]'),
      '按 I 应能管理小屋照片和私人内容文件夹');
    const videoFiles = unzipSync(new Uint8Array(await (await fixturePack(2)).arrayBuffer()));
    const videoPath = Object.keys(videoFiles).find(path => path.endsWith('.webm'));
    const videoInput = cards[3].querySelector('input[aria-label*="相册里的视频"]');
    const videoSelection = new DataTransfer();
    videoSelection.items.add(new File([videoFiles[videoPath]], 'winter-only.webm', { type: 'video/webm' }));
    videoInput.files = videoSelection.files;
    videoInput.dispatchEvent(new Event('change'));
    for (let i = 0; i < 360 && !saved.manifest.treasures.winter.videos?.length; i++) {
      await new Promise(requestAnimationFrame);
    }
    const video = saved.manifest.treasures.winter.videos?.[0]?.video;
    assert(video?.endsWith('/winter-only.webm') && saved.videos[video] && saved.manifest.treasures.winter.photos.length === 1,
      '在冬日视频位置导入 WebM 应保留相册照片和来信');
    const exported = await exportTreasureContent(saved, { photos: [new File([blob], 'frame.png')], personal: null });
    const restored = await readTreasureContent(exported);
    assert(restored.pack.manifest.treasures.spring.message === '写给植物铭牌' &&
      restored.pack.videos[video].size === saved.videos[video].size && restored.cabin.photos[0].size === blob.size,
      'JSON 应包含文字、实际视频和独立小屋照片');
    await choose(new File([exported], 'treasure-content.json'), '已导入：浏览器验收样包');
    const originalPicker = window.showSaveFilePicker;
    let downloaded;
    try {
      window.showSaveFilePicker = async ({ suggestedName }) => {
        assert(suggestedName === contentFilename, '默认导出文件名应与项目入口一致');
        return { createWritable: async () => ({ write: async file => { downloaded = file; }, close: async () => {} }) };
      };
      [...dialog.querySelectorAll('button')].find(button => button.textContent === '导出 JSON').click();
      for (let i = 0; i < 360 && !dialog.textContent.includes('已导出 ' + contentFilename); i++) {
        await new Promise(requestAnimationFrame);
      }
      assert(downloaded instanceof Blob && dialog.textContent.includes('已导出 ' + contentFilename), '界面应能导出实际 JSON');
    } finally { window.showSaveFilePicker = originalPicker; }
    const filename = cards[0].querySelector('.treasure-import-filename').textContent;
    await choose(new File(['bad'], 'invalid.zip'), '请选择有效的 ZIP');
    assert(cards[0].querySelector('.treasure-import-filename').textContent === filename,
      '无效 ZIP 不应覆盖原有照片与去处');
    ui.close();
    let firstPack;
    const empty = createTreasureUI(root, () => {}, {
      onPack(pack) { firstPack = pack; },
      storage: { async load() { return null; }, async replace() {}, dispose() {} },
    });
    try {
      empty.showImport();
      const fresh = root.querySelector('dialog[open]');
      fresh.querySelector('#treasure-tab-spring').click();
      const frame = fresh.querySelector('input[aria-label*="回忆相框"]');
      const frameFiles = new DataTransfer();
      frameFiles.items.add(new File([blob], 'for-the-frame.png', { type: 'image/png' }));
      frame.files = frameFiles.files;
      frame.dispatchEvent(new Event('change'));
      for (let i = 0; i < 300 && !firstPack; i++) await new Promise(requestAnimationFrame);
      const treasures = firstPack?.manifest.treasures;
      assert(treasures?.spring?.image && Object.keys(treasures).length === 1 &&
        firstPack.images[treasures.spring.image]?.size === blob.size,
      '没有 ZIP 时也应能把照片直接存到春日相框');
    } finally { empty.dispose(); }
    const fetchBefore = window.fetch;
    let projectPack;
    const project = createTreasureUI(root, () => {}, {
      onPack(pack) { projectPack = pack; },
      storage: { async load() { return null; }, async replace() {}, dispose() {} },
      loadProjectContent: loadProjectTreasureContent,
    });
    try {
      window.fetch = (resource, options) => String(resource).endsWith('/' + contentFilename)
        ? Promise.resolve(new Response(downloaded, { headers: { 'Content-Type': 'application/json' } }))
        : fetchBefore(resource, options);
      for (let i = 0; i < 360 && projectPack === undefined; i++) await new Promise(requestAnimationFrame);
      assert(projectPack?.manifest.treasures.spring.message === '写给植物铭牌' && projectPack.videos[video],
        '启动时应自动从项目 JSON 恢复内容');
    } finally {
      window.fetch = fetchBefore;
      project.dispose();
    }
    return '四季标签、文字与媒体编辑、JSON 导入导出及项目文件启动读取均通过';
  } finally { ui.dispose(); cabin.dispose(); root.remove(); }
}
