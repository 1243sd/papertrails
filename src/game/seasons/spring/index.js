import * as THREE from 'three';
import { bus } from '../../../core/events.js';
import { createSpringStage } from './stage.js';
import { createSpringMotion } from './motion.js';
import { createSpringReveal } from './reveal.js';
import './spring.css';

export function createSpring({ renderer, controls, assets, audio }) {
  const root = document.getElementById('treasure-ui');
  if (!root || !renderer) return null;
  const query = new URLSearchParams(location.search);
  const debug = query.get('springDebug') === '1';
  const colorPreview = query.get('springLook') === '1';
  const grayPreview = !colorPreview && query.get('springJaw') === '1';
  const jawPreview = grayPreview || colorPreview;
  const dialog = document.createElement('dialog');
  dialog.className = 'spring-garden';
  dialog.tabIndex = -1;
  dialog.dataset.state = 'CLOSED';
  dialog.setAttribute('aria-labelledby', 'spring-garden-title');
  dialog.innerHTML = `
    <div class="spring-scope" aria-hidden="true" hidden></div>
    <header class="spring-masthead"><h2 id="spring-garden-title">春日空中城堡</h2></header>
    <section class="spring-panel" data-panel="board" hidden>
      <h3>准备好登上云端了吗？</h3>
      <div class="spring-actions"><button type="button" data-action="BOARD">登堡出发</button>
      <button type="button" data-action="DEFER">稍后再说</button></div>
    </section>
    <section class="spring-panel" data-panel="exit" hidden>
      <h3>要离开城堡吗？</h3>
      <div class="spring-actions"><button type="button" data-action="LEAVE">离开城堡</button>
      <button type="button" data-action="RESUME">继续停留</button></div>
    </section>
    <section class="spring-panel" data-panel="error" hidden>
      <h3>城堡加载失败</h3><p></p>
      <div class="spring-actions"><button type="button" data-action="RETRY">重新加载</button>
      <button type="button" data-action="LEAVE">返回地图</button></div>
    </section>
    <p class="spring-status" role="status" hidden>正在加载城堡</p>
    <div class="spring-tools">
      <button type="button" data-action="PROMPT" hidden>登堡</button>
      <button type="button" data-action="SKIP" hidden>跳过飞行</button>
      <button type="button" data-action="CAMERA" hidden>第一人称</button>
      <button type="button" data-action="EXIT" aria-label="返回地图">返回</button>
    </div>
    <p class="spring-walk-hint" hidden>WASD 或点击地面移动 · 拖动视角 · 滚轮缩放 · V 切换视角</p>
    <button type="button" class="spring-nearby" data-action="NEARBY" hidden></button>
    <section class="spring-prop-panel" aria-label="场景互动" data-panel="prop" hidden>
      <div aria-live="polite"><h3 data-prop-title></h3><p data-prop-detail hidden></p></div>
      <button type="button" data-action="PROP_DONE">返回广场</button>
    </section>
    <nav class="spring-accessible" aria-label="城堡回忆">
      <button type="button" data-action="PHOTO_VIEW" hidden>查看照片</button>
      <button type="button" data-action="MESSAGE_READING" hidden>展开铭牌</button>
      <button type="button" data-action="FREE_EXPLORATION" hidden>返回广场</button>
    </nav>
    <section class="spring-accessible" aria-live="polite" aria-hidden="true"><h3></h3><p></p></section>
    <div class="spring-accessible" role="img" aria-hidden="true"></div>
    <output class="spring-debug" hidden></output>
    ${debug || jawPreview ? `<fieldset class="spring-jaw-controls" hidden>
      <legend>机械船首调试</legend>
      <label for="spring-jaw-angle">下颚角度</label>
      <span><output for="spring-jaw-angle">0</output>°</span>
      <input type="range" id="spring-jaw-angle" min="0" max="30" step="0.1" value="0">
      <div class="spring-actions">
        <button type="button" data-action="JAW_OPEN">张开</button>
        <button type="button" data-action="JAW_CLOSE">闭合</button>
        <button type="button" data-action="JAW_BITE">咬合</button>
        <button type="button" data-action="JAW_RESET">复位</button>
      </div>
    </fieldset>` : ''}
    <div class="spring-light" aria-hidden="true"></div>
  `;
  root.append(dialog);
  const button = (action) => dialog.querySelector('[data-action="' + action + '"]');
  const panel = (name) => dialog.querySelector('[data-panel="' + name + '"]');
  const photoButton = button('PHOTO_VIEW'), messageButton = button('MESSAGE_READING');
  const backButton = button('FREE_EXPLORATION'), nearbyButton = button('NEARBY'), viewButton = button('CAMERA');
  const accessible = dialog.querySelector('section.spring-accessible');
  const photoDescription = dialog.querySelector('[role="img"]');
  const veil = dialog.querySelector('.spring-light');
  const status = dialog.querySelector('.spring-status');
  const walkHint = dialog.querySelector('.spring-walk-hint');
  const scope = dialog.querySelector('.spring-scope');
  const propPanel = panel('prop');
  const propTitle = propPanel.querySelector('[data-prop-title]');
  const propDetail = propPanel.querySelector('[data-prop-detail]');
  const propDone = button('PROP_DONE');
  const debugLabel = dialog.querySelector('.spring-debug');
  const jawControls = dialog.querySelector('.spring-jaw-controls');
  const jawRange = jawControls?.querySelector('input');
  const jawAngle = jawControls?.querySelector('output');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const bufferSize = new THREE.Vector2();
  const scroll = { ArrowDown: 59, ArrowUp: -59, PageDown: 682, PageUp: -682, End: Infinity, Home: -Infinity };
  let stage, prepared, reveal, motion, resolve;
  let pack, previousFocus, photosReady;
  let packState = 'loading';
  let press, suppressClick = false;
  let width = innerWidth, height = innerHeight;

  function nearby() {
    if (motion.state !== 'FREE_EXPLORATION') return null;
    const { PHOTO_FRAME, MESSAGE_TAG } = stage.data.points;
    const distance = (point) => Math.hypot(stage.actor.position.x - point.x, stage.actor.position.z - point.z);
    let nearest = motion.interactions.nearby();
    for (const [id, point, radius, label] of [
      ['PHOTO_VIEW', PHOTO_FRAME, reveal.canViewPhoto ? 2.65 : 0, '查看照片'],
      ['MESSAGE_READING', MESSAGE_TAG, 2.35, '展开铭牌'],
    ]) {
      const range = distance(point);
      if (range < radius && range < (nearest?.distance ?? Infinity)) nearest = { id, label, distance: range };
    }
    return nearest;
  }

  function syncControls() {
    const { state } = motion;
    const changed = dialog.dataset.state !== state;
    if (changed) dialog.dataset.state = state;
    const exploring = state === 'FREE_EXPLORATION';
    const memory = state === 'PHOTO_VIEW' || state === 'MESSAGE_READING';
    const prop = state === 'INTERACTING' ? motion.interactions.current : null;
    status.hidden = state !== 'LOADING';
    panel('error').hidden = state !== 'LOAD_ERROR';
    panel('board').hidden = state !== 'BOARD_PROMPT';
    panel('exit').hidden = state !== 'EXIT_CONFIRM';
    button('EXIT').hidden = memory || !!prop || state === 'EXIT_CONFIRM' || state === 'LOAD_ERROR';
    button('PROMPT').hidden = state !== 'BOARD_DEFERRED';
    button('SKIP').hidden = !motion.flying;
    viewButton.hidden = !exploring;
    viewButton.textContent = motion.controller.first ? '第三人称' : '第一人称';
    walkHint.hidden = !exploring;
    const action = nearby();
    nearbyButton.hidden = !action;
    if (action) nearbyButton.textContent = 'E · ' + action.label;
    propPanel.hidden = !prop;
    scope.hidden = !prop || !motion.interactions.scoped || stage.camera.fov > 31;
    if (prop) {
      if (propTitle.textContent !== prop.label) propTitle.textContent = prop.label;
      const detail = motion.interactions.phase === 'use' ? prop.detail ?? '' : '';
      if (propDetail.textContent !== detail) propDetail.textContent = detail;
      propDetail.hidden = !detail;
      propDone.textContent = motion.interactions.phase === 'approach' ? '取消' : prop.done;
      propDone.disabled = motion.interactions.phase === 'stand';
    }
    photoButton.hidden = !exploring || !reveal.canViewPhoto;
    messageButton.hidden = !exploring;
    backButton.hidden = !memory;
    accessible.setAttribute('aria-hidden', String(state !== 'MESSAGE_READING'));
    photoDescription.setAttribute('aria-hidden', String(state !== 'PHOTO_VIEW'));
    veil.style.opacity = motion.opacity;
    debugLabel.hidden = !debug;
    if (debug) debugLabel.value = state;
    if (jawControls) {
      jawControls.hidden = !motion.jaw || memory || !!prop || ['EXIT_CONFIRM', 'LOAD_ERROR', 'CLOSING'].includes(state);
      if (!jawControls.hidden) {
        const angle = String(Math.round(motion.jaw.getAngle() * 10) / 10);
        if (jawAngle.value !== angle) jawAngle.value = jawRange.value = angle;
      }
    }
    if (changed && dialog.open) {
      const focus = {
        BOARD_PROMPT: button('BOARD'), BOARD_DEFERRED: button('PROMPT'), EXIT_CONFIRM: button('RESUME'),
        LOAD_ERROR: button('RETRY'), PHOTO_VIEW: backButton, MESSAGE_READING: backButton, INTERACTING: propDone,
      }[state];
      (focus ?? dialog).focus({ preventScroll: true });
    }
  }

  function loadPack() {
    photosReady = reveal.setPack(pack, packState);
    accessible.querySelector('h3').textContent = reveal.title;
    accessible.querySelector('p').textContent = reveal.message;
    photoDescription.setAttribute('aria-label', reveal.title + ' · 宝藏照片');
  }

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    if (!stage) return;
    stage.camera.aspect = width / height;
    stage.camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(bufferSize);
    const scale = Math.min(1, 2200 / Math.max(bufferSize.x, bufferSize.y));
    resolve.target.setSize(Math.max(1, Math.round(bufferSize.x * scale)), Math.max(1, Math.round(bufferSize.y * scale)));
    motion.positionCamera();
  }

  function preload() {
    if (stage || prepared) return (stage ?? prepared).ready;
    const candidate = createSpringStage({ assets, debug, jawPreview, grayPreview });
    prepared = candidate;
    return candidate.ready.catch((error) => {
      if (prepared === candidate) {
        prepared = undefined;
        candidate.dispose();
      }
      throw error;
    });
  }

  function open() {
    if (stage) return;
    stage = prepared ?? createSpringStage({ assets, debug, jawPreview, grayPreview });
    prepared = undefined;
    reveal = createSpringReveal(stage);
    motion = createSpringMotion(stage, reveal, () => reducedMotion.matches, audio);
    const current = stage;
    current.ready.then(() => {
      if (stage !== current || motion.state === 'CLOSING') return;
      motion.loaded();
      update(0);
    }).catch((error) => {
      if (stage !== current || motion.state === 'CLOSING') return;
      console.warn('春季城堡加载失败', error);
      panel('error').querySelector('p').textContent = error instanceof Error ? error.message : '无法读取城堡资源';
      motion.error();
      update(0);
    });
    const target = new THREE.WebGLRenderTarget(1, 1, {
      samples: Math.min(4, renderer.capabilities.maxSamples), stencilBuffer: false,
    });
    const scene = new THREE.Scene();
    scene.name = 'spring-resolve';
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const geometry = stage.own(new THREE.PlaneGeometry(2, 2));
    const material = stage.own(new THREE.MeshBasicMaterial({ map: target.texture, depthTest: false, depthWrite: false }));
    scene.add(new THREE.Mesh(geometry, material));
    resolve = { target: stage.own(target), scene, camera };
    loadPack();
    resize(width, height);
    previousFocus = document.activeElement;
    controls?.clearInput();
    dialog.showModal();
    update(0);
  }

  function close() {
    if (!stage) return;
    motion.resetProps();
    reveal.dispose();
    stage.dispose();
    stage.scene.clear();
    stage = reveal = motion = resolve = photosReady = undefined;
    press = undefined;
    suppressClick = false;
    dialog.dataset.state = 'CLOSED';
    dialog.close();
    controls?.clearInput();
    (previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : renderer.domElement).focus({ preventScroll: true });
    previousFocus = undefined;
  }

  function escape() {
    if (!motion) return;
    if (motion.state === 'PHOTO_VIEW' || motion.state === 'MESSAGE_READING') motion.view('FREE_EXPLORATION');
    else if (motion.state === 'INTERACTING') motion.stopProp();
    else motion.exitPrompt();
    update(0);
  }

  function update(dt) {
    if (!motion) return;
    motion.update(dt);
    if (motion.closed) close();
    else syncControls();
  }

  function render() {
    if (!stage) return false;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.enabled;
    const shadowType = renderer.shadowMap.type;
    renderer.autoClear = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    try {
      renderer.setRenderTarget(resolve.target);
      renderer.render(stage.scene, stage.camera);
      renderer.setRenderTarget(null);
      renderer.render(resolve.scene, resolve.camera);
    } finally {
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.type = shadowType;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target, face, mip);
    }
    return true;
  }

  function pick(event) {
    if (event.target !== dialog || !stage.nav) return '';
    pointer.set(event.clientX / width * 2 - 1, 1 - event.clientY / height * 2);
    ray.setFromCamera(pointer, stage.camera);
    const on = (surface, checkWall = false) => {
      surface.updateWorldMatrix(true, false);
      const [hit] = ray.intersectObject(surface, false);
      return hit && (!checkWall || stage.nav.wallDistance(ray.ray.origin, hit.point) === null);
    };
    const state = motion.state;
    if (state === 'PHOTO_VIEW' && (on(reveal.frameBox) ||
      (reveal.photoReturn.sign.visible && on(reveal.photoReturn.face)))) return 'FREE_EXPLORATION';
    if (state === 'MESSAGE_READING' && reveal.pageReturn.sign.visible && on(reveal.pageReturn.face)) return 'FREE_EXPLORATION';
    if (state !== 'FREE_EXPLORATION') return '';
    if (reveal.photo.visible && on(reveal.frameBox, true)) return 'PHOTO_VIEW';
    if (on(reveal.tagBacking, true)) return 'MESSAGE_READING';
    if (on(stage.exit.face, true)) return 'EXIT';
    return motion.interactions.pick(ray.ray);
  }

  function action(id) {
    if (id === 'RETRY') {
      close();
      open();
      return;
    }
    if (id === 'BOARD') motion.begin();
    else if (id === 'PROMPT') motion.prompt();
    else if (id === 'DEFER') motion.defer();
    else if (id === 'SKIP' && motion.flying) motion.finishFlight(true);
    else if (id === 'CAMERA' && motion.state === 'FREE_EXPLORATION') motion.controller.toggle();
    else if (id === 'EXIT' || id === 'RESUME') motion.exitPrompt();
    else if (id === 'LEAVE') motion.close();
    else if (id === 'PROP_DONE') motion.stopProp();
    else if (id === 'JAW_OPEN') motion.jaw?.open();
    else if (id === 'JAW_CLOSE') motion.jaw?.close();
    else if (id === 'JAW_BITE') motion.biteJaw();
    else if (id === 'JAW_RESET') motion.jaw?.reset();
    else {
      const next = id === 'NEARBY' ? nearby()?.id : id;
      if (next === 'FREE_EXPLORATION' || next === 'MESSAGE_READING' || (next === 'PHOTO_VIEW' && reveal.canViewPhoto)) {
        motion.view(next);
      } else if (next) motion.startProp(next);
    }
    update(0);
  }

  const unsubscribe = bus.on('resize', ({ width: w, height: h }) => resize(w, h));
  const blur = () => motion?.controller.stop();
  window.addEventListener('blur', blur);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); escape(); });
  jawRange?.addEventListener('input', () => {
    motion?.jaw?.setAngle(jawRange.valueAsNumber);
    update(0);
  });
  dialog.addEventListener('click', (event) => {
    if (!motion) return;
    const buttonAction = event.target.closest('[data-action]')?.dataset.action;
    if (buttonAction) action(buttonAction);
    else if (!suppressClick && event.target === dialog) {
      const hit = pick(event);
      if (hit) action(hit);
      else if (motion.state === 'FREE_EXPLORATION') motion.controller.go(ray.ray);
    }
    suppressClick = false;
  });
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target !== dialog || event.button !== 0) return;
    suppressClick = false;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
  });
  dialog.addEventListener('pointermove', (event) => {
    if (!press || press.id !== event.pointerId || !motion) return;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    press.x = event.clientX;
    press.y = event.clientY;
    press.distance += Math.hypot(dx, dy);
    if (press.distance < 5) return;
    suppressClick = true;
    if (motion.state === 'FREE_EXPLORATION') motion.controller.drag(dx, dy);
    else if (motion.state === 'MESSAGE_READING' && event.pointerType === 'touch') reveal.scroll(-dy * 1040 / Math.max(1, height * .74));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    dialog.addEventListener(type, () => { press = undefined; });
  }
  dialog.addEventListener('wheel', (event) => {
    if (jawControls?.contains(event.target)) return;
    if (motion?.state === 'MESSAGE_READING') {
      event.preventDefault();
      reveal.scroll(event.deltaY * (event.deltaMode === 1 ? 35 : event.deltaMode === 2 ? 880 : 1.7));
    } else if (motion?.state === 'FREE_EXPLORATION') {
      event.preventDefault();
      motion.controller.zoom(event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 300 : 1));
    }
  }, { passive: false });
  dialog.addEventListener('keydown', (event) => {
    if (jawControls?.contains(event.target)) return;
    if (motion?.state === 'MESSAGE_READING' && Object.hasOwn(scroll, event.code)) {
      event.preventDefault();
      reveal.scroll(scroll[event.code]);
    }
    if (motion?.state === 'INTERACTING' && !event.repeat && event.code === 'KeyE' &&
      ['bench', 'swing'].includes(motion.interactions.current?.kind) && motion.interactions.phase === 'use') {
      event.preventDefault();
      action('PROP_DONE');
    }
    if (motion?.state !== 'FREE_EXPLORATION' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (motion.controller.key(event.code, true)) event.preventDefault();
    else if (!event.repeat && (event.code === 'KeyV' || event.code === 'KeyE')) {
      event.preventDefault();
      action(event.code === 'KeyV' ? 'CAMERA' : 'NEARBY');
    }
  });
  dialog.addEventListener('keyup', (event) => motion?.controller.key(event.code, false));

  return {
    get active() { return !!stage; },
    get ready() { return stage?.ready; },
    get photosReady() { return photosReady; },
    preload, open, close, escape, update, render,
    setPack(value, status = value ? 'ready' : 'empty') {
      pack = value;
      packState = status;
      if (stage) loadPack();
    },
    dispose() {
      close();
      prepared?.dispose();
      prepared = undefined;
      unsubscribe();
      window.removeEventListener('blur', blur);
      dialog.remove();
    },
  };
}
