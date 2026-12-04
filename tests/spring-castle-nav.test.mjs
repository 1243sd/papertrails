import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createSpringCastleWalk } from '../src/game/seasons/spring/castle-walk.js';

const data = () => JSON.parse(readFileSync(new URL('../public/models/spring/spring-sky-castle-walk.json', import.meta.url)));
const atDeck = (x, y, z) => new Vector3(x * .73, y, z * 1.23);

test('the exported spring collision mesh separates fixtures, edges and adjacent levels', () => {
  const nav = createSpringCastleWalk(data());
  try {
    const lawn = atDeck(0, 0, 4);
    assert.equal(nav.height(lawn.x, lawn.z), 0);
    assert.equal(nav.height(24, 0), null);
    const terrace = atDeck(-18, .9, 1);
    assert.equal(nav.height(terrace.x, terrace.z, 0), null);
    const step = (from, to) => nav.resolve(atDeck(...from), to[0] * .73, to[1] * 1.23);
    assert.equal(step([8.1, 0, 2], [8.8, 2]), null, 'the fountain has physical clearance');
    assert.equal(step([11.9, 0, -.2], [11.9, -1.1]), null, 'the greenhouse wall is solid');
    assert.equal(step([16.6, 0, 7], [19, 7]), null, 'manual movement cannot overrun the rim');
    const path = nav.route(lawn, terrace);
    assert.ok(path.length > 0, 'the raised observation terrace is reachable via the ramp');
    let at = lawn;
    for (const [x, z] of path) {
      const y = nav.resolve(at, x, z);
      assert.notEqual(y, null, 'every route segment is walkable');
      at = new Vector3(x, y, z);
    }
    assert.ok(Math.abs(at.y - .9) < .01);
    const detour = nav.route(atDeck(7, 0, 2), atDeck(11.4, 0, 2));
    assert.ok(detour.length > 2 && detour.some(([, z]) => z < .6 * 1.23 || z > 3.4 * 1.23), 'A* routes around the basin');
    assert.ok(nav.route(lawn, atDeck(13.9, 0, -.2)).length, 'the greenhouse entrance is reachable');
    assert.deepEqual(nav.route(lawn, atDeck(13, 0, -4)), [], 'the greenhouse interior is closed');
  } finally {
    nav.dispose();
  }
});
