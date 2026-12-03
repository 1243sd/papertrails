import { ACESFilmicToneMapping, PCFShadowMap, WebGLRenderTarget } from 'three';
import { bus } from '../../../core/events.js';
import { createSummerController } from './controller.js';
import { createSummerStage } from './stage.js';
import cricketsUrl from '../../../audio/crickets.wav?url';
import weddingMusicUrl from '../../../audio/wendding.wav?url';
import './summer.css';

function idle() {
  return new Promise(resolve => {
    if (globalThis.requestIdleCallback) requestIdleCallback(resolve, { timeout: 1500 });
    else setTimeout(resolve, 50);
  });
}

export function createSummer({ renderer, controls, quality, audio, music }) {
  const root = document.getElementById('treasure-ui');
  if (!root || !renderer) return null;
  const dialog = document.createElement('dialog');
  dialog.className = 'summer-lake';
  dialog.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', 'summer-title');
  dialog.setAttribute('aria-describedby', 'summer-movement');
  dialog.innerHTML = `
    <header>
      <div><h2 id="summer-title">盛夏的誓言</h2><p>湖畔婚礼</p></div>
      <div class="summer-actions">
        <button type="button" data-summer-wall title="切换墙面材质">微透欧泊</button>
        <button type="button" data-summer-night aria-pressed="false">婚礼夜色</button>
        <button type="button" data-summer-full>整堡观景</button>
        <button type="button" data-summer-keepsake>纪念页</button>
        <button type="button" data-summer-close>返回地图</button>
      </div>
    </header>
    <p id="summer-movement">WASD / 方向键 · 点击移动 · 拖动旋转 · 滚轮缩放 · 空格放烟花</p>
  `;
  root.append(dialog);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const wallButton = dialog.querySelector('[data-summer-wall]');
  const nightButton = dialog.querySelector('[data-summer-night]');
  const wallModes = [['opal','微透欧泊'],['mist','半透晶体'],['pearl','珍珠白']];
  let wallIndex = 0, dayWallIndex = 0;
  let stage, controller, pointer, showKeepsake, previousFocus;
  let prepared, warming, disposed = false;
  let weddingTrack, restoreMusic;
  let cricketsTrack, cricketsSource, cricketsVolume;
  function resize({ width, height }) {
    controller?.resize(Math.max(1, width), Math.max(1, height));
  }
  function wall(index) {
    wallIndex = index;
    const [preset,label] = wallModes[index];
    wallButton.textContent = label;
    stage?.setWall(preset);
  }
  function discardFailedStage() {
    if (stage || !prepared?.failed) return;
    prepared.stage.dispose();
    prepared = warming = undefined;
  }
  function prepareStage() {
    if (prepared) return prepared;
    const candidate = createSummerStage(quality, { renderer, audio });
    const entry = { stage: candidate, player: candidate.player.position.clone(), partner: candidate.partner.position.clone() };
    prepared = entry;
    entry.ready = candidate.scene.userData.modelsReady.then(models => {
      entry.failed = ['castle-sanctuary', 'paper-groom', 'paper-bride'].some(id => !models.includes(id));
      discardFailedStage();
      return models;
    });
    return entry;
  }
  function preload() {
    if (disposed) return Promise.resolve(false);
    return warming ??= (async () => {
      await idle();
      if (disposed) return false;
      const entry = prepareStage();
      await entry.ready;
      const candidate = entry.stage;
      const available = () => !disposed && prepared === entry && !entry.failed;
      const target = new WebGLRenderTarget(32, 32);
      try {
        for (const night of [true, false]) {
          await idle();
          if (!available()) return false;
          const playingNight = nightButton.getAttribute('aria-pressed') === 'true';
          if (stage && (!night || playingNight)) continue;
          if (!stage) createSummerController(candidate).resize(Math.max(1, innerWidth), Math.max(1, innerHeight));
          candidate.setWall(night ? 'mist' : 'opal');
          candidate.setNight(night);
          let shaders;
          try {
            shaders = withSummerRenderer(() => {
              const screen = renderer.compileAsync(candidate.scene, candidate.camera);
              renderer.setRenderTarget(target);
              const offscreen = renderer.compileAsync(candidate.scene, candidate.camera);
              return Promise.all([screen, offscreen]);
            });
          } finally {
            if (night) {
              candidate.setWall(stage ? wallModes[wallIndex][0] : 'opal');
              candidate.setNight(false);
            }
          }
          await shaders;
        }
        await idle();
        if (!available()) return false;
        if (stage) return true;
        withSummerRenderer(() => {
          renderer.setRenderTarget(target);
          renderer.render(candidate.scene, candidate.camera);
        });
        return true;
      } finally {
        target.dispose();
      }
    })().catch(error => {
      if (!disposed) console.warn('Summer scene warmup failed.', error);
      return false;
    });
  }
  function open(onKeepsake) {
    if (stage) return;
    previousFocus = document.activeElement;
    showKeepsake = onKeepsake;
    dialog.querySelector('[data-summer-keepsake]').hidden = !onKeepsake;
    const entry = prepareStage();
    stage = entry.stage;
    stage.player.position.copy(entry.player);
    stage.partner.position.copy(entry.partner);
    dayWallIndex = 0;
    wall(0);
    nightButton.setAttribute('aria-pressed','false');
    controller = createSummerController(stage);
    controls?.clearInput();
    resize({ width: innerWidth, height: innerHeight });
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    if (music) {
      if (!weddingTrack) {
        weddingTrack = new Audio();
        weddingTrack.preload = 'none';
        weddingTrack.src = weddingMusicUrl;
        weddingTrack.loop = true;
        weddingTrack.volume = .62;
      }
      restoreMusic = music.useSceneTrack(weddingTrack);
    }
  }
  function close() {
    if (!stage) return;
    stopCrickets();
    restoreMusic?.();
    restoreMusic = undefined;
    if (weddingTrack) weddingTrack.currentTime = 0;
    if (nightButton.getAttribute('aria-pressed') === 'true') stage.setNight(false);
    stage = controller = pointer = showKeepsake = undefined;
    discardFailedStage();
    dialog.close();
    controls?.clearInput();
    (previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : renderer.domElement)
      .focus({ preventScroll: true });
    previousFocus = undefined;
  }
  function withSummerRenderer(draw) {
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping, exposure = renderer.toneMappingExposure;
    const transmissionScale = renderer.transmissionResolutionScale;
    const shadowMap = renderer.shadowMap;
    const { enabled, type, autoUpdate, needsUpdate } = shadowMap;
    try {
      renderer.autoClear = true;
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.01;
      renderer.transmissionResolutionScale = quality === 'low' ? .5 : .8;
      shadowMap.enabled = true;
      shadowMap.type = PCFShadowMap;
      shadowMap.autoUpdate = true;
      shadowMap.needsUpdate = false;
      renderer.setRenderTarget(null);
      return draw();
    } finally {
      shadowMap.enabled = enabled;
      shadowMap.type = type;
      shadowMap.autoUpdate = autoUpdate;
      shadowMap.needsUpdate = needsUpdate;
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.toneMappingExposure = exposure;
      renderer.transmissionResolutionScale = transmissionScale;
      renderer.setRenderTarget(target, face, mip);
    }
  }
  function render() {
    if (!stage) return false;
    withSummerRenderer(() => {
      stage.refreshShadows();
      renderer.render(stage.scene, stage.camera);
    });
    return true;
  }

  dialog.querySelector('[data-summer-close]').addEventListener('click', close);
  dialog.querySelector('[data-summer-full]').addEventListener('click', () => {
    window.open(import.meta.env.BASE_URL+'art-source/summer/crystal-castle/castle-review/index.html','_blank','noopener');
  });
  wallButton.addEventListener('click', () => {
    wall((wallIndex + 1) % wallModes.length);
  });
  function stopCrickets() {
    if (!cricketsTrack) return;
    cricketsTrack.pause();
    cricketsTrack.currentTime = 0;
  }
  function playCrickets() {
    if (!audio?.effectsInput || audio.muted) return;
    if (!cricketsTrack) {
      cricketsTrack = new Audio();
      cricketsTrack.preload = 'none';
      cricketsTrack.src = cricketsUrl;
      cricketsTrack.loop = true;
      cricketsSource = audio.context.createMediaElementSource(cricketsTrack);
      cricketsVolume = audio.context.createGain();
      cricketsVolume.gain.value = .52;
      cricketsSource.connect(cricketsVolume).connect(audio.effectsInput);
    }
    cricketsTrack.play().catch(() => {});
  }
  function nightMode(night) {
    if (!stage) return;
    if (night) audio?.unlock();
    if ((nightButton.getAttribute('aria-pressed') === 'true') === night) return;
    if (night) dayWallIndex = wallIndex;
    wall(night ? 1 : dayWallIndex);
    nightButton.setAttribute('aria-pressed',String(night));
    stage.setNight(night);
    if (night) playCrickets();
    else stopCrickets();
  }
  nightButton.addEventListener('click', () => nightMode(nightButton.getAttribute('aria-pressed') !== 'true'));
  dialog.querySelector('[data-summer-keepsake]').addEventListener('click', () => {
    const openKeepsake = showKeepsake;
    close();
    openKeepsake?.();
  });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM' && music && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      if (!event.repeat) music.toggle();
      return;
    }
    if (event.code === 'Space' && !event.ctrlKey && !event.altKey && !event.metaKey && stage) {
      event.preventDefault();
      if (!event.repeat && !stage.fireworks.active) {
        nightMode(true);
        stage.fireworks.start();
      }
      return;
    }
    if (controller?.keydown(event)) event.preventDefault();
  });
  dialog.addEventListener('keyup', (event) => controller?.keyup(event));
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target === dialog && event.isPrimary && event.button === 0) {
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
      if (event.isTrusted) dialog.setPointerCapture(event.pointerId);
    }
  });
  dialog.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (!pointer.dragged && Math.hypot(dx, dy) < 6) return;
    pointer.dragged = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    controller?.rotate(dx, dy);
  });
  dialog.addEventListener('wheel', (event) => {
    if (!controller || event.target !== dialog) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    controller.zoomBy(event.deltaY * unit);
  }, { passive: false });
  function cancelPointer(event) {
    if (pointer?.id === event.pointerId) {
      pointer = undefined;
    }
  }
  dialog.addEventListener('pointerup', (event) => {
    const down = pointer;
    cancelPointer(event);
    if (event.target !== dialog || down?.id !== event.pointerId || down.dragged
      || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 10) return;
    const bounds = dialog.getBoundingClientRect();
    controller?.walkTo((event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2);
  });
  dialog.addEventListener('pointercancel', cancelPointer);
  dialog.addEventListener('lostpointercapture', cancelPointer);
  const clear = () => { pointer = undefined; controller?.clear(); };
  window.addEventListener('blur', clear);
  const unsubscribe = bus.on('resize', resize);

  return {
    get active() { return !!stage; },
    preload, open, close, escape: close, render,
    update(dt) {
      if (!stage) return;
      stage.fireworks.update();
      controller.update(dt, stage.fireworks.active);
      if (dt > 0 && !reducedMotion.matches) stage?.update(dt);
    },
    dispose() {
      disposed = true;
      close();
      if (weddingTrack) {
        weddingTrack.removeAttribute('src');
        weddingTrack.load();
      }
      if (cricketsTrack) {
        cricketsTrack.removeAttribute('src');
        cricketsTrack.load();
        cricketsSource.disconnect();
        cricketsVolume.disconnect();
      }
      prepared?.stage.dispose();
      prepared = warming = undefined;
      unsubscribe();
      window.removeEventListener('blur', clear);
      dialog.remove();
    },
  };
}
