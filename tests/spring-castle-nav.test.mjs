import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createSpringCastleWalk } from '../src/game/seasons/spring/castle-walk.js';

const asset = (suffix) => readFileSync(new URL(`../public/models/spring/spring-sky-castle-${suffix}`, import.meta.url));

test('the new rear garden supports landing and exploration without open drops', () => {
  const glb = asset('stacked-tree-detail.glb');
  const { nodes, scenes, scene } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const roots = scenes[scene].nodes.map((index) => nodes[index]);
  const point = (name) => {
    const anchor = roots.find((node) => node.name === 'ANCHOR_' + name);
    assert.ok(anchor, 'the GLB has an untransformed root anchor for ' + name);
    return new Vector3(...anchor.translation);
  };
  const nav = createSpringCastleWalk(JSON.parse(asset('stacked-tree-detail.json')));
  try {
    const lawn = point('LANDING_POINT');
    assert.equal(lawn.y,9,'the garden landing is at the level of the metal castle terrace');
    for (const x of [-2, 0, 2]) for (const z of [-2, 0, 2]) {
      assert.equal(nav.resolve(lawn, lawn.x + x, lawn.z + z), lawn.y, 'landing clearance in the rear lawn');
    }
    for (const [x, z] of [[-8,-8],[8,-8],[0,-22.5]]) {
      assert.equal(nav.height(x, z), null, 'air outside the garden has no invisible walk surface');
      assert.equal(nav.resolve(lawn, x, z), null, 'walking cannot cross the garden guardrail');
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
    assert.equal(nav.resolve(bow,bow.x,bow.z),bow.y,'the original bow take-off pad remains walkable');
    assert.equal(nav.resolve(bow,lawn.x,lawn.z),null,'the new house mass blocks direct traversal from the bow');
    checkRoute(lawn, port, 'rear lawn to the west lookout');
    checkRoute(lawn, east.clone().add(new Vector3(0, 0, .75)), 'rear lawn to the conservatory door');
    assert.equal(nav.height(0,-10.85),null,'the trunk passes through a genuine opening in the walk surface');
    const beyondTree = new Vector3(0,lawn.y,-13.8);
    assert.equal(nav.resolve(lawn,beyondTree.x,beyondTree.z),null,'the character cannot cross the tree well');
    assert.ok(checkRoute(lawn,beyondTree,'path around the tree through the same garden').length>1);
    const balcony = point('STERN_STAIR_LANDING');
    checkRoute(lawn,balcony,'the long stern stair connects the garden to the exposed tree roots');
    checkRoute(balcony,lawn,'the curved stern stairs are walkable in both directions');
    for (const id of ['BENCH_01', 'BENCH_02']) {
      checkRoute(lawn, point(id).add(new Vector3(0, 0, .84)), 'bench standing point');
    }
    const fountain = point('FOUNTAIN');
    const before = fountain.clone().add(new Vector3(0, 0, -1.4));
    const after = fountain.clone().add(new Vector3(0, 0, 1.55));
    assert.equal(nav.resolve(before, after.x, after.z), null, 'the fountain basin is solid');
    assert.ok(checkRoute(before, after, 'walk around the basin').length > 1);
    const doorway = east.clone().add(new Vector3(0, 0, .75));
    assert.equal(nav.resolve(doorway,east.x,east.z-2),null,'the greenhouse interior is closed');
  } finally {
    nav.dispose();
  }
});
