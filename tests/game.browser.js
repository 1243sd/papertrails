import * as THREE from 'three';
import { zipSync, strToU8 } from 'fflate';
import { TILE_SIZE } from '../src/core/config.js';

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(ok) {
  for (let i = 0; i < 160; i++) {
    if (ok()) return;
    await pause(30);
  }
  throw new Error('等待浏览器更新超时');
}

function key(code, type = 'keydown') {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'ShiftLeft' ? 'Shift' : code, bubbles: true, cancelable: true }));
}

export async function openWinterMemories(dialog) {
  const room = dialog.querySelector('iframe:not([hidden])').contentWindow;
  room.dispatchEvent(new room.KeyboardEvent('keydown', { key: 'F3', bubbles: true, cancelable: true }));
  const album = room.document.querySelector('.cabin-object-menu[open] [data-object="winter-memories"]');
  assert(album, '场景道具应包含书架相册');
  album.click();
  await until(() => !dialog.querySelector('[data-memory-panel]').hidden);
}

export async function fixturePack(version = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 270;
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, 270);
  sky.addColorStop(0, '#354f6a');
  sky.addColorStop(1, '#e0bcb2');
  c.fillStyle = sky; c.fillRect(0, 0, 480, 270);
  c.fillStyle = '#fae9bd';
  c.beginPath(); c.arc(346, 68, 23, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#f2e6db';
  c.beginPath(); c.moveTo(0, 202); c.quadraticCurveTo(140, 113, 480, 189); c.lineTo(480, 270); c.lineTo(0, 270); c.fill();
  c.fillStyle = '#567369';
  for (const [x, y, h] of [[25,193,75],[73,207,91],[415,204,106],[447,189,70]]) {
    c.beginPath(); c.moveTo(x, y - h); c.lineTo(x - h * .27, y); c.lineTo(x + h * .27, y); c.fill();
  }
  const files = {};
  const formats = { spring: 'png', summer: 'jpeg', autumn: 'webp', winter: 'png' };
  for (const [season, format] of Object.entries(formats)) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/' + format));
    files['images/' + season + '.' + format] = new Uint8Array(await blob.arrayBuffer());
  }
  const manifest = {
    format: 'papertrails-treasure-pack', version, title: '浏览器验收样包',
    treasures: {
      spring: { title: '春季测试', message: '春季测试文案', image: 'images/spring.png' },
      summer: { title: '夏季测试', message: '夏季测试文案', image: 'images/summer.jpeg' },
      autumn: { title: '秋季测试', message: '秋季测试文案', image: 'images/autumn.webp' },
      winter: {
        title: '雪夜来信', photo: 'images/winter.png',
        letter: {
          salutation: '你好，',
          paragraphs: [
            '今晚雪落在窗沿，故事书里的灯一盏盏亮了。\n谢谢你陪我走过这些小小的日子。',
            '我想起那些散着步就过完的傍晚，想起一回头就能看见你的时候。没有什么特别的大事，可每次想起来，都好像又走回那条亮着灯的小路。',
            '如果冬天还有很长，我们就慢慢走。\n看雪从松枝上落下来，\n等镇上的窗户一扇一扇亮起来。',
            '愿我们记得每一段温柔的时光，\n也愿接下来的每一个冬天，\n都有值得写进故事书的小事。',
          ],
          signature: 'Papertrails',
        },
      },
    },
  };
  if (version === 2) {
    const winter = manifest.treasures.winter;
    delete winter.photo;
    winter.photos = [
      { image: 'images/winter.png', caption: '月光落在雪地上' },
      { image: 'images/village-night.png', caption: '一起看过的风景' },
      { image: 'images/village.png', caption: '把这个冬天写进故事书' },
    ];
    await Promise.all(['village-night.png', 'village.png'].map(async (name) => {
      const response = await fetch(new URL('../screenshots/' + name, import.meta.url));
      if (!response.ok) throw new Error('缺少照片验收素材 ' + name);
      files['images/' + name] = new Uint8Array(await response.arrayBuffer());
    }));
    const stream = canvas.captureStream(20);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const recorded = new Promise((resolve, reject) => {
      recorder.ondataavailable = ({ data }) => resolve(data);
      recorder.onerror = reject;
    });
    recorder.start();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = '#eecc91';
      c.fillRect(180 + 17 * i, 50 + 13 * i, 7, 7);
      await pause(95);
    }
    recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    files['videos/snow-night.webm'] = new Uint8Array(await (await recorded).arrayBuffer());
    winter.videos = [{ video: 'videos/snow-night.webm', caption: '雪夜的小短片' }];
  }
  return new File([zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), ...files }, { level: 0 })], 'browser-test.zip', { type: 'application/zip' });
}

export async function checkGame(app, capture, reloaded = false) {
  const { update, render, world, traveller, animals, game, controls, daynight, music, views, follow } = app;
  const { progress, treasures, atlasmap } = game;
  const canvas = document.getElementById('atlas');
  const dialog = document.querySelector('#treasure-ui dialog');
  const winter = document.querySelector('.winter-cabin');
  const clickWinter = (selector) => winter.querySelector(selector).click();
  const activeCats = () => animals.list().filter((cat) => cat.comp && cat.shown);
  const apparel = new Set();
  const parasols = new Set();
  function step(frames) { for (let i = 0; i < frames; i++) update(1 / 60); }
  function visit(site) {
    controls.clearInput();
    traveller.teleport(site.x, site.z, 0, -1);
    update(0);
    world.settle();
    follow.snap(traveller);
    game.settle();
    step(1);
  }
  function winterApproach(site) {
    return [[0.97,0.53], [-0.97,0.53], [0,0.91], [0.87,0], [0,-0.87]]
      .map(([dx,dz]) => ({ x: site.x + dx, z: site.z + dz }))
      .find(({ x, z }) => world.clearance(x, z) > 0.14) || site;
  }

  if (reloaded) {
    assert(progress.treasureCount() === 4 && progress.cellCount() > 4, '真实刷新后开箱或探索进度丢失');
    visit(winterApproach(treasures.sites.find((site) => site.id === 'winter')));
    key('KeyF');
    assert(await game.winter.ready === true && winter.getAttribute('aria-label') === '雪夜来信', '刷新后要直接进入木屋');
    await openWinterMemories(winter);
    assert(winter.querySelector('[data-caption]').textContent.includes('月光落在雪地上'), '刷新后应保留多照片 ZIP');
    clickWinter('[data-letter-tab]');
    assert(winter.querySelector('[data-letter]').dataset.animateLetter === 'false' && winter.querySelector('.winter-letter'), '刷新后应直接显示已读过的冬季来信');
    clickWinter('[data-memory-panel] [data-close-panel]');
    clickWinter('.cabin-navigation [data-exit]');
    return '整页刷新后保留四季开箱、探索进度、ZIP 内容和冬季重读状态';
  }

  step(70);
  assert(activeCats().length === 2 && traveller.model.getObjectByName('head'), '主角和双猫应在实际游戏中出现');
  const start = traveller.position.clone();
  key('KeyD'); step(24); key('KeyD', 'keyup'); step(12);
  assert(traveller.position.distanceTo(start) > 0.18, 'WASD 不能移动');
  key('ShiftLeft'); key('KeyD'); step(18);
  assert(traveller.speed > 1.4, 'Shift 不能奔跑');
  key('KeyD', 'keyup'); key('ShiftLeft', 'keyup'); controls.clearInput(); step(20); follow.snap(traveller);
  const rect = canvas.getBoundingClientRect();
  const point = new THREE.Vector3(traveller.position.x, 0, traveller.position.z + 1).project(follow.camera);
  const pointer = { pointerType: 'mouse', pointerId: 1, button: 0,
    clientX: rect.left + (point.x + 1) * rect.width / 2, clientY: rect.top + (1 - point.y) * rect.height / 2, bubbles: true };
  canvas.dispatchEvent(new PointerEvent('pointerdown', pointer));
  window.dispatchEvent(new PointerEvent('pointerup', pointer));
  assert(controls.target, '鼠标点击没有创建走路目标');
  controls.clearInput();
  const night = daynight.night; key('KeyN'); assert(daynight.night !== night, 'N 无法切换昼夜'); key('KeyN');
  key('KeyN'); step(30);
  assert(traveller.wardrobe?.umbrellaMode === 'cane'
    && traveller.wardrobe.parasol.getObjectByName('parasol-cane').visible, '夜间洋伞应收起并握在手里');
  key('KeyN'); step(30);
  assert(traveller.wardrobe.umbrellaMode === 'open'
    && traveller.wardrobe.parasol.getObjectByName('parasol-open').visible, '白天洋伞应撑开');
  const on = music.on; key('KeyM'); assert(music.on !== on, 'M 无法切换音乐'); key('KeyM');
  const view = views.index; key('KeyV'); step(56);
  assert(views.index !== view, 'V 无法切换摄像机');
  render(0);
  await capture('companions.png');

  key('Tab'); atlasmap.settle();
  assert(atlasmap.open && atlasmap.debug.page && atlasmap.debug.map, 'Tab 无法打开原有地图');
  const { map, frame, win } = atlasmap.debug;
  const mapContext = map.getContext('2d');
  const mapView = atlasmap.view;
  const ratio = (frame.x1 - frame.x0) / (frame.y1 - frame.y0);
  for (const site of treasures.sites) {
    assert(!progress.treasureDiscovered(site.id), '应验证尚未发现的宝箱标记');
    const x = site.x / TILE_SIZE;
    const z = site.z / TILE_SIZE;
    assert(Math.abs(x - mapView.x) < mapView.span * ratio / 2 && Math.abs(z - mapView.z) < mapView.span / 2, '首次打开地图应把宝箱纳入视野');
    const pixel = mapContext.getImageData(Math.round((x - win.x) * win.ppc + map.width / 2),
      Math.round((z - win.z) * win.ppc + map.height / 2), 1, 1).data;
    assert(pixel[3] === 255 && pixel[0] === 91 && pixel[1] === 59 && pixel[2] === 47, '未发现的宝箱也应画出锁扣图标');
  }
  render(0);
  await capture('atlas.png');
  key('KeyE'); step(45); assert(!atlasmap.open, 'E 无法关闭地图');
  const lamp = game.lanterns.debugLightNearest();
  assert(lamp && progress.lit(lamp) && traveller.model.getObjectByName('lantern'), '原有提灯或点灯存档未生效');

  // Seed 7 has a north–south bridge on the main road just beyond the opening.
  assert(world.surfaceAt(0, -4) === 'bridge', '固定种子的桥梁测试点已改变');
  visit({ x: 0, z: -2.62 });
  step(80);
  const bridgeCats = activeCats().map((cat) => cat.companionId);
  key('KeyW'); step(205); key('KeyW', 'keyup'); step(95);
  assert(traveller.position.z < -5.3 && activeCats().every((cat) => cat.z < -4.25)
    && activeCats().map((cat) => cat.companionId).join(',') === bridgeCats.join(','), '主角过桥后原来的两只猫都应该跟上');

  visit({ x: 0, z: -18 });
  const place = document.getElementById('current-place');
  const autumnMesh = traveller.parts.body.part.geometry;
  assert(place.textContent === '雨雾松林 · 秋装' && traveller.wardrobe.biome === 'pinewood' && traveller.wardrobe.season === 'autumn',
    '雨雾松林应显示自己的地貌名并使用秋装');
  render(0);
  await capture('pinewood.png');

  // On seed 7 the spring boundary crosses this tile before its centre.
  visit({ x: 3, z: 16.75 });
  assert(traveller.wardrobe.season === 'spring' && getComputedStyle(canvas).cursor.includes('/cursors/spring.svg'),
    '踏入春季边缘就应换上春装和春季光标');
  assert(place.textContent === '春日花林' && traveller.parts.body.part.geometry !== autumnMesh,
    '进入春日花林应切换地貌名和实际衣服模型');

  key('KeyI'); assert(dialog.open && game.modal(), 'I 应打开导入弹窗');
  const input = dialog.querySelector('input[type=file]');
  const files = new DataTransfer();
  files.items.add(await fixturePack());
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => dialog.textContent.includes('已导入：浏览器验收样包'));
  assert(dialog.querySelectorAll('.treasure-import-state[data-filled="true"]').length === 4,
    '导入 ZIP 后四季卡片应同时更新');
  dialog.querySelector('#treasure-tab-spring').click();
  await capture('treasure-import-guide.png');
  const invalid = new DataTransfer();
  invalid.items.add(new File(['invalid ZIP'], 'invalid.zip'));
  input.files = invalid.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => dialog.textContent.includes('请选择有效的 ZIP'));
  assert(dialog.querySelectorAll('.treasure-import-state[data-filled="true"]').length === 4,
    '导入失败时应继续展示已保存的内容');
  key('Escape'); assert(!dialog.open, 'ESC 无法退出导入界面');

  for (const site of treasures.sites) {
    visit(site.id === 'winter' ? winterApproach(site) : site);
    assert(traveller.wardrobe.season === site.id, '进入季节时主角造型未切换：' + site.id);
    if (site.id === 'spring') {
      render(0);
      await capture('spring-wardrobe.png');
    }
    const cursor = getComputedStyle(canvas).cursor;
    const cursorURL = cursor.match(/url\("([^"]+)"\)/)?.[1];
    assert(cursorURL?.endsWith('/cursors/' + site.id + '.svg') && cursor.endsWith('auto'), '探索光标应按季节切换并保留默认光标：' + site.id);
    const cursorImage = new Image();
    cursorImage.src = cursorURL;
    await cursorImage.decode();
    assert(cursorImage.naturalWidth === 32, '季节光标图应可加载');
    apparel.add(traveller.parts.body.part.geometry.attributes.position.count);
    parasols.add(traveller.wardrobe.parasol.getObjectByName('parasol-canopy').geometry.attributes.position.count);
    const held = traveller.wardrobe.parasol.getObjectByName('parasol-open');
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(held.getWorldQuaternion(new THREE.Quaternion()));
    assert(axis.y > 0.999, '白天伞杆应该直立：' + site.id);
    assert(treasures.isVisible(site.id) && treasures.isReady(site.id), '实际游戏中宝箱点位不可交互：' + site.id);
    if (site.id === 'summer') {
      assert(await game.summer.preload() && !game.summer.active, '夏季城堡和昼夜着色器应在地图上完成预加载');
    }
    const feet = traveller.position.clone();
    key('KeyF'); key('KeyD');
    if (site.id === 'winter') {
      step(31);
      assert(!dialog.open && game.modal(), '冬季开箱特效应先于拆信弹窗');
      render(0);
      await capture('winter-opening.png');
      step(47);
    } else step(78);
    key('KeyD', 'keyup');
    if (site.id === 'spring') {
      const spring = document.querySelector('.spring-garden');
      assert(spring.open && !dialog.open && game.modal() && traveller.position.distanceTo(feet) < .001,
        '春季应进入独立花园并锁定地图输入');
      assert(await game.spring.photosReady, '首次开箱应读取导入的照片');
      const { castle } = await game.spring.ready;
      step(34);
      assert(spring.dataset.state === 'BOARD_PROMPT', '城堡加载完成后应能登堡');
      const bow = castle.getObjectByName('Bow_LowerJaw_MainShell');
      const pennant = castle.getObjectByName('PENNANT_CROWN_02');
      assert(bow?.material.map && bow.material.normalMap
        && pennant?.children.some((mesh) => mesh.material?.name.endsWith('Signal cloth red')),
      '地图宝箱应加载带烘焙材质和五色旗的上色城堡');
      assert(!spring.querySelector('.spring-jaw-controls'), '正式宝箱入口应隐藏下颚调试控件');
      render(0);
      await capture('spring-treasure-castle.png');
      key('Escape');
      spring.querySelector('[data-panel="exit"] [data-action="LEAVE"]').click();
      step(17);
      assert(!spring.open && !game.modal() && document.activeElement === canvas, '离开花园后应恢复地图输入');
      key('KeyF');
      assert(spring.open && spring.dataset.state === 'LOADING', '退出后重新按 F 应重新进入城堡');
      await game.spring.ready;
      step(34);
      spring.querySelector('[data-action="BOARD"]').click();
      spring.querySelector('[data-action="SKIP"]').click();
      assert(spring.dataset.state === 'FREE_EXPLORATION' && await game.spring.photosReady, '重新登堡后应恢复回忆交互');
      key('Escape');
      spring.querySelector('[data-panel="exit"] [data-action="LEAVE"]').click();
      step(17);
      continue;
    }
    if (site.id === 'summer') {
      const summer = document.querySelector('.summer-lake');
      assert(summer?.open && !dialog.open && game.modal() && traveller.position.distanceTo(feet) < .001,
        '夏季宝箱应进入湖畔空间灰模，并暂停地图移动');
      const originalRender = app.renderer.render;
      const shadowMap = app.renderer.shadowMap;
      const shadowSettings = [shadowMap.enabled, shadowMap.type, shadowMap.autoUpdate, shadowMap.needsUpdate];
      let lake, camera;
      app.renderer.render = function (scene, view) {
        if (scene.name === 'summer-lake' && !lake) { lake = scene; camera = view; }
        return originalRender.call(this, scene, view);
      };
      const walk = (code, frames) => {
        summer.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
        step(frames);
        summer.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
      };
      try {
        render(0);
        assert(lake?.getObjectByName('summer-model-castle-sanctuary'), '夏季第一帧应直接使用预加载的详细城堡');
        const loadedModels = await lake?.userData.modelsReady;
        assert(loadedModels?.length === 9, `夏季宝箱应载入详细城堡、湖畔资产及纸艺双人，实际载入 ${loadedModels}`);
        render(0);
        const authored = (id) => lake.getObjectByName('summer-model-' + id);
        const armPoses = (model) => {
          const parts = [];
          model?.traverse((node) => {
            const index = node.morphTargetDictionary?.['Arm in arm'];
            if (index !== undefined) parts.push(() => node.morphTargetInfluences[index]);
          });
          return parts;
        };
        const groomArms = armPoses(authored('paper-groom'));
        const brideArms = armPoses(authored('paper-bride'));
        const coupleArms = [...groomArms, ...brideArms];
        assert(groomArms.length && brideArms.length && coupleArms.every(weight => weight() === 1),
          '纸艺新郎和新娘应在进场时挽手');
        const knees = ['paper-groom', 'paper-bride'].map(id => ['L', 'R'].map(side =>
          authored(id)?.getObjectByName(id.slice(6) + '_' + side + '_shin')));
        assert(knees.flat().every(bone => bone?.isBone && Math.abs(bone.quaternion.x) < .001),
          '纸艺人物开场应使用站立骨骼姿势');
        for (const id of ['wedding-arch', 'vow-arch']) {
          const model = authored(id);
          let hasDetails = false;
          model?.traverse((object) => { hasDetails ||= object.isMesh && object.userData.authored === true; });
          assert(hasDetails, `${id} 应显示 Blender 建模细节`);
        }
        const castleModel=authored('castle-sanctuary');
        const castleOptics=lake.userData.castleOptics;
        const castleWalk=lake.userData.castleWalk;
        assert(castleModel&&castleModel.scale.x===.36&&castleOptics?.glass>=25&&castleOptics.reliefs.length===4,
          '湖畔应使用含彩窗和四处浮雕的详细水晶城堡');
        assert(!['ceremony-bridge','front-courtyard','main-stage'].some(id=>authored(id)),
          '新城堡的拱桥、台阶和庭院应直接来自同一建筑');
        const wallSwitch=summer.querySelector('[data-summer-wall]');
        wallSwitch.click();
        assert(castleOptics.wall.transmission===.52, '半透晶体按钮应实际改变整堡墙材透射率');
        wallSwitch.click();
        wallSwitch.click();
        assert(castleOptics.wall.transmission===.12, '循环切换应回到微透欧泊');
        const nightSwitch=summer.querySelector('[data-summer-night]');
        const nightSky = lake.getObjectByName('summer-sky').material.uniforms;
        const halo = lake.getObjectByName('summer-sunrise-halo');
        const daytimePetals = lake.getObjectByName('summer-drifting-petals');
        const fireflies = lake.getObjectByName('summer-fireflies');
        const mountainPines = lake.getObjectByName('summer-snow-pines');
        const crystalGlints = castleModel.getObjectByName('castle-crystal-glints');
        const glintLight = crystalGlints?.geometry.attributes.sparkLight;
        assert(glintLight?.count >= 12 && !crystalGlints.visible, '城堡晶体的微光应只在夜晚开启');
        assert(!mountainPines.material.userData.frost.value, '白天山脚应显示绿松');
        nightSwitch.click();
        assert(nightSwitch.getAttribute('aria-pressed')==='true' && castleOptics.inspect().length
          && castleOptics.wall.transmission===.52 && wallSwitch.textContent==='半透晶体',
          '婚礼夜色应自动切成半透晶体并更新夜间折射光路');
        assert(nightSky.night.value && !halo.visible && !daytimePetals.visible && fireflies.visible
          && mountainPines.material.userData.frost.value, '夜色应显示星空、萤火虫和树冠积雪');
        const nightTime = nightSky.skyTime.value;
        const pulses = fireflies.geometry.attributes.pulse.array;
        const firstPulses = pulses.slice();
        const firstGlints = glintLight.array.slice();
        step(12);
        assert(nightSky.skyTime.value > nightTime && pulses.some((value, i) => value !== firstPulses[i]),
          '夜色应推进星空和萤火虫的动画');
        assert(crystalGlints.visible && glintLight.array.some((value, i) => value !== firstGlints[i])
          && glintLight.array.some(value => value === 0), '水晶切面应错时闪亮');
        nightSwitch.click();
        assert(!nightSky.night.value && halo.visible && daytimePetals.visible && !fireflies.visible
          && !crystalGlints.visible && castleOptics.wall.transmission===.12, '切回白天应恢复原墙材、花瓣和金山日照');
        const fireworks = lake.getObjectByName('summer-fireworks');
        const sparks = fireworks.getObjectByName('summer-firework-stars');
        const fireworksClock = sparks.material.uniforms.clock;
        const moments = sparks.geometry.attributes.moment, origins = sparks.geometry.attributes.position;
        const waves = [];
        let previousLaunch = -Infinity, count = 0;
        for (let i = 0; i < moments.count; i++) {
          if (moments.getZ(i) !== 1) continue;
          const time = moments.getX(i);
          const side = Math.sign(origins.getX(i));
          assert(time - previousLaunch > .06, '每发烟花应错开升空');
          if (time - previousLaunch > .26) waves.push(side);
          assert(waves.at(-1) === side, '每波应由一侧亭岛发射');
          previousLaunch = time;
          count++;
        }
        assert(count >= 155 && waves.length >= 22 && waves.every((side, i) => i === 0 || waves[i - 1] !== side),
          '两侧亭岛应交错接力且同一场有足够的发射波次');
        let showTime = 1000;
        Object.defineProperty(performance, 'now', { configurable: true, value: () => showTime });
        try {
          summer.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
          assert(nightSky.night.value && fireworks.visible, '空格应切到夜晚并启动烟花');
          showTime = 30900;
          update(0);
          const lastWave = sparks.geometry.drawRange;
          assert(lastWave.count > 0 && moments.getZ(lastWave.start + lastWave.count - 1) < 2,
            '普通烟花应持续到双心出现前');
          showTime = 31000;
          update(0);
          assert(fireworks.visible && fireworksClock.value === 30, '烟花结束后应直接显示双心');
          const {start, count: heartCount} = sparks.geometry.drawRange;
          const flight = sparks.geometry.attributes.flight;
          const heartXs = Array.from({ length: heartCount }, (_, i) => flight.getX(start + i));
          assert(heartCount > 400 && moments.getZ(start) === 2 && moments.getZ(start + heartCount - 1) === 2
            && Math.min(...heartXs) < -18 && Math.max(...heartXs) > 18,
          '收尾应显示两颗左右交叠的爱心');
          showTime = 38150;
          update(0);
          const message = sparks.geometry.drawRange;
          assert(fireworks.visible && message.count > 280 && moments.getZ(message.start) === 3
            && moments.getZ(message.start + message.count - 1) === 3, '双心结束后应使用火星拼出文字');
          showTime = 43500;
          update(0);
          assert(!fireworks.visible && nightSky.night.value, '文字烟花结束后应保持夜晚');
          nightSwitch.click();
        } finally {
          delete performance.now;
        }
        const player = lake?.getObjectByName('summer-player');
        const partner = lake?.getObjectByName('summer-partner');
        const landmarks = lake?.getObjectByName('summer-landmarks');
        assert(player && partner && landmarks?.children.length === 6, '应有双人出生点与六个场景节点');
        const sun = lake.getObjectByName('summer-morning-sun');
        assert(sun?.castShadow && sun.shadow.map?.depthTexture
          && lake.getObjectByName('summer-shoreline').receiveShadow && player.children.some((part) => part.castShadow),
        '晨光应生成地面与人物实际使用的阴影贴图');
        assert(shadowSettings.every((value, i) => value === [shadowMap.enabled, shadowMap.type, shadowMap.autoUpdate, shadowMap.needsUpdate][i]),
          '夏季渲染后应恢复地图的阴影设置');
        const castle = lake.getObjectByName('summer-castle');
        const peak = authored('golden-snow-peak').getObjectByName('summer-golden-peak');
        const bridge = lake.getObjectByName('summer-bridge');
        const visible = (object, height) => {
          const point = object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, height, 0)).project(camera);
          return Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1;
        };
        assert(castle && peak && bridge && visible(castle, 7) && visible(peak, 24) && visible(bridge, 0),
          '出生机位应取到桥、城堡和主雪峰');
        const eye = camera.position.clone(), feetBeforeDrag = player.position.clone();
        assert(eye.distanceTo(feetBeforeDrag)<6.5 && eye.z>feetBeforeDrag.z,
          '入场镜头应在人物身后近距离跟随');
        const drag = (from, to) => {
          const pointer = { pointerId: 11, isPrimary: true, pointerType: 'mouse', bubbles: true, button: 0 };
          summer.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, clientX: from, clientY: 250 }));
          summer.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: to, clientY: 250 }));
          summer.dispatchEvent(new PointerEvent('pointerup', { ...pointer, clientX: to, clientY: 250 }));
        };
        drag(440, 590);
        step(4);
        assert(camera.position.distanceTo(eye) > 6 && player.position.distanceTo(feetBeforeDrag) < .01,
          '拖动应旋转游戏镜头且不触发走路');
        drag(590, 440);
        const wheel = deltaY => summer.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
        wheel(140);
        assert(camera.position.distanceTo(eye) > 3, '滚轮应缩放游戏镜头');
        wheel(-140);
        const petals = lake.getObjectByName('summer-drifting-petals');
        const spray = lake.getObjectByName('summer-fountain-droplets');
        const balloons = lake.getObjectByName('summer-wedding-balloons');
        const crestGlow = lake.getObjectByName('summer-sunrise-halo');
        const mountainMist = lake.getObjectByName('summer-mountain-mist');
        assert(lake.getObjectByName('summer-shore-pines')?.isInstancedMesh
          && lake.getObjectByName('summer-snow-pines')?.count > 150
          && lake.getObjectByName('summer-snow-pines-middle')?.count > 200
          && lake.getObjectByName('summer-snow-pines-distance')?.count > 200 && crestGlow?.material.uniforms.time,
        '两岸应有松树，靠城堡的山脚应有雪松，远处白天保留峰脊辉光');
        assert(lake.getObjectByName('summer-entrance-forest')?.count > 350
          && lake.getObjectByName('summer-entrance-canopy')?.count >= 8
          && castleWalk.height(0, 27) === 0 && castleWalk.route(player.position, new THREE.Vector3(0,0,9)).length,
        '婚礼装饰区和背景松林应出现，入口主轴应可直达桥头');
        assert(lake.getObjectByName('summer-floral-gate') && petals?.isInstancedMesh && spray?.isInstancedMesh
          && balloons?.isInstancedMesh && balloons.count > 10, '开箱后应有花艺拱门、喷泉水滴、花瓣和庆典气球');
        const petalHeight = petals.instanceMatrix.array[13];
        const dropletHeight = spray.instanceMatrix.array[13];
        const balloonHeight = balloons.instanceMatrix.array[13];
        const haloTime = crestGlow.material.uniforms.time.value;
        const mistTime = mountainMist?.children[0]?.material.uniforms.time;
        assert(mistTime && new Set(mountainMist.children.map((cloud) => cloud.position.z)).size >= 3,
          '云雾应分布在多层山腰和山谷');
        const mistStart = mistTime.value;
        step(12);
        assert(petals.instanceMatrix.array[13] !== petalHeight && spray.instanceMatrix.array[13] !== dropletHeight,
          '场景更新应推进花瓣和喷泉动画');
        assert(balloons.instanceMatrix.array[13] !== balloonHeight, '气球应随场景更新轻轻飘动');
        assert(crestGlow.material.uniforms.time.value > haloTime, '峰脊辉光应由场景循环更新');
        assert(mistTime.value > mistStart, '山间云雾应由场景循环缓慢推进');
        render(0);
        await capture('summer-blockout-arrival.png');
        const shorePines = lake.getObjectByName('summer-shore-pines');
        const frameRay = new THREE.Raycaster();
        const checkShoreView = async (side) => {
          step(24);
          render(0);
          await capture('summer-shore-' + side + '.png');
          const portal = castle.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 4.25, 6.5));
          const direction = portal.sub(camera.position);
          frameRay.set(camera.position, direction.clone().normalize());
          frameRay.far = direction.length();
          assert(!frameRay.intersectObject(shorePines).length, '湖岸松林不应遮住城堡正门');
          frameRay.far = Infinity;
          for (const x of [-.955, .955]) {
            let edgeHasMountains = false;
            for (let y = .27; y <= .83; y += .035) {
              frameRay.setFromCamera(new THREE.Vector2(x, y), camera);
              if (frameRay.intersectObject(peak).some(({ point }) => point.y > 16)) {
                edgeHasMountains = true;
                break;
              }
            }
            assert(edgeHasMountains, '走到湖岸两侧时，雪山应延伸过视野边缘');
          }
        };
        walk('KeyS', 58);
        assert(coupleArms.every(weight => weight() === 0), '人物开始走动后应松开挽手姿势');
        assert(knees.every(pair => pair.some(bone => Math.abs(bone.quaternion.x) > .06)),
          '新郎和新娘移动时均应弯膝迈步');
        walk('KeyD', 160);
        walk('KeyW', 62);
        assert(player.position.x > 14, '应能走到右岸视角');
        await checkShoreView('right');
        walk('KeyS', 62);
        walk('KeyA', 320);
        walk('KeyW', 62);
        assert(player.position.x < -14, '应能走到左岸视角');
        await checkShoreView('left');
        walk('KeyS', 62);
        walk('KeyD', 160);
        walk('KeyW', 58);
        walk('KeyW', 135);
        assert(player.position.z > -5 && player.position.z < 7 && partner.position.distanceTo(player.position) < 2,
          '两人应能从湖岸一起登桥');
        render(0);
        await capture('summer-blockout-bridge.png');
        function approach(code, settle, max=45) {
          for(let n=0;n<max&&!settle();n++) walk(code,12);
          assert(settle(),`沿 ${code} 移动未到达城堡路径，当前位置 ${player.position.toArray()}`);
        }
        approach('KeyW',()=>player.position.z < -5);
        walk('KeyA',65);
        assert(Math.abs(player.position.x) < 2.35, '桥上的人物不能走进水里');
        approach('KeyD',()=>player.position.x > -.10,10);
        approach('KeyW',()=>player.position.z < -24 && partner.position.z < -22);
        assert(player.position.z < -23 && partner.position.z < -22, '两人应能走过桥抵达城堡前庭');
        assert(player.position.y > .8, '人物应沿正门台阶抬高');
        render(0);
        await capture('summer-blockout-courtyard.png');
        const stageFloor = lake.getObjectByName('summer-ceremony-stage');
        approach('KeyW',()=>player.position.z < -34.4);
        assert(stageFloor.getWorldPosition(new THREE.Vector3()).distanceTo(player.position) < 1.5,
          '两人应能穿过城堡入口抵达仪式台');
        render(0);
        await capture('summer-blockout-ceremony.png');
        const ceremonyCameraPosition = camera.position.clone();
        const ceremonyCameraRotation = camera.quaternion.clone();
        camera.position.set(2.65, 4.1, -27.1);
        camera.lookAt(0,4.0,-36);
        camera.updateMatrixWorld();
        landmarks.visible = false;
        render(0);
        await capture('summer-core-sanctuary.png');
        landmarks.visible = true;
        camera.position.copy(ceremonyCameraPosition);
        camera.quaternion.copy(ceremonyCameraRotation);
        camera.updateMatrixWorld();
        approach('KeyW',()=>player.position.z < -47.0 && partner.position.z < -45);
        assert(player.position.y>2.1, '两人应能走过后门抵达高位观景台');
        step(30);
        assert(Math.abs(player.position.x) < 2 && partner.position.distanceTo(player.position) < 2,
          '两人应能并肩走到未来信箱旁');
        render(0);
        await capture('summer-blockout-terrace.png');
        const goal = new THREE.Vector3(-.8,castleWalk.height(-.8,-48.9),-48.9);
        const ndc = goal.clone().project(camera);
        const bounds = summer.getBoundingClientRect();
        const tap = { clientX: bounds.left + (ndc.x + 1) * bounds.width / 2,
          clientY: bounds.top + (1 - ndc.y) * bounds.height / 2,
          bubbles: true, pointerId: 14, pointerType: 'touch', isPrimary: true, button: 0 };
        summer.dispatchEvent(new PointerEvent('pointerdown', tap));
        summer.dispatchEvent(new PointerEvent('pointerup', tap));
        step(66);
        assert(player.position.distanceTo(goal) < .3, `点按地面应让人物走到目标附近，当前位置 ${player.position.toArray()}`);
        for(const side of [-1,1]) {
          const x=side<0 ? -20.94 : 21.52,z=-58.23;
          const pavilion = new THREE.Vector3(x,castleWalk.height(x,z),z);
          const route=castleWalk.route(player.position,pavilion);
          assert(route.length>8 && pavilion.y<player.position.y-1.5,'露台的两座步桥应能通往贴水亭岛');
        }
        camera.position.set(0, 25, 32);
        camera.lookAt(0, 10, -47);
        camera.updateMatrixWorld();
        render(0);
        await capture('summer-valley-overlook.png');
        const overviewFov = camera.fov;
        camera.position.set(-23, 18, -24);
        camera.lookAt(-58, 20, -302);
        camera.fov = 24;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        render(0);
        await capture('summer-golden-ridges.png');
        camera.fov = overviewFov;
        camera.updateProjectionMatrix();
        for (const landmark of landmarks.children) {
          const marker = landmark.children.find((object) => object.isSprite);
          marker.material.depthTest = false;
          marker.renderOrder = 2;
          marker.scale.multiplyScalar(2.4);
        }
        camera.position.set(0, 101, 0);
        camera.lookAt(0, 0, -12);
        camera.updateMatrixWorld();
        render(0);
        await capture('summer-blockout-layout.png');
        let released = false;
        let releasedShadows = false;
        castleModel.traverse((object) => {
          object.geometry?.addEventListener('dispose', () => { released = true; });
        });
        sun.shadow.map.addEventListener('dispose', () => { releasedShadows = true; });
        summer.querySelector('[data-summer-keepsake]').click();
        assert(released && releasedShadows && !summer.open && dialog.open, '打开纪念页时应释放灰模与阴影贴图并切换视图');
        const image = dialog.querySelector('img');
        assert(image && dialog.textContent.includes('夏季测试文案'), '夏季纪念页应保留导入的照片和文案');
        await image.decode();
        key('Escape');
        assert(!dialog.open && !game.modal(), '夏季纪念页应可退出');
        key('KeyF');
        assert(summer.open, '夏季宝箱应可重新进入灰模');
        assert(coupleArms.every(weight => weight() === 1), '重新进入夏季宝箱应恢复挽手姿势');
        assert(knees.flat().every(bone => Math.abs(bone.quaternion.x) < .001), '再次进场时应将双脚落回站姿');
        key('Escape');
        assert(!summer.open && !game.modal() && document.activeElement === canvas, '退出灰模应恢复地图焦点和输入');
      } finally { app.renderer.render = originalRender; }
      continue;
    }
    if (site.id === 'autumn') {
      const autumn = document.querySelector('.autumn-avenue');
      assert(autumn.open && !dialog.open && game.modal() && traveller.position.distanceTo(feet) < .001,
        '秋季应进入独立大道并锁定地图输入');
      assert(autumn.dataset.state === 'INTRO', '首次开箱应播放秋季序幕');
      step(260);
      assert(autumn.dataset.state === 'EXPLORE', '秋季序幕未进入大道');
      key('Escape');
      assert(!autumn.open && !game.modal(), '退出大道后未恢复地图输入');
      key('KeyF');
      assert(autumn.open && autumn.dataset.state === 'INTRO', '重开秋季宝箱未重播序幕');
      key('Escape');
      continue;
    }
    if (site.id === 'winter') {
      assert(winter.open && !dialog.open && game.modal() && traveller.position.distanceTo(feet) < .001, '冬季应进入木屋并锁定输入');
      assert(document.querySelector('.treasure-prompt').hidden, '进屋后应隐藏地图开箱提示');
      assert(await game.winter.ready, '首次开箱后木屋应完成首帧');
      await openWinterMemories(winter);
      assert(winter.querySelector('[data-caption]').textContent === '冬日纪念照', '旧版单照片应进入相册');
      clickWinter('[data-letter-tab]');
      assert(winter.querySelector('[data-letter]').dataset.animateLetter === 'true' && winter.querySelector('.winter-envelope'), '冬季首次应拆信');
      const paper = winter.querySelector('[data-letter]');
      assert(paper.scrollHeight > paper.clientHeight && !paper.querySelector('img'), '长信应保留纯文本和独立滚动区');
      await capture('winter-letter.png');
      clickWinter('[data-memory-panel] [data-close-panel]');
      clickWinter('.cabin-navigation [data-exit]');
      assert(!winter.open && document.activeElement === canvas, '返回地图应将焦点交给原画布');
      key('KeyF');
      assert(await game.winter.ready, '重开冬季宝箱应直接进入木屋');
      await openWinterMemories(winter);
      clickWinter('[data-letter-tab]');
      assert(winter.querySelector('[data-letter]').dataset.animateLetter === 'false', '重读应直接展示信件');
      clickWinter('[data-memory-panel] [data-close-panel]');
      clickWinter('.cabin-navigation [data-exit]');
      continue;
    }
  }
  assert(apparel.size === 4 && parasols.size === 4, '四季服装和伞需要独立造型');
  assert(progress.treasureCount() === 4, '重复查看影响开启数量');
  assert(animals.list().filter((cat) => cat.comp).length === 2 && animals.stats().live > 2, '跨季节后应保留双猫和环境动物');
  key('KeyI');
  const updated = new DataTransfer();
  updated.items.add(await fixturePack(2));
  input.files = updated.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => dialog.textContent.includes('已导入：浏览器验收样包'));
  key('Escape');
  const tree = treasures.treeSite;
  const stage = winterApproach(tree);
  visit(stage);
  traveller.teleport(stage.x, stage.z, 0.55, 0.84);
  views.set(0, true);
  step(68);
  assert(world.group.getObjectByName('christmas-tree').visible, '冬季场景未显示圣诞树');
  render(0);
  await capture('christmas-tree.png');
  progress.save();
  return '真实页面通过双猫、原有键鼠操作、地图、昼夜、音乐、视角、三种图片格式 ZIP、四季开箱、冬日信件和圣诞树';
}
