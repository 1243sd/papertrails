import { fixturePack, openWinterMemories } from './game.browser.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function key(code) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }));
}

async function until(condition, message) {
  const start = performance.now();
  for (;;) {
    if (condition()) return;
    if (performance.now() - start >= 15_000) break;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(message);
}

export async function checkWinterCabinRoute(app, reloaded) {
  const { controls, follow, game, renderer, traveller, update, world } = app;
  const { progress, treasures, winter } = game;
  const importer = document.querySelector('#treasure-ui dialog');
  const cabin = document.querySelector('.winter-cabin');
  const winterSite = treasures.sites.find(({ id }) => id === 'winter');
  const location = [[0.97, 0.53], [-0.97, 0.53], [0, 0.91], [0.87, 0], [0, -0.87]]
    .map(([dx, dz]) => ({ x: winterSite.x + dx, z: winterSite.z + dz }))
    .find(({ x, z }) => world.clearance(x, z) > 0.14) || winterSite;
  controls.clearInput();
  traveller.teleport(location.x, location.z, 0, -1);
  update(0);
  world.settle();
  follow.snap(traveller);
  game.settle();
  update(1 / 60);
  const position = traveller.position.clone();
  if (!reloaded) {
    key('KeyI');
    const input = importer.querySelector('input[type=file]');
    const files = new DataTransfer();
    files.items.add(await fixturePack());
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => importer.textContent.includes('已导入：浏览器验收样包'), 'the winter ZIP was not stored');
    key('Escape');
  } else assert(progress.treasureCount() === 1 && progress.treasureOpened('winter'), 'the winter chest state survives a page reload');

  key('KeyF');
  if (!reloaded) {
    assert(!winter.active && game.modal(), 'the opening celebration runs before showing the cabin');
    for (let i = 0; i < 90; i++) update(1 / 60);
  }
  assert(winter.active && game.modal() && traveller.position.distanceTo(position) < .001, 'the actual chest opens the cabin and freezes map input');
  assert(await winter.ready, 'the cabin draws a first frame from the actual chest');
  assert(cabin.getAttribute('aria-label') === '雪夜来信', 'the original ZIP was loaded from local storage');
  await openWinterMemories(cabin);
  assert(cabin.querySelector('[data-caption]').textContent === '冬日纪念照', 'a version-one ZIP photo renders in the cabin');
  cabin.querySelector('[data-letter-tab]').click();
  const letter = cabin.querySelector('[data-letter]');
  assert(letter.querySelector('.winter-letter'), 'the ZIP letter remains readable');
  assert(letter.dataset.animateLetter === String(!reloaded), 'the first-read flag persists after reloading');
  key('Escape');
  assert(cabin.querySelector('[data-memory-panel]').hidden && winter.active, 'Escape from the letter returns to the cabin');
  const frame = cabin.querySelector('iframe:not([hidden])');
  assert(frame && document.activeElement === frame, 'closing memories returns keyboard focus to the cabin frame');
  const room = frame.contentWindow;
  const messages = [];
  const observe = (event) => { if (event.data?.channel === 'papertrails-cabin') messages.push(event.data.type); };
  window.addEventListener('message', observe);
  const dispatched = room.dispatchEvent(new room.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  try {
    await until(() => !winter.active && !cabin.querySelector('iframe'), 'Escape in the cabin did not release the frame and return to the map');
  } catch (error) {
    throw new Error(error.message + ' ' + JSON.stringify({
      dispatched, messages, active: winter.active, depth: room.__cabin?.interaction.depth,
      frames: [...cabin.querySelectorAll('iframe')].map((item) => item.hidden),
      visible: !document.hidden,
    }));
  } finally {
    window.removeEventListener('message', observe);
  }
  assert(document.activeElement === renderer.domElement && progress.treasureCount() === 1, 'exit preserves focus and open-chest progress');
  return reloaded ? '通过真实页面重载、重进冬箱和旧信重读' : '通过默认冬箱入口、首次开箱、旧 ZIP 和退出回地图';
}
