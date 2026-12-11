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
  const abandoned = winter.ready;
  winter.close();
  assert(await abandoned === false && !game.modal(), 'closing during load invalidates the cabin handshake');

  const pack = await readTreasurePack(await fixturePack(2));
  winter.setPack(pack);
  winter.open();
  try {
    assert(await winter.ready === true, 'the complete cabin renders its first frame');
    assert(dialog.getAttribute('aria-label') === '雪夜来信', 'the winter pack supplies the accessible treasure name');
    const child = dialog.querySelector('iframe:not([hidden])').contentWindow;
    const cabin = child.__cabin;
    assert(cabin?.pipeline.renderer.domElement.classList.contains('ready'), 'the original cabin renderer owns the room');
    assert(cabin.audio.recordCount === 12, 'all twelve cabin records are available');
    assert(cabin.interaction.items.some(({ id }) => id === 'winter-memories'), 'a physical album opens the legacy winter pack');
    const expected = ['tree', 'fire', 'window', 'table', 'book-closed'];
    const interactions = cabin.interaction.items.map(({ id }) => id);
    assert(expected.every((id) => interactions.some((actual) => actual === id || actual.startsWith(id + '-'))),
      'the cabin retains tree, fireplace, window, table and pop-up book interactions: ' + interactions.join(', '));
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
    assert(cabin.calendar.holidayMode(new Date(2026, 11, 24, 17, 59)) !== 'christmas'
      && cabin.calendar.holidayMode(new Date(2026, 11, 24, 18)) === 'christmas'
      && cabin.calendar.fireworksLevel(new Date(2026, 11, 31, 23, 59)) > 0, 'holiday events retain the original timing');
    await capture('winter-cabin.png');

    const memories = dialog.querySelector('[data-memory-panel]');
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
    click('[data-settings]');
    await until(() => dialog.querySelector('[name="daymode"]'), 'original cabin settings did not load');
    const snowfall = dialog.querySelector('[name="snow"]');
    snowfall.click();
    await until(() => cabin.settings.get('snow') === snowfall.checked, 'snow setting did not reach the original cabin');
    snowfall.click();
    winter.escape();
    click('[data-objects]');
    await until(() => child.document.querySelector('.cabin-object-menu[open]'), 'the keyboard-accessible list should open');
    const treeMode = cabin.settings.get('treeMode');
    child.document.querySelector('[data-object="tree"]').click();
    await until(() => cabin.settings.get('treeMode') !== treeMode, 'activating a cabin prop must use the original interaction');
    child.dispatchEvent(new child.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => !winter.active && !dialog.querySelector('iframe'), 'child Escape did not restore the map and release its frame');
    assert(!game.modal() && music.on === piano && document.activeElement === renderer.domElement, 'return restores the map focus and piano preference');
  } finally {
    winter.close();
    winter.setPack(null);
  }
}
