const assert = (ok, message) => { if (!ok) throw new Error(message); };

export async function checkScenePreload({ game, renderer, music }) {
  const focus = document.activeElement;
  const piano = music.on;
  const warm = game.preloadScenes();
  assert(warm === game.preloadScenes(), 'all callers share one background warmup');
  await warm;
  assert(!game.treasureScene() && !game.modal() && document.activeElement === focus && music.on === piano,
    'preloading leaves the map active and preserves focus and music');
  assert(!document.querySelector('.winter-cabin iframe'), 'preloading the cabin does not launch its renderer');

  const loaded = performance.getEntriesByType('resource').map(({ name }) => new URL(name).pathname);
  const count = (pattern) => loaded.filter((name) => pattern.test(name)).length;
  assert(count(/\/winter-cabin\/assets\/app\.js$/), 'the winter script loads while the cabin stays closed');
  assert(count(/\/game\/seasons\/autumn\/art\/lane\.webp$/), 'autumn artwork loads on the map');
  const castle = /\/spring-sky-castle-stacked-tree-detail\.glb$/;
  assert(count(castle) === 1, 'spring loads the castle once on the map');
  assert(await game.summer.preload() && !game.summer.active, 'the existing summer stage and renderer warmup complete on the map');

  game.spring.open();
  try {
    await game.spring.ready;
    assert(performance.getEntriesByType('resource').filter(({ name }) => castle.test(new URL(name).pathname)).length === 1,
      'opening spring reuses its prepared castle');
  } finally {
    game.spring.close();
  }
  game.autumn.open();
  try {
    assert(document.querySelector('.autumn-avenue').dataset.state === 'INTRO', 'the prepared autumn avenue still starts its intro on entry');
  } finally {
    game.autumn.close();
  }
  assert(!game.treasureScene() && document.activeElement === renderer.domElement, 'closing a preloaded scene returns focus to the map');
}
