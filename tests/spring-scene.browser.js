import * as THREE from 'three';
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate';
import photoURL from './fixtures/spring-blossoms.jpg?url';
import { fixturePack } from './game.browser.js';
import { readTreasurePack } from '../src/game/treasure-pack.js';
import { disposeSpringModel } from '../src/game/seasons/spring/models.js';

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const sentence = '愿你在自己的节奏里慢慢开花。把眼前的光、闻到的青草气息和心里柔软的一瞬，轻轻收好。';
const message = (sentence + '\n\n').repeat(60).slice(0, 1996) + '读到这里';

async function makePack(portrait) {
  const files = unzipSync(new Uint8Array(await (await fixturePack()).arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  manifest.treasures.spring = { title: '把春天留在这里', message, image: 'images/spring.jpg' };
  delete files['images/spring.png'];
  // Lderendi, CC0 1.0. https://commons.wikimedia.org/wiki/File:Shinshuku_Gyoen.jpg
  let source = await (await fetch(photoURL)).blob();
  if (portrait) {
    const bitmap = await createImageBitmap(source);
    const canvas = Object.assign(document.createElement('canvas'), { width: 1230, height: 2048 });
    canvas.getContext('2d').drawImage(bitmap, 179, 0, 640, bitmap.height, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    source = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .89));
  }
  files['images/spring.jpg'] = new Uint8Array(await source.arrayBuffer());
  files['manifest.json'] = strToU8(JSON.stringify(manifest));
  return readTreasurePack(new File([zipSync(files)], 'spring-browser.zip'));
}

export async function checkSpringStage({ game, update, render, renderer, traveller }, browser, mobile, compareCastle) {
  const spring = game.spring;
  const dialog = document.querySelector('.spring-garden');
  const state = () => dialog.dataset.state;
  const frames = (n) => { for (let i = 0; i < n; i++) update(1 / 60); };
  const button = (action) => dialog.querySelector('[data-action="' + action + '"]');
  const capture = async (name) => { render(0); await browser({ name }); };
  const held = (code, type = 'keydown') => dialog.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
  const position = traveller.position.clone();
  const originalRender = renderer.render;
  const previousShadowMode = renderer.shadowMap.enabled;
  let scene, camera, springDraw, castleComparison;
  renderer.render = function (object, view) {
    if (object.name === 'spring-garden') { scene = object; camera = view; }
    const result = originalRender.call(this, object, view);
    if (object === scene) springDraw = { ...renderer.info.render };
    return result;
  };
  try {
    const pack = await makePack(mobile);
    spring.setPack(pack);
    spring.open();
    assert(game.modal() && await spring.photosReady, '城堡应能读取导入照片');
    await spring.ready;
    frames(34);
    render(0);
    const object = (name) => scene.getObjectByName(name);
    const point = (name) => object(name).getWorldPosition(new THREE.Vector3());
    const projected = (p) => p.clone().project(camera);
    const click = (p) => {
      const screen = projected(p);
      assert(Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1, '点击目标必须在画面内');
      dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
      dialog.dispatchEvent(new MouseEvent('click', {
        bubbles: true, clientX: (screen.x + 1) * innerWidth / 2, clientY: (1 - screen.y) * innerHeight / 2,
      }));
    };
    const castle = object('spring-sky-castle');
    const pressureHall = castle.getObjectByName('CENTRAL_BOILER_HALL');
    const tanks = castle.getObjectByName('WEST_AUXILIARY_BOILERS');
    const steam = object('spring-steam-0-1');
    const rotor = castle.getObjectByName('ROTOR_PORT');
    const starboardRotor = castle.getObjectByName('ROTOR_STARBOARD');
    const wings = castle.getObjectByName('WING_STARBOARD');
    const windmill = castle.getObjectByName('HIGH_WINDMILL');
    const gear = castle.getObjectByName('GEAR_BOW_MAIN');
    const portGear = castle.getObjectByName('GEAR_PORT_MAIN');
    const pinion = castle.getObjectByName('GEAR_BOW_PINION');
    assert(pressureHall?.children.length > 4 && tanks && steam?.isSprite && rotor?.parent.name === 'UNDERCARRIAGE_STUDY',
      '蒸汽建筑、烟囱出口和推进轴应作为独立组件加载');
    assert(wings?.parent.name === 'OUTBOARD_WINGS' && windmill?.parent.name === 'HIGH_MILL_MEZZANINE',
      '翼帆和高台风车应有独立转轴');
    assert(gear?.parent.name === 'EXPOSED_DRIVE_TRAIN' && pinion?.parent === gear.parent,
      '两只齿轮应有独立转轴和共同的承重模块');
    const windChime = castle.getObjectByName('CHIME_STERN_01');
    const pennant = castle.getObjectByName('PENNANT_STERN_01_01');
    const ivy = castle.getObjectByName('STERN_STAIR_IVY');
    assert(ivy?.children.filter(({ name }) => /^IvyCluster_\d{3}$/.test(name)).length === 63,
      '楼梯常春藤应保留独立的簇节点');
    const vineCurtain = castle.getObjectByName('STERN_STAIR_IVY_CURTAIN');
    assert(vineCurtain?.parent === ivy && vineCurtain.children.some((node) => node.isMesh),
      '楼梯中段的密植常春藤应导入楼梯藤蔓组');
    const windNodes = [];
    castle.traverse((node) => { if (node.userData.wind_axis) windNodes.push(node); });
    const ivyTails = windNodes.filter(({ name }) => name.startsWith('WIND_IVY_STAIR_TAIL_'));
    assert(ivyTails.length === 13 && ivyTails.every((node) => node.parent === vineCurtain),
      '楼梯的十三条长垂藤应各自绕固定挂点随风摆动');
    assert(windNodes.filter(({ name }) => name.startsWith('PENNANT_STERN_')).length === 14
      && windNodes.filter(({ name }) => name.startsWith('PENNANT_CROWN_')).length === 5
      && windNodes.filter(({ name }) => name.startsWith('WIND_IVY_STAIR_')).length >= 8,
    '船尾、上层旗帜和楼梯垂藤都应有独立风动挂点');
    assert(windChime?.parent.name === 'STERN_CRAFT_DETAILS' && pennant?.parent === windChime.parent,
      '船尾风铃和挂旗应保留各自的挂点');
    if (!mobile) {
      const rotorStart = rotor.rotation.x;
      const steamStart = steam.position.clone();
      const gearStart = gear.rotation.z;
      const chimeStart = windChime.rotation.x;
      const pose = windNodes.map((node) => node.quaternion.clone());
      const moved = new Set();
      for (let i = 0; i < 4; i++) {
        frames(6);
        windNodes.forEach((node, j) => {
          if (node.quaternion.angleTo(pose[j]) > .004) moved.add(node);
        });
      }
      assert(moved.size === windNodes.length, '所有旗帜及垂藤的模型节点应随帧更新');
      assert(Math.abs(rotor.rotation.x - rotorStart) > .08 && steam.position.distanceTo(steamStart) > .1,
        '推进器和蒸汽应随现有场景更新');
      assert(Math.abs(windChime.rotation.x - chimeStart) > .008,'风铃应通过现有帧更新轻摆');
      assert(gear.rotation.z > gearStart + .10
        && Math.abs(pinion.rotation.z + gear.rotation.z * 24 / 14) < 1e-6,
        '齿轮应按齿数比反向啮合转动');
      const portWing = castle.getObjectByName('WING_PORT');
      const smoke = Array.from({ length: 7 }, (_, i) => object('spring-steam-0-' + i));
      let previousAngle = wings.rotation.z, largestStep = 0;
      let highest = 0, lowest = 0, glide = 0, longestGlide = 0, quiet = false, steaming = false;
      for (let i = 0; i < 100; i++) {
        frames(6);
        const angle = wings.rotation.z;
        largestStep = Math.max(largestStep, Math.abs(angle - previousAngle));
        previousAngle = angle;
        assert(Math.abs(portWing.rotation.z + angle) < 1e-6, '左右翼应同步上下拍打');
        assert(Math.abs(rotor.rotation.x - .27 + portGear.rotation.z * 2 / 3) < 1e-6 &&
          Math.abs(starboardRotor.rotation.x + .32 + gear.rotation.z * 4 / 7) < 1e-6, '两侧推进桨应按固定齿比转动');
        highest = Math.max(highest, angle);
        lowest = Math.min(lowest, angle);
        glide = angle === 0 ? glide + .1 : 0;
        longestGlide = Math.max(longestGlide, glide);
        if (smoke.some(puff => puff.visible && puff.material.opacity > .1)) steaming = true;
        if (smoke.every(puff => !puff.visible)) quiet = true;
      }
      assert(highest > .20 && lowest < -.30 && largestStep < .20, '翼帆应缓慢完成上拍和下拍');
      assert(longestGlide > 1.9 && longestGlide < 2.4, '每组拍翼之间应有约两秒滑翔');
      assert(steaming && quiet, '烟囱应成阵喷蒸汽，中间有停歇');
    }
    const actor = object('spring-traveller');
    const pose = object('spring-traveller-pose');
    const landing = point('ANCHOR_LANDING_POINT');
    const look = point('ANCHOR_CAMERA_LOOK_AT');
    const gardenDeck = castle.getObjectByName('REAR_GARDEN_DECK');
    assert(gardenDeck && castle.getObjectByName('GARDEN_HOUSE_TIERS') && castle.getObjectByName('REAR_DECK_CHERRY')
      && castle.getObjectByName('VEGETATION_VINES_REFINED'), '游戏应加载高台花园、培育室和贯穿甲板的樱花灰模');
    const bounds = new THREE.Box3().setFromObject(castle);
    const size = bounds.getSize(new THREE.Vector3());
    const hull = new THREE.Box3();
    for (const part of castle.children) if (part.name !== 'OUTBOARD_WINGS') hull.expandByObject(part);
    const hullSize = hull.getSize(new THREE.Vector3());
    assert(size.x > 36 && size.x < 43 && size.y > 27 && hullSize.z > hullSize.x * 2 && camera.far >= 200,
      '船身纵向应超过横宽两倍，翼展应保持在环绕镜头的工作范围内');
    const vertices = [];
    castle.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const positions = mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        vertices.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld));
      }
    });
    const q = new THREE.Vector3();
    const fits = () => vertices.every((p) => {
      q.copy(p).project(camera);
      return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && Math.abs(q.z) < 1;
    });
    assert(state() === 'BOARD_PROMPT' && fits(), '城堡完整出现在登堡镜头中');
    assert(renderer.shadowMap.enabled === previousShadowMode, '应恢复主世界渲染设置');
    button('DEFER').click();
    assert(state() === 'BOARD_DEFERRED' && button('BOARD').closest('section').hidden, '稍后再说应保留入口');
    button('PROMPT').click();
    if (!mobile) {
      await capture('spring-castle-front.png');
      if (compareCastle) {
        const revised = springDraw;
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
        const legacy = (await new GLTFLoader().loadAsync(import.meta.env.BASE_URL +
          'models/spring/spring-sky-castle-stacked.glb')).scene;
        legacy.traverse((node) => {
          if (node.isMesh) node.castShadow = true;
          if (/^(ROTOR_|WING_|GEAR_|HIGH_WINDMILL$|CORE_GIMBAL$|CHIME_STERN_)/.test(node.name)) {
            const current = castle.getObjectByName(node.name);
            if (current) node.quaternion.copy(current.quaternion);
          }
        });
        castle.visible = false;
        scene.add(legacy);
        try {
          render(0);
          castleComparison = { baseline: springDraw, revised };
        } finally {
          legacy.removeFromParent();
          disposeSpringModel(legacy);
          castle.visible = true;
        }
      }
      const trees = [];
      castle.traverse((node) => { if (/^TREE_.*CHERRY$/.test(node.name) && !node.isMesh) trees.push(node); });
      assert(trees.length === 5 && trees.every((tree) => tree.children.some((mesh) =>
        mesh.isMesh && mesh.material.normalMap && mesh.material.roughnessMap && mesh.geometry.getAttribute('uv'))),
      '五棵树均应独立加载，并保留树皮 UV、法线和粗糙度贴图');
      const moss = castle.getObjectByName('MOSS_HOUSE_FRONT_HANGING_PORT_COTTAGE');
      const mossMesh = moss?.children.find(part => part.isMesh && part.material.vertexColors);
      const mossShade = mossMesh?.geometry.getAttribute('color');
      assert(mossShade, '房屋苔藓应从当前 GLB 读取独立模型和灰阶顶点');
      for (let i = 0; i < mossShade.count; i++) {
        assert(mossShade.getX(i) === mossShade.getY(i) && mossShade.getY(i) === mossShade.getZ(i),
          '苔藓灰模的顶点应保持中性灰阶');
      }
      const target = new THREE.Box3().setFromObject(moss).getCenter(new THREE.Vector3());
      const eye = camera.position.clone();
      const facing = camera.quaternion.clone();
      camera.position.copy(target).add(new THREE.Vector3(-2.5, 3.8, 6.5));
      camera.lookAt(target);
      await capture('spring-castle-house-moss.png');
      camera.position.copy(target).add(new THREE.Vector3(-8, 9, 17));
      camera.lookAt(target);
      await capture('spring-castle-house-moss-medium.png');
      camera.position.set(4, 9.5, -40);
      camera.lookAt(0, 7.1, -10);
      await capture('spring-castle-rear-structure.png');
      camera.position.set(-11.5, 8.6, -27.2);
      camera.lookAt(-5.4, 5.9, -18.7);
      await capture('spring-castle-stair-ivy.png');
      camera.position.set(-9.8, 6.7, -28);
      camera.lookAt(-4.4, 4.9, -20.4);
      await capture('spring-castle-stair-ivy-tails.png');
      camera.position.set(-8.9, 8.4, -22.4);
      camera.lookAt(-7.05, 7.05, -19.8);
      await capture('spring-castle-stair-ivy-cluster.png');
      camera.position.set(8.7, 14.8, -27.4);
      camera.lookAt(-.4, 10.4, -14.3);
      await capture('spring-castle-tree-and-stairs.png');
      camera.position.set(10.8, 20.3, -31.2);
      camera.lookAt(0, 13, -10.7);
      await capture('spring-castle-canopy.png');
      camera.position.set(1.65, 11.1, -17.2);
      camera.lookAt(0, 10.8, -13.4);
      await capture('spring-castle-bark-close.png');
      camera.position.set(8.4, 16.2, -21.1);
      camera.lookAt(2.9, 14.4, -13.2);
      await capture('spring-castle-blossom-close.png');
      camera.position.copy(eye);
      camera.quaternion.copy(facing);
      camera.updateMatrixWorld();
    }
    button('BOARD').click();
    if (!mobile) {
      assert(state() === 'TAKEOFF', '登堡应先进入起飞阶段');
      frames(16);
      assert(pose.scale.y < pose.scale.x, '起飞前应下蹲准备');
      frames(95);
      let previous = actor.position.clone();
      let angle = 0, lastAngle, orbitSamples = 0;
      let underCaptured = false, orbitCaptured = false;
      let skipChecked = false;
      const visited = new Set();
      for (let i = 0; state() !== 'FREE_EXPLORATION' && i < 1800; i++) {
        frames(1);
        const phase = state();
        visited.add(phase);
        assert(actor.position.distanceTo(previous) < .9, '飞行位置应逐帧连续');
        previous = actor.position.clone();
        if (phase === 'ASCENT' && !underCaptured && camera.position.y < -3) {
          underCaptured = true;
          await capture('spring-castle-underside.png');
        }
        if (phase === 'ASCENT' && !skipChecked) {
          skipChecked = true;
          spring.escape();
          frames(30);
          assert(state() === 'EXIT_CONFIRM' && previous.equals(actor.position), '退出确认应暂停飞行');
          button('RESUME').click();
        }
        if (phase !== 'AERIAL_ORBIT') continue;
        orbitSamples++;
        const offset = camera.position.clone().sub(look);
        const orbitAngle = Math.atan2(offset.x, offset.z);
        if (lastAngle !== undefined) angle += Math.atan2(Math.sin(orbitAngle - lastAngle), Math.cos(orbitAngle - lastAngle));
        lastAngle = orbitAngle;
        assert(Math.abs(Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) - Math.PI / 4) < .01, '环绕镜头应为 45 度');
        if (orbitSamples % 6 === 1) assert(fits(), '环绕全程城堡应在取景框内');
        const flyer = projected(actor.position.clone().add(new THREE.Vector3(0, .95, 0)));
        assert(Math.abs(flyer.x) < .98 && Math.abs(flyer.y) < .98, '环绕镜头应保留飞行中的女主');
        if (!orbitCaptured && orbitSamples === 24) {
          orbitCaptured = true;
          await capture('spring-castle-orbit.png');
        }
      }
      assert(visited.has('DESCENT') && visited.has('LANDING') && underCaptured && Math.abs(angle) > 6.14, '应完成整圈、底部展示和降落');
    }
    assert(state() === 'FREE_EXPLORATION' && actor.position.distanceTo(landing) < .001
      && traveller.position.equals(position), '女主准确落地且地图角色不移动');
    await capture(mobile ? 'spring-castle-mobile.png' : 'spring-castle-landing.png');

    if (!mobile) {
      const overlook = point('ANCHOR_STERN_STAIR_LANDING');
      const eye = camera.position.clone();
      const facing = camera.quaternion.clone();
      actor.position.copy(overlook);
      pose.visible = false;
      camera.position.copy(overlook).add(new THREE.Vector3(0, 1.62, 0));
      camera.lookAt(-.05, -.55, -14.16);
      await capture('spring-castle-root-overlook.png');
      pose.visible = true;
      actor.position.copy(landing);
      camera.position.copy(eye);
      camera.quaternion.copy(facing);
      camera.updateMatrixWorld();
      held('KeyW');
      frames(38);
      held('KeyW', 'keyup');
      frames(22);
      assert(actor.position.z < landing.z - 1.3, 'W 应向前移动');
      const beforeBack = actor.position.z;
      held('ArrowDown');
      frames(24);
      held('ArrowDown', 'keyup');
      frames(22);
      assert(actor.position.z > beforeBack + .8, '方向键应能移动');
      const target = new THREE.Vector3(2.4, landing.y, actor.position.z - 1.65);
      click(target);
      frames(105);
      assert(actor.position.distanceTo(target) < .05, '点击地面应在目标位置停下');
      const cameraStart = camera.position.clone();
      dialog.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 500, clientY: 400 }));
      dialog.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 545, clientY: 414 }));
      dialog.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
      frames(22);
      assert(camera.position.distanceTo(cameraStart) > 1, '拖动应旋转跟随镜头');
      const zoomStart = camera.position.distanceTo(actor.position);
      dialog.dispatchEvent(new WheelEvent('wheel', { deltaY: -250, cancelable: true }));
      frames(34);
      assert(camera.position.distanceTo(actor.position) < zoomStart - .65, '滚轮应缩放');
    }

    held('KeyV');
    assert(!pose.visible && camera.position.distanceTo(actor.position) < 1.75, '第一人称应隐藏自身并位于眼睛高度');
    held('KeyV');
    assert(pose.visible, '可返回第三人称');
    const ratio = mobile ? 1230 / 2048 : 1600 / 1065;
    const photo = object('bloom-imported-photo');
    const page = object('botanical-page');
    assert(Math.abs(photo.scale.x / photo.scale.y - ratio) < 1e-6 && photo.material.map.image.width <= 1600, '照片应保留原图比例');
    const frameAnchor = point('ANCHOR_PHOTO_FRAME');
    actor.position.set(frameAnchor.x, landing.y, frameAnchor.z + .84);
    frames(20);
    held('KeyE');
    assert(state() === 'PHOTO_VIEW', '从回忆相框附近应可打开照片');
    frames(54);
    const inside = (mesh) => [-.5, .5].every((x) => [-.5, .5].every((y) => {
      const p = projected(mesh.localToWorld(new THREE.Vector3(x, y, 0)));
      return Math.abs(p.x) < .99 && Math.abs(p.y) < .99;
    }));
    assert(inside(photo), '照片近景应在视口内');
    if (!mobile) await capture('spring-castle-photo.png');
    click(photo.getWorldPosition(new THREE.Vector3()));
    assert(state() === 'FREE_EXPLORATION', '再次点击照片应返回广场');
    const messageAnchor = point('ANCHOR_MESSAGE_TAG');
    actor.position.set(messageAnchor.x, landing.y, messageAnchor.z + .84);
    frames(54);
    held('KeyE');
    assert(state() === 'MESSAGE_READING', '从铭牌附近应可阅读长留言');
    frames(54);
    assert(inside(page) && dialog.querySelector('.spring-accessible p').textContent === message, '完整留言应显示且不裁切');
    const map = page.material.map;
    const start = map.version;
    if (mobile) await browser({ swipe: [{ x: 190, y: 580 }, { x: 190, y: 295 }] });
    else dialog.dispatchEvent(new WheelEvent('wheel', { deltaY: 235, cancelable: true }));
    assert(map.version > start, '滚轮或触摸应推进纸页内容');
    const ink = map.image.getContext('2d');
    const fillText = ink.fillText;
    const painted = [];
    ink.fillText = function (text, ...values) {
      painted.push(text);
      fillText.call(this, text, ...values);
    };
    held('End');
    ink.fillText = fillText;
    assert(painted.join('').endsWith('读到这里↑ ↓   滚动阅读'), '长正文应能滚动到最后一个字');
    click(object('page-return-tab').children[1].getWorldPosition(new THREE.Vector3()));
    assert(state() === 'FREE_EXPLORATION', '纸签应能返回广场');

    function use(anchor, dx, dz, trigger) {
      const near = point('ANCHOR_' + anchor);
      actor.position.set(near.x + dx, near.y - (anchor === 'TELESCOPE' ? .15 : 0), near.z + dz);
      frames(trigger ? 40 : 2);
      if (trigger) trigger(near);
      else held('KeyE');
      assert(state() === 'INTERACTING', anchor + ' 应通过 E 进入互动');
    }
    function endInteraction() {
      spring.escape();
      frames(36);
      assert(state() === 'FREE_EXPLORATION', '离开互动应恢复行走');
    }
    use('FOUNTAIN', -.85, 0, mobile ? () => button('NEARBY').click()
      : (point) => click(point.add(new THREE.Vector3(0, .77, 0))));
    frames(36);
    const spray = object('spring-fountain-spray');
    assert(spray.parent.visible && object('spring-fountain-ripple').parent.visible, '喷泉应实际喷水并产生涟漪');
    const atFountain = actor.position.clone();
    held('KeyW');
    held('KeyE');
    frames(16);
    held('KeyW', 'keyup');
    assert(state() === 'INTERACTING' && actor.position.equals(atFountain), '互动中应锁定移动与重复触发');
    if (!mobile) await capture('spring-castle-fountain.png');
    endInteraction();
    assert(!spray.parent.visible, '退出应停止喷水');

    use('FLOWER_BED_01', 0, 1.35);
    frames(38);
    assert(object('spring-flower-petals').visible && dialog.querySelector('[data-prop-detail]').textContent.length > 8,
      '观察花坛时应出现花瓣和说明');
    endInteraction();
    assert(!object('spring-flower-petals').visible, '离开花坛时应隐藏效果');

    use('BENCH_01', 1.55, .70);
    frames(110);
    assert(pose.position.z < -.42 && Math.abs(actor.position.x - point('ANCHOR_BENCH_01').x) < .035,
      '角色应沿导航走到长椅站位并坐下');
    button('PROP_DONE').click();
    frames(45);
    assert(state() === 'FREE_EXPLORATION' && Math.abs(pose.position.z) < .01, '点击起身应恢复站姿和行走');

    use('GREENHOUSE_ENTRY', 0, 1.2);
    frames(48);
    const glass = object('Conservatory_glass');
    assert(glass.material.transparent && glass.material.opacity < .5 && object('spring-greenhouse-plants').visible,
      '温室应露出可观察的内部植株');
    if (!mobile) await capture('spring-castle-conservatory.png');
    endInteraction();

    use('TELESCOPE', 1.2, 0);
    frames(110);
    assert(camera.fov < 26 && object('spring-telescope-ranges').visible, '望远镜应切到窄视场并展示远山');
    if (!mobile) await capture('spring-castle-telescope.png');
    endInteraction();
    assert(Math.abs(camera.fov - 43) < 1, '离开望远镜应还原相机视场');

    use('CAT_RIGHT', -.85, 0);
    frames(38);
    assert(object('spring-cat-hearts').visible && pose.rotation.x > .05 && dialog.querySelector('[data-prop-title]').textContent,
      '摸猫应有角色动作、猫的反应和爱心反馈');
    if (!mobile) await capture('spring-castle-cat.png');
    endInteraction();
    assert(!object('spring-cat-hearts').visible && Math.abs(pose.rotation.x) < .03, '结束摸猫应清除姿势与效果');
    use('CAT_LEFT', .8, 0);
    frames(260);
    assert(state() === 'FREE_EXPLORATION' && !object('spring-cat-hearts').visible, '左猫互动应自动结束并恢复行走');
    spring.escape();
    assert(state() === 'EXIT_CONFIRM', 'ESC 应确认是否退出');
    button('LEAVE').click();
    frames(17);
    assert(state() === 'CLOSED' && !game.modal() && document.activeElement === renderer.domElement, '退出应恢复地图与焦点');

    spring.open();
    const stale = spring.photosReady;
    spring.close();
    spring.setPack(null);
    assert(await stale === false, '关闭时进行中的照片解码应作废');
    for (let i = 0; i < (mobile ? 1 : 10); i++) {
      spring.open();
      await spring.ready;
      frames(34);
      assert(state() === 'BOARD_PROMPT', '每次重开都应回到登堡确认');
      button('BOARD').click();
      if (!mobile) frames(1650);
      assert(state() === 'FREE_EXPLORATION' && button('PHOTO_VIEW').hidden, '每次落地都应清理上一场的照片和状态');
      spring.escape();
      button('LEAVE').click();
      frames(17);
      assert(!spring.active, '场景应可重复释放');
    }
    return castleComparison;
  } finally {
    spring.close();
    spring.setPack(null);
    renderer.render = originalRender;
  }
}
