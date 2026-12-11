import { fixturePack } from './game.browser.js';
import { readTreasurePack } from '../src/game/treasure-pack.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(condition, message) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await pause(50);
  }
  throw new Error(message);
}

export async function checkWinterStage({ game, render, update, renderer, traveller, music, audio }, capture) {
  const winter = game.winter;
  const dialog = document.querySelector('.winter-cabin');
  assert(dialog, 'the winter entrance needs a cabin dialog');
  const click = (selector) => dialog.querySelector(selector).click();
  const before = traveller.position.clone();
  const piano = music.on;
  assert(!dialog.querySelector('iframe'), 'the cabin must load only after opening');
  winter.open();
  assert(winter.active && game.modal(), 'opening locks map input before cabin readiness');
  const loader = dialog.querySelector('.cabin-load');
  assert(!loader.hidden && loader.querySelector('[role="status"]').textContent === '正在前往你的圣诞小屋', 'opening shows the sleigh loader and its caption');
  const artwork = loader.querySelector('canvas');
  assert(artwork.getContext('2d').getImageData(0, 0, artwork.width, artwork.height).data.some((channel, i) => i % 4 === 3 && channel > 0),
    'the loader draws the original Santa, sleigh and reindeer');
  click('[data-cycle-day]');
  click('[data-cycle-tree]');
  click('[data-cycle-aurora]');
  const abandoned = winter.ready;
  winter.close();
  assert(await abandoned === false && !game.modal(), 'closing during load invalidates the cabin handshake');

  const pack = await readTreasurePack(await fixturePack(2));
  winter.setPack(pack);
  winter.open();
  try {
    const flight = loader.querySelector('.cabin-flight');
    const departure = flight.getBoundingClientRect().left;
    await until(() => loader.hidden || flight.getBoundingClientRect().left > departure + 5, 'the sleigh travels from left to right while loading');
    if (!loader.hidden) await capture('winter-cabin-loading.png');
    assert(await winter.ready === true, 'the complete cabin renders its first frame');
    const toggle = dialog.querySelector('[data-toggle-controls]');
    const shortcuts = dialog.querySelector('.cabin-shortcuts');
    const nav = dialog.querySelector('.cabin-navigation');
    const returnButton = nav.querySelector('[data-exit]');
    assert(loader.hidden && !shortcuts.hidden && !nav.hidden && toggle.parentElement === nav && !returnButton.hidden,
      'the toggle and map button share the bottom navigation');
    assert(!nav.querySelector('[data-memories], [data-settings], [data-objects]'), 'the three bottom buttons have been removed');
    assert(dialog.getAttribute('aria-label') === '雪夜来信', 'the winter pack supplies the accessible treasure name');
    const child = dialog.querySelector('iframe:not([hidden])').contentWindow;
    const openObjects = () => toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', bubbles: true, cancelable: true }));
    const cabin = child.__cabin;
    assert(cabin?.pipeline.renderer.domElement.classList.contains('ready'), 'the original cabin renderer owns the room');
    assert(cabin.settings.get('dayMode') === 'night' && cabin.day.hour === 0
      && cabin.settings.get('treeMode') === 'breathe', 'every cabin entrance starts at night with breathing tree lights');
    assert(cabin.audio.recordCount === 12, 'all twelve cabin records are available');
    assert(cabin.interaction.items.some(({ id }) => id === 'winter-memories'), 'a physical album opens the legacy winter pack');
    const expected = ['tree', 'fire', 'window', 'table', 'book-closed', 'cat'];
    const interactions = cabin.interaction.items.map(({ id }) => id);
    assert(expected.every((id) => interactions.some((actual) => actual === id || actual.startsWith(id + '-'))),
      'the cabin retains tree, fireplace, window, table and pop-up book interactions: ' + interactions.join(', '));
    const coatSamples = [];
    cabin.scene.getObjectByName('sleeping-cat').traverse(({ material }) => {
      const texture = material?.map?.image;
      if (!material?.isMeshPhysicalMaterial || !texture?.getContext) return;
      const pixel = texture.getContext('2d').getImageData(8, 8, 1, 1).data;
      const { r, g, b } = material.color.getRGB(material.color.clone(), 'srgb');
      coatSamples.push(Math.max(r * pixel[0], g * pixel[1], b * pixel[2]));
    });
    assert(coatSamples.length >= 3 && coatSamples.every((value) => value < 75), 'the sleeping cat has a black body, head and tail');
    const blackCat = cabin.scene.getObjectByName('sleeping-cat');
    const tabbyCat = cabin.scene.getObjectByName('sleeping-cat-tabby');
    const tabbyInteraction = cabin.interaction.items.find(({ id }) => id === 'cat-tabby');
    assert(tabbyCat && tabbyInteraction, 'a second cat and bed are present with their own interaction');
    const coat = tabbyCat.getObjectByName('cat-body').material.map.image;
    const coatCtx = coat.getContext('2d');
    for (const y of [Math.floor(coat.height * .75), Math.floor(coat.height * .98)]) {
      const scanline = coatCtx.getImageData(0, y, coat.width, 1).data;
      let dark = 0;
      let cream = 0;
      for (let i = 0; i < scanline.length; i += 4) {
        if (scanline[i] < 57 && scanline[i + 1] < 51) dark++;
        const tint = scanline[i] - scanline[i + 2];
        if (scanline[i] > 185 && scanline[i + 1] > 177 && tint > 10 && tint < 40) cream++;
      }
      assert(dark > coat.width * .62 && cream > coat.width * .12,
        'the tabby has mostly black stripes with pale cream bands across both back and flank');
    }
    const bedSpacing = blackCat.position.distanceTo(tabbyCat.position);
    assert(bedSpacing >= .62 && bedSpacing < .85, 'the two beds are next to each other with room between them');
    const bookshelf = cabin.scene.getObjectByName('bookshelf');
    assert(Math.abs(bookshelf.rotation.y - Math.PI / 6) < .001, 'the bookshelf turns 30 degrees toward the camera');
    const books = bookshelf.children.find(({ isInstancedMesh }) => isInstancedMesh);
    const bookMatrix = books.matrix.clone();
    const bookPoint = cabin.camera.position.clone();
    for (let i = 0; i < books.count; i++) {
      books.getMatrixAt(i, bookMatrix);
      bookPoint.set(0, 0, .5).applyMatrix4(bookMatrix).applyMatrix4(books.matrixWorld).project(cabin.camera);
      assert(Math.abs(bookPoint.x) < 1 && Math.abs(bookPoint.y) < 1, `book ${i} is in the overview frame`);
    }
    let renders = 0;
    const mapRender = renderer.render;
    renderer.render = (...args) => { renders++; return mapRender.apply(renderer, args); };
    try { update(1 / 30); render(0); } finally { renderer.render = mapRender; }
    assert(renders === 0 && traveller.position.equals(before) && music.on === piano, 'cabin pauses map frames without changing the piano preference');
    if (audio.muted) assert(cabin.audio.audibleCount === 0, 'map mute applies to the cabin');
    else {
      await until(() => cabin.audio.debug.record?.playing, 'the actual cabin record must play when enabled');
      await until(() => cabin.audio.musicBass > 0, 'autoplay-fed cabin music reaches the tree-light analyzer');
    }
    assert(cabin.calendar.holidayMode(new Date(2026, 11, 24, 20, 59)) !== 'christmas'
      && cabin.calendar.holidayMode(new Date(2026, 11, 24, 21)) === 'christmas'
      && cabin.calendar.holidayMode(new Date(2026, 11, 25, 0)) === 'christmas'
      && cabin.calendar.fireworksLevel(new Date(2026, 11, 31, 23, 59)) > 0, 'Christmas starts at 21:00 on Christmas Eve and New Year fireworks still run');
    const dayShortcut = dialog.querySelector('[data-cycle-day]');
    const treeShortcut = dialog.querySelector('[data-cycle-tree]');
    const auroraShortcut = dialog.querySelector('[data-cycle-aurora]');
    assert(dayShortcut && treeShortcut && auroraShortcut, 'the cabin has all three lighting shortcuts');
    const shortcutBounds = dayShortcut.getBoundingClientRect();
    assert(shortcutBounds.width > 0 && shortcutBounds.top < 32 && shortcutBounds.left < 32
      && treeShortcut.getBoundingClientRect().top < 32 && auroraShortcut.getBoundingClientRect().top < 32,
      'all three shortcuts are visible at the top left');
    assert(dayShortcut.textContent.includes('夜晚') && treeShortcut.textContent.includes('呼吸'), 'the shortcuts reflect the opening modes');
    const sky = cabin.scene.getObjectByName('arched-window').children.find(({ material }) => material?.uniforms?.uAurA).material.uniforms;
    assert(auroraShortcut.textContent.includes('粉紫') && sky.uAurA.value.r === 1,
      'the selected palette survives closing and is applied before the first frame');
    await capture('winter-cabin-default.png');
    for (const [index, label] of [[2, '冰蓝'], [3, '黄绿'], [4, '翠绿'], [0, '青绿']]) {
      auroraShortcut.click();
      await until(() => cabin.settings.get('auroraPalette') === index, 'the aurora shortcut selects ' + label);
      assert(auroraShortcut.textContent.includes(label) && sky.uBurst.value === 1000, 'the color shortcut leaves the window Easter egg idle');
      if (index === 2) {
        await until(() => sky.uAurA.value.r < .95, 'the actual sky starts blending toward ice blue');
        cabin.animator.update(2.4);
        assert(Math.abs(sky.uAurA.value.r - .2) < .001, 'the ice blue blend reaches the intended shader color');
      }
      if (index === 4) {
        cabin.animator.update(2.4);
        assert([sky.uAurA, sky.uAurB, sky.uAurC].every(({ value }) => value.g > 3 * Math.max(value.r, value.b)),
          'the emerald palette uses green across all three visible bands');
        await new Promise((resolve) => child.requestAnimationFrame(() => child.requestAnimationFrame(resolve)));
        await capture('winter-aurora-green.png');
      }
    }
    for (const mode of ['day', 'night', 'day']) {
      await capture(undefined, { x: shortcutBounds.x + shortcutBounds.width / 2, y: shortcutBounds.y + shortcutBounds.height / 2, click: true });
      await until(() => cabin.settings.get('dayMode') === mode, 'the day shortcut selects ' + mode);
      assert(dayShortcut.textContent.includes(mode === 'night' ? '夜晚' : '白天'), 'the shortcut shows the selected time of day');
    }
    for (const [mode, label] of [['warm', '暖金'], ['vintage', '复古彩灯'], ['breathe', '呼吸']]) {
      treeShortcut.click();
      await until(() => cabin.settings.get('treeMode') === mode, 'the tree shortcut selects ' + mode);
      assert(treeShortcut.textContent.includes(label), 'the shortcut shows the selected tree-light mode');
    }
    await capture('winter-cabin.png');

    const blackHead = blackCat.getObjectByName('cat-head');
    const tabbyHead = tabbyCat.getObjectByName('cat-head');
    const blackHeadY = blackHead.position.y;
    const tabbyHeadY = tabbyHead.position.y;
    const tabbyPoint = tabbyInteraction.hitboxes[0].getWorldPosition(cabin.camera.position.clone()).project(cabin.camera);
    await capture(undefined, {
      x: (tabbyPoint.x + 1) / 2 * child.innerWidth, y: (1 - tabbyPoint.y) / 2 * child.innerHeight, click: true,
    });
    await until(() => tabbyHead.position.y > tabbyHeadY + .01, 'clicking the tabby lifts its head');
    assert(Math.abs(blackHead.position.y - blackHeadY) < .008, 'petting the tabby does not animate the black cat');

    const memories = dialog.querySelector('[data-memory-panel]');
    const corner = { x: child.innerWidth - 2, y: child.innerHeight - 2 };
    const roomCenter = { x: child.innerWidth / 2, y: child.innerHeight / 2 };
    const toggleBounds = toggle.getBoundingClientRect();
    const togglePoint = { x: toggleBounds.x + toggleBounds.width / 2, y: toggleBounds.y + toggleBounds.height / 2 };
    assert(getComputedStyle(nav).opacity === '0', 'the bottom navigation is concealed while the pointer is in the room');
    await capture('winter-cabin-corner-controls.png', corner);
    assert(getComputedStyle(nav).opacity === '1', 'hovering the corner reveals both buttons');
    await capture(undefined, { ...togglePoint, click: true });
    assert(shortcuts.hidden && returnButton.hidden && !nav.hidden && toggle.textContent === '显示按钮', 'hiding the controls leaves the corner restore button available');
    await capture('winter-cabin-controls-hidden.png', roomCenter);
    assert(getComputedStyle(nav).opacity === '0', 'moving away conceals the restore button even after clicking it');
    await capture('winter-cabin-corner-restore.png', corner);
    assert(getComputedStyle(nav).opacity === '1', 'the bottom corner still reveals the restore button');
    {
      const prop = cabin.interaction.items.find(({ id }) => id === 'winter-memories').hitboxes[0];
      const point = prop.getWorldPosition(cabin.camera.position.clone()).project(cabin.camera);
      await capture(undefined, {
        x: (point.x + 1) / 2 * child.innerWidth, y: (1 - point.y) / 2 * child.innerHeight, click: true,
      });
      await until(() => !memories.hidden, 'clicking the physical bookshelf album must open winter memories');
    }
    assert(memories.querySelector('img') && !memories.hidden, 'the original collection opens above the room');
    assert(memories.querySelector('[data-caption]').textContent.includes('月光落在雪地上'),
      'both single-photo and multi-photo ZIPs remain readable');
    {
      click('[data-next]');
      click('[data-next]');
      click('[data-next]');
      click('[data-play-video]');
      const video = memories.querySelector('video');
      assert(video?.src.startsWith('blob:') && video.muted === audio.muted, 'video loads locally and inherits mute');
      await video.play();
      if (!audio.muted) await until(() => !cabin.audio.debug.record?.playing, 'video must pause the cabin record');
      winter.escape();
      assert(video.paused && !video.hasAttribute('src') && !memories.hidden && winter.active && memories.querySelector('[data-play-video]'),
        'the first Escape releases the video and returns to the same album entry');
      if (!audio.muted) await until(() => cabin.audio.debug.record?.playing, 'closing video must resume the cabin record');
    }
    click('[data-letter-tab]');
    assert(memories.querySelector('.winter-letter').textContent.includes('今晚雪落在窗沿'), 'the original letter is readable');
    winter.escape();
    assert(shortcuts.hidden && returnButton.hidden && !nav.hidden, 'closing the album preserves the hidden controls');
    toggle.focus();
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
    await until(() => dialog.querySelector('[name="daymode"]'), 'original cabin settings did not load');
    assert(dialog.querySelector('[name="daymode"]').value === 'day', 'the day shortcut and settings share the selected mode');
    assert(dialog.querySelector('[name="treemode"]').value === 'breathe', 'the tree shortcut and settings share the selected mode');
    const daySetting = dialog.querySelector('[name="daymode"]');
    daySetting.value = 'night';
    daySetting.dispatchEvent(new Event('change', { bubbles: true }));
    const snowfall = dialog.querySelector('[name="snow"]');
    snowfall.click();
    await until(() => cabin.settings.get('snow') === snowfall.checked, 'snow setting did not reach the original cabin');
    snowfall.click();
    winter.escape();
    assert(shortcuts.hidden && !nav.hidden, 'closing settings restores the corner toggle with the controls still hidden');
    toggle.click();
    assert(!shortcuts.hidden && !returnButton.hidden && toggle.textContent === '隐藏按钮', 'the toggle restores the remaining controls');
    assert(dayShortcut.textContent.includes('夜晚'), 'changing the day setting updates the shortcut');
    await capture('winter-cabin-night.png');
    openObjects();
    await until(() => child.document.querySelector('.cabin-object-menu[open]'), 'the keyboard-accessible list should open');
    const treeMode = cabin.settings.get('treeMode');
    child.document.querySelector('[data-object="tree"]').click();
    await until(() => cabin.settings.get('treeMode') !== treeMode, 'activating a cabin prop must use the original interaction');
    await until(() => treeShortcut.textContent.includes('暖金'), 'clicking the tree updates the shortcut');
    openObjects();
    await until(() => child.document.querySelector('.cabin-object-menu[open] [data-object="window"]'), 'window is available in the object list');
    child.document.querySelector('[data-object="window"]').click();
    await until(() => auroraShortcut.textContent.includes('粉紫') && sky.uBurst.value < 1000,
      'clicking the window still triggers the light sweep and updates the aurora shortcut');

    openObjects();
    await until(() => child.document.querySelector('.cabin-object-menu[open] [data-object="table"]'), 'table is available in the object list');
    child.document.querySelector('[data-object="table"]').click();
    cabin.animator.update(2);
    assert(cabin.rig.shot === 'table' && !cabin.rig.isMoving, 'the table close-up finishes');
    const nutcracker = cabin.scene.getObjectByName('nutcracker');
    const body = nutcracker.children.find(({ userData }) => userData.dynamic);
    const jaw = body.children.find(({ isGroup, userData }) => isGroup && userData.dynamic);
    openObjects();
    await until(() => child.document.querySelector('.cabin-object-menu[open] [data-object="nutcracker"]'),
      'the nutcracker is available in the table close-up');
    child.document.querySelector('[data-object="nutcracker"]').click();
    // Step the same animation clock independently of the headless renderer's frame rate.
    cabin.animator.update(.2);
    assert(jaw.rotation.x > .5 && body.position.y > 0, 'the activated nutcracker opens its jaw as it jumps');
    cabin.animator.update(.1975);
    assert(Math.abs(jaw.rotation.x) < .001, 'the nutcracker closes its jaw');
    cabin.animator.update(.175);
    assert(jaw.rotation.x > .5, 'the nutcracker opens its jaw a second time');
    cabin.animator.update(.2);
    assert(jaw.rotation.x === 0 && body.position.y === 0, 'the nutcracker returns to its starting pose');
    child.dispatchEvent(new child.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    cabin.animator.update(2);
    assert(cabin.rig.shot === 'overview' && !cabin.rig.isMoving, 'Escape returns from the table close-up to the overview');
    child.dispatchEvent(new child.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => !winter.active && !dialog.querySelector('iframe'), 'child Escape did not restore the map and release its frame');
    assert(!game.modal() && music.on === piano && document.activeElement === renderer.domElement, 'return restores the map focus and piano preference');
  } finally {
    winter.close();
    winter.setPack(null);
  }
}
