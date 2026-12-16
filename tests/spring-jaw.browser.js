const assert = (ok, message) => { if (!ok) throw new Error(message); };

async function recordBites(renderer, render, frame, bite, scene) {
  const assembly = scene.getObjectByName('Bow_Assembly');
  const parts = new Set();
  assembly.traverse((node) => parts.add(node));
  const hidden = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible && !parts.has(node)) {
      hidden.push(node);
      node.visible = false;
    }
  });
  const shadows = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  const stream = renderer.domElement.captureStream(0);
  const [track] = stream.getVideoTracks();
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
  const chunks = [];
  const stopped = new Promise((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    recorder.onstop = resolve;
    recorder.onerror = ({ error }) => reject(error);
  });
  recorder.start();
  try {
    for (let cycle = 0; cycle < 10; cycle++) {
      bite();
      for (let i = 0; i < 24; i++) {
        frame(1 / 20);
        track.requestFrame();
        render(0);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
  } finally {
    recorder.stop();
    try { await stopped; } finally {
      track.stop();
      renderer.shadowMap.enabled = shadows;
      for (const node of hidden) node.visible = true;
    }
  }
  const blob = new Blob(chunks, { type: 'video/webm' });
  assert(blob.size > 1000, 'Jaw preview recording is empty');
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function checkSpringJaw({ game, update, render, renderer }, capture, record) {
  const dialog = document.querySelector('.spring-garden');
  const spring = game.spring;
  const button = (action) => dialog.querySelector(`[data-action="${action}"]`);
  const frames = (count) => { for (let i = 0; i < count; i++) update(1 / 60); };
  let scene;
  const originalRender = renderer.render;
  renderer.render = function (object, ...args) {
    if (object.name === 'spring-garden') scene = object;
    return originalRender.call(this, object, ...args);
  };
  try {
    assert(spring.active, 'The springJaw URL should open the preview');
    await spring.ready;
    frames(34);
    render(0);
    const panel = dialog.querySelector('.spring-jaw-controls');
    assert(dialog.dataset.state === 'BOARD_PROMPT' && panel && !panel.hidden, 'The jaw panel should open at the boarding prompt');
    const angle = panel.querySelector('input[type="range"]');
    const object = (name) => scene.getObjectByName(name);
    const pivot = object('Bow_JawPivot');
    const actor = object('spring-traveller');
    const moving = [pivot, object('Hinge_Left_RotatingPin'), object('Hinge_Right_RotatingPin'), object('Mouth_InnerRotor')];
    const rods = [object('Actuator_Left_Rod'), object('Actuator_Right_Rod')];
    assert(moving.every(Boolean) && rods.every(Boolean) && !actor.visible, 'The new assembly should load with the traveller hidden before takeoff');
    const shell = object('Bow_LowerJaw_MainShell');
    const fixed = ['Upper_Hull', 'Lower_Belly', 'Mini_House', 'Side_MechanicalPod'].map(object);
    const lookdev = new URLSearchParams(location.search).get('springLook') === '1';
    assert(shell?.isMesh && shell.parent === pivot && fixed.every(Boolean)
      && ['FrontRim', 'UpperBand', 'LowerBand'].every((part) => object(`Bow_LowerJaw_${part}`)?.parent === pivot),
      'The shell and both bands must belong to the same jaw, with the backing and the house separate');
    if (lookdev) {
      assert(shell.material.map && shell.material.normalMap, 'The colored bow must load its baked color and corrosion relief');
      const trees = new Set();
      scene.traverse((node) => {
        const name = node.name.replace(/_/g, ' ');
        if (node.isInstancedMesh && name.includes('dense crown leaves') && node.count > 100) {
          trees.add(name.split(' | ')[0].split('  dense crown leaves')[0].split(' dense crown leaves')[0]);
        }
      });
      assert(trees.size === 5, 'Each colored cherry crown must use the added leaf instances');
      for (const [prefix, count] of [['CROWN', 5], ['STERN_01', 7], ['STERN_02', 7]]) {
        const flags = Array.from({ length: count }, (_, i) => object(`PENNANT_${prefix}_0${i + 1}`));
        assert(flags.every(Boolean), `The colored castle should load all flags on ${prefix}`);
        const colors = new Set();
        for (const flag of flags) flag.traverse((node) => {
          const color = /^Spring sample \| Signal cloth (white|red|yellow|green|blue)$/.exec(node.material?.name);
          if (color) colors.add(color[1]);
        });
        assert(colors.size === 5, `${prefix} should display all five flag colors`);
        const initial = flags.map((flag) => flag.quaternion.clone());
        const moved = new Set();
        for (let i = 0; i < 15; i++) {
          frames(1);
          flags.forEach((flag, index) => {
            if (flag.quaternion.angleTo(initial[index]) > .001) moved.add(flag);
          });
        }
        assert(moved.size === flags.length, `${prefix} flags should sway`);
      }
      render(0);
    }
    const chin = shell.position.clone();
    const vertices = shell.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      if (i === 0 || vertices.getY(i) < chin.y) chin.fromBufferAttribute(vertices, i);
    }
    const closedChin = shell.localToWorld(chin.clone());
    const fixedTransforms = fixed.map((node) => node.matrixWorld.clone());
    const closed = moving.map((node) => node.quaternion.clone());
    const rodStart = rods.map((node) => node.position.clone());
    const atRest = () => moving.every((node, i) => node.quaternion.angleTo(closed[i]) < 1e-6)
      && rods.every((node, i) => node.position.distanceTo(rodStart[i]) < 1e-6)
      && shell.localToWorld(chin.clone()).distanceTo(closedChin) < 1e-6;
    await capture('spring-jaw-closed.png');
    button('JAW_OPEN').click();
    frames(25);
    assert(+angle.value === 25 && moving.every((node, i) => node.quaternion.angleTo(closed[i]) > .3)
      && rods.every((node, i) => node.position.distanceTo(rodStart[i]) > .2), 'Open must drive both hinges, rods and the inner rotor');
    render(0);
    assert(shell.localToWorld(chin.clone()).y < closedChin.y - .10
      && fixed.every((node, i) => node.matrixWorld.equals(fixedTransforms[i])),
      'The bottom of the bow should drop with the lip while the upper shell, cabin and rear support remain fixed');
    await capture('spring-jaw-open.png');
    angle.value = 30;
    angle.dispatchEvent(new Event('input', { bubbles: true }));
    assert(+panel.querySelector('output').value === 30, 'Slider should show the actual 30-degree pose');
    render(0);
    await capture('spring-jaw-max-angle.png');
    button('JAW_CLOSE').click();
    frames(17);
    assert(+angle.value === 0 && atRest(), 'Close should return the mechanism to its authored pose');

    for (let cycle = 0; cycle < 10; cycle++) {
      button('JAW_BITE').click();
      frames(25);
      assert(+angle.value === 25, `Bite ${cycle + 1} should open`);
      frames(40);
      assert(+angle.value === 0 && atRest(), `Bite ${cycle + 1} should settle without drift`);
    }
    button('JAW_BITE').click();
    frames(5);
    button('JAW_RESET').click();
    frames(65);
    assert(+angle.value === 0 && atRest(), 'Reset should cancel an active bite immediately');

    const video = record ? await recordBites(renderer, render, update, () => button('JAW_BITE').click(), scene) : undefined;
    button('BOARD').click();
    frames(26);
    assert(dialog.dataset.state === 'TAKEOFF' && +angle.value === 25 && !actor.visible,
      'Boarding should trigger one bite while the removed platform is off screen');
    frames(90);
    assert(dialog.dataset.state === 'ASCENT' && +angle.value === 0 && atRest() && actor.visible,
      'The jaw should settle and the traveller should become visible in the air');
    if (lookdev) {
      const wings = ['WING_PORT', 'WING_STARBOARD'].map(object);
      assert(wings.every(Boolean), 'The colored castle must keep both mechanical wings');
      const wingStart = wings.map((wing) => wing.quaternion.clone());
      for (let i = 0; i < 500 && dialog.dataset.state !== 'AERIAL_ORBIT'; i++) update(1 / 60);
      assert(dialog.dataset.state === 'AERIAL_ORBIT', 'The colored castle should reach the orbit stage');
      const moved = [false, false];
      for (let i = 0; i < 210; i++) {
        update(1 / 60);
        for (const [index, wing] of wings.entries()) {
          moved[index] ||= wing.quaternion.angleTo(wingStart[index]) > .10;
        }
      }
      assert(moved.every(Boolean), 'Both colored wings should flap during flight');
      render(0);
      await capture('spring-lookdev-orbit.png');
      for (let i = 0; i < 1300 && dialog.dataset.state !== 'FREE_EXPLORATION'; i++) update(1 / 60);
    } else {
      button('SKIP').click();
    }
    assert(dialog.dataset.state === 'FREE_EXPLORATION' && actor.visible, 'Preview should still land safely');
    if (lookdev) {
      frames(20);
      render(0);
      await capture('spring-lookdev-garden.png');
    }
    return video;
  } finally {
    spring.close();
    renderer.render = originalRender;
  }
}
