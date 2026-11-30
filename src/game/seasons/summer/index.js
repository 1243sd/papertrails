import { PCFShadowMap } from 'three';
import { bus } from '../../../core/events.js';
import { createSummerController } from './controller.js';
import { createSummerStage } from './stage.js';
import './summer.css';

export function createSummer({ renderer, controls, quality }) {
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
        <button type="button" data-summer-keepsake>纪念页</button>
        <button type="button" data-summer-close>返回地图</button>
      </div>
    </header>
    <p id="summer-movement">WASD / 方向键 · 点击地面移动</p>
  `;
  root.append(dialog);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let stage, controller, pointer, showKeepsake, previousFocus;
  function resize({ width, height }) {
    controller?.resize(Math.max(1, width), Math.max(1, height));
  }
  function open(onKeepsake) {
    if (stage) return;
    previousFocus = document.activeElement;
    showKeepsake = onKeepsake;
    dialog.querySelector('[data-summer-keepsake]').hidden = !onKeepsake;
    stage = createSummerStage(quality);
    controller = createSummerController(stage);
    controls?.clearInput();
    resize({ width: innerWidth, height: innerHeight });
    dialog.showModal();
    dialog.focus({ preventScroll: true });
  }
  function close() {
    if (!stage) return;
    stage.dispose();
    stage = controller = pointer = showKeepsake = undefined;
    dialog.close();
    controls?.clearInput();
    (previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : renderer.domElement)
      .focus({ preventScroll: true });
    previousFocus = undefined;
  }
  function render() {
    if (!stage) return false;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear;
    const shadowMap = renderer.shadowMap;
    const { enabled, type, autoUpdate, needsUpdate } = shadowMap;
    try {
      renderer.autoClear = true;
      shadowMap.enabled = true;
      shadowMap.type = PCFShadowMap;
      shadowMap.autoUpdate = true;
      shadowMap.needsUpdate = false;
      stage.refreshShadows();
      renderer.setRenderTarget(null);
      renderer.render(stage.scene, stage.camera);
    } finally {
      shadowMap.enabled = enabled;
      shadowMap.type = type;
      shadowMap.autoUpdate = autoUpdate;
      shadowMap.needsUpdate = needsUpdate;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target, face, mip);
    }
    return true;
  }

  dialog.querySelector('[data-summer-close]').addEventListener('click', close);
  dialog.querySelector('[data-summer-keepsake]').addEventListener('click', () => {
    const openKeepsake = showKeepsake;
    close();
    openKeepsake?.();
  });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', (event) => { if (controller?.keydown(event)) event.preventDefault(); });
  dialog.addEventListener('keyup', (event) => controller?.keyup(event));
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target === dialog && event.isPrimary && event.button === 0) {
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  });
  dialog.addEventListener('pointerup', (event) => {
    const down = pointer;
    pointer = undefined;
    if (event.target !== dialog || down?.id !== event.pointerId
      || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 10) return;
    const bounds = dialog.getBoundingClientRect();
    controller?.walkTo((event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2);
  });
  dialog.addEventListener('pointercancel', () => { pointer = undefined; });
  const clear = () => { pointer = undefined; controller?.clear(); };
  window.addEventListener('blur', clear);
  const unsubscribe = bus.on('resize', resize);

  return {
    get active() { return !!stage; },
    open, close, escape: close, render,
    update(dt) {
      controller?.update(dt);
      if (dt > 0 && !reducedMotion.matches) stage?.update(dt);
    },
    dispose() { close(); unsubscribe(); window.removeEventListener('blur', clear); dialog.remove(); },
  };
}
