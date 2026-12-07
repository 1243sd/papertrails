import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSpringCastleWalk } from '../src/game/seasons/spring/castle-walk.js';

const asset = (suffix) => readFileSync(new URL(`../public/models/spring/spring-sky-castle-${suffix}`, import.meta.url));

test('the small court connects to separate decks via walkable ramps and bridges', async () => {
  const glb = asset('terraced-blockout.glb');
  const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  const point = (name) => scene.getObjectByName('ANCHOR_' + name).getWorldPosition(new Vector3());
  const nav = createSpringCastleWalk(JSON.parse(asset('walk.json')));
  try {
    const lawn = point('LANDING_POINT');
    for (const x of [-2, 0, 2]) for (const z of [-2, 0, 2]) {
      assert.equal(nav.resolve(lawn, lawn.x + x, lawn.z + z), 0, 'landing clearance in the small court');
    }
    for (const [x, z] of [[-4, 4], [4, 4], [3, 9], [-3, 9]]) {
      assert.equal(nav.height(x, z), null, 'air between platforms has no invisible walk surface');
      assert.equal(nav.resolve(lawn, x, z), null, 'walking cannot cross an open drop');
    }

    function checkRoute(from, to, description) {
      const path = nav.route(from, to);
      assert.ok(path.length > 0, description);
      let at = from;
      for (const [x, z] of path) {
        const y = nav.resolve(at, x, z);
        assert.notEqual(y, null, description);
        at = new Vector3(x, y, z);
      }
      assert.ok(at.distanceTo(to) < .02, description);
      return path;
    }

    const bow = point('ENTRY_START');
    const port = point('OBSERVATION_DECK');
    const east = point('GREENHOUSE_ENTRY');
    assert.equal(nav.height(port.x, port.z, lawn.y), null, 'cannot step directly onto the upper lookout');
    checkRoute(bow, lawn, 'lower bow to courtyard');
    checkRoute(lawn, port, 'courtyard to raised lookout');
    checkRoute(lawn, east, 'courtyard to raised conservatory terrace');
    checkRoute(port, bow, 'lookout back across the court and lower bridge');
    for (const id of ['BENCH_01', 'BENCH_02']) {
      checkRoute(lawn, point(id).add(new Vector3(0, 0, .84)), 'bench standing point');
    }
    const fountain = point('FOUNTAIN');
    const before = fountain.clone().add(new Vector3(0, 0, -1.4));
    const after = fountain.clone().add(new Vector3(0, 0, 1.55));
    assert.equal(nav.resolve(before, after.x, after.z), null, 'the fountain basin is solid');
    assert.ok(checkRoute(before, after, 'walk around the basin').length > 1);
    assert.deepEqual(nav.route(east, east.clone().add(new Vector3(0, 0, -2))), [], 'the greenhouse interior is closed');
  } finally {
    nav.dispose();
    scene.traverse((node) => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      node.material.dispose();
    });
  }
});
