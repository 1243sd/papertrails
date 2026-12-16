import { createCabinFrame } from './cabin-frame.js';
import { createCabinMemories } from './memories.js';
import { createCabinSettings } from './cabin-settings.js';
import { prepareCabinPersonal } from './cabin-personal.js';
import { AURORA_PALETTES } from '../../../vendor/christmas-cabin/src/config/aurora.ts';
import { drawSleigh } from '../../../vendor/christmas-cabin/src/textures/sleigh.ts';
import './cabin.css';

const dayLabels = { follow: '自动', night: '夜晚', day: '白天', dusk: '黄昏' };
const treeLabels = { warm: '暖金', vintage: '复古彩灯', breathe: '呼吸' };
const nextTreeMode = { warm: 'vintage', vintage: 'breathe', breathe: 'warm' };

async function preloadCabinPage(url, signal) {
  const options = { priority: 'low', signal };
  const entry = await fetch(url, options);
  if (!entry.ok) return;
  const page = new DOMParser().parseFromString(await entry.text(), 'text/html');
  await Promise.allSettled(Array.from(page.querySelectorAll('script[src], link[rel="stylesheet"][href]'), async (asset) => {
    const resource = new URL(asset.getAttribute('src') ?? asset.getAttribute('href'), entry.url);
    if (resource.origin !== url.origin) return;
    const response = await fetch(resource, options);
    if (response.ok) await response.arrayBuffer();
  }));
}

export function createWinter({ renderer, controls, quality, progress, music, audio }) {
  const url = new URL(import.meta.env.BASE_URL + 'winter-cabin/index.html', document.baseURI);
  const dialog = document.createElement('dialog');
  dialog.className = 'winter-cabin';
  dialog.setAttribute('aria-label', '冬日宝箱');
  dialog.innerHTML = `
    <div class="cabin-load">
      <div class="cabin-route" aria-hidden="true">
        <div class="cabin-flight"><canvas width="1024" height="256"></canvas></div>
      </div>
      <p role="status" tabindex="-1"></p>
      <div class="cabin-load-actions">
        <button data-retry hidden type="button">重试</button>
        <button data-exit type="button">返回地图</button>
      </div>
    </div>
    <div id="cabin-shortcuts" class="cabin-shortcuts" role="group" aria-label="木屋快捷设置" hidden>
      <button data-cycle-day type="button">昼夜<span data-day-state></span></button>
      <button data-cycle-tree type="button">树灯模式<span data-tree-state></span></button>
      <button data-cycle-aurora type="button">极光颜色<span data-aurora-state></span></button>
    </div>
    <nav class="cabin-navigation" aria-label="小屋操作" hidden>
      <button id="cabin-return" data-exit type="button" title="Esc">返回地图</button>
      <button data-toggle-controls type="button" aria-controls="cabin-shortcuts cabin-return" aria-expanded="true" title="F2 设置 · F3 场景道具 · Esc 返回地图">隐藏按钮</button>
    </nav>
    <section class="cabin-panel" data-memory-panel hidden></section>
    <section class="cabin-panel" data-settings-panel hidden></section>`;
  document.body.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const load = $('.cabin-load');
  const loadText = $('.cabin-load p');
  const sleigh = $('.cabin-flight canvas');
  const controlsToggle = $('[data-toggle-controls]');
  const nav = $('.cabin-navigation');
  const returnButton = $('#cabin-return');
  const shortcuts = $('.cabin-shortcuts');
  const dayButton = $('[data-cycle-day]');
  const treeButton = $('[data-cycle-tree]');
  const auroraButton = $('[data-cycle-aurora]');
  const dayState = $('[data-day-state]');
  const treeState = $('[data-tree-state]');
  const auroraState = $('[data-aurora-state]');
  const retry = $('[data-retry]');
  const preloadAbort = new AbortController();
  const memoryPanel = $('[data-memory-panel]');
  const settingsPanel = $('[data-settings-panel]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const requestedQuality = new URLSearchParams(location.search).get('quality');
  let cabinQuality = ['low', 'med', 'high'].includes(requestedQuality) ? quality : 'auto';
  const memories = createCabinMemories(memoryPanel, { progress, audio, videoPlaying: (value) => bridge?.send('video', { value }) });
  const settings = createCabinSettings(settingsPanel, {
    url,
    quality: () => ({ low: 'low', med: 'medium', high: 'high' })[cabinQuality] ?? 'auto',
    onChange: (reload) => {
      dialog.style.setProperty('--cabin-accent', settings.accent);
      refreshShortcuts();
      if (reload && dialog.open) {
        closePanel();
        mount();
      } else syncSettings();
    },
  });

  let bridge;
  let ready;
  let returnFocus;
  let resumePiano;
  let muted;
  let packTitle;
  let heading;
  let selectedPhotos;
  let photoUrls = [];
  let photosReady = null;
  let panel = null;
  let cancelStartup;
  let revealTimer;
  let sleighDrawn = false;
  let showControls = true;
  let warming;
  let personalUrls = [];

  function auroraPaletteIndex() {
    const index = settings.get('aurorapalette');
    return Number.isInteger(index) && AURORA_PALETTES[index] ? index : 0;
  }

  function refreshShortcuts() {
    const dayMode = settings.get('daymode');
    const treeMode = settings.get('treemode');
    dayState.textContent = dayLabels[dayMode] ?? dayLabels.follow;
    treeState.textContent = treeLabels[treeMode] ?? treeLabels.warm;
    auroraState.textContent = AURORA_PALETTES[auroraPaletteIndex()].label;
    dayButton.title = dayMode === 'night' ? '切换到白天' : '切换到夜晚';
    treeButton.title = `切换到${treeLabels[nextTreeMode[treeMode] ?? 'vintage']}`;
  }

  function updateControls() {
    const inRoom = load.hidden && !panel;
    nav.hidden = !inRoom;
    shortcuts.hidden = returnButton.hidden = !inRoom || !showControls;
    controlsToggle.textContent = showControls ? '隐藏按钮' : '显示按钮';
    controlsToggle.setAttribute('aria-expanded', String(showControls));
  }

  function releasePhotos() {
    for (const { src } of photoUrls) URL.revokeObjectURL(src);
    selectedPhotos = null;
    photoUrls = [];
  }

  function releasePersonal() {
    for (const src of personalUrls) URL.revokeObjectURL(src);
    personalUrls = [];
  }

  function settingsData() {
    if (selectedPhotos !== settings.selectedPhotos) {
      releasePhotos();
      selectedPhotos = settings.selectedPhotos;
      photoUrls = selectedPhotos.map((file) => ({ name: file.name, src: URL.createObjectURL(file) }));
    }
    return { properties: settings.properties(), photos: photoUrls };
  }

  function syncSettings() {
    if (bridge) bridge.send('settings', settingsData());
  }

  function showPanel(next) {
    if (load.hidden && bridge) {
      closePanel(false);
      panel = next;
      bridge.frame.inert = true;
      updateControls();
      if (next === 'memories') {
        memoryPanel.hidden = false;
        memories.open();
        memoryPanel.querySelector('button').focus();
      } else {
        settingsPanel.hidden = false;
        void settings.show();
      }
    }
  }

  function closePanel(focus = true) {
    if (!panel) return false;
    memories.close();
    settings.hide();
    memoryPanel.hidden = settingsPanel.hidden = true;
    panel = null;
    if (bridge) {
      updateControls();
      bridge.frame.inert = false;
      if (focus) bridge.frame.focus();
    }
    return true;
  }

  function relatedTitle() {
    dialog.setAttribute('aria-label', packTitle || heading || '冬日宝箱');
  }

  function preload() {
    return warming ??= Promise.allSettled([settings.load(), preloadCabinPage(url, preloadAbort.signal)]);
  }

  function mount() {
    cancelStartup?.();
    bridge?.close();
    bridge = null;
    releasePersonal();
    load.hidden = false;
    retry.hidden = true;
    load.dataset.stage = 'departing';
    loadText.textContent = '正在前往你的圣诞小屋';
    loadText.focus({ preventScroll: true });
    updateControls();
    if (!sleighDrawn) {
      drawSleigh(sleigh);
      sleighDrawn = true;
    }
    // Commit the starting position before advancing the route on each opening or retry.
    void load.offsetWidth;
    load.dataset.stage = 'traveling';
    let resolve;
    ready = new Promise((finish) => { resolve = finish; });
    const abort = () => {
      clearTimeout(revealTimer);
      resolve(false);
    };
    cancelStartup = abort;
    photosReady = settings.load().then(() => {
      if (cancelStartup !== abort || !dialog.open) return;
      startFrame(resolve);
    });
  }

  function startFrame(resolve) {
    const entry = new URL(url);
    if (settings.language === 'zh' || settings.language === 'en') entry.searchParams.set('lang', settings.language);
    // Only forward the game's existing browser test mode and its deterministic date override.
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('cabinDebug')) {
      entry.searchParams.set('probe', '');
      const date = new URLSearchParams(location.search).get('cabinDate');
      if (date) entry.searchParams.set('date', date);
    }
    muted = !!audio?.muted;
    bridge = createCabinFrame({
      container: dialog, url: entry,
      initialize: () => {
        load.dataset.stage = 'approaching';
        return { ...settingsData(), muted, paused: document.hidden, reducedMotion: reduced.matches, version: 1,
          personal: prepareCabinPersonal(settings.personal, (file) => {
            const src = URL.createObjectURL(file);
            personalUrls.push(src);
            return src;
          }),
        };
      },
      onReady(frame) {
        load.dataset.stage = 'arrived';
        const reveal = () => {
          load.hidden = true;
          refreshShortcuts();
          updateControls();
          frame.focus();
          resolve(true);
        };
        if (reduced.matches || document.hidden) reveal();
        else revealTimer = window.setTimeout(reveal, 300);
      },
      onError(message) {
        clearTimeout(revealTimer);
        closePanel(false);
        load.hidden = false;
        load.dataset.stage = 'error';
        loadText.textContent = message;
        retry.hidden = false;
        updateControls();
        retry.focus();
        resolve(false);
      },
      onMessage(message) {
        if (message.type === 'exit') close();
        if (message.type === 'openMemories') showPanel('memories');
        if (message.type === 'openSettings') showPanel('settings');
        if (message.type === 'settingsChanged' && ['treemode', 'firelevel', 'aurorapalette'].includes(message.key)) {
          settings.set(message.key, message.value);
        }
      },
    });
    void bridge.ready.then((loaded) => { if (!loaded) resolve(false); });
  }

  function open({ title = '冬日宝箱' } = {}) {
    if (dialog.open) return;
    settings.set('daymode', 'night');
    settings.set('treemode', 'breathe');
    heading = title;
    returnFocus = document.activeElement;
    controls?.clearInput();
    relatedTitle();
    dialog.style.setProperty('--cabin-accent', settings.accent);
    resumePiano = music?.suspendMap?.();
    dialog.showModal();
    mount();
  }

  function close() {
    if (!dialog.open) return;
    closePanel(false);
    cancelStartup?.();
    cancelStartup = null;
    bridge?.close();
    bridge = null;
    releasePhotos();
    releasePersonal();
    ready = null;
    photosReady = null;
    dialog.close();
    resumePiano?.();
    resumePiano = null;
    controls?.clearInput();
    const target = returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : renderer.domElement;
    target?.focus({ preventScroll: true });
    returnFocus = null;
  }

  function escape() {
    if (panel === 'memories' && memories.escape()) return;
    if (closePanel()) return;
    if (load.hidden) bridge?.send('escape');
    else close();
  }

  function visibility() {
    bridge?.send('pause', { value: document.hidden });
  }

  document.addEventListener('visibilitychange', visibility);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); escape(); });
  dialog.addEventListener('keydown', (event) => {
    if (!load.hidden || panel || event.repeat || (event.key !== 'F2' && event.key !== 'F3')) return;
    event.preventDefault();
    if (event.key === 'F2') showPanel('settings');
    else bridge?.send('objects');
  });
  dayButton.addEventListener('click', () => settings.set('daymode', settings.get('daymode') === 'night' ? 'day' : 'night'));
  treeButton.addEventListener('click', () => settings.set('treemode', nextTreeMode[settings.get('treemode')] ?? 'vintage'));
  auroraButton.addEventListener('click', () => settings.set('aurorapalette', (auroraPaletteIndex() + 1) % AURORA_PALETTES.length));
  controlsToggle.addEventListener('click', () => {
    showControls = !showControls;
    updateControls();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-exit]')) close();
    if (event.target.closest('[data-close-panel]')) closePanel();
    if (event.target.closest('[data-retry]')) mount();
  });

  return {
    get active() { return dialog.open; },
    get ready() { return ready; },
    get photosReady() { return photosReady; },
    preload, open, close, escape,
    mediaControls: settings.mediaControls,
    exportMedia: settings.exportMedia,
    useMedia: settings.useMedia,
    setPack(pack, status = pack ? 'ready' : 'empty') {
      packTitle = pack?.manifest?.treasures?.winter?.title;
      relatedTitle();
      memories.setPack(pack, status);
    },
    setQuality(value) { cabinQuality = value; syncSettings(); },
    update() {
      const next = !!audio?.muted;
      if (muted === next) return;
      muted = next;
      memories.setMuted(muted);
      bridge?.send('mute', { value: muted });
    },
    render() { return dialog.open; },
    dispose() {
      close();
      preloadAbort.abort();
      settings.dispose();
      document.removeEventListener('visibilitychange', visibility);
      dialog.remove();
    },
  };
}
